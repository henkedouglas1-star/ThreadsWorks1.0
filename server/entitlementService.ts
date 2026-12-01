import { getAuth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  FREE_PLAN_ALLOWANCES,
  findPlanDisplayMeta,
  getBillingRegistry,
  getCommerceCatalog,
  resolvePlanAccess,
  resolveStripeMode,
} from "./billingRegistry";
import { getAdminFirestore } from "./firebaseAdmin";
import { readMembershipAccess } from "./membershipAccessService";
import type {
  CommerceAccountSnapshot,
  CommerceBillingInterval,
  CommerceOverlapWarning,
  CommercePlanDefinition,
  UserPurchaseRecord,
  UserSubscriptionRecord,
} from "../src/types/commerce";

export interface UserEntitlements {
  userId: string;
  activePlanIds: string[];
  accessibleAppIds: string[];
  isBundleSubscriber: boolean;
  isClubSubscriber: boolean;
  isProSubscriber: boolean;
  mode: "live" | "test" | "free";
}

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

function isValidKnownPlanId(
  planId: string,
  extraPlans: readonly CommercePlanDefinition[] = []
): boolean {
  const registry = getBillingRegistry();
  if (registry.some(p => p.id === planId)) return true;
  if (extraPlans.some(p => p.id === planId)) return true;
  return false;
}

function inferPlanIdFromLegacySubscription(
  data: Record<string, any>,
  env: NodeJS.ProcessEnv = process.env,
  extraPlans: readonly CommercePlanDefinition[] = []
): string | null {
  if (typeof data.planId === "string" && data.planId.trim()) {
    const candidate = data.planId.trim();
    if (candidate === "unknown") return null;
    return isValidKnownPlanId(candidate, extraPlans) ? candidate : null;
  }
  const priceId = typeof data.priceId === "string" ? data.priceId.trim() : "";
  if (priceId) {
    if (env.STRIPE_APP_PRODUCTWORKS_PRICE_ID?.trim() && priceId === env.STRIPE_APP_PRODUCTWORKS_PRICE_ID.trim()) {
      return "app-productworks";
    }
    if (env.STRIPE_CLUB_PRICE_ID?.trim() && priceId === env.STRIPE_CLUB_PRICE_ID.trim()) {
      return "contentpaysclub";
    }
    if (env.STRIPE_BUNDLE_PRICE_ID?.trim() && priceId === env.STRIPE_BUNDLE_PRICE_ID.trim()) {
      return "contentpaysbundle";
    }
    if (
      (env.STRIPE_MONTHLY_PRICE_ID?.trim() && priceId === env.STRIPE_MONTHLY_PRICE_ID.trim()) ||
      (env.STRIPE_YEARLY_PRICE_ID?.trim() && priceId === env.STRIPE_YEARLY_PRICE_ID.trim()) ||
      (env.STRIPE_THREADSWORKS_PRICE_ID?.trim() && priceId === env.STRIPE_THREADSWORKS_PRICE_ID.trim())
    ) {
      return "threadsworks-pro";
    }
    // Unrecognized priceId must not escalate to an arbitrary app entitlement
    return null;
  }
  // Legacy ThreadsWorks Pro webhook docs didn't always stamp planId
  if (data.status === "active" || data.status === "trialing") {
    if (data.appId === "productworks") return "app-productworks";
    if (data.appId === "threadsworks") return "threadsworks-pro";
    if (!data.appId && (data.billingInterval === "year" || data.billingInterval === "month")) {
      return "threadsworks-pro";
    }
  }
  return null;
}

function normalizeBillingInterval(raw: unknown): CommerceBillingInterval {
  if (raw === "year" || raw === "yearly") return "yearly";
  if (raw === "month" || raw === "monthly") return "monthly";
  if (raw === "one_time") return "one_time";
  return "monthly";
}

function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function subscriptionMatchesStripeMode(
  data: Record<string, any>,
  resolvedMode: "live" | "test",
  explicitMode?: string
): boolean {
  const isLive = resolvedMode === "live";
  if (typeof data.livemode === "boolean") {
    return data.livemode === isLive;
  }
  if (typeof data.mode === "string" && data.mode.trim()) {
    return data.mode.trim().toLowerCase() === resolvedMode;
  }
  // Fail closed when Stripe mode is explicitly enforced or live mode is active and record lacks mode metadata
  if (explicitMode === "live" || explicitMode === "test" || isLive) {
    return false;
  }
  return true;
}

