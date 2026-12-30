/**
 * ThreadsWorks Customer Experience Engine V1 — Unified Express Router
 *
 * Mounts:
 * - /api/cx/ai-discovery/* (AEO FAQs, validated Schema.org JSON-LD, AI referral attribution)
 * - /api/cx/assistant/* (Ask ThreadsWorks chat + authenticated own-account diagnostics)
 * - /api/cx/knowledge & /api/cx/admin/knowledge/* (Brand Knowledge Center + Admin CRUD)
 * - /api/cx/support/* & /api/cx/admin/support/* (Support Tickets + Admin Support Center)
 * - /api/cx/share/* (Intelligent Share Experience V2 snapshots & revocation)
 */

import express, { type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { hasOwnerEntitlement } from "./ownerEntitlement";
import {
  isAiDiscoveryEnabled,
  isAskThreadsWorksEnabled,
  isShareV2Enabled,
  isSupportTicketsEnabled,
} from "../shared/customerExperienceTypes";
import {
  buildValidatedDiscoveryJsonLd,
  getAuthoritativeAeoFaqs,
  parseAiReferralAttribution,
} from "./aiDiscovery/aiDiscoveryService";
import {
  FirestoreKnowledgeStore,
  type KnowledgeStore,
  restoreKnowledgeEntryVersion,
  saveAdminKnowledgeEntry,
} from "./knowledge/productKnowledgeService";
import { handleAskThreadsWorksMessage } from "./assistant/askThreadsWorksService";
import { runAuthorizedAccountDiagnostics } from "./assistant/supportDiagnosticsService";
import {
  FirestoreSupportTicketStore,
  type SupportTicketStore,
  appendTicketReply,
  buildAdminCopilotDraft,
  computeSupportDashboardMetrics,
  createSupportTicket,
  rateResolvedTicket,
  sanitizeTicketForCustomer,
} from "./support/supportTicketService";
import {
  FirestoreShareSnapshotStore,
  type ShareSnapshotStore,
  createShareableSnapshot,
  resolveActiveShareSnapshot,
  revokeShareSnapshot,
} from "./sharing/shareService";

export interface CustomerExperienceRouterOptions {
  knowledgeStore?: KnowledgeStore;
  supportStore?: SupportTicketStore;
  shareStore?: ShareSnapshotStore;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string } | null>;
  isAdmin?: (uid: string) => Promise<boolean> | boolean;
}

const ANON_CHAT_WINDOW_MS = 60 * 60 * 1000;
const ANON_CHAT_LIMIT_PER_HOUR = 25;

