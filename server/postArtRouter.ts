import { Router, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { createHash, randomUUID } from "node:crypto";
import { postArtAllowance } from "../src/lib/postArtPolicy";
import { getUserEntitlements } from "./entitlementService";
import { getRequestId, logStructuredError, logStructuredEvent } from "./structuredLogger";
import {
  buildVisualSceneBrief,
  checkVisualPromptSafety,
  classifyResolutionLabel,
  compileVisualGenerationPrompt,
  generateVisualAssetDescription,
  getVisualStudioCapabilities,
  normalizeAspectRatio,
  normalizeVisualMode,
  readPngDimensions,
  validateReferenceImages,
} from "./visualStudioService";
import type { VisualAssetDescription, VisualSceneBrief } from "../src/types/visualStudio";

export function createPostArtRouter(db: Firestore, auth: Auth, bucketName?: string) {
  const router = Router();
  const identity = async (req: Request) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new Error("UNAUTHORIZED");
    try { return await auth.verifyIdToken(token); } catch { throw new Error("UNAUTHORIZED"); }
  };
  const assets = (uid: string) => db.collection("post_art").doc(uid).collection("assets");
  const bucket = () => getStorage().bucket(bucketName);
  const fail = (req: Request, res: Response, error: unknown) => {
    const code = error instanceof Error ? ((error as Error & { code?: string }).code || error.message) : "";
    const statuses: Record<string, number> = {
      UNAUTHORIZED: 401,
      LIMIT: 429,
      BUSY: 409,
      NOT_FOUND: 404,
      INVALID: 400,
      SAFETY_BLOCKED: 400,
      UNAVAILABLE: 503,
    };
    const statusCode = statuses[code] || 502;
    if (statusCode >= 500) {
      res.locals.failureReason = code || "ART_GENERATION_FAILED";
      logStructuredError({
        event: "post_art_failed",
        requestId: getRequestId(req, res),
        app: "postart",
        method: req.method,
        route: String(req.originalUrl || req.path || "").split("?")[0],
        statusCode,
        error
      });
    }
    const payload: Record<string, unknown> = { error: statuses[code] ? code : "ART_GENERATION_FAILED" };
    if (code === "SAFETY_BLOCKED" || code === "INVALID") {
      const msg = error instanceof Error ? error.message : "";
      if (msg && msg !== code) payload.message = msg;
    }
    res.status(statusCode).json(payload);
  };

  router.get("/capabilities", async (req, res) => {
    try {
      const { uid } = await identity(req);
      const entitlements = await getUserEntitlements(db, uid);
      const hasProArtAccess =
        entitlements.isOwner ||
        entitlements.isBundleSubscriber ||
        entitlements.isProSubscriber ||
        entitlements.accessibleAppIds.includes("threadsworks");
      const allowance = postArtAllowance(hasProArtAccess);
      const quotaSnap = await db.collection("post_art").doc(uid).get();
      const last = quotaSnap.get("lastSuccess");
      const usedInCurrentPeriod = typeof last === "string" && last >= allowance.start;
      res.json(
        getVisualStudioCapabilities(bucketName, {
          ...allowance,
          usedInCurrentPeriod,
          estimatedCostNote: hasProArtAccess
            ? "Included in Pro / Bundle plan (1 AI image generation per UTC day)."
            : "Included in Free plan (1 AI image generation per UTC week). Deterministic text overlays and exports are unlimited.",
        })
      );
    } catch (e) {
      fail(req, res, e);
    }
  });

  router.post("/scene-brief", async (req, res) => {
    try {
      await identity(req);
      const body = req.body || {};
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 4000) {
        const err = new Error("Enter a visual idea (up to 4,000 characters) to build a scene brief.");
        (err as Error & { code?: string }).code = "INVALID";
        throw err;
      }
      const brief = await buildVisualSceneBrief({
        prompt,
        mode: body.mode,
        aspectRatio: body.aspectRatio,
        actor: body.actor,
        threeD: body.threeD,
        place: body.place,
        brand: body.brand,
        hasDeterministicOverlay: Boolean(body.hasDeterministicOverlay),
      });
      res.json({ brief });
    } catch (e) {
      fail(req, res, e);
    }
  });

  router.post("/describe-asset", async (req, res) => {
    try {
      await identity(req);
      const body = req.body || {};
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt && !body.brief?.subject) {
        const err = new Error("Provide a prompt or scene brief to generate image descriptions.");
        (err as Error & { code?: string }).code = "INVALID";
        throw err;
      }
      const description = await generateVisualAssetDescription(
        prompt,
        body.brief as Partial<VisualSceneBrief> | undefined,
        body.mode ? normalizeVisualMode(body.mode) : undefined
      );
      res.json({ description });
    } catch (e) {
      fail(req, res, e);
    }
  });

  router.get("/", async (req, res) => {
    try {
      const { uid } = await identity(req);
      const snap = await assets(uid).where("status", "==", "ready").get();
      res.json({
        images: snap.docs.map(d => {
          const item: Record<string, unknown> = {
            id: d.id,
            postId: d.get("postId"),
            createdAt: d.get("createdAt"),
          };
          const optionalFields = [
            "width",
            "height",
            "resolutionLabel",
            "mode",
            "aspectRatio",
            "parentAssetId",
            "variationType",
            "favorite",
            "promptSummary",
            "description",
            "attachedTo",
          ];
          for (const key of optionalFields) {
            const val = d.get(key);
            if (val !== undefined) item[key] = val;
          }
          return item;
        }),
      });
    } catch (e) { fail(req, res, e); }
  });

  router.get("/:id/image", async (req, res) => {
    try {
      const { uid } = await identity(req);
      if (!/^[a-f0-9]{64}$/.test(req.params.id)) throw new Error("INVALID");
      const asset = await assets(uid).doc(req.params.id).get();
      if (asset.get("status") !== "ready") throw new Error("NOT_FOUND");
      const [bytes] = await bucket().file(asset.get("objectPath") || `users/${uid}/art/${asset.id}.png`).download();
      res.set("Cache-Control", "private, no-store");
      res.type("png").send(bytes);
    } catch (e) { fail(req, res, e); }
  });

  router.patch("/:id", async (req, res) => {
    try {
      const { uid } = await identity(req);
      if (!/^[a-f0-9]{64}$/.test(req.params.id)) throw new Error("INVALID");
      const ref = assets(uid).doc(req.params.id);
      const snap = await ref.get();
      if (!snap.exists || snap.get("status") !== "ready") throw new Error("NOT_FOUND");
      const body = req.body || {};
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (typeof body.favorite === "boolean") updates.favorite = body.favorite;
      if (body.description && typeof body.description === "object") {
        const desc = body.description as Partial<VisualAssetDescription>;
        updates.description = {
          plainLanguageDescription: String(desc.plainLanguageDescription || "").slice(0, 600),
          altText: String(desc.altText || "").slice(0, 200),
          shortSocialCaption: String(desc.shortSocialCaption || "").slice(0, 500),
          seoDescription: String(desc.seoDescription || "").slice(0, 200),
          suggestedFilename: String(desc.suggestedFilename || "visual.png").slice(0, 120),
          tags: Array.isArray(desc.tags) ? desc.tags.map(t => String(t).slice(0, 40)).slice(0, 12) : [],
          postContext: String(desc.postContext || "").slice(0, 300),
          articleContext: String(desc.articleContext || "").slice(0, 300),
        };
      }
      if (body.attachedTo && typeof body.attachedTo === "object") {
        updates.attachedTo = {
          type: ["post", "article", "campaign"].includes(body.attachedTo.type) ? body.attachedTo.type : "post",
          ...(typeof body.attachedTo.targetId === "string" ? { targetId: body.attachedTo.targetId.slice(0, 120) } : {}),
          ...(typeof body.attachedTo.label === "string" ? { label: body.attachedTo.label.slice(0, 160) } : {}),
        };
      }
      await ref.set(updates, { merge: true });
      res.json({ id: req.params.id, ...updates });
    } catch (e) {
      fail(req, res, e);
    }
  });

  router.delete("/:id", async (req, res) => {
    try {
      const { uid } = await identity(req);
      if (!/^[a-f0-9]{64}$/.test(req.params.id)) throw new Error("INVALID");
      const ref = assets(uid).doc(req.params.id);
      const snap = await ref.get();
      if (!snap.exists) throw new Error("NOT_FOUND");
      const objectPath = snap.get("objectPath") || `users/${uid}/art/${snap.id}.png`;
      if (bucketName) {
        await bucket().file(objectPath).delete({ ignoreNotFound: true }).catch(() => {});
      }
      await ref.delete();
      res.json({ deleted: true, id: req.params.id });
    } catch (e) {
      fail(req, res, e);
    }
  });

  router.post("/", async (req, res) => {
    let release: (() => Promise<void>) | undefined;
    const startedAt = Date.now();
    try {
      const { uid } = await identity(req);
      const { postId, text, studioConfig } = req.body || {};
      if (typeof postId !== "string" || !postId.trim() || postId.length > 200 || typeof text !== "string" || !text.trim() || text.length > 10000) throw new Error("INVALID");

      const safety = checkVisualPromptSafety(
        [text, studioConfig?.sceneBrief?.improvedPrompt, studioConfig?.sceneBrief?.subject].filter(Boolean).join(" ")
      );
      if (!safety.allowed) {
        const err = new Error(safety.reason || "SAFETY_BLOCKED");
        (err as Error & { code?: string }).code = "SAFETY_BLOCKED";
        throw err;
      }

      const refValidation = validateReferenceImages(studioConfig?.referenceImages);
      if (!refValidation.valid) {
        const err = new Error(refValidation.error || "Invalid reference image.");
        (err as Error & { code?: string }).code = "INVALID";
        throw err;
      }

      if (!bucketName || !process.env.GEMINI_API_KEY) throw new Error("UNAVAILABLE");
      const id = createHash("sha256").update(postId).digest("hex");
      const asset = assets(uid).doc(id);
      const quota = db.collection("post_art").doc(uid);
      const attempt = randomUUID();
      // Single server-authoritative entitlement check covering owner, Bundle, and mode-matched Pro subscriptions.
      const entitlements = await getUserEntitlements(db, uid);
      const hasProArtAccess =
        entitlements.isOwner ||
        entitlements.isBundleSubscriber ||
        entitlements.isProSubscriber ||
        entitlements.accessibleAppIds.includes("threadsworks");
      const allowance = postArtAllowance(hasProArtAccess);
      const existing = await db.runTransaction(async tx => {
        const [a, q] = await Promise.all([tx.get(asset), tx.get(quota)]);
        if (a.get("status") === "ready") return true;
        if (q.get("pending") && Number(q.get("pendingUntil") || 0) > Date.now()) throw new Error("BUSY");
        const last = q.get("lastSuccess");
        if (typeof last === "string" && last >= allowance.start) throw new Error("LIMIT");
        tx.set(quota, { pending: attempt, pendingUntil: Date.now() + 10 * 60_000 }, { merge: true });
        tx.set(asset, { postId, status: "pending", attempt });
        return false;
      });
      if (existing) { res.json({ id, postId }); return; }
      release = async () => {
        await db.runTransaction(async tx => {
          const q = await tx.get(quota);
          if (q.get("pending") === attempt) {
            tx.set(quota, { pending: null, pendingUntil: null }, { merge: true });
            tx.set(asset, { status: "failed" }, { merge: true });
          }
        });
      };

      const mode = studioConfig?.mode ? normalizeVisualMode(studioConfig.mode) : undefined;
      const aspectRatio = studioConfig?.aspectRatio ? normalizeAspectRatio(studioConfig.aspectRatio) : undefined;
      const compiledPrompt = compileVisualGenerationPrompt(
        text,
        studioConfig?.sceneBrief as Partial<VisualSceneBrief> | undefined,
        typeof studioConfig?.variationInstruction === "string" ? studioConfig.variationInstruction.slice(0, 400) : undefined
      );

      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const contents: unknown =
        refValidation.images.length > 0
          ? [
              ...refValidation.images.map(img => ({
                inlineData: { mimeType: img.mimeType, data: img.dataBase64 },
              })),
              { text: compiledPrompt },
            ]
          : compiledPrompt;

      const output = await ai.models.generateContent({
        model: process.env.POST_ART_MODEL?.trim() || "gemini-nano-banana-2.1",
        contents: contents as string,
        config: { responseModalities: ["IMAGE"] },
      });
      const encoded = output.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.mimeType === "image/png" && part.inlineData.data)?.inlineData?.data;
      if (!encoded) throw new Error("EMPTY_IMAGE");
      const bytes = Buffer.from(encoded, "base64");
      if (bytes.length > 15 * 1024 * 1024 || !bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error("INVALID_IMAGE");
      const dims = readPngDimensions(bytes);
      const resolutionLabel = classifyResolutionLabel(dims?.width, dims?.height);
      const objectPath = `users/${uid}/art/${id}/${attempt}.png`;
      await bucket().file(objectPath).save(bytes, { resumable: false, metadata: { contentType: "image/png", cacheControl: "private, no-store" } });

      const parentAssetId =
        typeof studioConfig?.parentAssetId === "string" && /^[a-f0-9]{64}$/.test(studioConfig.parentAssetId)
          ? studioConfig.parentAssetId
          : undefined;
      const variationType =
        typeof studioConfig?.variationType === "string" ? studioConfig.variationType.slice(0, 60) : undefined;

      const assetRecord: Record<string, unknown> = {
        postId,
        status: "ready",
        createdAt: new Date().toISOString(),
        objectPath,
        ...(dims ? { width: dims.width, height: dims.height } : {}),
        resolutionLabel,
        ...(mode ? { mode } : {}),
        ...(aspectRatio ? { aspectRatio } : {}),
        ...(parentAssetId ? { parentAssetId } : {}),
        ...(variationType ? { variationType } : {}),
        ...(studioConfig?.description ? { description: studioConfig.description } : {}),
      };

      await db.runTransaction(async tx => {
        const q = await tx.get(quota);
        if (q.get("pending") !== attempt) throw new Error("BUSY");
        tx.set(asset, assetRecord);
        tx.set(quota, { pending: null, pendingUntil: null, lastSuccess: assetRecord.createdAt }, { merge: true });
      });
      release = undefined;

      // Privacy-safe telemetry: never logs private prompt text.
      logStructuredEvent({
        severity: "INFO",
        event: "visual_studio_generated",
        requestId: getRequestId(req, res),
        app: "postart",
        durationMs: Date.now() - startedAt,
        details: {
          mode: mode || "post_art_default",
          aspectRatio: aspectRatio || "default",
          hasReferenceImages: refValidation.images.length > 0,
          width: dims?.width ?? null,
          height: dims?.height ?? null,
        },
      });

      res.json({
        id,
        postId,
        ...(dims ? { width: dims.width, height: dims.height } : {}),
        resolutionLabel,
        ...(mode ? { mode } : {}),
        ...(aspectRatio ? { aspectRatio } : {}),
        ...(parentAssetId ? { parentAssetId } : {}),
      });
    } catch (e) {
      if (release) await release().catch(() => {});
      fail(req, res, e);
    }
  });
  return router;
}
