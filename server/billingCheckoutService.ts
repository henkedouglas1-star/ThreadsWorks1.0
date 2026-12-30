import { getStripe } from "../stripeServer";
import {
  getCommerceCatalog,
  resolvePlanPriceConfig,
  resolveStripeMode,
} from "./billingRegistry";
import { getUserEntitlements } from "./entitlementService";
import type { Firestore } from "firebase-admin/firestore";
import type {
  CheckoutSessionStatusResponse,
  CommerceErrorCode,
  CommercePlanDefinition,
} from "../src/types/commerce";

export class CommerceError extends Error {
  readonly code: CommerceErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: CommerceErrorCode,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CommerceError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function validateReturnUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new CommerceError("INVALID_RETURN_URL", 400, "Invalid checkout return URL.");
  }
  const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new CommerceError("INVALID_RETURN_URL", 400, "Checkout return URL must use HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new CommerceError("INVALID_RETURN_URL", 400, "Invalid checkout return URL.");
  }
  return parsed.toString();
}

export interface CreateCheckoutOptions {
  billingInterval?: "monthly" | "yearly" | "one_time";
  idempotencyKey?: string;
  stripe?: any;
  env?: NodeJS.ProcessEnv;
  extraPlans?: readonly CommercePlanDefinition[];
}

export interface CreateCheckoutResult {
  sessionId: string;
  url: string;
  planId: string;
  billingInterval: "monthly" | "yearly" | "one_time";
  overlappingPlanIds: string[];
}

async function resolveExistingCustomerId(
  db: Firestore,
  stripe: any,
  userId: string,
  userEmail: string,
  isLive: boolean
): Promise<string | undefined> {
  // 1. Primary server-owned mapping: stripe_customers_by_user/{userId}
  try {
    const customerRecord = await db.collection("stripe_customers_by_user").doc(userId).get();
    const customerData = customerRecord.data();
    if (typeof customerData?.customerId === "string" && customerData.customerId.startsWith("cus_")) {
      if (customerData.livemode === isLive) {
        return customerData.customerId;
      }
      // Legacy ThreadsWorks records may lack `livemode`; verify against Stripe before reusing
      if (typeof customerData.livemode !== "boolean" && typeof stripe?.customers?.retrieve === "function") {
        try {
          const retrieved = await stripe.customers.retrieve(customerData.customerId);
          if (retrieved && !retrieved.deleted && retrieved.livemode === isLive) {
            await db.collection("stripe_customers_by_user").doc(userId).set(
              { customerId: customerData.customerId, userId, livemode: isLive },
              { merge: true }
            );
            return customerData.customerId;
          }
        } catch {
          // Mode mismatch or customer deleted in this Stripe mode — ignore and continue lookup
        }
      }
    }
  } catch {
    // Non-blocking lookup
  }

  // 2. Check existing verified subscriptions for this user
  try {
    const subs = await db
      .collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .get();
    for (const doc of subs.docs) {
      const data = doc.data();
      if (
        typeof data.customerId === "string" &&
        data.customerId.startsWith("cus_") &&
        (typeof data.livemode !== "boolean" || data.livemode === isLive)
      ) {
        return data.customerId;
      }
    }
  } catch {
    // Non-blocking
  }

  // 3. Check membership_subscriptions ledger
  try {
    const mode = isLive ? "live" : "test";
    const memberships = await db
      .collection("membership_subscriptions")
      .where("userId", "==", userId)
      .get();
    for (const doc of memberships.docs) {
      const data = doc.data();
      if (
        typeof data.stripeCustomerId === "string" &&
        data.stripeCustomerId.startsWith("cus_") &&
        (!data.mode || data.mode === mode)
      ) {
        return data.stripeCustomerId;
      }
    }
  } catch {
    // Non-blocking
  }

  // 4. Safe Stripe customer lookup by verified email (if customer belongs to this user or has no conflicting userId)
  if (userEmail && typeof stripe?.customers?.list === "function") {
    try {
      const found = await stripe.customers.list({ email: userEmail, limit: 3 });
      const matching = (found?.data || []).find(
        (c: any) =>
          !c.deleted &&
          c.livemode === isLive &&
          (!c.metadata?.userId || c.metadata.userId === userId) &&
          (!c.metadata?.firebaseUid || c.metadata.firebaseUid === userId)
      );
      if (matching?.id) {
        return matching.id;
      }
    } catch {
      // Fall through cleanly to customer_email on Checkout Session
    }
  }

  return undefined;
}

