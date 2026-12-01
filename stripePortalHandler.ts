import { Request, Response } from "express";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import fs from "fs";
import path from "path";
import {
  CommerceError,
  createBillingCustomerPortalSession,
} from "./server/billingCheckoutService";
import { resolveTrustedCheckoutOrigin } from "./stripeCheckoutHandler";

// Initialize admin app and db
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
  console.error("[STRIPE_PORTAL_INIT] Failed to read firebase-applet-config.json", e);
}

const adminApp = getApps().length === 0
  ? initializeApp({ projectId: firebaseProjectId })
  : getApp();

let defaultDb: Firestore | null = null;
try {
  defaultDb = getFirestore(adminApp, databaseId);
} catch (err) {
  console.warn("[STRIPE_PORTAL_INIT] Firestore Admin DB not directly available in server context:", err);
}

export interface LegacyStripePortalDeps {
  db?: Firestore | null;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean }>;
  stripe?: any;
  env?: NodeJS.ProcessEnv;
}

/**
 * Legacy Stripe Billing Portal endpoint (`/api/stripe/create-portal-session`).
 * Delegates strictly to `createBillingCustomerPortalSession`, enforcing verified
 * server-owned customer mappings (never email-only Stripe customer search) and trusted
 * return URLs.
 */
export async function handleLegacyPortalSession(
  req: Request,
  res: Response,
  deps: LegacyStripePortalDeps = {}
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

    const db = deps.db !== undefined ? deps.db : defaultDb;
    if (!db) {
      return res.status(503).json({ error: "Billing portal is temporarily unavailable." });
    }

    const env = deps.env ?? process.env;
    const trustedOrigin = resolveTrustedCheckoutOrigin(req, env);
    const result = await createBillingCustomerPortalSession(
      db,
      caller.uid,
      `${trustedOrigin}/pricing`,
      { stripe: deps.stripe, env }
    );

    return res.status(200).json({ url: result.url });
  } catch (err: unknown) {
    if (err instanceof CommerceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: "Failed to create Stripe portal session." });
  }
}

export async function createPortalSessionHandler(req: Request, res: Response) {
  return handleLegacyPortalSession(req, res);
}
