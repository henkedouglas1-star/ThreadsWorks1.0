/**
 * ThreadsWorks Versioned REST API (/api/v1)
 *
 * Mounts:
 * - /api/v1/public/links/:username & /click/:linkId (Public Smart Links)
 * - /api/v1/smart-links/* (Creator Smart Links management & analytics)
 * - /api/v1/automation/* (Zapier / Make / n8n REST actions, API keys, webhooks, logs)
 * - /api/v1/collaboration/* (Collaboration Scheduling, approvals & AI assistant)
 */

import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { resolveSchedulingAllowance, toIsoSafe } from "./unifiedSchedulingService";
import { executeExactSchedule, ScheduleConflict } from "./bulkScheduleRouter";
import { createFirestoreScheduledPostStore, cancelScheduledPostTransaction } from "./scheduledDispatchGuard";
import { DurableAutomationState } from "./automation/durableAutomationState";
import { DurableCollaborationState } from "./collaboration/durableCollaborationState";
import {
  type ApiKeyScope,
  detectUrlsInContent,
  resolveAutomationCollabCapabilities,
} from "../shared/automationSmartLinksCollabTypes";
import {
  FirestoreSmartLinksStore,
  type SmartLinksStore,
  activateSmartLinkForPublishedPost,
  addSmartLink,
  deleteSmartLink,
  recordPublicSmartLinksVisit,
  recordSmartLinkClick,
  updateSmartLink,
  upsertSmartLinksProfile,
} from "./smartLinks/smartLinksService";
import {
  AutomationStore,
  createScopedApiKey,
  emitAutomationTrigger,
  registerWebhookSubscription,
  revokeScopedApiKey,
  rotateScopedApiKey,
  verifyScopedApiKey,
} from "./automation/automationService";
import {
  CollaborationStore,
  buildCollaborationAssistantPlan,
  createCollaborationItem,
  transitionCollaborationStatus,
} from "./collaboration/collaborationService";

export interface AutomationSmartLinksCollabRouterOptions {
  smartLinksStore?: SmartLinksStore;
  automationStore?: AutomationStore;
  collaborationStore?: CollaborationStore;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string } | null>;
  checkIsProOrBundle?: (uid: string) => Promise<boolean> | boolean;
}