export async function createBillingCheckoutSession(
  db: Firestore,
  userId: string,
  userEmail: string,
  planId: string,
  successUrl: string,
  cancelUrl: string,
  options: CreateCheckoutOptions = {}
): Promise<CreateCheckoutResult> {
  const env = options.env ?? process.env;
  const extraPlans = options.extraPlans ?? [];
  const stripe = options.stripe ?? getStripe();
  const mode = resolveStripeMode(env);
  const isLive = mode === "live";

  if (!userId || userId.includes("/")) {
    throw new CommerceError("AUTH_REQUIRED", 401, "Authentication is required before starting checkout.");
  }

  const safeSuccessUrl = validateReturnUrl(successUrl);
  const safeCancelUrl = validateReturnUrl(cancelUrl);

  const catalog = getCommerceCatalog({ env, includeComingSoon: true, extraPlans });
  const plan = catalog.find(p => p.id === planId);

  if (!plan || plan.id === "free") {
    throw new CommerceError("INVALID_PLAN_ID", 400, `Invalid or non-purchasable plan ID: ${planId}`);
  }

  if (plan.availabilityStatus !== "available" || !plan.purchasable) {
    throw new CommerceError(
      "UNRELEASED_PLAN",
      403,
      `${plan.name} is not available for purchase yet.`
    );
  }

  const billingInterval: "monthly" | "yearly" | "one_time" =
    plan.billingType === "one_time"
      ? "one_time"
      : options.billingInterval === "yearly" && plan.supportsAnnualOption
      ? "yearly"
      : "monthly";

  // Duplicate purchase & bundle entitlement protection
  const entitlements = await getUserEntitlements(db, userId, { env, extraPlans });
  if (entitlements.activePlanIds.includes(plan.id)) {
    throw new CommerceError(
      "ALREADY_SUBSCRIBED",
      409,
      plan.id === "app-productworks"
        ? "ProductWorks Pro is already active on your account. Use Manage Subscription to view or update billing."
        : `${plan.name} is already active on your account. Use Manage Subscription to view or update billing.`
    );
  }

  if (entitlements.isBundleSubscriber && plan.bundleEligible) {
    throw new CommerceError(
      "COVERED_BY_BUNDLE",
      409,
      `${plan.name} is already included in your active ContentPaysBundle membership.`
    );
  }

  // Track overlapping individual plans when upgrading to ContentPaysBundle (never auto-cancel)
  const overlappingPlanIds =
    plan.id === "contentpaysbundle"
      ? entitlements.activePlanIds.filter(id => id !== "contentpaysbundle")
      : [];

  // Resolve and validate Stripe Price ID
  const priceConfig = resolvePlanPriceConfig(plan.id, billingInterval, env, extraPlans);
  if (!priceConfig || !priceConfig.priceId) {
    throw new CommerceError(
      "MISSING_CHECKOUT_CONFIG",
      503,
      `${plan.name} checkout is not configured on this server (${priceConfig?.envVarHint || "Stripe price ID"} is missing).`,
      { envVar: priceConfig?.envVarHint || null, planId: plan.id }
    );
  }

  // Validate active Stripe price matches expected currency, amount, and interval
  let retrievedPrice: any;
  try {
    retrievedPrice = await stripe.prices.retrieve(priceConfig.priceId);
  } catch (err: any) {
    throw new CommerceError(
      "INVALID_STRIPE_PRICE",
      503,
      `Unable to verify Stripe pricing for ${plan.name}. Check ${priceConfig.envVarHint} for the active Stripe mode (${mode}).`
    );
  }

  const isRecurring = priceConfig.expectedInterval !== "one_time";
  const amountMatches =
    priceConfig.expectedAmountCents <= 0 || retrievedPrice?.unit_amount === priceConfig.expectedAmountCents;
  const intervalMatches = isRecurring
    ? retrievedPrice?.recurring?.interval === priceConfig.expectedInterval &&
      (retrievedPrice?.recurring?.interval_count ?? 1) === 1
    : retrievedPrice?.type === "one_time" || !retrievedPrice?.recurring;
  const livemodeMatches =
    typeof retrievedPrice?.livemode !== "boolean" || retrievedPrice.livemode === isLive;

  if (!retrievedPrice?.active || retrievedPrice?.currency !== "usd" || !amountMatches || !intervalMatches || !livemodeMatches) {
    throw new CommerceError(
      "INVALID_STRIPE_PRICE",
      503,
      !livemodeMatches
        ? `${plan.name} Stripe price does not match the active Stripe environment (${mode}).`
        : `${plan.name} Stripe price configuration does not match expected USD ${isRecurring ? `/${priceConfig.expectedInterval}` : "one-time"} pricing.`
    );
  }

  const customerId = await resolveExistingCustomerId(db, stripe, userId, userEmail, isLive);

  const checkoutMode = isRecurring ? "subscription" : "payment";
  const isThreadsWorksPro = plan.id === "threadsworks-pro";
  const trialEligible =
    isRecurring && isThreadsWorksPro ? await isUserEligibleForProTrial(db, userId) : false;

  const successSep = safeSuccessUrl.includes("?") ? "&" : "?";
  const sessionParams: Record<string, any> = {
    payment_method_types: ["card"],
    mode: checkoutMode,
    line_items: [
      {
        price: priceConfig.priceId,
        quantity: 1,
      },
    ],
    after_expiration: {
      recovery: {
        enabled: true,
        allow_promotion_codes: false,
      },
    },
    consent_collection: {
      promotions: "auto",
    },
    success_url: `${safeSuccessUrl}${successSep}session_id={CHECKOUT_SESSION_ID}&plan=${encodeURIComponent(plan.id)}`,
    cancel_url: safeCancelUrl,
    client_reference_id: userId,
    metadata: {
      userId,
      planId: plan.id,
      appId: plan.appId || "",
      billingInterval,
      priceId: priceConfig.priceId,
      trialApplied: trialEligible ? "true" : "false",
    },
  };

  if (isRecurring) {
    if (isThreadsWorksPro) {
      sessionParams.payment_method_collection = "always";
    }
    sessionParams.subscription_data = {
      ...(trialEligible ? { trial_period_days: 7 } : {}),
      metadata: {
        userId,
        planId: plan.id,
        appId: plan.appId || "",
        billingInterval,
        priceId: priceConfig.priceId,
        trialApplied: trialEligible ? "true" : "false",
      },
    };
  }

  if (customerId) {
    sessionParams.customer = customerId;
  } else if (userEmail) {
    sessionParams.customer_email = userEmail;
  }

  let session: any;
  try {
    session = await stripe.checkout.sessions.create(
      sessionParams,
      options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined
    );
  } catch (err: any) {
    throw new CommerceError(
      "STRIPE_CHECKOUT_ERROR",
      502,
      `Stripe Checkout could not be started for ${plan.name}: ${err?.message || "Unexpected Stripe error."}`
    );
  }

  if (!session?.id || !session?.url) {
    throw new CommerceError(
      "STRIPE_CHECKOUT_ERROR",
      502,
      `Stripe returned an incomplete checkout session for ${plan.name}.`
    );
  }

  // Record server-authoritative checkout intent for webhook reconciliation & confirmation polling
  await db.collection("stripe_checkout_intents").doc(session.id).set({
    sessionId: session.id,
    userId,
    planId: plan.id,
    appId: plan.appId || null,
    billingInterval,
    priceId: priceConfig.priceId,
    amountCents: priceConfig.expectedAmountCents,
    currency: "usd",
    recoveryEnabled: true,
    consentCollectionPromotions: "auto",
    trialApplied: trialEligible,
    createdAt: new Date().toISOString(),
    status: "created",
    livemode: Boolean(session.livemode),
  });

  return {
    sessionId: session.id,
    url: session.url,
    planId: plan.id,
    billingInterval,
    overlappingPlanIds,
  };
}