export async function getUserEntitlements(
  db: Firestore,
  userId: string,
  options?: {
    env?: NodeJS.ProcessEnv;
    extraPlans?: readonly CommercePlanDefinition[];
  }
): Promise<UserEntitlements> {
  if (!userId || userId.includes("/") || userId === "anonymous" || userId === "unknown_or_anonymous") {
    return {
      userId: userId || "anonymous",
      activePlanIds: [],
      accessibleAppIds: [],
      isBundleSubscriber: false,
      isClubSubscriber: false,
      isProSubscriber: false,
      mode: "free",
    };
  }

  const env = options?.env ?? process.env;
  const extraPlans = options?.extraPlans ?? [];
  const explicitMode = (env.MEMBERSHIP_STRIPE_MODE || "").trim().toLowerCase() || undefined;
  const resolvedMode = resolveStripeMode(env);

  // Query active stripe subscriptions for the user
  let activePlanIds: string[] = [];
  try {
    const subSnapshot = await db
      .collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .where("active", "==", true)
      .get();

    const planIdsSet = new Set<string>();
    subSnapshot.docs.forEach(doc => {
      const data = doc.data();
      if (!data || data.userId !== userId) return;
      if (data.active !== true) return;
      const status = typeof data.status === "string" ? data.status.trim().toLowerCase() : "active";
      if (!ACTIVE_SUBSCRIPTION_STATUSES.has(status)) return;
      if (!subscriptionMatchesStripeMode(data, resolvedMode, explicitMode)) return;

      const inferredPlanId = inferPlanIdFromLegacySubscription(data, env, extraPlans);
      if (inferredPlanId && isValidKnownPlanId(inferredPlanId, extraPlans)) {
        planIdsSet.add(inferredPlanId);
      }
    });

    activePlanIds = Array.from(planIdsSet).sort();
  } catch (err) {
    console.error(`[ENTITLEMENTS] Error querying subscriptions for user ${userId}:`, err);
  }

  // Existing Club and Bundle subscribers use a separate server-owned ledger.
  try {
    const membership = await readMembershipAccess(db, userId, undefined, env);
    activePlanIds = Array.from(
      new Set([...activePlanIds, ...membership.planIds.filter(id => isValidKnownPlanId(id, extraPlans))])
    ).sort();
  } catch {
    // A failed membership lookup must not grant access.
  }

  // Complimentary founder access is based only on the authoritative Auth record.
  const founderEmail = (env.CONTENTPAYS_FOUNDER_EMAIL || "").trim().toLowerCase();
  if (founderEmail) {
    try {
      const account = await getAuth().getUser(userId);
      if (!account.disabled && account.emailVerified && account.email?.trim().toLowerCase() === founderEmail) {
        activePlanIds = Array.from(new Set([...activePlanIds, "contentpaysbundle"])).sort();
      }
    } catch {
      // Fail closed: an unavailable or unverified identity never grants founder access.
    }
  }

  const accessibleAppIds = resolvePlanAccess(activePlanIds, extraPlans);
  const isBundleSubscriber = activePlanIds.includes("contentpaysbundle");
  const isClubSubscriber = activePlanIds.includes("contentpaysclub") || isBundleSubscriber;
  const isProSubscriber = activePlanIds.includes("threadsworks-pro") || isBundleSubscriber;

  // If bundle subscriber, automatically unlock all apps in registry and registered extra plans
  if (isBundleSubscriber) {
    const registry = getBillingRegistry();
    registry.forEach(p => {
      if (p.appId && !accessibleAppIds.includes(p.appId)) {
        accessibleAppIds.push(p.appId);
      }
    });
    extraPlans.forEach(p => {
      if (p.bundleEligible) {
        p.includedEntitlements.forEach(ent => {
          if (!accessibleAppIds.includes(ent)) accessibleAppIds.push(ent);
        });
      }
    });
  }

  return {
    userId,
    activePlanIds,
    accessibleAppIds: Array.from(new Set(accessibleAppIds)).sort(),
    isBundleSubscriber,
    isClubSubscriber,
    isProSubscriber,
    mode: resolvedMode,
  };
}