export function createAutomationSmartLinksCollabRouter(
  serverDb: Firestore | null,
  serverAuth: Auth | null,
  options: AutomationSmartLinksCollabRouterOptions = {}
) {
  const router = express.Router();
  const smartLinksStore = options.smartLinksStore || new FirestoreSmartLinksStore(serverDb);
  const automationStore = options.automationStore;
  const collaborationStore = options.collaborationStore;
  const automationState = serverDb ? new DurableAutomationState(serverDb) : null;
  const collaborationState = serverDb ? new DurableCollaborationState(serverDb) : null;
  const requireDb = () => {
    if (!serverDb) throw new Error("Durable storage is unavailable.");
    return serverDb;
  };
  const readAutomation = async (uid: string) => automationState ? automationState.read(uid) : automationStore || (() => { throw new Error("Durable automation storage unavailable."); })();
  const mutateAutomation = async <T>(uid: string, work: (store: AutomationStore) => T): Promise<T> =>
    automationState ? automationState.mutate(uid, work) : work(await readAutomation(uid));
  const readCollaboration = async (uid: string) => collaborationState ? collaborationState.read(uid) : collaborationStore || (() => { throw new Error("Durable collaboration storage unavailable."); })();
  const mutateCollaboration = async <T>(uid: string, work: (store: CollaborationStore) => T): Promise<T> =>
    collaborationState ? collaborationState.mutate(uid, work) : work(await readCollaboration(uid));

  async function sendTrigger(uid: string, event: Parameters<typeof emitAutomationTrigger>[2], data: Record<string, any>) {
    try {
      const snapshot = await readAutomation(uid);
      const previousIds = new Set(snapshot.listLogs(uid).map(log => log.id));
      await emitAutomationTrigger(snapshot, uid, event, data, {deliverHttp: Boolean(serverDb)});
      if (automationState) {
        const logs = snapshot.listLogs(uid).filter(log => !previousIds.has(log.id));
        await mutateAutomation(uid, current => {
          const ids = new Set(current.listLogs(uid).map(log => log.id));
          for (const log of logs.reverse()) if (!ids.has(log.id)) current.appendLog(log);
        });
      }
    } catch { console.warn("[Automation] Trigger delivery could not be confirmed."); }
  }
  const newPostId = (uid: string, action: string, key: string) =>
    "automation_" + (key ? crypto.createHash("sha256").update(JSON.stringify([uid, action, key])).digest("hex") : crypto.randomBytes(20).toString("hex"));
  async function canonicalPost(uid: string, id: string) {
    if (!id || id.includes("/") || id.length > 1500) return null;
    const snap = await requireDb().collection("posts").doc(id).get();
    const d = snap.data();
    if (!d || d.userId !== uid) return null;
    return { id, ownerUid: uid, text: d.singlePost || d.threadParts?.[0] || "", status: String(d.status || "").toLowerCase(),
      scheduledFor: toIsoSafe(d.scheduledFor), createdAt: toIsoSafe(d.createdAt), updatedAt: toIsoSafe(d.updatedAt) };
  }
  async function exactSchedule(uid: string, text: string, time: string, id?: string, key?: string) {
    const db = requireDb();
    const guard = await db.collection("bulk_schedule_guards").doc(uid).get();
    const timeZone = guard.data()?.timeZone || "UTC";
    return executeExactSchedule(db, {uid}, {timeZone, single: { ...(id ? {id} : {}), title: text.slice(0, 120), threadParts: [text], scheduledFor: time }}, undefined, id ? undefined : newPostId(uid, "schedule", key || ""));
  }
  // Express 4 does not automatically forward async handler rejections.
  const asyncHandler = (fn: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);


  async function resolveFirebaseCaller(req: Request): Promise<{ uid: string; email?: string } | null> {
    const header = String(req.headers.authorization || "");
    if (!header.startsWith("Bearer ")) return null;
    const token = header.slice(7).trim();
    if (!token) return null;
    try {
      if (options.verifyToken) return await options.verifyToken(token);
      if (!serverAuth) return null;
      const decoded = await serverAuth.verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    } catch {
      return null;
    }
  }

  async function isProOrBundleUser(uid: string): Promise<boolean> {
    if (options.checkIsProOrBundle) return Boolean(await options.checkIsProOrBundle(uid));
    if (!serverDb) return false;
    return (await resolveSchedulingAllowance(serverDb, uid, null)).isPro;
  }

  /**
   * Resolves either an authenticated Firebase session OR a scoped API key (`X-ThreadsWorks-API-Key`).
   */
  async function resolveAutomationPrincipal(
    req: Request,
    requiredScope: ApiKeyScope
  ): Promise<{ ok: boolean; uid?: string; viaApiKey?: boolean; statusCode?: number; error?: string }> {
    const apiKey = String(req.headers["x-threadsworks-api-key"] || "").trim();
    if (apiKey) {
      const verified = automationState ? await automationState.verify(apiKey, requiredScope) : verifyScopedApiKey(await readAutomation(""), apiKey, requiredScope);
      if (!verified.ok || !verified.record) {
        return { ok: false, statusCode: verified.statusCode || 401, error: verified.error || "Invalid API key." };
      }
      if (!(await isProOrBundleUser(verified.record.ownerUid))) return { ok: false, statusCode: 403, error: "Automation API requires ThreadsWorks Pro." };
      return { ok: true, uid: verified.record.ownerUid, viaApiKey: true };
    }
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return { ok: false, statusCode: 401, error: "Authentication or valid API key required." };
    if (!(await isProOrBundleUser(caller.uid))) return { ok: false, statusCode: 403, error: "Automation API requires ThreadsWorks Pro." };
    return { ok: true, uid: caller.uid, viaApiKey: false };
  }

  // ── 1. Public Smart Links (/api/v1/public/links/:username) ────────────────
  router.get("/public/links/:username", asyncHandler(async (req: Request, res: Response) => {
    const refHeader = String(req.headers.referer || "");
    let referrerHost = "";
    try {
      if (refHeader) referrerHost = new URL(refHeader).hostname;
    } catch {
      // ignore invalid referrer
    }
    res.setHeader("Cache-Control", "no-store");
    const page = await recordPublicSmartLinksVisit(smartLinksStore, req.params.username, {
      visitorFingerprint: `${req.ip || ""}|${req.headers["user-agent"] || ""}`,
      referrerHost,
      utmCampaign: String(req.query.utm_campaign || "").trim() || undefined,
    });
    if (!page) return res.status(404).json({ error: "Smart Links page not found." });
    return res.json({ page });
  }));

  router.post("/public/links/:username/click/:linkId", asyncHandler(async (req: Request, res: Response) => {
    const result = await recordSmartLinkClick(smartLinksStore, req.params.username, req.params.linkId, String(req.query.utm_campaign || ""));
    if (!result) return res.status(404).json({ error: "Active Smart Link not found." });
    return res.json(result);
  }));

  // ── 2. Creator Smart Links Management ─────────────────────────────────────
  router.get("/smart-links/me", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    const profile = await smartLinksStore.getByOwner(caller.uid);
    return res.json({
      profile,
      capabilities: resolveAutomationCollabCapabilities(isPro),
    });
  }));

  router.put("/smart-links/profile", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const isPro = await isProOrBundleUser(caller.uid);
      const profile = await upsertSmartLinksProfile(smartLinksStore, caller.uid, req.body || {}, isPro);
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid Smart Links profile." });
    }
  }));

  router.post("/smart-links/detect-urls", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    return res.json({ urls: detectUrlsInContent(String(req.body?.text || "")) });
  }));

  router.post("/smart-links/links", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const isPro = await isProOrBundleUser(caller.uid);
      const result = await addSmartLink(smartLinksStore, caller.uid, req.body || {}, isPro);
      if (!result.deduplicated) {
        await sendTrigger(caller.uid, "smart_link.created", {
          linkId: result.link.id,
          url: result.link.url,
          title: result.link.title,
        });
      }
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not add Smart Link." });
    }
  }));

  router.patch("/smart-links/links/:linkId", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const profile = await updateSmartLink(smartLinksStore, caller.uid, req.params.linkId, req.body || {}, await isProOrBundleUser(caller.uid));
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not update Smart Link." });
    }
  }));

  router.delete("/smart-links/links/:linkId", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const profile = await deleteSmartLink(smartLinksStore, caller.uid, req.params.linkId);
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not delete Smart Link." });
    }
  }));

  // ── 3. Automation API Keys, Webhooks & Zapier Actions (Pro / Bundle) ──────
  router.get("/automation/keys", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    const state = await readAutomation(caller.uid);
    const keys = state.listKeys(caller.uid).map(({ keyHash: _h, ...safe }) => safe);
    return res.json({ keys, webhooks: state.listWebhooks(caller.uid).map(({signingSecret: _secret, ...safe}) => safe), logs: state.listLogs(caller.uid), capabilities: resolveAutomationCollabCapabilities(isPro) });
  }));

  router.post("/automation/keys", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) {
      return res.status(403).json({ error: "Zapier & API key integrations require ThreadsWorks Pro ($7/month) or ContentPaysBundle." });
    }
    const created = await mutateAutomation(caller.uid, store => createScopedApiKey(store, caller.uid, req.body?.name, req.body?.scopes || []));
    const { keyHash: _h, ...safeRecord } = created.record;
    return res.status(201).json({ key: safeRecord, plaintextKey: created.plaintextKey });
  }));

  router.post("/automation/keys/:keyId/rotate", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) return res.status(403).json({error:"Automation API requires ThreadsWorks Pro."});
    const rotated = await mutateAutomation(caller.uid, store => rotateScopedApiKey(store, caller.uid, req.params.keyId));
    if (!rotated) return res.status(404).json({ error: "API key not found." });
    const { keyHash: _h, ...safeRecord } = rotated.record;
    return res.json({ key: safeRecord, plaintextKey: rotated.plaintextKey });
  }));

  router.post("/automation/keys/:keyId/revoke", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const ok = await mutateAutomation(caller.uid, store => revokeScopedApiKey(store, caller.uid, req.params.keyId));
    if (!ok) return res.status(404).json({ error: "API key not found." });
    return res.json({ ok: true, revoked: true });
  }));

  router.post("/automation/webhooks", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) {
      return res.status(403).json({ error: "Signed outbound webhooks require ThreadsWorks Pro ($7/month) or ContentPaysBundle." });
    }
    try {
      const webhook = await mutateAutomation(caller.uid, store => registerWebhookSubscription(store, caller.uid, req.body || {}));
      return res.status(201).json({ webhook });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid webhook configuration." });
    }
  }));

  router.delete("/automation/webhooks/:id", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({error:"Authentication required."});
    const removed = await mutateAutomation(caller.uid, store => store.deleteWebhook(caller.uid, req.params.id));
    return res.status(removed ? 200 : 404).json({removed});
  }));
  router.get("/automation/auth", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:read");
    if (!principal.ok) return res.status(principal.statusCode).json({error:principal.error});
    return res.json({authenticated:true});
  }));

  // Zapier / Make / n8n REST Actions (accept X-ThreadsWorks-API-Key or Bearer token)
  router.post("/automation/drafts", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "drafts:write");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || Array.from(text).length > 500) return res.status(400).json({ error: "Post text is required (<= 500 chars)." });
    const uid = principal.uid!;
    const key = String(req.headers["idempotency-key"] || req.body?.idempotencyKey || "").trim();
    if (key.length > 128) return res.status(400).json({error:"Idempotency key too long."});
    if (!serverDb) return res.status(503).json({error:"Canonical draft storage unavailable."});
    const id = newPostId(uid, "draft", key);
    const ref = serverDb.collection("posts").doc(id);
    const created = await serverDb.runTransaction(async tx => {
      const previous = await tx.get(ref);
      if (previous.exists) {
        if (previous.data()?.userId !== uid) throw new Error("Draft identity conflict.");
        return false;
      }
      const now = new Date().toISOString();
      tx.create(ref, {userId:uid, title:text.slice(0,120), hook:text.slice(0,100), singlePost:text, threadParts:[text], status:"Draft", stage:"Draft", isIdea:false, isPublished:false, scheduledFor:null, createdAt:now, updatedAt:now});
      return true;
    });
    if (created) await sendTrigger(uid, "draft.created", {postId:id});
    return res.status(created ? 201 : 200).json({draft:await canonicalPost(uid,id), deduplicated:!created});
  }));

  router.post("/automation/schedule", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const uid = principal.uid!;
    const items = Array.isArray(req.body?.posts) ? req.body.posts : [req.body];
    if (items.length !== 1) return res.status(400).json({error:"Send one exact-time schedule per request with a unique Idempotency-Key."});
    const item = items[0];
    const text = typeof item?.text === "string" ? item.text.trim() : "";
    const time = typeof item?.scheduledFor === "string" ? item.scheduledFor : "";
    if (!text || Array.from(text).length > 500 || !Number.isFinite(Date.parse(time)) || new Date(time).toISOString() !== time) return res.status(400).json({error:"Supply 1–500 characters and an exact ISO UTC timestamp."});
    if (item?.addToSmartLinks || item?.smartLinkUrl) return res.status(400).json({error:"Create the Smart Link separately after scheduling. Automatic link attachment is not enabled."});
    const key = String(req.headers["idempotency-key"] || req.body?.idempotencyKey || "").trim();
    if (key.length > 128) return res.status(400).json({error:"Idempotency key too long."});
    if (!serverDb) return res.status(503).json({error:"Canonical scheduling unavailable."});
    if (key) {
      const prior = await canonicalPost(uid, newPostId(uid, "schedule", key));
      if (prior) return res.json({scheduledPosts:[prior],deduplicated:true});
    }
    const result = await exactSchedule(uid, text, time, undefined, key);
    const scheduled = result.scheduled[0];
    if (!result.deduplicated) await sendTrigger(uid, "post.scheduled", {postId:scheduled.id, scheduledFor:scheduled.scheduledFor});
    return res.status(result.deduplicated ? 200 : 201).json({scheduledPosts:[await canonicalPost(uid,scheduled.id)], deduplicated:Boolean(result.deduplicated)});
  }));

  router.patch("/automation/schedule/:postId", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const uid = principal.uid!;
    const existing = await canonicalPost(uid, req.params.postId);
    if (!existing || existing.status !== "scheduled" || !existing.id.startsWith("automation_")) return res.status(404).json({error:"Scheduled post not found."});
    const text = req.body?.text === undefined ? existing.text : req.body.text;
    const time = req.body?.scheduledFor ?? existing.scheduledFor;
    if (typeof text !== "string" || !text.trim() || Array.from(text).length > 500 || typeof time !== "string" || !Number.isFinite(Date.parse(time)) || new Date(time).toISOString() !== time) return res.status(400).json({error:"Invalid post text or schedule timestamp."});
    // Use the same eligibility check, reservation guard and publishing claim checks as Calendar.
    await exactSchedule(uid, text.trim(), time, existing.id);
    return res.json({post:await canonicalPost(uid,existing.id)});
  }));

  router.post("/automation/schedule/:postId/cancel", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const uid = principal.uid!;
    const post = await canonicalPost(uid, req.params.postId);
    if (!post) return res.status(404).json({error:"Scheduled post not found."});
    const result = await cancelScheduledPostTransaction(createFirestoreScheduledPostStore(requireDb()), {postId:post.id, userId:uid, mode:"cancel"});
    if (result.outcome === "forbidden") return res.status(403).json({error:result.message});
    if (result.outcome === "already_published" || result.outcome === "already_publishing") return res.status(409).json({error:result.message});
    return res.json({post:await canonicalPost(uid,post.id), outcome:result.outcome});
  }));

  router.get("/automation/posts/:postId/status", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:read");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const post = await canonicalPost(principal.uid!, req.params.postId);
    if (!post) return res.status(404).json({error:"Post not found."});
    return res.json({postId:post.id,status:post.status,scheduledFor:post.scheduledFor});
  }));

  router.post("/automation/smart-links", asyncHandler(async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "smart_links:write");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    if (!(await isProOrBundleUser(principal.uid))) return res.status(403).json({ error: "Automation API requires ThreadsWorks Pro." });
    try {
      const result = await addSmartLink(smartLinksStore, principal.uid, req.body || {}, true);
      if (req.body?.sourcePostId && req.body?.postPublished && (await canonicalPost(principal.uid!, req.body.sourcePostId))?.status === "published") {
        await activateSmartLinkForPublishedPost(smartLinksStore, principal.uid, req.body.sourcePostId);
      }
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid Smart Link payload." });
    }
  }));

  // ── 4. Collaboration Scheduling & AI Collaboration Assistant ──────────────
  router.get("/collaboration/items", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    return res.json({
      items: (await readCollaboration(caller.uid)).listByOwner(caller.uid),
      capabilities: resolveAutomationCollabCapabilities(isPro),
    });
  }));

  router.post("/collaboration/items", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const item = await mutateCollaboration(caller.uid, store => createCollaborationItem(store, caller.uid, req.body || {}));
      return res.status(201).json({ item });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not create collaboration item." });
    }
  }));

  router.post("/collaboration/items/:id/transition", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const item = await mutateCollaboration(caller.uid, store => transitionCollaborationStatus(
        store,
        caller.uid,
        req.params.id,
        req.body?.action,
        {
          actorLabel: caller.email || "Creator",
          comment: req.body?.comment,
          scheduledFor: req.body?.scheduledFor,
        }
      ));
      return res.json({ item });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid collaboration transition." });
    }
  }));

  router.post("/collaboration/assistant", asyncHandler(async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) {
      return res.status(403).json({ error: "AI Collaboration Assistant requires ThreadsWorks Pro ($7/month) or ContentPaysBundle." });
    }
    const plan = buildCollaborationAssistantPlan({
      creatorNiche: String(req.body?.creatorNiche || ""),
      collaboratorHandle: String(req.body?.collaboratorHandle || ""),
      collaboratorNiche: req.body?.collaboratorNiche,
      goal: req.body?.goal,
      smartLinkUrl: req.body?.smartLinkUrl,
    });
    return res.json({ plan });
  }));

  router.use((error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    if (error instanceof ScheduleConflict) return res.status(409).json({error:error.message});
    return res.status(503).json({error:"The operation could not be confirmed. Retry with the same idempotency key."});
  });
  return router;
}