/**
 * Server-authoritative 7-day Pro trial eligibility check.
 * Prevents repeat trial abuse by denying a new trial if the user has any prior
 * ThreadsWorks Pro subscription (active, trialing, canceled, past_due, unpaid),
 * prior ThreadsWorks Pro purchase, or recorded `proTrialUsed` flag.
 */
export async function isUserEligibleForProTrial(
  db: Firestore,
  userId: string
): Promise<boolean> {
  if (!userId || userId.includes("/")) return false;

  try {
    const userDoc = await db.collection("users").doc(userId).get();
    if (userDoc.exists && userDoc.data()?.proTrialUsed === true) {
      return false;
    }
  } catch {
    // Non-blocking; continue checking ledgers
  }

  try {
    const priorSubs = await db
      .collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .get();
    for (const doc of priorSubs.docs) {
      const data = doc.data();
      if (data?.planId === "threadsworks-pro" || data?.appId === "threadsworks") {
        return false;
      }
    }
  } catch {
    // Non-blocking
  }

  try {
    const priorPurchases = await db
      .collection("stripe_purchases")
      .where("userId", "==", userId)
      .get();
    for (const doc of priorPurchases.docs) {
      const data = doc.data();
      if (data?.planId === "threadsworks-pro" && (data?.status === "paid" || data?.status === "refunded")) {
        return false;
      }
    }
  } catch {
    // Non-blocking
  }

  return true;
}

