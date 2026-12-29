import express, { Request, Response } from "express";
import { getAuth } from "firebase-admin/auth";
import { hasOwnerEntitlement } from "./ownerEntitlement";
import type { Firestore } from "firebase-admin/firestore";
import {
  FREE_PLAN_ALLOWANCES,
  getBillingRegistry,
  getCommerceCatalog,
  resolveStripeMode,
} from "./billingRegistry";
import {
  getUserCommerceSummary,
  getUserEntitlements,
  getUserPurchases,
} from "./entitlementService";
import {
  CommerceError,
  createBillingCheckoutSession,
  createBillingCustomerPortalSession,
  getCheckoutSessionStatus,
} from "./billingCheckoutService";
import {
  FREE_MONTHLY_GENERATION_LIMIT,
  getCurrentMonthPeriodKey,
  getGenerationUsage,
} from "./generationLimitService";
import type { CommercePlanDefinition, CommerceUsageSnapshot } from "../src/types/commerce";

export interface BillingRouterOptions {
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean }>;
  stripe?: any;
  env?: NodeJS.ProcessEnv;
  extraPlans?: readonly CommercePlanDefinition[];
}

function sendCommerceError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof CommerceError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }
  const message = err instanceof Error && err.message ? err.message : fallbackMessage;
  return res.status(500).json({
    success: false,
    code: "STRIPE_CHECKOUT_ERROR",
    error: message,
  });
}

