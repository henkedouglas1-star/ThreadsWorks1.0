import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  createFirestoreSocialVideoStore,
  createInMemorySocialVideoStore,
  generateVideoStoryboard,
  type SocialVideoStore,
} from "./socialVideoService";
import type { SocialVideoProject, SocialVideoType, VideoFormatPreset } from "../src/types/socialVideo";

export function createSocialVideoRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: SocialVideoStore }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreSocialVideoStore(db) : createInMemorySocialVideoStore());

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
    const msg = err instanceof Error ? err.message : "VIDEO_FAILED";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to use Social Video Maker." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Video project not found." });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Video storyboard operation failed. Please retry." });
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

  router.post("/storyboard", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const body = req.body || {};
      const sourceIdea = typeof body.sourceIdea === "string" ? body.sourceIdea.trim() : "";
      if (!sourceIdea || sourceIdea.length > 4000) {
        throw new Error("INVALID: Enter a video idea, content request, post, or script (up to 4,000 characters).");
      }
      const targetDuration = [15, 30, 60].includes(Number(body.targetDurationSec))
        ? (Number(body.targetDurationSec) as 15 | 30 | 60)
        : 30;
      const project = await generateVideoStoryboard({
        sourceIdea,
        videoType: (body.videoType as SocialVideoType) || "educational",
        format: (body.format as VideoFormatPreset) || "vertical_9_16",
        targetDurationSec: targetDuration,
        audience: typeof body.audience === "string" ? body.audience : undefined,
        offer: typeof body.offer === "string" ? body.offer : undefined,
        tone: typeof body.tone === "string" ? body.tone : undefined,
        cta: typeof body.cta === "string" ? body.cta : undefined,
      });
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
      const updated: SocialVideoProject = {
        ...existing,
        ...(typeof body.title === "string" ? { title: body.title.slice(0, 140) } : {}),
        ...(typeof body.format === "string" ? { format: body.format as VideoFormatPreset } : {}),
        ...(typeof body.suggestedSocialCaption === "string" ? { suggestedSocialCaption: body.suggestedSocialCaption.slice(0, 1500) } : {}),
        ...(typeof body.accessibilityDescription === "string" ? { accessibilityDescription: body.accessibilityDescription.slice(0, 500) } : {}),
        ...(Array.isArray(body.scenes) ? { scenes: body.scenes.slice(0, 12) } : {}),
        ...(typeof body.status === "string" && ["draft", "rendered", "scheduled"].includes(body.status)
          ? { status: body.status as SocialVideoProject["status"] }
          : {}),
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
