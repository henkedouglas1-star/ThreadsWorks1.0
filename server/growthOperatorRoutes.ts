/**
 * Express Router for ThreadsWorks Growth Operator (/api/growth-operator)
 *
 * Security & Reliability:
 * - Every route requires a verified Firebase ID token (uid derived strictly from token).
 * - Strict tenant isolation via GrowthOperatorStore + assertTenantOwnership.
 * - OAuth access tokens are read strictly server-side from threads_connections and NEVER returned.
 * - Explicit user approval is required before publishing any reply; publish verifies live threads_manage_replies scope.
 */

import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import {
  GrowthOperatorAccessError,
  GrowthOperatorValidationError,
  ThreadsConnectedSignalsProvider,
  buildGrowthResultsSummary,
  buildOpportunityDedupeKey,
  buildTodayGrowthMission,
  createFirestoreGrowthOperatorStore,
  createInMemoryGrowthOperatorStore,
  generateFollowUpNextReply,
  generateGrowthReplyDraft,
  normalizeGrowthProfileInput,
  scoreOpportunity,
  validateFollowUpStage,
  validateOpportunityStatus,
  type GrowthOperatorStore,
  type OpportunityDiscoveryProvider
} from "./growthOperatorService";
import type {
  GrowthFollowUp,
  GrowthOpportunity,
  GrowthOutcomeRecord
} from "../src/types/growthOperator";

export interface GrowthOperatorRouterOptions {
  store?: GrowthOperatorStore;
  provider?: OpportunityDiscoveryProvider;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string } | null>;
  generateReplyDraft?: typeof generateGrowthReplyDraft;
  generateFollowUpReply?: typeof generateFollowUpNextReply;
  getThreadsConnection?: (uid: string) => Promise<{
    connected: boolean;
    accessToken?: string;
    threadsUserId?: string;
    username?: string;
    scopes?: string[];
  }>;
  publishReplyToThreads?: (input: {
    accessToken: string;
    threadsUserId: string;
    replyToId: string;
    text: string;
  }) => Promise<{ publishedId: string }>;
}

async function defaultGetThreadsConnection(db: Firestore | null, uid: string) {
  if (!db) return { connected: false };
  try {
    const snap = await db.collection("threads_connections").doc(uid).get();
    if (!snap.exists) return { connected: false };
    const data = snap.data() || {};
    const accessToken = String(data.accessToken || "").trim();
    const threadsUserId = String(data.threadsUserId || data.id || "").trim();
    const username = String(data.username || "").trim();
    const scopes = Array.isArray(data.scopes)
      ? data.scopes.map((s: any) => String(s))
      : Array.isArray(data.tokenMetadata?.scopes)
        ? data.tokenMetadata.scopes.map((s: any) => String(s))
        : [];
    const connected = Boolean(data.connected !== false && accessToken && threadsUserId);
    return { connected, accessToken, threadsUserId, username, scopes };
  } catch {
    return { connected: false };
  }
}

async function defaultPublishReplyToThreads(input: {
  accessToken: string;
  threadsUserId: string;
  replyToId: string;
  text: string;
}): Promise<{ publishedId: string }> {
  const createUrl = `https://graph.threads.net/v1.0/${encodeURIComponent(input.threadsUserId)}/threads`;
  const createRes = await fetch(createUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      media_type: "TEXT",
      text: input.text,
      reply_to_id: input.replyToId,
      access_token: input.accessToken
    })
  });
  const createJson: any = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !createJson?.id) {
    throw new Error(createJson?.error?.message || "Threads API rejected the reply container.");
  }

  const publishUrl = `https://graph.threads.net/v1.0/${encodeURIComponent(input.threadsUserId)}/threads_publish`;
  const publishRes = await fetch(publishUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      creation_id: String(createJson.id),
      access_token: input.accessToken
    })
  });
  const publishJson: any = await publishRes.json().catch(() => ({}));
  if (!publishRes.ok || !publishJson?.id) {
    throw new Error(publishJson?.error?.message || "Threads API could not publish the reply.");
  }
  return { publishedId: String(publishJson.id) };
}

