import express from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  applyBusinessDiscoveryReview,
  cancelBusinessDiscoveryJob,
  checkDiscoveryAllowance,
  clearDiscoveryDerivedIntelligence,
  DiscoveryAccessError,
  DiscoveryRateLimitError,
  DiscoveryValidationError,
  getDiscoveryJob,
  loadBusinessDiscoveryState,
  recordDiscoveryAnalyticsEvent,
  skipDiscoveryOnboarding,
  startBusinessDiscoveryJob
} from "./businessDiscoveryService";
import { loadBusinessProfile } from "./businessProfileService";
import { getUserThreadsConnectionSummary } from "./socialIntelligenceService";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";
import type {
  DiscoveryAnalyticsEventName,
  SocialPlatform
} from "../src/types/businessDiscovery";

interface AuthedCaller {
  uid: string;
  email?: string;
}

async function verifyCaller(auth: Auth, req: express.Request): Promise<AuthedCaller | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const decoded = await auth.verifyIdToken(header.slice(7));
    return {
      uid: decoded.uid,
      email: decoded.email
    };
  } catch {
    return null;
  }
}

const VALID_ANALYTICS_EVENTS = new Set<DiscoveryAnalyticsEventName>([
  "website_onboarding_displayed",
  "website_onboarding_skipped",
  "website_submitted",
  "social_profile_submitted",
  "analysis_started",
  "analysis_completed",
  "analysis_partially_completed",
  "analysis_failed",
  "intelligence_reviewed",
  "intelligence_approved",
  "first_content_generated_after_analysis"
]);

const VALID_PLATFORMS = new Set<SocialPlatform>([
  "threads",
  "instagram",
  "facebook",
  "linkedin",
  "x",
  "youtube",
  "tiktok"
]);

