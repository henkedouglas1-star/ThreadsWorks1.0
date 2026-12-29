import crypto from "node:crypto";
import express, { Router, type Request, type Response } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  AUDIO_FORMAT_OPTIONS,
  EXAMPLE_MR_DOTWORKS_SHOW,
  GEMINI_TTS_VOICES,
  SCRIPT_PREP_OPTIONS,
  VOICE_PERSONALITY_OPTIONS,
  type AudioExportFormat
} from "../src/types/articleToAudio";
import {
  ArticleToAudioService,
  FirebaseAudioBinaryStore,
  MAX_AUDIO_UPLOAD_BYTES,
  createFirestoreArticleToAudioStore,
  createInMemoryArticleToAudioStore,
  getAudioProviderCapabilities,
  type ArticleToAudioDataStore,
  type AudioBinaryStore
} from "./articleToAudioService";
import {
  buildCleanAudioFilename,
  extractTextFromUploadedFile
} from "./audioProcessing";
import { getRequestId, logStructuredError } from "./structuredLogger";
import type { ArticleStudioStore } from "./articleStudioService";

const BOOT_FALLBACK_SIGNING_SECRET = crypto.randomBytes(32).toString("hex");
const SIGNED_URL_TTL_MS = 15 * 60 * 1000; // 15 minutes

// Per-user rate limit for voice preview & generation requests
const userActionTimestamps = new Map<string, number[]>();

function checkUserRateLimit(userId: string, bucket: string, maxPerMinute: number): boolean {
  const key = `${userId}:${bucket}`;
  const now = Date.now();
  const windowMs = 60_000;
  const list = (userActionTimestamps.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxPerMinute) {
    userActionTimestamps.set(key, list);
    return false;
  }
  list.push(now);
  userActionTimestamps.set(key, list);
  return true;
}

function getSigningSecret(): string {
  return (
    process.env.AUDIO_SIGNING_SECRET?.trim() ||
    process.env.THREADS_OAUTH_STATE_SECRET?.trim() ||
    BOOT_FALLBACK_SIGNING_SECRET
  );
}

export function createSignedAudioToken(payload: {
  episodeId: string;
  userId: string;
  format: AudioExportFormat;
  download: boolean;
  exp?: number;
}): string {
  const body = {
    episodeId: payload.episodeId,
    userId: payload.userId,
    format: payload.format,
    download: payload.download,
    exp: payload.exp ?? Date.now() + SIGNED_URL_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySignedAudioToken(token: string): {
  episodeId: string;
  userId: string;
  format: AudioExportFormat;
  download: boolean;
  exp: number;
} | null {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || Date.now() > parsed.exp) return null;
    if (typeof parsed.episodeId !== "string" || typeof parsed.userId !== "string") return null;
    return {
      episodeId: parsed.episodeId,
      userId: parsed.userId,
      format: parsed.format === "wav" ? "wav" : "mp3",
      download: Boolean(parsed.download),
      exp: parsed.exp
    };
  } catch {
    return null;
  }
}

/**
 * Streams an audio buffer with full HTTP Range (206 Partial Content) support,
 * required for iPhone Safari HTML5 audio playback, seeking, and reliable mobile downloads.
 */
export function sendAudioBufferWithRange(
  req: Request,
  res: Response,
  options: {
    buffer: Buffer;
    mimeType: string;
    filename: string;
    download: boolean;
    cacheControl?: string;
  }
): void {
  const total = options.buffer.length;
  res.setHeader("Content-Type", options.mimeType);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", options.cacheControl || "private, no-store");
  if (options.download) {
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${options.filename}"; filename*=UTF-8''${encodeURIComponent(options.filename)}`
    );
  } else {
    res.setHeader("Content-Disposition", `inline; filename="${options.filename}"`);
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader && typeof rangeHeader === "string" && rangeHeader.startsWith("bytes=")) {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < total) {
        const chunk = options.buffer.subarray(start, end + 1);
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
        res.setHeader("Content-Length", String(chunk.length));
        res.end(chunk);
        return;
      }
      res.status(416);
      res.setHeader("Content-Range", `bytes */${total}`);
      res.end();
      return;
    }
  }

  res.status(200);
  res.setHeader("Content-Length", String(total));
  res.end(options.buffer);
}

export interface CreateArticleToAudioRouterOptions {
  service?: ArticleToAudioService;
  dataStore?: ArticleToAudioDataStore;
  binaryStore?: AudioBinaryStore;
  bucketName?: string;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string }>;
}

