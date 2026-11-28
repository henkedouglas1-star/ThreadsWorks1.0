import { getStripe } from "../stripeServer";
import { getBillingRegistry } from "./billingRegistry";
import type { Firestore } from "firebase-admin/firestore";

export async function createBillingCheckoutSession(
  db: Firestore,
  userId: string,
  userEmail: string,
  planId: string,
  successUrl: string,
  cancelUrl: string
): Promise<{ sessionId: string; url: string }> {
  const stripe = getStripe();
  const registry = getBillingRegistry();
  const plan = registry.find(p => p.id === planId);

  if (!plan) {
    throw new Error(`Invalid plan or app subscription ID: ${planId}`);
  }

  // Resolve price ID from environment or default
  let priceId = process.env[plan.stripePriceIdEnv]?.trim() || plan.defaultPriceId;
  if (!priceId || !priceId.startsWith("price_")) {
    // If no test price ID exists in env, create a dynamic price or use fallback
    priceId = plan.defaultPriceId;
  }

  // Check if customer already exists for this user in Firestore
  let customerId: string | undefined;
  try {
    const userDoc = await db.collection("users").doc(userId).get();
    if (userDoc.exists) {
      customerId = userDoc.data()?.stripeCustomerId;
    }
  } catch (err) {
    console.warn(`[CHECKOUT] Could not fetch customer ID for user ${userId}:`, err);
  }

  const sessionParams: any = {
    payment_method_types: ["card"],
    mode: "subscription",
    line_items: [
      {
        price: priceId,
        quantity: 1,
      },
    ],
    success_url: `${successUrl}?session_id={CHECKOUT_SESSION_ID}&plan=${planId}`,
    cancel_url: cancelUrl,
    client_reference_id: userId,
    metadata: {
      userId,
      planId,
      appId: plan.appId || "",
    },
    subscription_data: {
      metadata: {
        userId,
        planId,
        appId: plan.appId || "",
      },
    },
  };

  if (customerId) {
    sessionParams.customer = customerId;
  } else if (userEmail) {
    sessionParams.customer_email = userEmail;
  }

  const session = await stripe.checkout.sessions.create(sessionParams);

  if (!session.id || !session.url) {
    throw new Error("Failed to create Stripe Checkout session.");
  }

  // Store checkout intent in Firestore for audit / verification
  await db.collection("stripe_checkout_intents").doc(session.id).set({
    sessionId: session.id,
    userId,
    planId,
    appId: plan.appId || null,
    createdAt: new Date().toISOString(),
    status: "created",
    livemode: session.livemode,
  });

  return {
    sessionId: session.id,
    url: session.url,
  };
}

export async function createBillingCustomerPortalSession(
  db: Firestore,
  userId: string,
  returnUrl: string
): Promise<{ url: string }> {
  const stripe = getStripe();
  const userDoc = await db.collection("users").doc(userId).get();
  
  if (!userDoc.exists || !userDoc.data()?.stripeCustomerId) {
    throw new Error("No active Stripe customer found for this user account.");
  }

  const customerId = userDoc.data()?.stripeCustomerId;
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });

  return { url: session.url };
}
