import { Request, Response } from "express";
import { getStripe } from "./stripeServer";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { verifyFirebaseBearerToken } from "./server/verifiedFirebaseToken";
import { resolveConfiguredThreadsWorksPrice, resolveTrustedAppOrigin, type ThreadsWorksBillingCycle } from "./server/threadsWorksBillingConfig";
import { resolveOwnedStripeCustomer } from "./server/stripeCustomerOwnership";
import fs from "fs";
import path from "path";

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

let db: any = null;
try {
  db = getFirestore(adminApp, databaseId);
} catch (err) {
  console.warn("[STRIPE_CHECKOUT_INIT] Firestore Admin DB not directly available in server context:", err);
}

export async function createCheckoutSessionHandler(req: Request, res: Response) {
  try {
    // 1. Verify user is authenticated using Firebase Authentication
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== "string" || !/^Bearer\s+\S+$/i.test(authHeader.trim())) {
      console.error("[STRIPE_CHECKOUT] Missing or invalid Authorization header.");
      return res.status(401).json({ error: "Unauthorized: Missing authentication token." });
    }

    const decodedToken = await verifyFirebaseBearerToken<any>(
      authHeader,
      token => getAdminAuth(adminApp).verifyIdToken(token)
    );
    if (!decodedToken) {
      console.error("[STRIPE_CHECKOUT] Firebase token verification failed.");
      return res.status(401).json({ error: "Unauthorized: Invalid authentication token." });
    }

    const userId = decodedToken?.uid || decodedToken?.user_id || decodedToken?.sub;
    const email = decodedToken?.email || "";

    if (!userId) {
      return res.status(400).json({ error: "Invalid User Identification in Auth Token." });
    }

    // Parse and validate billingCycle
    const { billingCycle } = req.body;
    if (!billingCycle || (billingCycle !== "monthly" && billingCycle !== "yearly")) {
      console.error(`[STRIPE_CHECKOUT] Invalid or missing billingCycle: ${billingCycle}`);
      return res.status(400).json({ error: "Invalid or missing billingCycle. Must be 'monthly' or 'yearly'." });
    }

    const stripe = getStripe();
    const cleanOrigin = resolveTrustedAppOrigin(req.headers.origin);
    let priceId: string;
    try {
      // Check the exact approved recurring price before creating Stripe customers or sessions.
      priceId = await resolveConfiguredThreadsWorksPrice(stripe, billingCycle as ThreadsWorksBillingCycle);
    } catch (priceErr) {
      console.error("[STRIPE_CHECKOUT] Configured plan price is unavailable or invalid.", priceErr);
      return res.status(503).json({ error: "This billing option is temporarily unavailable. Please try again later." });
    }

    // 2. Resolve only a server-mapped or UID-verified Stripe customer.
    let customerId: string | null = null;
    const ownedCustomer = await resolveOwnedStripeCustomer(db, stripe, userId, email);
    if (ownedCustomer) customerId = ownedCustomer.id;

    // If customer exists, check for an existing active subscription directly on Stripe
    if (customerId) {
      try {
        const activeSubs = await stripe.subscriptions.list({
          customer: customerId,
          status: "active",
          limit: 1,
        });

        if (activeSubs.data.length > 0) {
          console.log(`[STRIPE_CHECKOUT] Customer ${customerId} already has an active subscription. Redirecting to Customer Portal.`);
          try {
            const portalSession = await stripe.billingPortal.sessions.create({
              customer: customerId,
              return_url: `${cleanOrigin}/`,
            });
            return res.status(200).json({ url: portalSession.url });
          } catch (portalErr: any) {
            console.warn("[STRIPE_CHECKOUT] Failed to generate portal session for active sub, proceeding with checkout:", portalErr.message);
          }
        }
      } catch (subErr: any) {
        console.warn("[STRIPE_CHECKOUT] Error checking active Stripe subscriptions:", subErr.message);
      }
    }

    // Create Customer on Stripe if none exists
    if (!customerId) {
      try {
        console.log(`[STRIPE_CHECKOUT] Creating new Stripe customer for user: ${userId} (${email})`);
        const customer = await stripe.customers.create({
          email: email || undefined,
          metadata: {
            firebaseUid: userId,
            userId: userId,
          },
        });
        customerId = customer.id;
      } catch (createCustErr: any) {
        console.error("[STRIPE_CHECKOUT] Failed to create customer on Stripe:", createCustErr);
        return res.status(500).json({ error: `Stripe Customer Registration Failed: ${createCustErr.message}` });
      }
    }

    // Optional Firestore caching (non-blocking)
    if (db && customerId) {
      try {
        await db.collection("stripe_customers_by_user").doc(userId).set({
          customerId,
          email,
          updatedAt: new Date().toISOString(),
        }, { merge: true });

        await db.collection("users").doc(userId).set({
          stripeCustomerId: customerId,
          updatedAt: new Date().toISOString(),
        }, { merge: true });
      } catch (saveErr: any) {
        console.warn("[STRIPE_CHECKOUT] Optional Firestore save bypassed:", saveErr.message);
      }
    }

    // Check for partner referral attribution from request or user profile
    let partnerId = req.body.partnerId || null;
    let referralCode = req.body.referralCode || null;

    if (db && (!partnerId || !referralCode)) {
      try {
        const userDoc = await db.collection("users").doc(userId).get();
        if (userDoc.exists) {
          const uData = userDoc.data();
          if (!partnerId && uData?.referredBy) partnerId = uData.referredBy;
          if (!referralCode && uData?.referralCode) referralCode = uData.referralCode;
        }
      } catch (err: any) {
        console.warn("[STRIPE_CHECKOUT] Error reading user referral metadata:", err.message);
      }
    }

    // 4. Create the Stripe Checkout Session
    console.log(`[STRIPE_CHECKOUT] Creating Stripe Checkout Session for customer: ${customerId}, price: ${priceId}, partner: ${partnerId || 'none'}`);
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      payment_method_types: ["card"],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: "subscription",
      success_url: `${cleanOrigin}/?checkout=success`,
      cancel_url: `${cleanOrigin}/?checkout=cancelled`,
      metadata: {
        firebaseUid: userId,
        userId: userId,
        email,
        priceId: priceId || "",
        billingCycle,
        partnerId: partnerId || "",
        referralCode: referralCode || "",
      },
      subscription_data: {
        metadata: {
          userId,
          firebaseUid: userId,
          email,
          priceId: priceId || "",
          billingCycle,
          partnerId: partnerId || "",
          referralCode: referralCode || "",
        }
      }
    });

    // If customer has a partner, update partner_customers with stripeCustomerId
    if (db && partnerId && customerId) {
      try {
        await db.collection("partner_customers").doc(`cust_${partnerId}_${userId}`).set({
          stripeCustomerId: customerId,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (e: any) {
        console.warn("[STRIPE_CHECKOUT] Non-blocking partner_customers sync warning:", e.message);
      }
    }

    console.log(`[STRIPE_CHECKOUT] Checkout Session created successfully. ID: ${session.id}`);
    return res.status(200).json({ url: session.url });

  } catch (err: any) {
    console.error("[STRIPE_CHECKOUT] Fatal error in createCheckoutSessionHandler:", err);
    return res.status(500).json({ error: `Stripe Checkout Session Initiation failed: ${err.message}` });
  }
}