export function createCustomerExperienceRouter(
  serverDb: Firestore | null,
  serverAuth: Auth | null,
  options: CustomerExperienceRouterOptions = {}
) {
  const router = express.Router();
  const knowledgeStore = options.knowledgeStore || new FirestoreKnowledgeStore(serverDb);
  const supportStore = options.supportStore || new FirestoreSupportTicketStore(serverDb);
  const shareStore = options.shareStore || new FirestoreShareSnapshotStore(serverDb);

  const anonBuckets = new Map<string, number[]>();

  async function resolveOptionalCaller(req: Request): Promise<{ uid: string; email?: string } | null> {
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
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

  async function checkIsAdmin(uid: string): Promise<boolean> {
    if (options.isAdmin) return Boolean(await options.isAdmin(uid));
    return hasOwnerEntitlement(uid);
  }

  function checkAnonRateLimit(req: Request): boolean {
    const forwarded = req.headers["x-forwarded-for"];
    const ip =
      typeof forwarded === "string" && forwarded.trim()
        ? forwarded.split(",")[0].trim()
        : req.ip || "unknown";
    const now = Date.now();
    const history = (anonBuckets.get(ip) || []).filter((ts) => now - ts < ANON_CHAT_WINDOW_MS);
    if (history.length >= ANON_CHAT_LIMIT_PER_HOUR) return false;
    history.push(now);
    anonBuckets.set(ip, history);
    return true;
  }

  // ── AI Discovery Engine ───────────────────────────────────────────────────
  router.get("/ai-discovery/faqs", (_req: Request, res: Response) => {
    if (!isAiDiscoveryEnabled()) return res.status(404).json({ error: "AI Discovery is disabled." });
    return res.json({ faqs: getAuthoritativeAeoFaqs() });
  });

  router.get("/ai-discovery/structured-data", (req: Request, res: Response) => {
    if (!isAiDiscoveryEnabled()) return res.status(404).json({ error: "AI Discovery is disabled." });
    const pagePath = String(req.query.path || "/").trim() || "/";
    const includeFaq = String(req.query.faq || "true") !== "false";
    return res.json({
      schemas: buildValidatedDiscoveryJsonLd({ pagePath, includeFaq }),
    });
  });

  router.post("/ai-discovery/attribution", (req: Request, res: Response) => {
    const attribution = parseAiReferralAttribution({
      referrer: req.body?.referrer,
      utmSource: req.body?.utmSource,
      refCode: req.body?.refCode,
    });
    return res.json({ attribution });
  });

  // ── Ask ThreadsWorks Assistant & Account Diagnostics ──────────────────────
  router.post("/assistant/chat", async (req: Request, res: Response) => {
    if (!isAskThreadsWorksEnabled()) {
      return res.status(503).json({ error: "Ask ThreadsWorks is temporarily disabled." });
    }
    const caller = await resolveOptionalCaller(req);
    if (!caller && !checkAnonRateLimit(req)) {
      return res.status(429).json({
        error: "You have reached the hourly guest assistant limit. Sign in free or try again shortly.",
      });
    }
    const message = String(req.body?.message || "").trim();
    if (!message || message.length > 1500) {
      return res.status(400).json({ error: "Please enter a message between 1 and 1,500 characters." });
    }
    try {
      const response = await handleAskThreadsWorksMessage({
        message,
        authenticatedUid: caller?.uid || null,
        currentPath: String(req.body?.currentPath || "/"),
        knowledgeStore,
        serverDb,
      });
      return res.json(response);
    } catch {
      return res.status(200).json({
        reply:
          "Ask ThreadsWorks is temporarily unable to reach the AI service. You can still browse our guides or open a support ticket below.",
        intent: "support",
        isAiAssistant: true,
        knowledgeIdsUsed: [],
        dataSource: "fallback",
        uncertaintyAcknowledged: true,
        escalationRecommended: true,
        actions: [
          { label: "Create Support Ticket", type: "create_ticket", requiresConfirmation: true },
          { label: "Browse Guides", type: "navigate", route: "/guides" },
        ],
      });
    }
  });

  router.get("/assistant/diagnostics", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) {
      return res.status(401).json({ error: "Authentication required for account diagnostics." });
    }
    const report = await runAuthorizedAccountDiagnostics(serverDb, caller.uid);
    return res.json({ diagnostics: report });
  });

  // ── Centralized Brand Knowledge Center ────────────────────────────────────
  router.get("/knowledge", async (_req: Request, res: Response) => {
    const entries = await knowledgeStore.list(false);
    return res.json({ entries });
  });

  router.get("/admin/knowledge", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    const entries = await knowledgeStore.list(true);
    return res.json({ entries });
  });

  router.post("/admin/knowledge", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    try {
      const entry = await saveAdminKnowledgeEntry(knowledgeStore, {
        id: req.body?.id,
        title: String(req.body?.title || ""),
        category: req.body?.category || "product_overview",
        content: String(req.body?.content || ""),
        sourceRef: req.body?.sourceRef,
        relatedApp: req.body?.relatedApp,
        relatedRoute: req.body?.relatedRoute,
        visibility: req.body?.visibility,
        status: req.body?.status,
        tags: Array.isArray(req.body?.tags) ? req.body.tags : undefined,
      });
      return res.status(201).json({ entry });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid knowledge entry." });
    }
  });

  router.post("/admin/knowledge/:id/restore", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    const restored = await restoreKnowledgeEntryVersion(
      knowledgeStore,
      req.params.id,
      Number(req.body?.version)
    );
    if (!restored) return res.status(404).json({ error: "Requested knowledge version not found." });
    return res.json({ entry: restored });
  });

  // ── Customer Support Ticket System ────────────────────────────────────────
  router.post("/support/tickets", async (req: Request, res: Response) => {
    if (!isSupportTicketsEnabled()) return res.status(503).json({ error: "Support tickets are temporarily unavailable." });
    const caller = await resolveOptionalCaller(req);
    try {
      const ticket = await createSupportTicket(supportStore, {
        userId: caller?.uid || null,
        contactEmail: caller?.email || String(req.body?.contactEmail || ""),
        subject: String(req.body?.subject || ""),
        description: String(req.body?.description || ""),
        category: req.body?.category,
        relatedApp: req.body?.relatedApp,
        relevantPage: req.body?.relevantPage,
        aiIssueSummary: req.body?.aiIssueSummary,
        troubleshootingAttempted: req.body?.troubleshootingAttempted,
        diagnosticRef: req.body?.diagnosticRef,
      });
      return res.status(201).json({ ticket: sanitizeTicketForCustomer(ticket) });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not create support ticket." });
    }
  });

  router.get("/support/tickets", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Sign in to view your support tickets." });
    const tickets = await supportStore.listByUser(caller.uid);
    return res.json({ tickets: tickets.map(sanitizeTicketForCustomer) });
  });

  router.post("/support/tickets/:id/reply", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const existing = await supportStore.get(req.params.id);
    if (!existing) return res.status(404).json({ error: "Ticket not found." });
    if (existing.userId !== caller.uid) {
      return res.status(403).json({ error: "You can only reply to your own support tickets." });
    }
    try {
      const updated = await appendTicketReply(supportStore, existing.id, {
        authorType: "customer",
        authorLabel: caller.email || "Customer",
        body: String(req.body?.body || ""),
      });
      return res.json({ ticket: updated ? sanitizeTicketForCustomer(updated) : null });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid reply." });
    }
  });

  router.post("/support/tickets/:id/rate", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const existing = await supportStore.get(req.params.id);
    if (!existing) return res.status(404).json({ error: "Ticket not found." });
    if (existing.userId !== caller.uid) {
      return res.status(403).json({ error: "You can only rate your own support tickets." });
    }
    const updated = await rateResolvedTicket(supportStore, existing.id, Number(req.body?.rating));
    return res.json({ ticket: updated ? sanitizeTicketForCustomer(updated) : null });
  });

  // ── Administrator Support Center (Strictly Admin-Authorized) ──────────────
  router.get("/admin/support/dashboard", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    const tickets = await supportStore.listAll();
    return res.json({
      metrics: computeSupportDashboardMetrics(tickets),
      tickets,
    });
  });

  router.post("/admin/support/tickets/:id/reply", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    try {
      const updated = await appendTicketReply(supportStore, req.params.id, {
        authorType: "admin",
        authorLabel: caller.email || "ThreadsWorks Admin",
        body: String(req.body?.body || ""),
        isInternalNote: Boolean(req.body?.isInternalNote),
        nextStatus: req.body?.status,
        nextPriority: req.body?.priority,
        resolution: req.body?.resolution,
      });
      if (!updated) return res.status(404).json({ error: "Ticket not found." });
      return res.json({ ticket: updated });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Invalid admin reply." });
    }
  });

  router.get("/admin/support/tickets/:id/copilot", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    if (!(await checkIsAdmin(caller.uid))) return res.status(403).json({ error: "Administrator access required." });
    const ticket = await supportStore.get(req.params.id);
    if (!ticket) return res.status(404).json({ error: "Ticket not found." });
    return res.json({ copilot: buildAdminCopilotDraft(ticket) });
  });

  // ── Intelligent Share Experience V2 ───────────────────────────────────────
  router.post("/share/create", async (req: Request, res: Response) => {
    if (!isShareV2Enabled()) return res.status(503).json({ error: "Share links are temporarily unavailable." });
    const caller = await resolveOptionalCaller(req);
    try {
      const snapshot = await createShareableSnapshot(shareStore, {
        ownerUid: caller?.uid || null,
        resourceType: req.body?.resourceType || "post",
        visibility: req.body?.visibility === "public" ? "public" : "unlisted",
        title: String(req.body?.title || ""),
        summary: req.body?.summary,
        contentBlocks: req.body?.contentBlocks,
        creatorDisplayName: req.body?.creatorDisplayName,
        showThreadsWorksAttribution: req.body?.showThreadsWorksAttribution,
        expiresInDays: req.body?.expiresInDays,
      });
      return res.status(201).json({
        snapshot,
        shareUrl: `/share/${snapshot.shareId}`,
        disclosure:
          snapshot.visibility === "unlisted"
            ? "Unlisted snapshot: anyone with this link can view this approved read-only snapshot. Excluded from search engines."
            : "Public read-only snapshot.",
      });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || "Could not create share link." });
    }
  });

  router.get("/share/mine", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const links = await shareStore.listByOwner(caller.uid);
      return res.json({ links });
    } catch {
      return res.status(503).json({ error: "Share links are temporarily unavailable." });
    }
  });

  router.post("/share/:shareId/revoke", async (req: Request, res: Response) => {
    const caller = await resolveOptionalCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    try {
      const result = await revokeShareSnapshot(shareStore, req.params.shareId, caller.uid);
      if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
      return res.json({ ok: true, revoked: true });
    } catch {
      return res.status(503).json({ error: "Could not confirm revocation. Please retry." });
    }
  });

  router.get("/share/:shareId", async (req: Request, res: Response) => {
    try {
      const result = await resolveActiveShareSnapshot(shareStore, req.params.shareId, true);
      if (result.status !== "ok") {
        return res.status(result.status === "not_found" ? 404 : 410).json({
          error:
            result.status === "revoked"
              ? "This shared link has been revoked by its creator."
              : result.status === "expired"
                ? "This shared link has expired."
                : "Shared snapshot not found.",
          status: result.status,
        });
      }
      if (result.snapshot.visibility === "unlisted") {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
      }
      const { ownerUid: _hiddenOwner, ...publicSafeSnapshot } = result.snapshot;
      return res.json({ snapshot: publicSafeSnapshot });
    } catch {
      return res.status(503).json({ error: "Shared snapshot is temporarily unavailable." });
    }
  });

  return router;
}
