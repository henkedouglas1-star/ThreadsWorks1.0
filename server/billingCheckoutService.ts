import { createHash, randomUUID } from "node:crypto";
import { getStripe } from "../stripeServer";
import type { Firestore } from "firebase-admin/firestore";
import { resolveOwnedStripeCustomer } from "./stripeCustomerOwnership";
import { resolveTrustedAppOrigin } from "./threadsWorksBillingConfig";

export class BillingCheckoutError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "BillingCheckoutError";
  }
}

const CHECKOUT_LOCK_TTL_MS = 5 * 60 * 1000;

export function isConfiguredProductWorksPrice(price: any, priceId: string, mode: "test" | "live"): boolean {
  return price?.id === priceId && price.active === true && price.livemode === (mode === "live") &&
    price.currency === "usd" && price.unit_amount === 900 && price.recurring?.interval === "month" &&
    price.recurring?.interval_count === 1;
}

/** Atomically reserves a single plan checkout and rejects existing active access. */
export async function claimProductWorksCheckout(db: Firestore, userId: string, livemode: boolean, now = Date.now()) {
  const userKey = createHash("sha256").update(userId).digest("hex");
  const lockRef = db.collection("billing_checkout_locks").doc(`${userKey}_app_productworks`);
  const activeQuery = db.collection("stripe_subscriptions").where("userId", "==", userId);
  const idempotencyKey = randomUUID();
  await db.runTransaction(async tx => {
    const [lock, subscriptions] = await Promise.all([tx.get(lockRef), tx.get(activeQuery)]);
    if (lock.exists && Number(lock.data()?.expiresAt) > now) {
      throw new BillingCheckoutError("A ProductWorks checkout is already in progress.", 409);
    }
    const alreadyActive = subscriptions.docs.some(doc => {
      const data = doc.data();
      return data.userId === userId && data.planId === "app-productworks" && data.active === true &&
        data.status === "active" && data.livemode === livemode;
    });
    if (alreadyActive) throw new BillingCheckoutError("ProductWorks is already active on this account.", 409);
    tx.set(lockRef, { userId, planId: "app-productworks", livemode, idempotencyKey, expiresAt: now + CHECKOUT_LOCK_TTL_MS });
  });
  return {
    idempotencyKey,
    async release() {
      await db.runTransaction(async tx => {
        const lock = await tx.get(lockRef);
        if (lock.data()?.idempotencyKey === idempotencyKey) tx.delete(lockRef);
      });
    }
  };
}

export async function createBillingCheckoutSession(
  db: Firestore,
  userId: string,
  userEmail: string,
  planId: string,
  requestOrigin: unknown
): Promise<{ sessionId: string; url: string }> {
  // Other individual-app prices are intentionally unavailable until their offers are configured.
  if (planId !== "app-productworks") {
    throw new BillingCheckoutError("This plan is not currently available for purchase.", 400);
  }
  if (!userId || userId.includes("/") || userId === "anonymous") {
    throw new BillingCheckoutError("Authentication required.", 401);
  }
  const mode = process.env.MEMBERSHIP_STRIPE_MODE;
  if (mode !== "test" && mode !== "live") {
    throw new BillingCheckoutError("Billing is not configured.", 503);
  }
  const priceId = process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID?.trim();
  if (!priceId || !/^price_[A-Za-z0-9]+$/.test(priceId)) {
    throw new BillingCheckoutError("ProductWorks billing is not configured.", 503);
  }

  const stripe = getStripe();
  let price: any;
  try {
    price = await stripe.prices.retrieve(priceId);
  } catch {
    throw new BillingCheckoutError("ProductWorks billing is temporarily unavailable.", 503);
  }
  const livemode = mode === "live";
  if (!isConfiguredProductWorksPrice(price, priceId, mode)) {
    throw new BillingCheckoutError("ProductWorks billing configuration is invalid.", 503);
  }

  const checkout = await claimProductWorksCheckout(db, userId, livemode);
  try {
    const customer = await resolveOwnedStripeCustomer(db, stripe, userId, userEmail);
    const origin = resolveTrustedAppOrigin(requestOrigin);
    const session = await stripe.checkout.sessions.create({
      ...(customer ? { customer: customer.id } : { customer_email: userEmail || undefined }),
      payment_method_types: ["card"],
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/workspace?checkout=success`,
      cancel_url: `${origin}/workspace?checkout=cancel`,
      client_reference_id: userId,
      metadata: { userId, planId, appId: "productworks" },
      subscription_data: { metadata: { userId, planId, appId: "productworks" } }
    }, { idempotencyKey: checkout.idempotencyKey });

    if (!session.id || !session.url || session.livemode !== livemode) {
      throw new BillingCheckoutError("Failed to create ProductWorks checkout.", 503);
    }
    await db.collection("stripe_checkout_intents").doc(session.id).set({
      sessionId: session.id, userId, planId, appId: "productworks", createdAt: new Date().toISOString(),
      status: "created", livemode: session.livemode
    });
    return { sessionId: session.id, url: session.url };
  } finally {
    await checkout.release();
  }
}

export async function createBillingCustomerPortalSession(
  db: Firestore,
  userId: string,
  requestOrigin: unknown
): Promise<{ url: string }> {
  if (!userId || userId.includes("/") || userId === "anonymous") {
    throw new BillingCheckoutError("Authentication required.", 401);
  }
  const mode = process.env.MEMBERSHIP_STRIPE_MODE;
  if (mode !== "test" && mode !== "live") throw new BillingCheckoutError("Billing is not configured.", 503);
  const stripe = getStripe();
  const customer = await resolveOwnedStripeCustomer(db, stripe, userId);
  if (!customer || customer.livemode !== (mode === "live")) {
    throw new BillingCheckoutError("No verified billing profile found for this account.", 404);
  }
  const session = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: `${resolveTrustedAppOrigin(requestOrigin)}/workspace`
  });
  return { url: session.url };
}