export async function getUserPurchases(
  db: Firestore,
  userId: string,
  options?: { env?: NodeJS.ProcessEnv; extraPlans?: readonly CommercePlanDefinition[] }
): Promise<UserPurchaseRecord[]> {
  if (!userId || userId.includes("/") || userId === "anonymous" || userId === "unknown_or_anonymous") {
    return [];
  }
  const env = options?.env ?? process.env;
  const extraPlans = options?.extraPlans ?? [];
  const isLive = resolveStripeMode(env) === "live";
  const byId = new Map<string, UserPurchaseRecord>();

  // 1. Primary verified purchases collection
  try {
    const snap = await db
      .collection("stripe_purchases")
      .where("userId", "==", userId)
      .get();

    snap.docs.forEach(doc => {
      const data = doc.data();
      if (data.userId !== userId) return; // Defense-in-depth owner isolation
      if (typeof data.livemode === "boolean" && data.livemode !== isLive) return;
      const planId = typeof data.planId === "string" ? data.planId : "threadsworks-pro";
      const meta = findPlanDisplayMeta(planId, extraPlans);
      const status =
        data.status === "paid" || data.status === "pending" || data.status === "failed" || data.status === "refunded"
          ? data.status
          : "paid";
      byId.set(doc.id, {
        id: doc.id,
        userId,
        planId,
        appId: data.appId || null,
        productName: typeof data.productName === "string" && data.productName ? data.productName : meta.name,
        purchaseDate: typeof data.purchaseDate === "string" ? data.purchaseDate : data.createdAt || new Date().toISOString(),
        amountPaidCents: typeof data.amountPaidCents === "number" ? data.amountPaidCents : 0,
        currency: typeof data.currency === "string" && data.currency ? data.currency.toLowerCase() : "usd",
        status,
        receiptUrl: isSafeHttpsUrl(data.receiptUrl) ? data.receiptUrl : null,
        associatedApplication:
          typeof data.associatedApplication === "string" && data.associatedApplication
            ? data.associatedApplication
            : meta.appName,
        associatedEntitlement:
          typeof data.associatedEntitlement === "string" && data.associatedEntitlement
            ? data.associatedEntitlement
            : meta.entitlementLabel,
        billingType: data.billingType === "one_time" ? "one_time" : "recurring",
        invoiceId: data.invoiceId || null,
        sessionId: data.sessionId || null,
      });
    });
  } catch (err) {
    console.warn(`[COMMERCE] Unable to load stripe_purchases for ${userId}:`, err);
  }

  // 2. Backfill from legacy stripe_invoices strictly scoped to userId
  try {
    const invSnap = await db
      .collection("stripe_invoices")
      .where("userId", "==", userId)
      .get();

    invSnap.docs.forEach(doc => {
      const data = doc.data();
      if (data.userId !== userId) return;
      if (byId.has(doc.id)) return;
      const planId = typeof data.planId === "string" ? data.planId : "threadsworks-pro";
      const meta = findPlanDisplayMeta(planId, extraPlans);
      byId.set(doc.id, {
        id: doc.id,
        userId,
        planId,
        appId: data.appId || "threadsworks",
        productName: meta.name,
        purchaseDate: typeof data.createdAt === "string" ? data.createdAt : new Date().toISOString(),
        amountPaidCents: typeof data.amountPaid === "number" ? data.amountPaid : 0,
        currency: typeof data.currency === "string" && data.currency ? data.currency.toLowerCase() : "usd",
        status: data.status === "failed" ? "failed" : "paid",
        receiptUrl: isSafeHttpsUrl(data.hostedInvoiceUrl) ? data.hostedInvoiceUrl : null,
        associatedApplication: meta.appName,
        associatedEntitlement: meta.entitlementLabel,
        billingType: "recurring",
        invoiceId: data.invoiceId || doc.id,
        sessionId: null,
      });
    });
  } catch (err) {
    console.warn(`[COMMERCE] Unable to load legacy stripe_invoices for ${userId}:`, err);
  }

  return Array.from(byId.values()).sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
}

