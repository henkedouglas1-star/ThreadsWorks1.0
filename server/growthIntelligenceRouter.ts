import { readRecordedInvoiceTotals } from "./growthIntelligenceRevenue";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import express from "express";
import { createGrowthIntelligenceService } from "./growthIntelligenceService";

export function createGrowthIntelligenceRouter(auth: Auth | null, db: Firestore | null) {
  const router = express.Router();
  const adminUid = process.env.GROWTH_INTELLIGENCE_ADMIN_UID?.trim();
  const overview = createGrowthIntelligenceService({
    env: process.env,
    verify: async token => {
      if (!auth) throw new Error("Authentication unavailable");
      // Check token revocation on every request, including cache hits.
      const identity = await auth.verifyIdToken(token, true);
      return { uid: identity.uid, admin: identity.admin === true };
    },
    readThreads: async () => {
      if (!db || !adminUid) throw new Error("Threads unavailable");
      const snapshot = await db.collection("analytics_account").doc(adminUid).get();
      if (!snapshot.exists) throw new Error("Threads unavailable");
      const data = snapshot.data() || {};
      return Object.fromEntries(["followersCount", "views", "replies", "profileViews", "clicks"].map(key => [key, typeof data[key] === "number" ? data[key] : null]));
    },
    readRevenue: async () => {
      if (!db) throw new Error("Revenue unavailable");
      return readRecordedInvoiceTotals(db);
    },
    audit: outcome => console.info(JSON.stringify({ event: "growth_intelligence_overview", outcome })),
  });

  // GET only; no cookie authentication or publishing/mutation endpoints.
  router.get("/overview", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("Vary", "Authorization");
    const result = await overview(req.get("Authorization") || "");
    return res.status(result.status).json(result.body);
  });
  return router;
}
