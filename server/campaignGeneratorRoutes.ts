import { workspace } from "./creatorWorkspace";
import { WritingError } from "./mcp/generationSession";
import { FirestoreMcpRateLimiter } from "./mcp/mcpRateLimitAndAudit";
import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  auditCampaignQuality,
  createFirestoreCampaignStore,
  createInMemoryCampaignStore,
  generateCampaignBrief,
  generateSingleCampaignAsset,
  type CampaignStore,
} from "./campaignGeneratorService";
import type {
  CampaignAssetType,
  CampaignBrief,
  CampaignRecord,
  CampaignSourceInput,
} from "../src/types/campaignGenerator";

export function createCampaignGeneratorRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: { store?: CampaignStore }
) {
  const router = Router();
  const store = options?.store || (db ? createFirestoreCampaignStore(db) : createInMemoryCampaignStore());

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
    const msg = err instanceof Error ? err.message : "CAMPAIGN_FAILED";
    if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Sign in to use Campaign Generator." });
    if (msg === "NOT_FOUND") return res.status(404).json({ error: "Campaign not found." });
    if (msg.startsWith("INVALID:")) return res.status(400).json({ error: msg.slice(8).trim() });
    return res.status(500).json({ error: "Campaign operation failed. Please retry." });
  };

  router.post("/workspace", async (req, res) => {
    try {
      const caller = await requireUser(req);
      if (!db) return res.status(503).json({ error:"Storage unavailable." });
      const limit = await new FirestoreMcpRateLimiter(db, 40, 60000, "campaign").check(caller.uid);
      if (!limit.allowed) return res.status(429).json({error:"Too many requests. Retry in a minute."});
      const result = await workspace(db,{ ...caller, preview:process.env.THREADSWORKS_DISABLE_BACKGROUND_WORKERS === "1" },req.body);
      res.set("Cache-Control","no-store").json(result);
    } catch (e) {
      if (e instanceof WritingError) return res.status(400).json({error:e.message});
      handleErr(res,e);
    }
  });

  router.get("/", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const campaigns = await store.list(uid);
      res.json({ campaigns });
    } catch (e) {
      handleErr(res, e);
    }
  });

  // Stage 1 -> Stage 2: Create campaign and generate editable Strategy Brief
  router.post("/brief", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const source = req.body?.source as CampaignSourceInput | undefined;
      if (!source || typeof source.mainIdea !== "string" || !source.mainIdea.trim()) {
        throw new Error("INVALID: Enter a main campaign idea or source before creating a brief.");
      }
      const brief = await generateCampaignBrief(source);
      const now = new Date().toISOString();
      const campaign: CampaignRecord = {
        id: typeof req.body?.campaignId === "string" && req.body.campaignId.trim()
          ? req.body.campaignId.trim()
          : `camp-${randomUUID().slice(0, 12)}`,
        status: "draft",
        source: {
          ...source,
          campaignName: source.campaignName?.trim() || `Campaign: ${source.mainIdea.trim().slice(0, 48)}`,
          durationDays: Number(source.durationDays) || 7,
        },
        brief,
        assets: [],
        createdAt: now,
        updatedAt: now,
      };
      await store.save(uid, campaign);
      res.json({ campaign, warnings: auditCampaignQuality(campaign) });
    } catch (e) {
      handleErr(res, e);
    }
  });

  // Stage 3: Staged per-asset generation with partial-failure isolation
  router.post("/:id/generate-assets", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const campaign = await store.get(uid, req.params.id);
      if (!campaign) throw new Error("NOT_FOUND");
      if (!campaign.brief) throw new Error("INVALID: Generate the Campaign Brief first.");

      const assetTypes = Array.isArray(req.body?.assetTypes)
        ? (req.body.assetTypes as CampaignAssetType[]).slice(0, 12)
        : [];
      if (assetTypes.length === 0) {
        throw new Error("INVALID: Select at least one asset type to generate.");
      }
      const toneOverride = typeof req.body?.toneOverride === "string" ? req.body.toneOverride : undefined;
      const replaceAssetId = typeof req.body?.replaceAssetId === "string" ? req.body.replaceAssetId : undefined;

      const results = await Promise.allSettled(
        assetTypes.map(type =>
          generateSingleCampaignAsset(campaign.id, campaign.source, campaign.brief as CampaignBrief, type, toneOverride)
        )
      );

      const newlyGenerated = results.map((r, idx) => {
        if (r.status === "fulfilled") return r.value;
        const now = new Date().toISOString();
        return {
          id: `asset-failed-${randomUUID().slice(0, 8)}`,
          campaignId: campaign.id,
          assetType: assetTypes[idx],
          platform: "threads" as const,
          title: `Failed: ${assetTypes[idx]}`,
          body: "",
          tone: toneOverride || campaign.source.tone,
          status: "failed" as const,
          approvalStatus: "draft" as const,
          errorMessage: r.reason instanceof Error ? r.reason.message : "Generation failed. Retry this asset.",
          createdAt: now,
          updatedAt: now,
        };
      });

      const nextAssets = replaceAssetId
        ? campaign.assets.map(a => (a.id === replaceAssetId ? newlyGenerated[0] : a))
        : [...campaign.assets, ...newlyGenerated];

      const updated: CampaignRecord = {
        ...campaign,
        assets: nextAssets,
        updatedAt: new Date().toISOString(),
      };
      await store.save(uid, updated);
      res.json({ campaign: updated, warnings: auditCampaignQuality(updated) });
    } catch (e) {
      handleErr(res, e);
    }
  });

  // Update brief, assets, approval, scheduling, or campaign status
  router.patch("/:id", async (req, res) => {
    try {
      const { uid } = await requireUser(req);
      const campaign = await store.get(uid, req.params.id);
      if (!campaign) throw new Error("NOT_FOUND");
      const body = req.body || {};
      const updated: CampaignRecord = {
        ...campaign,
        ...(body.source ? { source: body.source } : {}),
        ...(body.brief ? { brief: body.brief } : {}),
        ...(Array.isArray(body.assets) ? { assets: body.assets } : {}),
        ...(typeof body.status === "string" && ["draft", "active", "completed", "archived"].includes(body.status)
          ? { status: body.status as CampaignRecord["status"] }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      await store.save(uid, updated);
      res.json({ campaign: updated, warnings: auditCampaignQuality(updated) });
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
