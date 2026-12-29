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
import { hasOwnerEntitlement } from "./ownerEntitlement";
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
  const automationStore = options.automationStore || new AutomationStore();
  const collaborationStore = options.collaborationStore || new CollaborationStore();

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
    if (await hasOwnerEntitlement(uid)) return true;
    if (!serverDb) return false;
    try {
      const snap = await serverDb.collection("users").doc(uid).get();
      if (!snap.exists) return false;
      const u = snap.data() || {};
      return Boolean(u.isPro || u.subscriptionActive || u.hasBundle || u.isBundleSubscriber);
    } catch {
      return false;
    }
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
      const verified = verifyScopedApiKey(automationStore, apiKey, requiredScope);
      if (!verified.ok || !verified.record) {
        return { ok: false, statusCode: verified.statusCode || 401, error: verified.error || "Invalid API key." };
      }
      return { ok: true, uid: verified.record.ownerUid, viaApiKey: true };
    }
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return { ok: false, statusCode: 401, error: "Authentication or valid API key required." };
    return { ok: true, uid: caller.uid, viaApiKey: false };
  }

  // ── 1. Public Smart Links (/api/v1/public/links/:username) ────────────────
  router.get("/public/links/:username", async (req: Request, res: Response) => {
    const refHeader = String(req.headers.referer || "");
    let referrerHost = "";
    try {
      if (refHeader) referrerHost = new URL(refHeader).hostname;
    } catch {
      // ignore invalid referrer
    }
    const page = await recordPublicSmartLinksVisit(smartLinksStore, req.params.username, {
      visitorFingerprint: `${req.ip || ""}|${req.headers["user-agent"] || ""}`,
      referrerHost,
      utmCampaign: String(req.query.utm_campaign || "").trim() || undefined,
    });
    if (!page) return res.status(404).json({ error: "Smart Links page not found." });
    return res.json({ page });
  });

  router.post("/public/links/:username/click/:linkId", async (req: Request, res: Response) => {
    const result = await recordSmartLinkClick(smartLinksStore, req.params.username, req.params.linkId);
    if (!result) return res.status(404).json({ error: "Active Smart Link not found." });
    return res.json(result);
  });

  // ── 2. Creator Smart Links Management ─────────────────────────────────────
  router.get("/smart-links/me", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    const profile = await smartLinksStore.getByOwner(caller.uid);
    return res.json({
      profile,
      capabilities: resolveAutomationCollabCapabilities(isPro),
    });
  });

  router.put("/smart-links/profile", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const isPro = await isProOrBundleUser(caller.uid);
      const profile = await upsertSmartLinksProfile(smartLinksStore, caller.uid, req.body || {}, isPro);
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid Smart Links profile." });
    }
  });

  router.post("/smart-links/detect-urls", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    return res.json({ urls: detectUrlsInContent(String(req.body?.text || "")) });
  });

  router.post("/smart-links/links", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const isPro = await isProOrBundleUser(caller.uid);
      const result = await addSmartLink(smartLinksStore, caller.uid, req.body || {}, isPro);
      if (!result.deduplicated) {
        await emitAutomationTrigger(automationStore, caller.uid, "smart_link.created", {
          linkId: result.link.id,
          url: result.link.url,
          title: result.link.title,
        });
      }
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not add Smart Link." });
    }
  });

  router.patch("/smart-links/links/:linkId", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const profile = await updateSmartLink(smartLinksStore, caller.uid, req.params.linkId, req.body || {});
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not update Smart Link." });
    }
  });

  router.delete("/smart-links/links/:linkId", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const profile = await deleteSmartLink(smartLinksStore, caller.uid, req.params.linkId);
      return res.json({ profile });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not delete Smart Link." });
    }
  });

  // ── 3. Automation API Keys, Webhooks & Zapier Actions (Pro / Bundle) ──────
  router.get("/automation/keys", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    const keys = automationStore.listKeys(caller.uid).map(({ keyHash: _h, ...safe }) => safe);
    return res.json({ keys, webhooks: automationStore.listWebhooks(caller.uid), logs: automationStore.listLogs(caller.uid), capabilities: resolveAutomationCollabCapabilities(isPro) });
  });

  router.post("/automation/keys", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) {
      return res.status(403).json({ error: "Zapier & API key integrations require ThreadsWorks Pro ($7/month) or ContentPaysBundle." });
    }
    const created = createScopedApiKey(automationStore, caller.uid, req.body?.name, req.body?.scopes || []);
    const { keyHash: _h, ...safeRecord } = created.record;
    return res.status(201).json({ key: safeRecord, plaintextKey: created.plaintextKey });
  });

  router.post("/automation/keys/:keyId/rotate", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const rotated = rotateScopedApiKey(automationStore, caller.uid, req.params.keyId);
    if (!rotated) return res.status(404).json({ error: "API key not found." });
    const { keyHash: _h, ...safeRecord } = rotated.record;
    return res.json({ key: safeRecord, plaintextKey: rotated.plaintextKey });
  });

  router.post("/automation/keys/:keyId/revoke", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const ok = revokeScopedApiKey(automationStore, caller.uid, req.params.keyId);
    if (!ok) return res.status(404).json({ error: "API key not found." });
    return res.json({ ok: true, revoked: true });
  });

  router.post("/automation/webhooks", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await isProOrBundleUser(caller.uid))) {
      return res.status(403).json({ error: "Signed outbound webhooks require ThreadsWorks Pro ($7/month) or ContentPaysBundle." });
    }
    try {
      const webhook = registerWebhookSubscription(automationStore, caller.uid, req.body || {});
      return res.status(201).json({ webhook });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid webhook configuration." });
    }
  });

  // Zapier / Make / n8n REST Actions (accept X-ThreadsWorks-API-Key or Bearer token)
  router.post("/automation/drafts", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "drafts:write");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    if (!(await isProOrBundleUser(principal.uid))) return res.status(403).json({ error: "Automation API requires ThreadsWorks Pro." });

    const idemKey = String(req.headers["idempotency-key"] || req.body?.idempotencyKey || "").trim();
    if (idemKey) {
      const cached = automationStore.getIdempotent(`${principal.uid}:draft:${idemKey}`);
      if (cached) return res.json({ ...cached, deduplicated: true });
    }

    const text = String(req.body?.text || "").trim().slice(0, 500);
    if (!text) return res.status(400).json({ error: "Post text is required (<= 500 chars)." });

    const now = new Date().toISOString();
    const post = automationStore.savePost({
      id: `auto_${crypto.randomBytes(6).toString("hex")}`,
      ownerUid: principal.uid,
      text,
      status: "draft",
      scheduledFor: null,
      idempotencyKey: idemKey || undefined,
      createdAt: now,
      updatedAt: now,
    });
    const result = { draft: post };
    if (idemKey) automationStore.setIdempotent(`${principal.uid}:draft:${idemKey}`, result);
    await emitAutomationTrigger(automationStore, principal.uid, "draft.created", { postId: post.id });
    return res.status(201).json(result);
  });

  router.post("/automation/schedule", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    if (!(await isProOrBundleUser(principal.uid))) return res.status(403).json({ error: "Automation API requires ThreadsWorks Pro." });

    const idemKey = String(req.headers["idempotency-key"] || req.body?.idempotencyKey || "").trim();
    if (idemKey) {
      const cached = automationStore.getIdempotent(`${principal.uid}:sched:${idemKey}`);
      if (cached) return res.json({ ...cached, deduplicated: true });
    }

    const items = Array.isArray(req.body?.posts) ? req.body.posts : [req.body];
    const created: any[] = [];
    for (const item of items.slice(0, 20)) {
      const text = String(item?.text || "").trim().slice(0, 500);
      const scheduledFor = String(item?.scheduledFor || "").trim();
      if (!text || !scheduledFor || Number.isNaN(Date.parse(scheduledFor))) {
        return res.status(400).json({ error: "Each scheduled post requires text (<=500 chars) and valid ISO scheduledFor." });
      }
      const now = new Date().toISOString();
      const post = automationStore.savePost({
        id: `auto_${crypto.randomBytes(6).toString("hex")}`,
        ownerUid: principal.uid,
        text,
        status: "scheduled",
        scheduledFor,
        smartLinkUrl: item?.smartLinkUrl,
        idempotencyKey: idemKey || undefined,
        createdAt: now,
        updatedAt: now,
      });
      if (item?.smartLinkUrl && item?.addToSmartLinks) {
        await addSmartLink(
          smartLinksStore,
          principal.uid,
          {
            title: item.smartLinkTitle || text.slice(0, 60),
            url: item.smartLinkUrl,
            sourcePostId: post.id,
            activateImmediately: false,
          },
          true
        );
      }
      await emitAutomationTrigger(automationStore, principal.uid, "post.scheduled", {
        postId: post.id,
        scheduledFor,
      });
      created.push(post);
    }

    const payload = { scheduledPosts: created };
    if (idemKey) automationStore.setIdempotent(`${principal.uid}:sched:${idemKey}`, payload);
    return res.status(201).json(payload);
  });

  router.patch("/automation/schedule/:postId", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const existing = automationStore.getPost(req.params.postId);
    if (!existing || existing.ownerUid !== principal.uid) return res.status(404).json({ error: "Scheduled post not found." });
    const updated = automationStore.savePost({
      ...existing,
      ...(req.body?.text ? { text: String(req.body.text).trim().slice(0, 500) } : {}),
      ...(req.body?.scheduledFor ? { scheduledFor: String(req.body.scheduledFor) } : {}),
      updatedAt: new Date().toISOString(),
    });
    return res.json({ post: updated });
  });

  router.post("/automation/schedule/:postId/cancel", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:schedule");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const existing = automationStore.getPost(req.params.postId);
    if (!existing || existing.ownerUid !== principal.uid) return res.status(404).json({ error: "Scheduled post not found." });
    const updated = automationStore.savePost({
      ...existing,
      status: "canceled",
      updatedAt: new Date().toISOString(),
    });
    return res.json({ post: updated });
  });

  router.get("/automation/posts/:postId/status", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "posts:read");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    const existing = automationStore.getPost(req.params.postId);
    if (!existing || existing.ownerUid !== principal.uid) return res.status(404).json({ error: "Post not found." });
    return res.json({ postId: existing.id, status: existing.status, scheduledFor: existing.scheduledFor });
  });

  router.post("/automation/smart-links", async (req: Request, res: Response) => {
    const principal = await resolveAutomationPrincipal(req, "smart_links:write");
    if (!principal.ok) return res.status(principal.statusCode).json({ error: principal.error });
    if (!(await isProOrBundleUser(principal.uid))) return res.status(403).json({ error: "Automation API requires ThreadsWorks Pro." });
    try {
      const result = await addSmartLink(smartLinksStore, principal.uid, req.body || {}, true);
      if (req.body?.sourcePostId && req.body?.postPublished) {
        await activateSmartLinkForPublishedPost(smartLinksStore, principal.uid, req.body.sourcePostId);
      }
      return res.status(201).json(result);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid Smart Link payload." });
    }
  });

  // ── 4. Collaboration Scheduling & AI Collaboration Assistant ──────────────
  router.get("/collaboration/items", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const isPro = await isProOrBundleUser(caller.uid);
    return res.json({
      items: collaborationStore.listByOwner(caller.uid),
      capabilities: resolveAutomationCollabCapabilities(isPro),
    });
  });

  router.post("/collaboration/items", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const item = createCollaborationItem(collaborationStore, caller.uid, req.body || {});
      return res.status(201).json({ item });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not create collaboration item." });
    }
  });

  router.post("/collaboration/items/:id/transition", async (req: Request, res: Response) => {
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const item = transitionCollaborationStatus(
        collaborationStore,
        caller.uid,
        req.params.id,
        req.body?.action,
        {
          actorLabel: caller.email || "Creator",
          comment: req.body?.comment,
          scheduledFor: req.body?.scheduledFor,
        }
      );
      return res.json({ item });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid collaboration transition." });
    }
  });

  router.post("/collaboration/assistant", async (req: Request, res: Response) => {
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
  });

  return router;
}
