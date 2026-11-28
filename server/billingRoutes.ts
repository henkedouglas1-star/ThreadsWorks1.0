import express, { Request, Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { getBillingRegistry } from "./billingRegistry";
import { getUserEntitlements } from "./entitlementService";
import { createBillingCheckoutSession, createBillingCustomerPortalSession } from "./billingCheckoutService";

export function createBillingRouter(db: Firestore): express.Router {
  const router = express.Router();

  // 1. Get public billing catalog and configuration
  router.get("/config", (_req: Request, res: Response) => {
    try {
      const registry = getBillingRegistry();
      res.json({
        success: true,
        plans: registry,
        mode: process.env.MEMBERSHIP_STRIPE_MODE || "test"
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Get user entitlements (active subscriptions and accessible apps)
  router.get("/entitlements", async (req: Request, res: Response) => {
    try {
      const userId = (req.query.userId as string) || req.headers["x-user-id"] || "anonymous";
      const entitlements = await getUserEntitlements(db, String(userId));
      res.json({ success: true, entitlements });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Create Stripe Checkout Session
  router.post("/checkout", async (req: Request, res: Response) => {
    try {
      const { userId, userEmail, planId, successUrl, cancelUrl } = req.body;
      if (!userId || !planId) {
        return res.status(400).json({ success: false, error: "userId and planId are required." });
      }

      const host = req.get("host") || "localhost:3000";
      const proto = req.protocol || "http";
      const defaultSuccess = `${proto}://${host}/workspace?checkout=success`;
      const defaultCancel = `${proto}://${host}/workspace?checkout=cancel`;

      const result = await createBillingCheckoutSession(
        db,
        userId,
        userEmail || "creator@contentpaysus.com",
        planId,
        successUrl || defaultSuccess,
        cancelUrl || defaultCancel
      );

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error("[BILLING_CHECKOUT_ROUTE_ERROR]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Create Stripe Customer Portal Session
  router.post("/portal", async (req: Request, res: Response) => {
    try {
      const { userId, returnUrl } = req.body;
      if (!userId) {
        return res.status(400).json({ success: false, error: "userId is required." });
      }

      const host = req.get("host") || "localhost:3000";
      const proto = req.protocol || "http";
      const defaultReturn = `${proto}://${host}/workspace`;

      const result = await createBillingCustomerPortalSession(
        db,
        userId,
        returnUrl || defaultReturn
      );

      res.json({ success: true, ...result });
    } catch (err: any) {
      console.error("[BILLING_PORTAL_ROUTE_ERROR]:", err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. Founder Monetization Dashboard Stats
  router.get("/founder-stats", async (_req: Request, res: Response) => {
    try {
      const subSnapshot = await db.collection("stripe_subscriptions").where("active", "==", true).get();
      const subscriptions = subSnapshot.docs.map(doc => doc.data());

      const registry = getBillingRegistry();
      let mrrCents = 0;
      const appSubCounts: Record<string, number> = {};
      let bundleSubCount = 0;
      let clubSubCount = 0;
      let proSubCount = 0;

      subscriptions.forEach(sub => {
        const plan = registry.find(p => p.id === sub.planId);
        if (plan) {
          mrrCents += plan.monthlyCents;
          if (plan.type === "bundle") bundleSubCount++;
          else if (plan.type === "club") clubSubCount++;
          else if (plan.type === "pro") proSubCount++;
          else if (plan.appId) {
            appSubCounts[plan.appId] = (appSubCounts[plan.appId] || 0) + 1;
          }
        }
      });

      res.json({
        success: true,
        stats: {
          activeSubscriptionsCount: subscriptions.length,
          mrrDollars: mrrCents / 100,
          bundleSubCount,
          clubSubCount,
          proSubCount,
          appSubCounts,
          totalEcosystemApps: 20
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
