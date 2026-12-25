import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  createFirestoreThumbnailStore,
  createInMemoryThumbnailStore,
  generateThumbnailConcepts,
  validateThumbnailAlignment,
  type ThumbnailStudioStore,
} from "./thumbnailStudioService";
import type {
  SubjectFidelityLevel,
  ThumbnailProject,
  ThumbnailTransformMode,
} from "../src/types/thumbnailStudio";

export function createThumbnailStudioRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: ThumbnailStudioStore }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreThumbnailStore(db) : createInMemoryThumbnailStore());

  const requireUser = async (req: Request): Promise<{ uid: string }> => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token || !auth) throw new Error("UNAUTHORIZED");
    try {
      const decoded = await auth.verifyIdToken(token);
      return { uid: decoded.uid };
    } catch {
      throw new Error("UNAUTHORIZED");
    }
  };

  const handleErr = (res: Response, err: unknown) => {
    const msg = err instanceof Error ? err.message : "THUMBNAIL_FAILED";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to use Thumbnail Studio." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Thumbnail project not found." });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Thumbnail Studio operation failed. Please retry." });
  };

  router.get("/", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const projects = await store.list(uid);
      res.json({ projects });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/concepts", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const body = req.body || {};
      const videoTitle = typeof body.videoTitle === "string" ? body.videoTitle.trim() : "";
      const videoTopic = typeof body.videoTopic === "string" ? body.videoTopic.trim() : "";
      if (!videoTitle && !videoTopic) {
        throw new Error("INVALID: Enter your YouTube video title or topic before generating high-CTR thumbnail concepts.");
      }

      const transformMode = (body.transformMode as ThumbnailTransformMode) || "thumbnailize";
      const fidelity = (body.fidelity as SubjectFidelityLevel) || "preserve_identity";
      const concepts = await generateThumbnailConcepts({
        videoTitle: videoTitle || videoTopic,
        videoTopic,
        videoDescription: typeof body.videoDescription === "string" ? body.videoDescription.slice(0, 2000) : "",
        targetAudience: typeof body.targetAudience === "string" ? body.targetAudience : "",
        mainPromise: typeof body.mainPromise === "string" ? body.mainPromise : "",
        desiredEmotion: typeof body.desiredEmotion === "string" ? body.desiredEmotion : "",
        transformMode,
        fidelity,
        exactText: typeof body.exactText === "string" ? body.exactText.slice(0, 60) : undefined,
      });

      const first = concepts[0];
      const warnings = validateThumbnailAlignment({
        videoTitle: videoTitle || videoTopic,
        headlineText: first.headlineText,
        fontSize: 92,
        videoDescription: typeof body.videoDescription === "string" ? body.videoDescription : "",
      });

      const now = new Date().toISOString();
      const project: ThumbnailProject = {
        id: `yt-${randomUUID().slice(0, 12)}`,
        videoTitle: videoTitle || videoTopic,
        videoTopic: videoTopic || videoTitle,
        videoDescription: typeof body.videoDescription === "string" ? body.videoDescription.slice(0, 2000) : "",
        targetAudience: typeof body.targetAudience === "string" ? body.targetAudience : "",
        mainPromise: typeof body.mainPromise === "string" ? body.mainPromise : "",
        desiredEmotion: typeof body.desiredEmotion === "string" ? body.desiredEmotion : "",
        transformMode,
        fidelity,
        concepts,
        selectedConceptId: first.id,
        editor: {
          transformMode,
          fidelity,
          stylePreset: first.stylePreset,
          headlineText: first.headlineText,
          badgeText: first.badgeText,
          textColor: "#FFFFFF",
          highlightColor: "#EF4444",
          outlineColor: "#000000",
          fontSize: 92,
          textPlacement: first.textPlacement,
          zoom: 1.12,
          contrast: 1.16,
          saturation: 1.18,
          brightness: 1.04,
          backgroundBlurPx: 0,
          showHighlightBox: false,
          showArrowEmphasis: false,
        },
        warnings,
        createdAt: now,
        updatedAt: now,
      };
      await store.save(uid, project);
      res.json({ project });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.patch("/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const existing = await store.get(uid, req.params.id);
      if (!existing) throw new Error("NOT_FOUND");
      const body = req.body || {};
      const nextEditor = body.editor || existing.editor;
      const nextTitle = typeof body.videoTitle === "string" ? body.videoTitle.trim() : existing.videoTitle;
      const warnings = validateThumbnailAlignment({
        videoTitle: nextTitle,
        headlineText: nextEditor.headlineText || "",
        fontSize: Number(nextEditor.fontSize) || 92,
        videoDescription: existing.videoDescription,
      });
      const updated: ThumbnailProject = {
        ...existing,
        videoTitle: nextTitle,
        ...(typeof body.selectedConceptId === "string" ? { selectedConceptId: body.selectedConceptId } : {}),
        editor: nextEditor,
        warnings,
        updatedAt: new Date().toISOString(),
      };
      await store.save(uid, updated);
      res.json({ project: updated });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.delete("/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      await store.delete(uid, req.params.id);
      res.json({ deleted: true, id: req.params.id });
    } catch (e) {
      handleErr(res, e);
    }
  });

  return router;
}
