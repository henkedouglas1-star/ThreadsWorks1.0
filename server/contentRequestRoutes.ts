import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  buildSingleDayRequest,
  createFirestoreContentRequestStore,
  createInMemoryContentRequestStore,
  generateStructuredContentRequest,
  generateThirtyDayCampaign,
  refineContentRequest,
  type ContentRequestStore,
} from "./contentRequestService";
import type {
  ContentRequestDestination,
  ContentRequestGoal,
  ContentRequestRecord,
  ContentRequestRefinement,
  ThirtyDayCampaignPlan,
} from "../src/types/contentRequest";

export function createContentRequestRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: ContentRequestStore }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreContentRequestStore(db) : createInMemoryContentRequestStore());

  const requireUser = async (req: Request): Promise<{ uid: string; email?: string }> => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token || !auth) throw new Error("UNAUTHORIZED");
    try {
      const decoded = await auth.verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    } catch {
      throw new Error("UNAUTHORIZED");
    }
  };

  const handleErr = (res: Response, err: unknown) => {
    const msg = err instanceof Error ? err.message : "REQUEST_FAILED";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to use Content Request Generator." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Item not found." });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Content Request operation failed. Please try again." });
  };

  const collectExistingTexts = async (uid: string) => {
    const [reqs, camps] = await Promise.all([store.listRequests(uid), store.listCampaigns(uid)]);
    const items: Array<{ label: string; text: string }> = [];
    for (const r of reqs) {
      if (r.status !== "archived") items.push({ label: r.requestTitle, text: `${r.coreTopic} ${r.finalRequest}` });
    }
    for (const c of camps) {
      if (c.status !== "archived") {
        items.push({ label: c.campaignTitle, text: `${c.seedWord} ${c.centralCampaignIdea}` });
      }
    }
    return items;
  };

  router.get("/", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const [requests, campaigns] = await Promise.all([store.listRequests(uid), store.listCampaigns(uid)]);
      res.json({ requests, campaigns });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/generate", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const body = req.body || {};
      const roughIdea = typeof body.roughIdea === "string" ? body.roughIdea.trim() : "";
      if (!roughIdea || roughIdea.length > 3000) {
        throw new Error("INVALID: Enter a rough idea, topic, offer, or problem (up to 3,000 characters).");
      }
      const existing = await collectExistingTexts(uid);
      const record = await generateStructuredContentRequest(
        {
          roughIdea,
          audience: typeof body.audience === "string" ? body.audience : undefined,
          offer: typeof body.offer === "string" ? body.offer : undefined,
          desiredTransformation: typeof body.desiredTransformation === "string" ? body.desiredTransformation : undefined,
          mainProblem: typeof body.mainProblem === "string" ? body.mainProblem : undefined,
          contentGoal: (body.contentGoal as ContentRequestGoal) || "start_conversations",
          destination: (body.destination as ContentRequestDestination) || "auto",
          sourceMaterial: typeof body.sourceMaterial === "string" ? body.sourceMaterial.slice(0, 4000) : undefined,
          tone: typeof body.tone === "string" ? body.tone : undefined,
          contentStyle: typeof body.contentStyle === "string" ? body.contentStyle : undefined,
          cta: typeof body.cta === "string" ? body.cta : undefined,
          thingsToInclude: typeof body.thingsToInclude === "string" ? body.thingsToInclude : undefined,
          thingsToAvoid: typeof body.thingsToAvoid === "string" ? body.thingsToAvoid : undefined,
        },
        existing
      );
      await store.saveRequest(uid, record);
      res.json({ request: record });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/refine", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const { request: existingRecord, refinement } = req.body || {};
      if (!existingRecord?.id || !existingRecord?.finalRequest) {
        throw new Error("INVALID: Provide an existing content request to refine.");
      }
      const updated = await refineContentRequest(
        existingRecord as ContentRequestRecord,
        (refinement as ContentRequestRefinement) || "more_specific"
      );
      await store.saveRequest(uid, updated);
      res.json({ request: updated });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.patch("/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const all = await store.listRequests(uid);
      const found = all.find(r => r.id === req.params.id);
      if (!found) throw new Error("NOT_FOUND");
      const body = req.body || {};
      const updated: ContentRequestRecord = {
        ...found,
        ...(typeof body.requestTitle === "string" ? { requestTitle: body.requestTitle.slice(0, 160) } : {}),
        ...(typeof body.finalRequest === "string" ? { finalRequest: body.finalRequest.slice(0, 4000) } : {}),
        ...(typeof body.favorite === "boolean" ? { favorite: body.favorite } : {}),
        ...(typeof body.status === "string" && ["draft", "saved", "used", "archived"].includes(body.status)
          ? { status: body.status as ContentRequestRecord["status"] }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      await store.saveRequest(uid, updated);
      res.json({ request: updated });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.delete("/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      await store.deleteRequest(uid, req.params.id);
      res.json({ deleted: true, id: req.params.id });
    } catch (e) {
      handleErr(res, e);
    }
  });

  // Hero Workflow: One Word -> 30 Days
  router.post("/campaigns/thirty-day", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const body = req.body || {};
      const seedWord = typeof body.seedWord === "string" ? body.seedWord.trim() : "";
      if (!seedWord || seedWord.length > 120) {
        throw new Error("INVALID: Enter one word or a short phrase (up to 120 characters) as your campaign seed.");
      }
      const existing = await collectExistingTexts(uid);
      const campaign = await generateThirtyDayCampaign(
        {
          seedWord,
          audience: typeof body.audience === "string" ? body.audience : undefined,
          offer: typeof body.offer === "string" ? body.offer : undefined,
          expertise: typeof body.expertise === "string" ? body.expertise : undefined,
          desiredTransformation: typeof body.desiredTransformation === "string" ? body.desiredTransformation : undefined,
          objective: (body.objective as ContentRequestGoal) || "start_conversations",
          tone: typeof body.tone === "string" ? body.tone : undefined,
          cta: typeof body.cta === "string" ? body.cta : undefined,
        },
        existing
      );
      await store.saveCampaign(uid, campaign);
      res.json({ campaign });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.post("/campaigns/:id/regenerate-day", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const campaign = await store.getCampaign(uid, req.params.id);
      if (!campaign) throw new Error("NOT_FOUND");
      const dayNumber = Number(req.body?.dayNumber);
      if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > campaign.days.length) {
        throw new Error("INVALID: Provide a valid dayNumber.");
      }
      const customAngle = typeof req.body?.customAngle === "string" ? req.body.customAngle : undefined;
      const freshDay = buildSingleDayRequest(
        dayNumber,
        campaign.seedWord,
        campaign.targetAudience,
        campaign.recommendedCtaDirection,
        typeof req.body?.tone === "string" ? req.body.tone : campaign.tone,
        campaign.recommendedCtaDirection,
        customAngle || `Fresh angle on ${campaign.seedWord} for Day ${dayNumber}: practical breakdown and conversation prompt`
      );
      const nextDays = campaign.days.map(d => (d.dayNumber === dayNumber ? freshDay : d));
      const updated: ThirtyDayCampaignPlan = { ...campaign, days: nextDays, updatedAt: new Date().toISOString() };
      await store.saveCampaign(uid, updated);
      res.json({ campaign: updated, day: freshDay });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.patch("/campaigns/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const campaign = await store.getCampaign(uid, req.params.id);
      if (!campaign) throw new Error("NOT_FOUND");
      const body = req.body || {};
      const updated: ThirtyDayCampaignPlan = {
        ...campaign,
        ...(typeof body.campaignTitle === "string" ? { campaignTitle: body.campaignTitle.slice(0, 160) } : {}),
        ...(typeof body.tone === "string" ? { tone: body.tone.slice(0, 120) } : {}),
        ...(typeof body.objective === "string" ? { objective: body.objective as ContentRequestGoal } : {}),
        ...(typeof body.status === "string" && ["draft", "active", "paused", "completed", "archived"].includes(body.status)
          ? { status: body.status as ThirtyDayCampaignPlan["status"] }
          : {}),
        ...(Array.isArray(body.days) ? { days: body.days } : {}),
        updatedAt: new Date().toISOString(),
      };
      await store.saveCampaign(uid, updated);
      res.json({ campaign: updated });
    } catch (e) {
      handleErr(res, e);
    }
  });

  router.delete("/campaigns/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      await store.deleteCampaign(uid, req.params.id);
      res.json({ deleted: true, id: req.params.id });
    } catch (e) {
      handleErr(res, e);
    }
  });

  return router;
}
