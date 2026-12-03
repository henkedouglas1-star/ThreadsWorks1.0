/**
 * FunnelWorks page & lead-capture routes (Prompt 19).
 * - createPublicFunnelRouter: unauthenticated, published-page reads + consent-based sign-up + unsubscribe/confirm
 * - createOwnerFunnelRouter: mounted behind the ecosystem Firebase ID token middleware (req.caller)
 */
import { createHash } from "node:crypto";
import express from "express";
import type { Firestore } from "firebase-admin/firestore";
import {
  FunnelError,
  captureFunnelLead,
  confirmFunnelLead,
  createFunnelPage,
  getFunnelEmailProviderStatus,
  getFunnelPage,
  getFunnelStats,
  getPublicFunnelPage,
  listFunnelLeads,
  listFunnelPages,
  previewFollowUpSequence,
  renderFunnelPageHtml,
  setFunnelPagePublished,
  unsubscribeFunnelLead,
  updateFunnelPage
} from "./funnelPagesService";
import { OfferSalesError } from "./offerSalesService";

function sendFunnelError(res: express.Response, err: unknown, fallback: string) {
  if (err instanceof FunnelError || err instanceof OfferSalesError) {
    return res.status((err as any).status).json({ error: err.message, code: (err as any).code });
  }
  console.error("[FUNNELWORKS]", fallback, (err as any)?.message);
  return res.status(500).json({ error: fallback });
}

function visitorFingerprint(req: express.Request): string {
  const ip = String(req.ip || req.socket?.remoteAddress || "anon");
  const ua = String(req.get("User-Agent") || "").slice(0, 120);
  return createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 24);
}

export function createPublicFunnelRouter(db: Firestore) {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/:slug", async (req, res) => {
    try {
      return res.json({ success: true, page: await getPublicFunnelPage(db, req.params.slug) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not load this page.");
    }
  });

  router.post("/:slug/leads", async (req, res) => {
    try {
      const result = await captureFunnelLead(db, req.params.slug, req.body || {}, visitorFingerprint(req));
      return res.status(result.deduplicated ? 200 : 201).json({ success: true, ...result });
    } catch (err) {
      return sendFunnelError(res, err, "Sign-up could not be completed. Please try again.");
    }
  });

  router.post("/consent/unsubscribe", async (req, res) => {
    try {
      return res.json({ success: true, ...(await unsubscribeFunnelLead(db, String(req.body?.token || ""))) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not process the unsubscribe request.");
    }
  });

  router.post("/consent/confirm", async (req, res) => {
    try {
      return res.json({ success: true, ...(await confirmFunnelLead(db, String(req.body?.token || ""))) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not confirm the subscription.");
    }
  });

  return router;
}

export function createOwnerFunnelRouter(db: Firestore) {
  const router = express.Router();
  const uidOf = (req: express.Request) => (req as any).caller?.uid as string;

  router.get("/email-provider/status", (_req, res) => {
    return res.json({ success: true, provider: getFunnelEmailProviderStatus() });
  });

  router.get("/", async (req, res) => {
    try {
      return res.json({ success: true, pages: await listFunnelPages(db, uidOf(req)) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not list funnel pages.");
    }
  });

  router.post("/", async (req, res) => {
    try {
      return res.status(201).json({ success: true, page: await createFunnelPage(db, uidOf(req), req.body || {}) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not create funnel page.");
    }
  });

  router.get("/:id", async (req, res) => {
    try {
      return res.json({ success: true, page: await getFunnelPage(db, uidOf(req), req.params.id) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not load funnel page.");
    }
  });

  router.put("/:id", async (req, res) => {
    try {
      return res.json({ success: true, page: await updateFunnelPage(db, uidOf(req), req.params.id, req.body || {}) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not save funnel page.");
    }
  });

  router.post("/:id/publish", async (req, res) => {
    try {
      return res.json({ success: true, page: await setFunnelPagePublished(db, uidOf(req), req.params.id, true) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not publish funnel page.");
    }
  });

  router.post("/:id/unpublish", async (req, res) => {
    try {
      return res.json({ success: true, page: await setFunnelPagePublished(db, uidOf(req), req.params.id, false) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not unpublish funnel page.");
    }
  });

  router.get("/:id/preview-html", async (req, res) => {
    try {
      const page = await getFunnelPage(db, uidOf(req), req.params.id);
      res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
      return res.type("html").send(renderFunnelPageHtml(page));
    } catch (err) {
      return sendFunnelError(res, err, "Could not render preview.");
    }
  });

  router.get("/:id/sequence-preview", async (req, res) => {
    try {
      const page = await getFunnelPage(db, uidOf(req), req.params.id);
      return res.json({ success: true, ...previewFollowUpSequence(page) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not preview follow-up sequence.");
    }
  });

  router.get("/:id/leads", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    try {
      return res.json({ success: true, leads: await listFunnelLeads(db, uidOf(req), req.params.id) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not list leads.");
    }
  });

  router.get("/:id/stats", async (req, res) => {
    try {
      return res.json({ success: true, stats: await getFunnelStats(db, uidOf(req), req.params.id) });
    } catch (err) {
      return sendFunnelError(res, err, "Could not load funnel stats.");
    }
  });

  return router;
}