export async function getUserCommerceSummary(
  db: Firestore,
  userId: string,
  options?: {
    env?: NodeJS.ProcessEnv;
    extraPlans?: readonly CommercePlanDefinition[];
    includeComingSoon?: boolean;
  }
): Promise<CommerceAccountSnapshot> {
  const env = options?.env ?? process.env;
  const extraPlans = options?.extraPlans ?? [];
  const mode = resolveStripeMode(env);
  const isLive = mode === "live";

  const [entitlements, purchases] = await Promise.all([
    getUserEntitlements(db, userId, { env, extraPlans }),
    getUserPurchases(db, userId, { env, extraPlans }),
  ]);

  const plans = getCommerceCatalog({
    env,
    includeComingSoon: options?.includeComingSoon ?? false,
    extraPlans,
  });

  const subMap = new Map<string, UserSubscriptionRecord>();
  let hasVerifiedCustomer = false;

  // Check verified customer record for billing portal availability
  try {
    const custDoc = await db.collection("stripe_customers_by_user").doc(userId).get();
    const custData = custDoc.data();
    if (
      custDoc.exists &&
      typeof custData?.customerId === "string" &&
      custData.customerId.startsWith("cus_") &&
      (typeof custData.livemode !== "boolean" || custData.livemode === isLive)
    ) {
      hasVerifiedCustomer = true;
    }
  } catch {
    // Non-blocking
  }

  // Load subscriptions from stripe_subscriptions
  try {
    const snap = await db
      .collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .get();

    snap.docs.forEach(doc => {
      const data = doc.data();
      if (data.userId !== userId) return;
      if (typeof data.livemode === "boolean" && data.livemode !== isLive) return;

      const planId = inferPlanIdFromLegacySubscription(data, env);
      if (!planId) return;
      const meta = findPlanDisplayMeta(planId, extraPlans);
      const isActive = Boolean(data.active) || data.status === "active" || data.status === "trialing";
      const status = typeof data.status === "string" ? data.status : isActive ? "active" : "canceled";

      if (typeof data.customerId === "string" && data.customerId.startsWith("cus_")) {
        hasVerifiedCustomer = true;
      }

      // Show active, trialing, past_due, or cancel-at-period-end subscriptions in Your Subscriptions
      if (!isActive && status !== "past_due") return;

      const billingInterval = normalizeBillingInterval(data.billingInterval);
      const catalogPlan = plans.find(p => p.id === planId);
      const priceCents =
        typeof data.priceCents === "number"
          ? data.priceCents
          : billingInterval === "yearly" && catalogPlan?.annualCents
          ? catalogPlan.annualCents
          : meta.defaultMonthlyCents;

      subMap.set(doc.id, {
        subscriptionId: doc.id,
        planId,
        appId: data.appId || catalogPlan?.appId || null,
        name: meta.name,
        status,
        active: isActive,
        priceCents,
        currency: typeof data.currency === "string" ? data.currency.toLowerCase() : "usd",
        billingInterval,
        currentPeriodEnd: typeof data.currentPeriodEnd === "string" ? data.currentPeriodEnd : null,
        cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
        includedBenefits: meta.features,
        coveredByBundle: entitlements.isBundleSubscriber && planId !== "contentpaysbundle" && meta.bundleEligible,
        canManageBilling: Boolean(data.customerId || hasVerifiedCustomer),
        source: "stripe_subscriptions",
      });
    });
  } catch (err) {
    console.warn(`[COMMERCE] Unable to load stripe_subscriptions for ${userId}:`, err);
  }

  // Load subscriptions from membership_subscriptions (Club / Bundle payment-link ledger)
  try {
    const snap = await db
      .collection("membership_subscriptions")
      .where("userId", "==", userId)
      .get();

    snap.docs.forEach(doc => {
      const data = doc.data();
      if (data.userId !== userId) return;
      if (data.mode && data.mode !== mode) return;
      const planId = typeof data.planId === "string" ? data.planId : "";
      if (!planId) return;
      const isActive = data.status === "active" || data.status === "trialing";
      if (!isActive && data.status !== "past_due") return;
      if (typeof data.stripeCustomerId === "string" && data.stripeCustomerId.startsWith("cus_")) {
        hasVerifiedCustomer = true;
      }
      if (subMap.has(doc.id)) return;
      const meta = findPlanDisplayMeta(planId, extraPlans);
      subMap.set(doc.id, {
        subscriptionId: doc.id,
        planId,
        appId: planId === "contentpaysclub" ? "club" : null,
        name: meta.name,
        status: String(data.status || "active"),
        active: isActive,
        priceCents: meta.defaultMonthlyCents,
        currency: "usd",
        billingInterval: "monthly",
        currentPeriodEnd: typeof data.currentPeriodEnd === "string" ? data.currentPeriodEnd : null,
        cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
        includedBenefits: meta.features,
        coveredByBundle: entitlements.isBundleSubscriber && planId !== "contentpaysbundle" && meta.bundleEligible,
        canManageBilling: Boolean(data.stripeCustomerId || hasVerifiedCustomer),
        source: "membership_subscriptions",
      });
    });
  } catch (err) {
    console.warn(`[COMMERCE] Unable to load membership_subscriptions for ${userId}:`, err);
  }

  // If founder complimentary bundle is active without a Stripe subscription doc, reflect it transparently
  if (entitlements.activePlanIds.includes("contentpaysbundle") && !Array.from(subMap.values()).some(s => s.planId === "contentpaysbundle")) {
    const meta = findPlanDisplayMeta("contentpaysbundle", extraPlans);
    subMap.set("founder_contentpaysbundle", {
      subscriptionId: "founder_contentpaysbundle",
      planId: "contentpaysbundle",
      appId: null,
      name: meta.name,
      status: "active",
      active: true,
      priceCents: 0,
      currency: "usd",
      billingInterval: "monthly",
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      includedBenefits: meta.features,
      coveredByBundle: false,
      canManageBilling: hasVerifiedCustomer,
      source: "founder",
    });
  }

  const subscriptions = Array.from(subMap.values()).sort((a, b) => {
    if (a.planId === "contentpaysbundle") return -1;
    if (b.planId === "contentpaysbundle") return 1;
    return a.name.localeCompare(b.name);
  });

  // Detect overlapping subscriptions (e.g., ContentPaysBundle + separate ThreadsWorks Pro or ProductWorks Pro)
  let overlapWarning: CommerceOverlapWarning | null = null;
  if (entitlements.isBundleSubscriber) {
    const overlapping = subscriptions.filter(
      s => s.active && s.planId !== "contentpaysbundle" && s.coveredByBundle && s.source !== "founder"
    );
    if (overlapping.length > 0) {
      const names = overlapping.map(s => s.name);
      overlapWarning = {
        bundlePlanId: "contentpaysbundle",
        overlappingPlanIds: overlapping.map(s => s.planId),
        overlappingPlanNames: names,
        message: `Your ContentPaysBundle already includes ${names.join(", ")}. You can review or cancel duplicate individual subscriptions in Manage Billing — we never cancel existing subscriptions automatically.`,
      };
    }
  }

  return {
    mode,
    plans,
    subscriptions,
    purchases,
    entitlements,
    freeAllowances: FREE_PLAN_ALLOWANCES,
    overlapWarning,
    hasBillingPortal: hasVerifiedCustomer,
  };
}