export async function createBillingCustomerPortalSession(
  db: Firestore,
  userId: string,
  returnUrl: string,
  options: { stripe?: any; env?: NodeJS.ProcessEnv } = {}
): Promise<{ url: string }> {
  const env = options.env ?? process.env;
  const stripe = options.stripe ?? getStripe();
  const isLive = resolveStripeMode(env) === "live";

  if (!userId || userId.includes("/")) {
    throw new CommerceError("AUTH_REQUIRED", 401, "Authentication is required to open billing management.");
  }

  const safeReturnUrl = validateReturnUrl(returnUrl);
  const customerId = await resolveExistingCustomerId(db, stripe, userId, "", isLive);

  if (!customerId) {
    throw new CommerceError(
      "BILLING_PORTAL_UNAVAILABLE",
      404,
      "No active Stripe billing profile was found for your account yet."
    );
  }

  const portalParams: Record<string, any> = {
    customer: customerId,
    return_url: safeReturnUrl,
  };
  const portalConfigId = (env.MEMBERSHIP_PORTAL_CONFIGURATION_ID || "").trim();
  if (portalConfigId) {
    portalParams.configuration = portalConfigId;
  }

  try {
    const session = await stripe.billingPortal.sessions.create(portalParams);
    if (!session?.url) {
      throw new Error("Stripe Billing Portal did not return a redirect URL.");
    }
    return { url: session.url };
  } catch (err: any) {
    throw new CommerceError(
      "BILLING_PORTAL_UNAVAILABLE",
      502,
      `Unable to open Stripe Billing Portal: ${err?.message || "Please try again."}`
    );
  }
}

export async function getCheckoutSessionStatus(
  db: Firestore,
  userId: string,
  sessionId: string,
  options: { env?: NodeJS.ProcessEnv; extraPlans?: readonly CommercePlanDefinition[] } = {}
): Promise<CheckoutSessionStatusResponse> {
  if (!userId || userId.includes("/")) {
    throw new CommerceError("AUTH_REQUIRED", 401, "Authentication required.");
  }
  if (!sessionId || sessionId.includes("/") || sessionId.length > 128) {
    return {
      sessionId: sessionId || "",
      status: "unknown",
      planId: null,
      active: false,
      message: "Checkout session could not be identified.",
    };
  }

  const intentDoc = await db.collection("stripe_checkout_intents").doc(sessionId).get();
  if (!intentDoc.exists) {
    return {
      sessionId,
      status: "unknown",
      planId: null,
      active: false,
      message: "Confirming your membership status…",
    };
  }

  const intent = intentDoc.data()!;
  if (intent.userId !== userId) {
    throw new CommerceError("FORBIDDEN", 403, "You do not have permission to view this checkout session.");
  }

  const planId = typeof intent.planId === "string" ? intent.planId : null;
  const entitlements = await getUserEntitlements(db, userId, options);
  const isActivated = Boolean(planId && entitlements.activePlanIds.includes(planId));

  if (isActivated || intent.status === "consumed") {
    const isTrialStart = Boolean(intent.trialApplied === true && intent.planId === "threadsworks-pro");
    return {
      sessionId,
      status: "confirmed",
      planId,
      active: true,
      message: isTrialStart
        ? "Your 7-day Pro trial is active."
        : "Your membership is active.",
      amountPaidCents: isTrialStart ? 0 : Number(intent.amountCents ?? 0),
      currency: typeof intent.currency === "string" ? intent.currency.toUpperCase() : "USD",
      isTrialStart,
    };
  }

  if (intent.status === "failed") {
    return {
      sessionId,
      status: "failed",
      planId,
      active: false,
      message: "Payment was not completed. Please try checkout again or update your payment method.",
    };
  }

  return {
    sessionId,
    status: "pending",
    planId,
    active: false,
    message: "Confirming your membership with Stripe… Access unlocks automatically as soon as payment confirmation arrives.",
  };
}
