import { Request, Response } from "express";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import fs from "fs";
import path from "path";
import {
  CommerceError,
  createBillingCheckoutSession,
} from "./server/billingCheckoutService";

// Initialize admin app and db if config is present
let firebaseProjectId = "studio-6594275665-9cb0f";
let databaseId = "(default)";

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    if (config.projectId) {
      firebaseProjectId = config.projectId;
    }
    if (config.firestoreDatabaseId) {
      databaseId = config.firestoreDatabaseId;
    }
  }
} catch (e) {
  console.error("[STRIPE_CHECKOUT_INIT] Failed to read firebase-applet-config.json", e);
}

const adminApp = getApps().length === 0
  ? initializeApp({ projectId: firebaseProjectId })
  : getApp();

let defaultDb: Firestore | null = null;
try {
  defaultDb = getFirestore(adminApp, databaseId);
} catch (err) {
  console.warn("[STRIPE_CHECKOUT_INIT] Firestore Admin DB not directly available in server context:", err);
}

export function resolveTrustedCheckoutOrigin(
  req: Request,
  env: NodeJS.ProcessEnv = process.env
): string {
  const configuredAppUrl = (env.APP_URL || env.VITE_APP_URL || "").trim();
  if (configuredAppUrl) {
    try {
      const parsed = new URL(configuredAppUrl);
      const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      if ((parsed.protocol === "https:" || (parsed.protocol === "http:" && isLocal)) && !parsed.username && !parsed.password) {
        return parsed.origin;
      }
    } catch {
      // Fall back to verified request host
    }
  }

  const host = req.get?.("host") || req.headers.host || "localhost:3000";
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = forwardedProto
    ? String(forwardedProto).split(",")[0].trim()
    : req.protocol || "https";
  const safeProto = proto === "http" && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ? "http" : "https";
  return `${safeProto}://${host}`;
}

export interface LegacyStripeCheckoutDeps {
  db?: Firestore | null;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean }>;
  stripe?: any;
  env?: NodeJS.ProcessEnv;
}

/**
 * Legacy ThreadsWorks Pro checkout endpoint (`/api/stripe/create-checkout-session`).
 * Delegates directly to the server-authoritative Universal Commerce checkout engine so
 * price allowlists, Stripe livemode checks, customer ownership isolation, and trusted
 * return origins are enforced uniformly without duplicate Stripe logic.
 */
export async function handleLegacyCheckoutSession(
  req: Request,
  res: Response,
  deps: LegacyStripeCheckoutDeps = {}
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized: Missing authentication token." });
    }

    const idToken = authHeader.slice(7).trim();
    const verifyToken =
      deps.verifyToken ??
      (async (token: string) => {
        const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
        return {
          uid: decoded.uid,
          email: decoded.email,
          email_verified: decoded.email_verified,
        };
      });

    let caller: { uid: string; email?: string; email_verified?: boolean };
    try {
      caller = await verifyToken(idToken);
    } catch {
      return res.status(401).json({ error: "Unauthorized: Invalid authentication token." });
    }

    if (!caller?.uid) {
      return res.status(400).json({ error: "Invalid User Identification in Auth Token." });
    }

    const { billingCycle } = req.body || {};
    if (billingCycle !== "monthly" && billingCycle !== "yearly") {
      return res.status(400).json({ error: "Invalid or missing billingCycle. Must be 'monthly' or 'yearly'." });
    }

    const db = deps.db !== undefined ? deps.db : defaultDb;
    if (!db) {
      return res.status(503).json({ error: "Billing service is temporarily unavailable." });
    }

    const env = deps.env ?? process.env;
    const trustedOrigin = resolveTrustedCheckoutOrigin(req, env);
    const verifiedEmail = caller.email_verified === true && caller.email ? caller.email : "";

    const result = await createBillingCheckoutSession(
      db,
      caller.uid,
      verifiedEmail,
      "threadsworks-pro",
      `${trustedOrigin}/pricing?checkout=success`,
      `${trustedOrigin}/pricing?checkout=cancel`,
      {
        billingInterval: billingCycle,
        stripe: deps.stripe,
        env,
      }
    );

    return res.status(200).json({ url: result.url, sessionId: result.sessionId });
  } catch (err: unknown) {
    if (err instanceof CommerceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: "Failed to create Stripe checkout session." });
  }
}

export async function createCheckoutSessionHandler(req: Request, res: Response) {
  return handleLegacyCheckoutSession(req, res);
}