export function createGrowthOperatorRouter(
  db: Firestore | null,
  auth: Auth | null,
  options?: GrowthOperatorRouterOptions
) {
  const router = express.Router();
  const store: GrowthOperatorStore =
    options?.store || (db ? createFirestoreGrowthOperatorStore(db) : createInMemoryGrowthOperatorStore());
  const provider: OpportunityDiscoveryProvider =
    options?.provider || new ThreadsConnectedSignalsProvider();
  const replyDraftFn = options?.generateReplyDraft || generateGrowthReplyDraft;
  const followUpReplyFn = options?.generateFollowUpReply || generateFollowUpNextReply;
  const getThreadsConn =
    options?.getThreadsConnection || ((uid: string) => defaultGetThreadsConnection(db, uid));
  const publishReplyFn = options?.publishReplyToThreads || defaultPublishReplyToThreads;

  async function requireVerifiedUid(req: Request, res: Response): Promise<string | null> {
    const header = String(req.headers.authorization || "");
    if (!header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication required." });
      return null;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: "Missing bearer token." });
      return null;
    }
    try {
      if (options?.verifyToken) {
        const verified = await options.verifyToken(token);
        if (!verified?.uid) {
          res.status(401).json({ error: "Invalid authentication token." });
          return null;
        }
        return verified.uid;
      }
      if (!auth) {
        res.status(503).json({ error: "Authentication service unavailable." });
        return null;
      }
      const decoded = await auth.verifyIdToken(token);
      return decoded.uid;
    } catch {
      res.status(401).json({ error: "Invalid or expired authentication token." });
      return null;
    }
  }

  function handleRouteError(res: Response, err: any, fallback: string) {
    if (err instanceof GrowthOperatorAccessError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof GrowthOperatorValidationError) {
      return res.status(400).json({ error: err.message });
    }
    console.error("[GrowthOperator Route Error]:", err?.message || err);
    return res.status(500).json({ error: err?.message || fallback });
  }

  async function loadAnalyticsAccount(uid: string) {
    if (!db) return null;
    try {
      const snap = await db.collection("analytics_account").doc(uid).get();
      if (!snap.exists) return null;
      const d = snap.data() || {};
      return {
        followersCount: typeof d.followersCount === "number" ? d.followersCount : null,
        views: typeof d.views === "number" ? d.views : null,
        replies: typeof d.replies === "number" ? d.replies : null,
        profileViews: typeof d.profileViews === "number" ? d.profileViews : null,
        clicks: typeof d.clicks === "number" ? d.clicks : null
      };
    } catch {
      return null;
    }
  }

  // GET /api/growth-operator/bootstrap
  router.get("/bootstrap", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const [profile, opportunities, followUps, outcomes, threadsConn, analyticsAccount] = await Promise.all([
        store.getProfile(uid),
        store.listOpportunities(uid),
        store.listFollowUps(uid),
        store.listOutcomes(uid),
        getThreadsConn(uid),
        loadAnalyticsAccount(uid)
      ]);

      const hasRepliesPermission = Boolean(threadsConn.scopes?.includes("threads_manage_replies"));
      const availableSources = ["Manual Threads URL capture"];
      if (threadsConn.connected) availableSources.push("Connected Threads account signals");
      if (hasRepliesPermission) availableSources.push("Official Threads replies");

      const discoveryCapabilities = {
        threadsConnected: Boolean(threadsConn.connected),
        threadsUsername: threadsConn.username || undefined,
        hasRepliesPermission,
        publicDiscoverySupported: false,
        availableSources,
        limitationsNotice: !threadsConn.connected
          ? "Connect your Threads account to sync your posts and replies automatically. Because Meta's public Threads API does not yet expose global keyword search, use Manual Threads URL capture anytime to add external conversations."
          : !hasRepliesPermission
            ? "Connected with core publishing & insights scopes. Use Manual Threads URL capture to add external conversations, or sync your high-reply posts now."
            : "Connected to your official Threads replies & synced posts. Use Manual Threads URL capture to add external conversations from monitored accounts or topics."
      };

      const mission = buildTodayGrowthMission({ profile, opportunities, followUps });
      const results = buildGrowthResultsSummary({ opportunities, outcomes, analyticsAccount });

      return res.json({
        profile,
        mission,
        opportunities,
        followUps,
        outcomes,
        results,
        discoveryCapabilities
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not load Growth Operator workspace.");
    }
  });

  // PUT /api/growth-operator/profile
  router.put("/profile", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const profile = normalizeGrowthProfileInput(uid, req.body || {});
      const saved = await store.saveProfile(profile);
      return res.json({ profile: saved });
    } catch (err) {
      return handleRouteError(res, err, "Could not save Growth Profile.");
    }
  });

  // Read-only fallback for the canonical connection. Publication still requires the existing live permission check.
  async function discoveryConnection(uid:string) {
    const previous = await getThreadsConn(uid);
    if (!db || options?.getThreadsConnection) return previous;
    const record = (await db.collection("connections").doc(uid).get()).data();
    if (!record) return previous;
    if(record.userId!==uid || record.connectionStatus!=="connected" || !record.threadsUserId) return {connected:false};
    const token = (await db.collection("connections_secure").doc(uid).get()).data();
    if(token?.userId!==uid || token.threadsUserId!==record.threadsUserId || !token.threadsAccessToken || !record.connectionKey || record.connectionKey!==token.connectionKey) return {connected:false};
    const granted=record.tokenMetadata?.grantedScopes;
    return {connected:true,threadsUserId:record.threadsUserId,username:record.threadsUsername,accessToken:token.threadsAccessToken,
      scopes:Array.isArray(granted)?granted:[]};
  }
  // POST /api/growth-operator/opportunities/sync
  router.post("/opportunities/sync", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const [profile, existingOpps, followUps, threadsConn] = await Promise.all([
        store.getProfile(uid),
        store.listOpportunities(uid),
        store.listFollowUps(uid),
        discoveryConnection(uid)
      ]);

      const priorHandles = new Set<string>([
        ...existingOpps.map((o) => o.authorHandle.replace(/^@+/, "").toLowerCase()),
        ...followUps.map((f) => f.personHandle.replace(/^@+/, "").toLowerCase())
      ]);

      const { candidates, capabilities } = await provider.discover({
        userId: uid,
        profile,
        serverDb: db,
        threadsConnection: threadsConn
      });

      const existingKeys = new Set(existingOpps.map((o) => o.dedupeKey));
      const added: GrowthOpportunity[] = [];
      const now = new Date().toISOString();

      for (const candidate of candidates) {
        const dedupeKey = buildOpportunityDedupeKey(candidate);
        if (existingKeys.has(dedupeKey)) continue;
        existingKeys.add(dedupeKey);

        const scored = scoreOpportunity(candidate, profile, priorHandles);
        const opp: GrowthOpportunity = {
          id: `gopp_${crypto.randomUUID().slice(0, 12)}`,
          userId: uid,
          dedupeKey,
          externalPostId: candidate.externalPostId,
          permalink: candidate.permalink,
          authorHandle: candidate.authorHandle.replace(/^@+/, ""),
          authorName: candidate.authorName,
          postText: candidate.postText.slice(0, 1500),
          source: candidate.source,
          topic: scored.topic,
          relevanceScore: scored.relevanceScore,
          relevanceReason: scored.relevanceReason,
          intentSignal: scored.intentSignal,
          recommendedAction: scored.recommendedAction,
          replyStatus: "none",
          status: "new",
          postCreatedAt: candidate.postCreatedAt,
          createdAt: now,
          updatedAt: now
        };
        await store.saveOpportunity(opp);
        added.push(opp);
      }

      const allOpps = await store.listOpportunities(uid);
      return res.json({
        addedCount: added.length,
        opportunities: allOpps,
        discoveryCapabilities: capabilities
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not sync conversation opportunities.");
    }
  });

  // POST /api/growth-operator/opportunities/manual
  router.post("/opportunities/manual", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const body = req.body || {};
      const postText = String(body.postText || "").trim();
      const permalink = String(body.permalink || "").trim();
      const authorHandle = String(body.authorHandle || "").trim().replace(/^@+/, "");
      const topic = String(body.topic || "").trim().slice(0, 80);

      if (postText.length < 10) {
        throw new GrowthOperatorValidationError("Please paste the conversation text (at least 10 characters).");
      }
      if (permalink && !/^https?:\/\/(?:www\.)?threads\.(?:net|com)\//i.test(permalink)) {
        throw new GrowthOperatorValidationError("Please enter a valid threads.net or threads.com URL (or leave blank).");
      }

      const [profile, existingOpps, followUps] = await Promise.all([
        store.getProfile(uid),
        store.listOpportunities(uid),
        store.listFollowUps(uid)
      ]);

      const candidate = {
        permalink: permalink || undefined,
        authorHandle: authorHandle || "threads_creator",
        postText: postText.slice(0, 1500),
        source: "manual_url" as const,
        topic: topic || undefined,
        postCreatedAt: new Date().toISOString()
      };

      const dedupeKey = buildOpportunityDedupeKey(candidate);
      const duplicate = existingOpps.find((o) => o.dedupeKey === dedupeKey);
      if (duplicate) {
        return res.status(200).json({ opportunity: duplicate, duplicate: true });
      }

      const priorHandles = new Set<string>(followUps.map((f) => f.personHandle.replace(/^@+/, "").toLowerCase()));
      const scored = scoreOpportunity(candidate, profile, priorHandles);
      const now = new Date().toISOString();

      const opp: GrowthOpportunity = {
        id: `gopp_${crypto.randomUUID().slice(0, 12)}`,
        userId: uid,
        dedupeKey,
        permalink: candidate.permalink,
        authorHandle: candidate.authorHandle,
        postText: candidate.postText,
        source: "manual_url",
        topic: scored.topic,
        relevanceScore: scored.relevanceScore,
        relevanceReason: scored.relevanceReason,
        intentSignal: scored.intentSignal,
        recommendedAction: scored.recommendedAction,
        replyStatus: "none",
        status: "new",
        postCreatedAt: candidate.postCreatedAt,
        createdAt: now,
        updatedAt: now
      };

      await store.saveOpportunity(opp);
      return res.status(201).json({ opportunity: opp, duplicate: false });
    } catch (err) {
      return handleRouteError(res, err, "Could not capture conversation opportunity.");
    }
  });

  // PATCH /api/growth-operator/opportunities/:id
  router.patch("/opportunities/:id", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const existing = await store.getOpportunity(uid, req.params.id);
      if (!existing) return res.status(404).json({ error: "Opportunity not found." });

      const body = req.body || {};
      const updated: GrowthOpportunity = {
        ...existing,
        ...(body.status !== undefined ? { status: validateOpportunityStatus(body.status) } : {}),
        ...(typeof body.aiReplyDraft === "string" ? { aiReplyDraft: body.aiReplyDraft.slice(0, 500) } : {}),
        ...(body.replyStatus && ["none", "drafted", "copied", "published"].includes(body.replyStatus)
          ? { replyStatus: body.replyStatus }
          : {}),
        ...(typeof body.linkedPostId === "string" ? { linkedPostId: body.linkedPostId.slice(0, 120) } : {}),
        ...(typeof body.linkedPostTitle === "string" ? { linkedPostTitle: body.linkedPostTitle.slice(0, 160) } : {}),
        updatedAt: new Date().toISOString()
      };

      await store.saveOpportunity(updated);
      return res.json({ opportunity: updated });
    } catch (err) {
      return handleRouteError(res, err, "Could not update opportunity.");
    }
  });

  // POST /api/growth-operator/opportunities/:id/reply-draft
  router.post("/opportunities/:id/reply-draft", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const [existing, profile] = await Promise.all([
        store.getOpportunity(uid, req.params.id),
        store.getProfile(uid)
      ]);
      if (!existing) return res.status(404).json({ error: "Opportunity not found." });

      const draft = await replyDraftFn({
        opportunity: existing,
        profile,
        regenerate: Boolean(req.body?.regenerate)
      });

      const updated: GrowthOpportunity = {
        ...existing,
        aiReplyDraft: draft,
        replyStatus: existing.replyStatus === "published" ? "published" : "drafted",
        updatedAt: new Date().toISOString()
      };
      await store.saveOpportunity(updated);
      return res.json({ opportunity: updated, replyDraft: draft });
    } catch (err) {
      return handleRouteError(res, err, "Could not generate reply draft.");
    }
  });

  // POST /api/growth-operator/opportunities/:id/publish-reply
  // Requires explicit user approval (approved: true) and live threads_manage_replies permission.
  router.post("/opportunities/:id/publish-reply", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const body = req.body || {};
      if (body.approved !== true) {
        throw new GrowthOperatorValidationError("Explicit user approval is required before publishing any reply.");
      }

      const existing = await store.getOpportunity(uid, req.params.id);
      if (!existing) return res.status(404).json({ error: "Opportunity not found." });

      const replyText = String(body.replyText || existing.aiReplyDraft || "").trim();
      if (!replyText || replyText.length > 500) {
        throw new GrowthOperatorValidationError("Reply text must be between 1 and 500 characters.");
      }

      if (!existing.externalPostId || !/^\d+$/.test(existing.externalPostId)) {
        return res.status(400).json({
          error: "Direct Threads publishing is only available for synced Threads reply IDs. Copy this reply and paste it directly on Threads.",
          canCopyFallback: true
        });
      }

      const threadsConn = await getThreadsConn(uid);
      if (!threadsConn.connected || !threadsConn.accessToken || !threadsConn.threadsUserId) {
        return res.status(400).json({
          error: "Connect your Threads account first, or copy the reply to post manually.",
          canCopyFallback: true
        });
      }
      if (!threadsConn.scopes?.includes("threads_manage_replies")) {
        return res.status(403).json({
          error: "Your Threads connection does not have live threads_manage_replies permission enabled yet. Copy this reply and post it directly on Threads.",
          canCopyFallback: true
        });
      }

      const { publishedId } = await publishReplyFn({
        accessToken: threadsConn.accessToken,
        threadsUserId: threadsConn.threadsUserId,
        replyToId: existing.externalPostId,
        text: replyText
      });

      const updated: GrowthOpportunity = {
        ...existing,
        aiReplyDraft: replyText,
        replyStatus: "published",
        publishedReplyId: publishedId,
        status: "completed",
        updatedAt: new Date().toISOString()
      };
      await store.saveOpportunity(updated);
      return res.json({ opportunity: updated, publishedReplyId: publishedId });
    } catch (err) {
      return handleRouteError(res, err, "Could not publish reply.");
    }
  });

  // POST /api/growth-operator/followups
  router.post("/followups", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const body = req.body || {};
      const personHandle = String(body.personHandle || "").trim().replace(/^@+/, "");
      if (!personHandle) {
        throw new GrowthOperatorValidationError("Person handle is required to add a follow-up.");
      }

      const stage = validateFollowUpStage(body.stage || "new");
      const now = new Date().toISOString();
      const followUp: GrowthFollowUp = {
        id: `gfup_${crypto.randomUUID().slice(0, 12)}`,
        userId: uid,
        opportunityId: typeof body.opportunityId === "string" ? body.opportunityId.slice(0, 80) : undefined,
        personHandle: personHandle.slice(0, 80),
        personName: typeof body.personName === "string" ? body.personName.trim().slice(0, 100) : undefined,
        stage,
        notes: String(body.notes || "").trim().slice(0, 1000),
        followUpDate: typeof body.followUpDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.followUpDate)
          ? body.followUpDate
          : undefined,
        originalConversationText: typeof body.originalConversationText === "string"
          ? body.originalConversationText.slice(0, 1200)
          : undefined,
        originalPermalink: typeof body.originalPermalink === "string" ? body.originalPermalink.slice(0, 300) : undefined,
        createdAt: now,
        updatedAt: now
      };

      await store.saveFollowUp(followUp);
      return res.status(201).json({ followUp });
    } catch (err) {
      return handleRouteError(res, err, "Could not create follow-up.");
    }
  });

  // PATCH /api/growth-operator/followups/:id
  router.patch("/followups/:id", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const existing = await store.getFollowUp(uid, req.params.id);
      if (!existing) return res.status(404).json({ error: "Follow-up not found." });

      const body = req.body || {};
      const updated: GrowthFollowUp = {
        ...existing,
        ...(body.stage !== undefined ? { stage: validateFollowUpStage(body.stage) } : {}),
        ...(typeof body.notes === "string" ? { notes: body.notes.slice(0, 1000) } : {}),
        ...(body.followUpDate === ""
          ? { followUpDate: undefined }
          : typeof body.followUpDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.followUpDate)
            ? { followUpDate: body.followUpDate }
            : {}),
        ...(typeof body.outcome === "string" ? { outcome: body.outcome.slice(0, 240) } : {}),
        ...(typeof body.suggestedNextReply === "string" ? { suggestedNextReply: body.suggestedNextReply.slice(0, 500) } : {}),
        updatedAt: new Date().toISOString()
      };

      await store.saveFollowUp(updated);
      return res.json({ followUp: updated });
    } catch (err) {
      return handleRouteError(res, err, "Could not update follow-up.");
    }
  });

  // POST /api/growth-operator/followups/:id/next-reply
  router.post("/followups/:id/next-reply", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const [existing, profile] = await Promise.all([
        store.getFollowUp(uid, req.params.id),
        store.getProfile(uid)
      ]);
      if (!existing) return res.status(404).json({ error: "Follow-up not found." });

      const suggestedNextReply = await followUpReplyFn({ followUp: existing, profile });
      const updated: GrowthFollowUp = {
        ...existing,
        suggestedNextReply,
        updatedAt: new Date().toISOString()
      };
      await store.saveFollowUp(updated);
      return res.json({ followUp: updated, suggestedNextReply });
    } catch (err) {
      return handleRouteError(res, err, "Could not generate next follow-up reply.");
    }
  });

  // POST /api/growth-operator/outcomes (manually recorded leads & sales — always labeled manual: true)
  router.post("/outcomes", async (req, res) => {
    const uid = await requireVerifiedUid(req, res);
    if (!uid) return;
    try {
      const body = req.body || {};
      const type = body.type === "sale" ? "sale" : body.type === "lead" ? "lead" : null;
      if (!type) {
        throw new GrowthOperatorValidationError('Outcome type must be "lead" or "sale".');
      }
      const label = String(body.label || "").trim().slice(0, 180);
      if (!label) {
        throw new GrowthOperatorValidationError("Please enter a short label for this outcome.");
      }
      const valueAmount =
        body.valueAmount !== undefined && body.valueAmount !== "" && Number.isFinite(Number(body.valueAmount))
          ? Math.max(0, Number(body.valueAmount))
          : undefined;

      const outcome: GrowthOutcomeRecord = {
        id: `gout_${crypto.randomUUID().slice(0, 12)}`,
        userId: uid,
        type,
        label,
        valueAmount,
        sourceOpportunityId: typeof body.sourceOpportunityId === "string" ? body.sourceOpportunityId.slice(0, 80) : undefined,
        sourceLabel: typeof body.sourceLabel === "string" ? body.sourceLabel.trim().slice(0, 100) : undefined,
        manual: true,
        recordedAt: new Date().toISOString()
      };

      await store.saveOutcome(outcome);
      return res.status(201).json({ outcome });
    } catch (err) {
      return handleRouteError(res, err, "Could not record outcome.");
    }
  });

  return router;
}