export function createBusinessDiscoveryRouter(db: Firestore, auth: Auth) {
  const router = express.Router();

  // Require valid Firebase ID token on EVERY business discovery endpoint
  router.use(async (req, res, next) => {
    const caller = await verifyCaller(auth, req);
    if (!caller) {
      return res.status(401).json({ error: "Authentication required to access AI Business Discovery." });
    }
    (req as any).caller = caller;
    return next();
  });

  // GET /api/business-discovery/state
  router.get("/state", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const businessId =
      typeof req.query.businessId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(req.query.businessId)
        ? req.query.businessId
        : DEFAULT_BUSINESS_ID;

    res.set("Cache-Control", "no-store");
    try {
      const [state, profileRes, threadsConnection] = await Promise.all([
        loadBusinessDiscoveryState(db, caller.uid, businessId),
        loadBusinessProfile(db, caller.uid, businessId),
        getUserThreadsConnectionSummary(db, caller.uid)
      ]);

      const allowance = await checkDiscoveryAllowance(db, caller.uid, state);
      const activeJob = state.activeJobId
        ? await getDiscoveryJob(db, caller.uid, state.activeJobId).catch(() => null)
        : null;
      const latestJob =
        activeJob ||
        (state.lastJobId ? await getDiscoveryJob(db, caller.uid, state.lastJobId).catch(() => null) : null);

      const hasExistingProfileData = profileRes.source !== "empty";
      const shouldPromptOnboarding =
        state.onboardingStatus === "not_started" && !hasExistingProfileData && !state.activeJobId;

      return res.json({
        state,
        activeJob,
        latestJob,
        threadsConnection,
        allowance,
        hasExistingProfileData,
        shouldPromptOnboarding
      });
    } catch (err: any) {
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      console.error("[BUSINESS_DISCOVERY] Failed to load state:", err);
      return res.status(500).json({ error: "Could not load Business Discovery state." });
    }
  });

  // POST /api/business-discovery/jobs — Starts an async Website + Social Business Discovery job
  router.post("/jobs", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const businessId =
      typeof body.businessId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(body.businessId)
        ? body.businessId
        : DEFAULT_BUSINESS_ID;

    const rawPlatform = typeof body.socialPlatform === "string" ? body.socialPlatform.trim().toLowerCase() : "";
    const socialPlatform: SocialPlatform | "" = VALID_PLATFORMS.has(rawPlatform as SocialPlatform)
      ? (rawPlatform as SocialPlatform)
      : "";

    const manualSocialPosts = Array.isArray(body.manualSocialPosts)
      ? body.manualSocialPosts.filter((p: unknown): p is string => typeof p === "string").slice(0, 12)
      : undefined;

    res.set("Cache-Control", "no-store");
    try {
      const result = await startBusinessDiscoveryJob(db, {
        userId: caller.uid,
        businessId,
        websiteUrl: typeof body.websiteUrl === "string" ? body.websiteUrl : undefined,
        socialProfileUrl: typeof body.socialProfileUrl === "string" ? body.socialProfileUrl : undefined,
        socialPlatform,
        useConnectedThreads: Boolean(body.useConnectedThreads),
        manualSocialBio: typeof body.manualSocialBio === "string" ? body.manualSocialBio : undefined,
        manualSocialPosts,
        forceRescan: Boolean(body.forceRescan),
        // Keep Cloud Run request CPU allocated until the discovery pipeline settles.
        runSynchronously: true
      });

      return res.status(202).json({
        job: result.job,
        deduplicated: result.deduplicated,
        state: result.state
      });
    } catch (err: any) {
      if (err instanceof DiscoveryValidationError) {
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof DiscoveryRateLimitError) {
        return res.status(429).json({ error: err.message });
      }
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      console.error("[BUSINESS_DISCOVERY] Failed to start job:", err);
      return res.status(500).json({ error: "Could not start AI Business Discovery." });
    }
  });

  // GET /api/business-discovery/jobs/:jobId — Poll job status & progress
  router.get("/jobs/:jobId", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    res.set("Cache-Control", "no-store");
    try {
      const job = await getDiscoveryJob(db, caller.uid, req.params.jobId);
      if (!job) {
        return res.status(404).json({ error: "Discovery job not found." });
      }
      const isTerminal = ["ready_for_review", "completed", "partially_completed", "failed", "cancelled"].includes(
        job.status
      );
      const state = isTerminal ? await loadBusinessDiscoveryState(db, caller.uid, job.businessId) : null;
      return res.json({ job, state });
    } catch (err: any) {
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      console.error("[BUSINESS_DISCOVERY] Failed to get job:", err);
      return res.status(500).json({ error: "Could not retrieve discovery job." });
    }
  });

  // POST /api/business-discovery/jobs/:jobId/cancel
  router.post("/jobs/:jobId/cancel", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    res.set("Cache-Control", "no-store");
    try {
      const job = await cancelBusinessDiscoveryJob(db, caller.uid, req.params.jobId);
      if (!job) {
        return res.status(404).json({ error: "Discovery job not found." });
      }
      return res.json({ job });
    } catch (err: any) {
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      return res.status(500).json({ error: "Could not cancel discovery job." });
    }
  });

  // POST /api/business-discovery/onboarding/skip
  router.post("/onboarding/skip", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const businessId =
      typeof req.body?.businessId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(req.body.businessId)
        ? req.body.businessId
        : DEFAULT_BUSINESS_ID;
    res.set("Cache-Control", "no-store");
    try {
      const state = await skipDiscoveryOnboarding(db, caller.uid, businessId);
      return res.json({ state });
    } catch (err: any) {
      return res.status(500).json({ error: "Could not update onboarding state." });
    }
  });

  // POST /api/business-discovery/review — Approve, edit, or reject discovered intelligence
  router.post("/review", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const businessId =
      typeof body.businessId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(body.businessId)
        ? body.businessId
        : DEFAULT_BUSINESS_ID;

    res.set("Cache-Control", "no-store");
    try {
      const result = await applyBusinessDiscoveryReview(db, {
        userId: caller.uid,
        businessId,
        fieldUpdates: body.fieldUpdates && typeof body.fieldUpdates === "object" ? body.fieldUpdates : undefined,
        pendingDecisions:
          body.pendingDecisions && typeof body.pendingDecisions === "object" ? body.pendingDecisions : undefined,
        editedFieldPaths: Array.isArray(body.editedFieldPaths) ? body.editedFieldPaths : undefined,
        approvedProducts: Array.isArray(body.approvedProducts) ? body.approvedProducts : undefined,
        approveVoiceAndContent: Boolean(body.approveVoiceAndContent)
      });

      return res.json(result);
    } catch (err: any) {
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      console.error("[BUSINESS_DISCOVERY] Review save failed:", err);
      return res.status(400).json({ error: err?.message || "Could not save reviewed intelligence." });
    }
  });

  // POST /api/business-discovery/clear-derived — Clear discovery-derived fields while keeping manual entries
  router.post("/clear-derived", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const businessId =
      typeof req.body?.businessId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(req.body.businessId)
        ? req.body.businessId
        : DEFAULT_BUSINESS_ID;

    res.set("Cache-Control", "no-store");
    try {
      const result = await clearDiscoveryDerivedIntelligence(db, caller.uid, businessId);
      return res.json(result);
    } catch (err: any) {
      if (err instanceof DiscoveryAccessError) {
        return res.status(403).json({ error: err.message });
      }
      return res.status(500).json({ error: "Could not clear discovery-derived intelligence." });
    }
  });

  // POST /api/business-discovery/events — Record lightweight discovery funnel analytics
  router.post("/events", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    const eventName = req.body?.eventName as DiscoveryAnalyticsEventName;
    if (!VALID_ANALYTICS_EVENTS.has(eventName)) {
      return res.status(400).json({ error: "Invalid discovery analytics event." });
    }
    const rawMeta = req.body?.metadata && typeof req.body.metadata === "object" ? req.body.metadata : {};
    const safeMeta: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(rawMeta as Record<string, unknown>).slice(0, 10)) {
      const key = k.slice(0, 48);
      if (typeof v === "string") {
        safeMeta[key] = v.slice(0, 160);
      } else if (typeof v === "number") {
        safeMeta[key] = v;
      } else if (typeof v === "boolean") {
        safeMeta[key] = v;
      } else if (v === null) {
        safeMeta[key] = null;
      }
    }
    await recordDiscoveryAnalyticsEvent(db, caller.uid, eventName, safeMeta);
    return res.json({ ok: true });
  });

  return router;
}