export function createBillingRouter(
  db: Firestore,
  options: BillingRouterOptions = {}
): express.Router {
  const router = express.Router();
  const env = options.env ?? process.env;
  const extraPlans = options.extraPlans ?? [];
  const verifyToken =
    options.verifyToken ??
    (async (token: string) => {
      // Use standard verifyIdToken(token) without checkRevoked=true so IAM-restricted
      // runtimes never falsely reject valid Firebase ID tokens.
      const decoded = await getAuth().verifyIdToken(token);
      return {
        uid: decoded.uid,
        email: decoded.email,
        email_verified: decoded.email_verified,
      };
    });

  // 1. Public sanitized billing catalog and configuration (zero secrets)
  router.get("/config", (req: Request, res: Response) => {
    try {
      const includeComingSoon = req.query.includeComingSoon === "true";
      const catalog = getCommerceCatalog({ env, includeComingSoon, extraPlans });
      res.json({
        success: true,
        plans: catalog,
        freeAllowances: FREE_PLAN_ALLOWANCES,
        mode: resolveStripeMode(env),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // All account-scoped routes require verified Firebase authentication
  router.use(async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        code: "AUTH_REQUIRED",
        error: "Please sign in to access subscriptions and billing.",
      });
    }
    try {
      const caller = await verifyToken(token);
      if (!caller?.uid) {
        return res.status(401).json({
          success: false,
          code: "AUTH_REQUIRED",
          error: "Invalid authentication token.",
        });
      }
      res.locals.billingCaller = caller;
      next();
    } catch {
      return res.status(401).json({
        success: false,
        code: "AUTH_REQUIRED",
        error: "Your session has expired or could not be verified. Please sign in again.",
      });
    }
  });

  // 2. Full authenticated commerce snapshot (subscriptions + available plans + purchase history + entitlements)
  router.get("/summary", async (req: Request, res: Response) => {
    try {
      const userId = res.locals.billingCaller.uid;
      const requestedUserId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
      if (requestedUserId && requestedUserId !== userId) {
        return res.status(403).json({
          success: false,
          code: "FORBIDDEN",
          error: "You can only view your own subscription summary.",
        });
      }
      const includeComingSoon = req.query.includeComingSoon === "true";
      const summary = await getUserCommerceSummary(db, String(userId), {
        env,
        extraPlans,
        includeComingSoon,
      });

      // Attach server-authoritative monthly usage snapshot (non-blocking if Firestore mock lacks usage doc)
      let usageSnapshot: CommerceUsageSnapshot | undefined;
      try {
        const callerEmail = res.locals.billingCaller?.email;
        const rawUsage = await getGenerationUsage(db, String(userId), callerEmail);
        const now = new Date();
        const nextMonthReset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
        const isUnlimited = Boolean(
          rawUsage.isPro ||
          summary.entitlements.isProSubscriber ||
          summary.entitlements.isBundleSubscriber ||
          summary.entitlements.isOwner
        );
        const limit = FREE_MONTHLY_GENERATION_LIMIT;
        const used = Math.max(0, Number(rawUsage.used || 0));
        const remaining = isUnlimited ? limit : Math.max(0, limit - used);
        const pct = isUnlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
        usageSnapshot = {
          periodKey: rawUsage.period || getCurrentMonthPeriodKey(now),
          postsUsed: used,
          postsLimit: limit,
          postsRemaining: remaining,
          postsPercentage: pct,
          isUnlimited,
          resetDateIso: nextMonthReset.toISOString(),
          scheduledPostsPerDayLimit: FREE_PLAN_ALLOWANCES.scheduledPostsPerDay,
          productWorksFreeLimit: FREE_PLAN_ALLOWANCES.productWorksGenerationsPerMonth,
        };
      } catch {
        // Non-blocking fallback
      }

      res.json({
        success: true,
        summary: usageSnapshot ? { ...summary, usage: usageSnapshot } : summary,
      });
    } catch (err) {
      sendCommerceError(res, err, "Unable to load subscription summary.");
    }
  });

  // 3. Get user entitlements (active subscriptions and accessible apps)
  router.get("/entitlements", async (req: Request, res: Response) => {
    try {
      const userId = res.locals.billingCaller.uid;
      const requestedUserId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
      if (requestedUserId && requestedUserId !== userId) {
        return res.status(403).json({
          success: false,
          code: "FORBIDDEN",
          error: "You can only view your own entitlements.",
        });
      }
      const entitlements = await getUserEntitlements(db, String(userId), { env, extraPlans });
      res.json({ success: true, entitlements });
    } catch (err) {
      sendCommerceError(res, err, "Unable to verify entitlements.");
    }
  });

  // 4. Verified purchase history (strictly owner-isolated)
  router.get("/purchases", async (req: Request, res: Response) => {
    try {
      const userId = res.locals.billingCaller.uid;
      const requestedUserId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
      if (requestedUserId && requestedUserId !== userId) {
        return res.status(403).json({
          success: false,
          code: "FORBIDDEN",
          error: "You can only view your own purchase history.",
        });
      }
      const purchases = await getUserPurchases(db, String(userId), { env, extraPlans });
      res.json({ success: true, purchases });
    } catch (err) {
      sendCommerceError(res, err, "Unable to load purchase history.");
    }
  });

  // 5. Checkout confirmation status (server-verified; never grants access from URL params)
  router.get("/session-status", async (req: Request, res: Response) => {
    try {
      const userId = res.locals.billingCaller.uid;
      const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId.trim() : "";
      const status = await getCheckoutSessionStatus(db, String(userId), sessionId, {
        env,
        extraPlans,
      });
      res.json({ success: true, ...status });
    } catch (err) {
      sendCommerceError(res, err, "Unable to verify checkout status.");
    }
  });

  // 6. Create Stripe Checkout Session
  router.post("/checkout", async (req: Request, res: Response) => {
    try {
      const { planId, billingInterval, successUrl, cancelUrl, idempotencyKey } = req.body || {};
      const { uid: userId, email: userEmail } = res.locals.billingCaller;
      if (!userId || typeof planId !== "string" || !planId.trim()) {
        return res.status(400).json({
          success: false,
          code: "INVALID_PLAN_ID",
          error: "A valid planId is required to start checkout.",
        });
      }

      const host = req.get("host") || "localhost:3000";
      const proto = req.headers["x-forwarded-proto"]
        ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim()
        : req.protocol || "http";
      const defaultSuccess = `${proto}://${host}/pricing?checkout=success`;
      const defaultCancel = `${proto}://${host}/pricing?checkout=cancel`;

      const normalizedInterval =
        billingInterval === "yearly" || billingInterval === "monthly" || billingInterval === "one_time"
          ? billingInterval
          : "monthly";

      const result = await createBillingCheckoutSession(
        db,
        userId,
        userEmail || "",
        planId.trim(),
        typeof successUrl === "string" && successUrl.trim() ? successUrl.trim() : defaultSuccess,
        typeof cancelUrl === "string" && cancelUrl.trim() ? cancelUrl.trim() : defaultCancel,
        {
          billingInterval: normalizedInterval,
          idempotencyKey: typeof idempotencyKey === "string" && idempotencyKey.trim() ? idempotencyKey.trim() : undefined,
          stripe: options.stripe,
          env,
          extraPlans,
        }
      );

      res.json({ success: true, ...result });
    } catch (err) {
      console.error("[BILLING_CHECKOUT_ROUTE_ERROR]:", err);
      sendCommerceError(res, err, "Unable to initiate Stripe checkout.");
    }
  });

  // 7. Create Stripe Customer Portal Session
  router.post("/portal", async (req: Request, res: Response) => {
    try {
      const { returnUrl } = req.body || {};
      const userId = res.locals.billingCaller.uid;
      const host = req.get("host") || "localhost:3000";
      const proto = req.headers["x-forwarded-proto"]
        ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim()
        : req.protocol || "http";
      const defaultReturn = `${proto}://${host}/pricing`;

      const result = await createBillingCustomerPortalSession(
        db,
        userId,
        typeof returnUrl === "string" && returnUrl.trim() ? returnUrl.trim() : defaultReturn,
        { stripe: options.stripe, env }
      );

      res.json({ success: true, ...result });
    } catch (err) {
      console.error("[BILLING_PORTAL_ROUTE_ERROR]:", err);
      sendCommerceError(res, err, "Unable to open Stripe Billing Portal.");
    }
  });

  // 8. Founder Monetization Dashboard Stats
  router.get("/founder-stats", async (_req: Request, res: Response) => {
    try {
      const caller = res.locals.billingCaller;
      if (!(await hasOwnerEntitlement(caller.uid, env))) {
        return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Founder access required." });
      }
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
          totalEcosystemApps: 20,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  return router;
}