export function createArticleToAudioRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: CreateArticleToAudioRouterOptions
): Router {
  const router = Router();
  const dataStore =
    options?.dataStore ??
    (db ? createFirestoreArticleToAudioStore(db) : createInMemoryArticleToAudioStore());
  const binaryStore = options?.binaryStore ?? new FirebaseAudioBinaryStore(options?.bucketName);
  const service =
    options?.service ??
    new ArticleToAudioService({
      dataStore,
      binaryStore,
      db
    });

  const requireAuth = async (req: Request): Promise<{ uid: string; email?: string }> => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new Error("UNAUTHORIZED");
    if (options?.verifyToken) {
      return await options.verifyToken(token);
    }
    if (!auth) throw new Error("UNAUTHORIZED");
    try {
      const decoded = await auth.verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    } catch {
      throw new Error("UNAUTHORIZED");
    }
  };

  const handleError = (req: Request, res: Response, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err || "Unexpected error");
    const code = (err as any)?.code || msg;
    if (code === "UNAUTHORIZED") return res.status(401).json({ error: "Authentication required." });
    if (code === "FORBIDDEN") return res.status(403).json({ error: "You do not have access to this audio resource." });
    if (code === "NOT_FOUND") return res.status(404).json({ error: "Audio resource not found." });
    if (code === "ALLOWANCE_EXCEEDED") return res.status(429).json({ error: msg, code: "ALLOWANCE_EXCEEDED" });
    if (
      msg.includes("required") ||
      msg.includes("empty") ||
      msg.includes("exceeds") ||
      msg.includes("Unsupported") ||
      msg.includes("Invalid") ||
      msg.includes("Only completed") ||
      msg.includes("No selectable text")
    ) {
      return res.status(400).json({ error: msg });
    }

    logStructuredError({
      event: "article_to_audio_error",
      requestId: getRequestId(req, res),
      app: "article-to-audio",
      method: req.method,
      route: String(req.originalUrl || req.path || "").split("?")[0],
      statusCode: 500,
      error: err
    });
    return res.status(500).json({
      error: "Audio studio encountered a temporary server error. Please try again."
    });
  };

  // Catalog, capabilities & current user allowance
  router.get("/bootstrap", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const [allowance, shows, episodes] = await Promise.all([
        service.getAllowanceSnapshot(user.uid),
        service.listShows(user.uid),
        service.listEpisodes(user.uid)
      ]);
      res.json({
        capabilities: getAudioProviderCapabilities(),
        allowance,
        voices: GEMINI_TTS_VOICES,
        formats: AUDIO_FORMAT_OPTIONS,
        scriptPrepModes: SCRIPT_PREP_OPTIONS,
        personalities: VOICE_PERSONALITY_OPTIONS,
        exampleShow: EXAMPLE_MR_DOTWORKS_SHOW,
        shows,
        episodes
      });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Upload TXT, DOCX, or text-based PDF (base64 JSON payload to avoid extra multipart dependencies)
  router.post(
    "/extract-file",
    express.json({ limit: "8mb" }),
    async (req, res) => {
      try {
        await requireAuth(req);
        const filename = String(req.body?.filename || "");
        const mimeType = String(req.body?.mimeType || "");
        const contentBase64 = String(req.body?.contentBase64 || "");
        if (!filename || !contentBase64) {
          return res.status(400).json({ error: "Filename and file content are required." });
        }
        const buffer = Buffer.from(contentBase64, "base64");
        const extracted = extractTextFromUploadedFile({
          buffer,
          filename,
          mimeType,
          maxBytes: MAX_AUDIO_UPLOAD_BYTES
        });
        res.json(extracted);
      } catch (err) {
        handleError(req, res, err);
      }
    }
  );

  // Voice preview (returns audio/mpeg binary)
  router.post("/voices/preview", async (req, res) => {
    try {
      const user = await requireAuth(req);
      if (!checkUserRateLimit(user.uid, "voice_preview", 20)) {
        return res.status(429).json({ error: "Too many voice preview requests. Please wait a moment." });
      }
      const mp3 = await service.generateVoicePreview({
        userId: user.uid,
        voiceId: String(req.body?.voiceId || "Orus"),
        personality: req.body?.personality,
        languageCode: req.body?.languageCode,
        customText: req.body?.customText
      });
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "private, max-age=1800");
      res.setHeader("Content-Length", String(mp3.length));
      res.status(200).end(mp3);
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // AI Script Preparation (preview before generating audio — never silently overwrites rawContent)
  router.post("/script/prepare", async (req, res) => {
    try {
      const user = await requireAuth(req);
      if (!checkUserRateLimit(user.uid, "script_prep", 15)) {
        return res.status(429).json({ error: "Too many script preparation requests. Please wait a moment." });
      }
      let showProfile = null;
      if (req.body?.showId) {
        const shows = await service.listShows(user.uid);
        showProfile = shows.find((s) => s.id === req.body.showId) || null;
      }
      const result = await service.prepareScript({
        rawContent: String(req.body?.rawContent || ""),
        mode: req.body?.mode || "optimize_spoken",
        format: req.body?.format || "article_narration",
        title: req.body?.title,
        showProfile,
        customInstructions: req.body?.customInstructions
      });
      res.json(result);
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Show Profiles CRUD
  router.get("/shows", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const shows = await service.listShows(user.uid);
      res.json({ shows });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.post("/shows", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const show = await service.createOrUpdateShow(user.uid, req.body || {});
      res.status(201).json({ show });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.put("/shows/:id", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const show = await service.createOrUpdateShow(user.uid, {
        ...(req.body || {}),
        id: req.params.id
      });
      res.json({ show });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.post("/shows/:id/duplicate", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const show = await service.duplicateShow(user.uid, req.params.id);
      res.status(201).json({ show });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.delete("/shows/:id", async (req, res) => {
    try {
      const user = await requireAuth(req);
      await service.deleteShow(user.uid, req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Episodes CRUD & Generation Workflow
  router.get("/episodes", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episodes = await service.listEpisodes(user.uid);
      res.json({ episodes });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.get("/episodes/:id", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.getEpisodeForOwner(user.uid, req.params.id);
      const allowance = await service.getAllowanceSnapshot(user.uid);
      res.json({ episode, allowance });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.post("/episodes", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.saveDraftEpisode(user.uid, req.body || {});
      res.status(201).json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.put("/episodes/:id", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.saveDraftEpisode(user.uid, {
        ...(req.body || {}),
        id: req.params.id
      });
      res.json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.patch("/episodes/:id/rename", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.renameEpisode(user.uid, req.params.id, String(req.body?.title || ""));
      res.json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.post("/episodes/:id/duplicate", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.duplicateEpisode(user.uid, req.params.id);
      res.status(201).json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  router.delete("/episodes/:id", async (req, res) => {
    try {
      const user = await requireAuth(req);
      await service.deleteEpisode(user.uid, req.params.id);
      res.json({ deleted: true });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Start background audio generation
  router.post("/episodes/:id/generate", async (req, res) => {
    try {
      const user = await requireAuth(req);
      if (!checkUserRateLimit(user.uid, "episode_generate", 8)) {
        return res.status(429).json({ error: "Too many generation requests. Please wait a minute." });
      }
      const idempotencyKey =
        typeof req.body?.idempotencyKey === "string" && req.body.idempotencyKey.trim()
          ? req.body.idempotencyKey.trim().slice(0, 120)
          : undefined;
      const awaitCompletion = Boolean(req.body?.awaitCompletion);
      const result = await service.startGeneration(user.uid, req.params.id, {
        idempotencyKey,
        awaitCompletion
      });
      res.status(awaitCompletion ? 200 : 202).json(result);
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Resume interrupted or partially failed generation
  router.post("/episodes/:id/resume", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const awaitCompletion = Boolean(req.body?.awaitCompletion);
      const episode = await service.resumeGeneration(user.uid, req.params.id, { awaitCompletion });
      res.status(awaitCompletion ? 200 : 202).json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Cancel active generation
  router.post("/episodes/:id/cancel", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const episode = await service.cancelGeneration(user.uid, req.params.id);
      res.json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Regenerate a single paragraph/segment without regenerating the entire episode
  router.post("/episodes/:id/segments/:index/regenerate", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const index = parseInt(req.params.index, 10);
      if (!Number.isFinite(index) || index < 0) {
        return res.status(400).json({ error: "Invalid segment index." });
      }
      const updatedText = typeof req.body?.text === "string" ? req.body.text : undefined;
      const episode = await service.regenerateSegment(user.uid, req.params.id, index, updatedText);
      res.json({ episode });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Issue short-lived signed playback/download URL (iPhone Safari + HTML5 <audio> compatible)
  router.post("/episodes/:id/signed-url", async (req, res) => {
    try {
      const user = await requireAuth(req);
      const ep = await service.getEpisodeForOwner(user.uid, req.params.id);
      if (ep.status !== "ready" || !ep.audioStorageRef) {
        return res.status(400).json({ error: "Audio is not ready yet." });
      }
      const format: AudioExportFormat = req.body?.format === "wav" ? "wav" : "mp3";
      const download = Boolean(req.body?.download);
      const token = createSignedAudioToken({
        episodeId: ep.id,
        userId: user.uid,
        format,
        download
      });
      const filename = buildCleanAudioFilename({
        title: ep.title,
        showName: ep.showName,
        episodeNumber: ep.episodeNumber,
        format
      });
      const url = `/api/article-to-audio/episodes/${encodeURIComponent(ep.id)}/audio?token=${encodeURIComponent(token)}`;
      res.json({ url, filename, format, expiresInSeconds: Math.floor(SIGNED_URL_TTL_MS / 1000) });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  // Authorized audio stream & download (supports Bearer auth OR short-lived signed token + HTTP Range)
  router.get("/episodes/:id/audio", async (req, res) => {
    try {
      let userId: string | null = null;
      let format: AudioExportFormat = req.query.format === "wav" ? "wav" : "mp3";
      let download = req.query.download === "1" || req.query.download === "true";

      const signedToken = typeof req.query.token === "string" ? req.query.token : "";
      if (signedToken) {
        const verified = verifySignedAudioToken(signedToken);
        if (!verified || verified.episodeId !== req.params.id) {
          return res.status(401).json({ error: "Audio link expired or invalid. Please refresh." });
        }
        userId = verified.userId;
        format = verified.format;
        download = verified.download;
      } else {
        const user = await requireAuth(req);
        userId = user.uid;
      }

      const ep = await service.getEpisodeForOwner(userId, req.params.id);
      const loaded = await service.loadEpisodeAudioBuffer(ep, format);
      if (!loaded) {
        return res.status(404).json({ error: "Audio file not found." });
      }
      const filename = buildCleanAudioFilename({
        title: ep.title,
        showName: ep.showName,
        episodeNumber: ep.episodeNumber,
        format: loaded.format
      });
      sendAudioBufferWithRange(req, res, {
        buffer: loaded.buffer,
        mimeType: loaded.mimeType,
        filename,
        download,
        cacheControl: "private, max-age=600"
      });
    } catch (err) {
      handleError(req, res, err);
    }
  });

  return router;
}

/**
 * Public read-only audio stream for published blog articles that explicitly have
 * an owner-attached completed recording ("Listen to This Article").
 * Never serves private or unattached recordings.
 */
export function createPublicArticleAudioRouter(
  articleStore: ArticleStudioStore,
  audioService: ArticleToAudioService
): Router {
  const router = Router();

  router.get("/blog/:slug/audio", async (req, res) => {
    try {
      const slug = String(req.params.slug || "").trim().toLowerCase();
      if (!slug) return res.status(404).json({ error: "Article audio not found." });

      const article = await articleStore.getArticleBySlug(slug);
      if (!article || article.status !== "published" || !article.attachedAudio?.episodeId) {
        return res.status(404).json({ error: "Article audio not available." });
      }

      const ep = await audioService.getEpisodeByIdUnsafe(article.attachedAudio.episodeId);
      if (!ep || ep.status !== "ready" || !ep.isPublicOnArticle || ep.publishedToArticleId !== article.id) {
        return res.status(404).json({ error: "Article audio is not publicly attached." });
      }

      const loaded = await audioService.loadEpisodeAudioBuffer(ep, "mp3");
      if (!loaded) {
        return res.status(404).json({ error: "Article audio file not found." });
      }

      const filename = buildCleanAudioFilename({
        title: ep.title || article.title,
        showName: ep.showName,
        episodeNumber: ep.episodeNumber,
        format: "mp3"
      });

      sendAudioBufferWithRange(req, res, {
        buffer: loaded.buffer,
        mimeType: loaded.mimeType,
        filename,
        download: false,
        cacheControl: "public, max-age=3600"
      });
    } catch {
      res.status(500).json({ error: "Could not load article audio." });
    }
  });

  return router;
}
