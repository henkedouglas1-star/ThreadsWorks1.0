import { Request, Response } from "express";
import { getStripe } from "./stripeServer";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { verifyFirebaseBearerToken } from "./server/verifiedFirebaseToken";
import { resolveTrustedAppOrigin } from "./server/threadsWorksBillingConfig";
import { resolveOwnedStripeCustomer } from "./server/stripeCustomerOwnership";
import fs from "fs";
import path from "path";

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

let db: any = null;
try {
  db = getFirestore(adminApp, databaseId);
} catch (err) {
  console.warn("[STRIPE_PORTAL_INIT] Firestore Admin DB not directly available in server context:", err);
}

export async function createPortalSessionHandler(req: Request, res: Response) {
  try {
    // 1. Verify user is authenticated using Firebase Authentication
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== "string" || !/^Bearer\s+\S+$/i.test(authHeader.trim())) {
      console.error("[STRIPE_PORTAL] Missing or invalid Authorization header.");
      return res.status(401).json({ error: "Unauthorized: Missing authentication token." });
    }

    const decodedToken = await verifyFirebaseBearerToken<any>(
      authHeader,
      token => getAdminAuth(adminApp).verifyIdToken(token)
    );
    if (!decodedToken) {
      console.error("[STRIPE_PORTAL] Firebase token verification failed.");
      return res.status(401).json({ error: "Unauthorized: Invalid authentication token." });
    }

    const userId = decodedToken?.uid || decodedToken?.user_id || decodedToken?.sub;
    const email = decodedToken?.email || "";
    if (!userId) {
      return res.status(400).json({ error: "Invalid User Identification in Auth Token." });
    }

    console.log(`[STRIPE_PORTAL] Generating customer billing portal for user: ${userId}`);
    const stripe = getStripe();

    // Client-writable profile fields and email-only matches cannot authorize billing access.
    const ownedCustomer = await resolveOwnedStripeCustomer(db, stripe, userId, email);
    const stripeCustomerId = ownedCustomer?.id || null;

    if (!stripeCustomerId) {
      console.error(`[STRIPE_PORTAL] No Stripe customer ID found for user ${userId}.`);
      return res.status(404).json({ error: "No billing profile found. Please subscribe first." });
    }

    const returnUrl = `${resolveTrustedAppOrigin(req.headers.origin)}/workspace`;

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: returnUrl,
    });

    console.log(`[STRIPE_PORTAL] Billing portal session created successfully: ${portalSession.url}`);
    return res.status(200).json({ url: portalSession.url });

  } catch (err: any) {
    console.error("[STRIPE_PORTAL] Error creating portal session:", err);
    return res.status(500).json({ error: err.message || "Failed to create Stripe portal session." });
  }
}
