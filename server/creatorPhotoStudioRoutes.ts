import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  createFirestoreCreatorPhotoStore,
  createInMemoryCreatorPhotoStore,
  generatePhotoConcepts,
  resolveAutoPhotoMode,
  type CreatorPhotoStore,
} from "./creatorPhotoStudioService";
import type { CreatorPhotoMode, CreatorPhotoProject } from "../src/types/creatorPhotoStudio";

export function createCreatorPhotoStudioRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: CreatorPhotoStore }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreCreatorPhotoStore(db) : createInMemoryCreatorPhotoStore());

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
    const msg = err instanceof Error ? err.message : "PHOTO_STUDIO_FAILED";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to use Creator Photo Studio." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Photo project not found." });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Creator Photo Studio operation failed. Please retry." });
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
      const mode = (body.mode as CreatorPhotoMode) || "auto";
      const meaningInput = typeof body.meaningInput === "string" ? body.meaningInput.trim().slice(0, 1500) : "";
      const autoDecision = resolveAutoPhotoMode({
        mode,
        meaningInput,
        audience: typeof body.audience === "string" ? body.audience : undefined,
        offer: typeof body.offer === "string" ? body.offer : undefined,
      });
      const concepts = await generatePhotoConcepts({
        mode,
        meaningInput,
        audience: typeof body.audience === "string" ? body.audience : undefined,
        offer: typeof body.offer === "string" ? body.offer : undefined,
        tone: typeof body.tone === "string" ? body.tone : undefined,
        goal: typeof body.goal === "string" ? body.goal : undefined,
        brandName: typeof body.brandName === "string" ? body.brandName : undefined,
      });
      const now = new Date().toISOString();
      const first = concepts[0];
      const project: CreatorPhotoProject = {
        id: `photo-${randomUUID().slice(0, 12)}`,
        title: meaningInput ? meaningInput.slice(0, 64) : "Branded Creator Photo",
        mode,
        meaningInput,
        audience: typeof body.audience === "string" ? body.audience : "",
        offer: typeof body.offer === "string" ? body.offer : "",
        tone: typeof body.tone === "string" ? body.tone : "",
        hasPhoto: Boolean(body.hasPhoto),
        selectedConceptId: first?.id,
        concepts,
        design: {
          preset: "clean_creator",
          format: "threads_post",
          headline: first?.mainStatement || "",
          subheadline: first?.supportingLine || "",
          badgeText: mode === "auto" ? autoDecision.mode.replace(/_/g, " ") : mode.replace(/_/g, " "),
          ctaText: "",
          brandName: typeof body.brandName === "string" ? body.brandName : "",
          textColor: "#FFFFFF",
          scrimColor: "#0F172A",
          scrimOpacity: 0.72,
          fontSize: 52,
          alignment: "center",
          position: "bottom",
          frameBorder: false,
          zoom: 1,
          rotationDeg: 0,
          safeMarginPct: 8,
        },
        threadsPost: first?.threadsPost || "",
        instagramCaption: first?.instagramCaption || "",
        storyText: first?.storyText || "",
        conversationQuestion: first?.conversationQuestion || "",
        altText: first?.altText || "",
        versions: [],
        status: "draft",
        createdAt: now,
        updatedAt: now,
      };
      await store.save(uid, project);
      res.json({
        project,
        autoRecommendation: autoDecision,
        needsOptionalMeaningPrompt: !meaningInput,
      });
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
      const updated: CreatorPhotoProject = {
        ...existing,
        ...(typeof body.title === "string" ? { title: body.title.slice(0, 140) } : {}),
        ...(typeof body.selectedConceptId === "string" ? { selectedConceptId: body.selectedConceptId } : {}),
        ...(body.design ? { design: body.design } : {}),
        ...(typeof body.threadsPost === "string" ? { threadsPost: body.threadsPost.slice(0, 3000) } : {}),
        ...(typeof body.instagramCaption === "string" ? { instagramCaption: body.instagramCaption.slice(0, 3000) } : {}),
        ...(typeof body.storyText === "string" ? { storyText: body.storyText.slice(0, 800) } : {}),
        ...(typeof body.conversationQuestion === "string" ? { conversationQuestion: body.conversationQuestion.slice(0, 500) } : {}),
        ...(typeof body.altText === "string" ? { altText: body.altText.slice(0, 300) } : {}),
        ...(Array.isArray(body.versions) ? { versions: body.versions.slice(0, 20) } : {}),
        ...(typeof body.status === "string" && ["draft", "saved", "archived"].includes(body.status)
          ? { status: body.status as CreatorPhotoProject["status"] }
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
