import { getStripe } from "../stripeServer";
import { identifyMembershipPrice } from "./membershipPaymentService";
import { randomBytes } from "node:crypto";
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { MEMBERSHIP_PLANS } from "../src/data/membershipCatalog";
import { configuredMembershipPrices, type NewMembershipId } from "./membershipPaymentService";

import { MEMBERSHIP_STRIPE_IDS } from "./membershipStripeConfig";
import { resolveTrustedAppOrigin } from "./threadsWorksBillingConfig";

export const MEMBERSHIP_INTENT_COLLECTION = "membership_checkout_intents";
export const MEMBERSHIP_LOCK_COLLECTION = "membership_checkout_locks";
const INTENT_TTL_MS = 25 * 60 * 60 * 1000;

export class MembershipCheckoutError extends Error {
  constructor(message: string, readonly status = 503) {
    super(message);
    this.name = "MembershipCheckoutError";
  }
}

export function membershipCheckoutLockId(userId: string): string {
  return createHash("sha256").update(userId).digest("hex");
}

export function membershipLinkId(planId: NewMembershipId): string | undefined {
  return (planId === "contentpaysclub" ? process.env.STRIPE_CLUB_PAYMENT_LINK_ID : process.env.STRIPE_BUNDLE_PAYMENT_LINK_ID)?.trim() || MEMBERSHIP_STRIPE_IDS[planId].paymentLinkId;
}

// Call only after authenticating the user server-side. Never accept a UID,
// payment link, price, or return destination supplied by the browser.
export async function createMembershipCheckoutIntent(
  db: Firestore,
  userId: string,
  planId: NewMembershipId,
  now = Date.now(),
  requestOrigin?: unknown,
  stripeOverride?: any
) {
  if (!userId || userId.includes("/") || userId === "anonymous") throw new MembershipCheckoutError("Authentication required.", 401);
  if (planId !== "contentpaysclub" && planId !== "contentpaysbundle") throw new MembershipCheckoutError("Unknown membership.", 400);
  if (process.env.MEMBERSHIP_CHECKOUT_ENABLED !== "true") throw new MembershipCheckoutError("Membership checkout is not available yet.", 503);
  const plan = MEMBERSHIP_PLANS.find(p => p.id === planId);
  const priceId = configuredMembershipPrices()[planId];
  const live = process.env.MEMBERSHIP_STRIPE_MODE;
  if (!plan || !priceId?.startsWith("price_") || (live !== "test" && live !== "live")) throw new MembershipCheckoutError("Membership billing is not configured.", 503);
  const stripe = stripeOverride || getStripe();
  let price: any;
  try { price = await stripe.prices.retrieve(priceId); }
  catch { throw new MembershipCheckoutError("Membership billing is temporarily unavailable.", 503); }
  if (price?.id !== priceId || !price.active || price.livemode !== (live === "live") ||
      identifyMembershipPrice(price, configuredMembershipPrices()) !== planId) {
    throw new MembershipCheckoutError("Stripe membership configuration does not match the approved offer.", 503);
  }

  const reference = "mbr_" + randomBytes(32).toString("hex");
  const lockRef = db.collection(MEMBERSHIP_LOCK_COLLECTION).doc(membershipCheckoutLockId(userId));
  const intentRef = db.collection(MEMBERSHIP_INTENT_COLLECTION).doc(reference);
  const activeSubscriptions = db.collection("membership_subscriptions").where("userId", "==", userId);
  const initialExpiresAt = now + INTENT_TTL_MS;
  let existingCheckout: { url: string; expiresAt: number } | null = null;
  await db.runTransaction(async tx => {
    const [lock, subscriptions] = await Promise.all([tx.get(lockRef), tx.get(activeSubscriptions)]);
    if (lock.exists && Number(lock.data()?.expiresAt) > now) {
      const data = lock.data() || {};
      if (data.userId === userId && data.planId === planId && data.status === "ready" && typeof data.checkoutUrl === "string") {
        existingCheckout = { url: data.checkoutUrl, expiresAt: Number(data.expiresAt) };
        return;
      }
      throw new MembershipCheckoutError("A membership checkout is already in progress.", 409);
    }
    const hasActiveMembership = subscriptions.docs.some((doc: any) => {
      const data = doc.data();
      return data.userId === userId && data.active === true && data.status === "active" &&
        data.livemode === (live === "live") && (data.planId === "contentpaysclub" || data.planId === "contentpaysbundle");
    });
    if (hasActiveMembership) throw new MembershipCheckoutError("An active membership already exists on this account.", 409);
    tx.create(intentRef, { userId, planId, reference, priceId, livemode: live === "live", createdAt: now, expiresAt: initialExpiresAt, status: "creating" });
    tx.set(lockRef, { userId, planId, reference, livemode: live === "live", expiresAt: initialExpiresAt, status: "creating" });
  });
  if (existingCheckout) return existingCheckout;

  let session: any;
  try {
    const origin = resolveTrustedAppOrigin(requestOrigin);
    session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/workspace?section=memberships&membership=success`,
      cancel_url: `${origin}/workspace?section=memberships&membership=cancelled`,
      client_reference_id: reference,
      metadata: { userId, planId },
      subscription_data: { metadata: { userId, planId } }
    }, { idempotencyKey: reference });
    if (!session?.id || !session?.url || session.livemode !== (live === "live")) {
      throw new MembershipCheckoutError("Stripe did not return a valid membership checkout session.", 503);
    }
    const sessionExpiresAt = typeof session.expires_at === "number" ? session.expires_at * 1000 : initialExpiresAt;
    const expiresAt = sessionExpiresAt + 5 * 60 * 1000;
    await db.runTransaction(async tx => {
      const [intent, lock] = await Promise.all([tx.get(intentRef), tx.get(lockRef)]);
      if (!intent.exists || !lock.exists || intent.data()?.reference !== reference || lock.data()?.reference !== reference) {
        throw new MembershipCheckoutError("Membership checkout reservation expired.", 409);
      }
      tx.update(intentRef, { checkoutSessionId: session.id, expiresAt, status: "ready" });
      tx.update(lockRef, { checkoutSessionId: session.id, checkoutUrl: session.url, expiresAt: sessionExpiresAt, status: "ready" });
    });
    return { url: session.url, expiresAt };
  } catch (error) {
    if (session?.id && typeof stripe.checkout.sessions.expire === "function") {
      try { await stripe.checkout.sessions.expire(session.id); } catch { /* Session expiry is best-effort after a failed reservation write. */ }
    }
    await db.runTransaction(async tx => {
      const [intent, lock] = await Promise.all([tx.get(intentRef), tx.get(lockRef)]);
      if (intent.data()?.reference === reference) tx.delete(intentRef);
      if (lock.data()?.reference === reference) tx.delete(lockRef);
    }).catch(() => undefined);
    if (error instanceof MembershipCheckoutError) throw error;
    throw new MembershipCheckoutError("Membership checkout could not be initialized.", 503);
  }
}