/**
 * Synchronizes non-sensitive membership awareness into Shared Brain without storing
 * payment credentials, Stripe customer IDs, or granting authoritative access.
 */
export async function syncMembershipToSharedBrain(
  db: Firestore,
  userId: string,
  precomputed?: UserEntitlements
): Promise<void> {
  if (!userId || userId.includes("/") || userId === "anonymous" || userId === "unknown_or_anonymous") {
    return;
  }
  try {
    const entitlements = precomputed ?? (await getUserEntitlements(db, userId));
    await db
      .collection("users")
      .doc(userId)
      .collection("shared_intelligence")
      .doc("membership_summary")
      .set(
        {
          userId,
          provenance: "verified_platform_data",
          authoritativeForAccessControl: false,
          activePlanIds: entitlements.activePlanIds,
          accessibleAppIds: entitlements.accessibleAppIds,
          isBundleSubscriber: entitlements.isBundleSubscriber,
          isClubSubscriber: entitlements.isClubSubscriber,
          isProSubscriber: entitlements.isProSubscriber,
          freeAllowances: FREE_PLAN_ALLOWANCES,
          syncedAt: new Date().toISOString(),
        },
        { merge: true }
      );
  } catch (err) {
    console.warn(`[SHARED_BRAIN] Non-blocking membership sync failed for ${userId}:`, err);
  }
}

export async function verifyAppAccess(db: Firestore, userId: string, appId: string): Promise<boolean> {
  const entitlements = await getUserEntitlements(db, userId);
  if (entitlements.isBundleSubscriber) return true;
  return entitlements.accessibleAppIds.includes(appId);
}

export async function checkFeatureAccess(
  userId: string,
  appId: string
): Promise<{ allowed: boolean; isExempt: boolean; reason?: string }> {
  try {
    const db = getAdminFirestore();
    const allowed = await verifyAppAccess(db, userId, appId);
    return { allowed, isExempt: allowed, reason: allowed ? undefined : "Access required." };
  } catch {
    return { allowed: false, isExempt: false, reason: "Access verification unavailable." };
  }
}
