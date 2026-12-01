import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  cancelProductGenerationJob,
  getProduct,
  getProductWorksEntitlementStatus,
  PRODUCTWORKS_COLLECTIONS,
  ProductWorksRateLimitError,
  startProductGenerationJob,
} from "../server/productworksService";
import { readMembershipAccess } from "../server/membershipAccessService";
import type { AddressInfo } from "node:net";
import {
  FREE_PLAN_ALLOWANCES,
  calculateAnnualSavings,
  getCommerceCatalog,
  resolvePlanPriceConfig,
} from "../server/billingRegistry";
import {
  CommerceError,
  createBillingCheckoutSession,
  createBillingCustomerPortalSession,
  getCheckoutSessionStatus,
} from "../server/billingCheckoutService";
import {
  handleBillingWebhookEvent,
  handleProductWorksBillingEvent,
} from "../server/billingWebhookService";
import {
  getUserCommerceSummary,
  getUserEntitlements,
  getUserPurchases,
  syncMembershipToSharedBrain,
} from "../server/entitlementService";
import { createBillingRouter } from "../server/billingRoutes";
import type { CommercePlanDefinition } from "../src/types/commerce";

// Minimal deterministic in-memory Firestore double supporting nested subcollections, queries, and transactions
function createMemoryFirestore() {
  const store = new Map<string, Record<string, any>>();

  function matchWhere(doc: Record<string, any>, clauses: Array<[string, string, any]>) {
    return clauses.every(([field, op, val]) => {
      if (op === "==") return doc[field] === val;
      return false;
    });
  }

  function makeDocRef(docPath: string): any {
    return {
      id: docPath.split("/").pop()!,
      path: docPath,
      async get() {
        const data = store.get(docPath);
        return {
          exists: data !== undefined,
          id: docPath.split("/").pop()!,
          data: () => (data ? structuredClone(data) : undefined),
        };
      },
      async set(data: Record<string, any>, opts?: { merge?: boolean }) {
        const existing = opts?.merge ? store.get(docPath) || {} : {};
        store.set(docPath, { ...existing, ...structuredClone(data) });
      },
      collection(subName: string) {
        return makeCollection(`${docPath}/${subName}`);
      },
    };
  }

  function makeQuery(colPath: string, clauses: Array<[string, string, any]>): any {
    return {
      where(field: string, op: string, val: any) {
        return makeQuery(colPath, [...clauses, [field, op, val]]);
      },
      limit(n: number) {
        return {
          async get() {
            const full = await makeQuery(colPath, clauses).get();
            return { docs: full.docs.slice(0, n), empty: full.docs.length === 0 };
          },
        };
      },
      async get() {
        const prefix = `${colPath}/`;
        const docs: any[] = [];
        for (const [k, v] of store.entries()) {
          if (!k.startsWith(prefix)) continue;
          const rest = k.slice(prefix.length);
          if (rest.includes("/")) continue; // direct children only
          if (matchWhere(v, clauses)) {
            docs.push({
              id: rest,
              data: () => structuredClone(v),
            });
          }
        }
        return { docs, empty: docs.length === 0 };
      },
    };
  }

  function makeCollection(colPath: string): any {
    return {
      doc(id: string) {
        return makeDocRef(`${colPath}/${id}`);
      },
      where(field: string, op: string, val: any) {
        return makeQuery(colPath, [[field, op, val]]);
      },
      async get() {
        return makeQuery(colPath, []).get();
      },
    };
  }

  return {
    store,
    collection(name: string) {
      return makeCollection(name);
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
      };
      return fn(tx);
    },
  } as any;
}

function createFakeStripe(overrides: {
  prices?: Record<string, any>;
  customers?: Record<string, any>;
  subscriptions?: Record<string, any>;
  livemode?: boolean;
} = {}) {
  const livemode = overrides.livemode ?? false;
  const defaultPrices: Record<string, any> = {
    price_tw_monthly_live: { id: "price_tw_monthly_live", active: true, currency: "usd", unit_amount: 700, recurring: { interval: "month", interval_count: 1 } },
    price_tw_yearly_live: { id: "price_tw_yearly_live", active: true, currency: "usd", unit_amount: 5900, recurring: { interval: "year", interval_count: 1 } },
    price_pw_monthly_900: { id: "price_pw_monthly_900", active: true, currency: "usd", unit_amount: 900, recurring: { interval: "month", interval_count: 1 } },
    price_club_monthly_2900: { id: "price_club_monthly_2900", active: true, currency: "usd", unit_amount: 2900, recurring: { interval: "month", interval_count: 1 } },
    price_bundle_monthly_10000: { id: "price_bundle_monthly_10000", active: true, currency: "usd", unit_amount: 10000, recurring: { interval: "month", interval_count: 1 } },
    price_future_app_1500: { id: "price_future_app_1500", active: true, currency: "usd", unit_amount: 1500, recurring: { interval: "month", interval_count: 1 } },
    ...overrides.prices,
  };

  const createdSessions: any[] = [];
  const createdPortals: any[] = [];
  let seq = 1;

  return {
    createdSessions,
    createdPortals,
    prices: {
      async retrieve(priceId: string) {
        const found = defaultPrices[priceId];
        if (!found) throw new Error(`No such price: ${priceId}`);
        return found;
      },
    },
    customers: {
      async retrieve(cusId: string) {
        const found = overrides.customers?.[cusId];
        if (!found) throw new Error(`No such customer: ${cusId}`);
        return found;
      },
      async list({ email }: { email: string }) {
        const matches = Object.values(overrides.customers || {}).filter((c: any) => c.email === email);
        return { data: matches };
      },
    },
    subscriptions: {
      async retrieve(subId: string) {
        const found = overrides.subscriptions?.[subId];
        if (!found) throw new Error(`No such subscription: ${subId}`);
        return found;
      },
    },
    checkout: {
      sessions: {
        async create(params: any, reqOpts?: any) {
          const id = `cs_test_${seq++}`;
          const session = {
            id,
            url: `https://checkout.stripe.com/c/pay/${id}`,
            livemode,
            params,
            reqOpts,
          };
          createdSessions.push(session);
          return session;
        },
      },
    },
    billingPortal: {
      sessions: {
        async create(params: any) {
          const portal = {
            id: `bps_${seq++}`,
            url: `https://billing.stripe.com/p/session/${params.customer}`,
            params,
          };
          createdPortals.push(portal);
          return portal;
        },
      },
    },
  };
}

const TEST_ENV: NodeJS.ProcessEnv = {
  STRIPE_SECRET_KEY: "sk_test_mock_secret",
  MEMBERSHIP_STRIPE_MODE: "test",
  STRIPE_MONTHLY_PRICE_ID: "price_tw_monthly_live",
  STRIPE_YEARLY_PRICE_ID: "price_tw_yearly_live",
  STRIPE_APP_PRODUCTWORKS_PRICE_ID: "price_pw_monthly_900",
  STRIPE_CLUB_PRICE_ID: "price_club_monthly_2900",
  STRIPE_BUNDLE_PRICE_ID: "price_bundle_monthly_10000",
};

// =========================================================================
// 1. UI Labels, Navigation, Page Structure & Exact Pricing / Savings
// =========================================================================

test("Navigation & page copy use Manage Subscription, Manage Your Subscriptions, and exact ProductWorksPro CTA", () => {
  const settingsSrc = fs.readFileSync(path.join(process.cwd(), "src/components/SettingsModal.tsx"), "utf8");
  assert.ok(!settingsSrc.includes("Manage Pro Subscription"), "Manage Pro Subscription must be fully renamed");
  assert.ok(settingsSrc.includes("Manage Subscription"), "SettingsModal must display Manage Subscription");

  const pricingSrc = fs.readFileSync(path.join(process.cwd(), "src/components/PricingView.tsx"), "utf8");
  assert.ok(pricingSrc.includes("Manage Your Subscriptions"), "Heading must be Manage Your Subscriptions");
  assert.ok(
    pricingSrc.includes("Manage your memberships, discover available applications, and unlock the tools you need to build your creator business."),
    "Supporting description must match specification"
  );
  // Section order: Your Subscriptions -> Available Plans -> Your Purchases
  const idxSubs = pricingSrc.indexOf("Your Subscriptions");
  const idxPlans = pricingSrc.indexOf("Available Plans");
  const idxPurchases = pricingSrc.indexOf("Your Purchases");
  assert.ok(idxSubs > 0 && idxPlans > idxSubs && idxPurchases > idxPlans, "Sections must appear in exact order");
});

test("Centralized commerce catalog includes all 5 established plans with exact pricing, dynamic savings, and CTAs", () => {
  const catalog = getCommerceCatalog({ env: TEST_ENV });
  assert.equal(catalog.length, 5);
  assert.deepEqual(
    catalog.map(p => p.id),
    ["free", "threadsworks-pro", "app-productworks", "contentpaysclub", "contentpaysbundle"]
  );

  const free = catalog.find(p => p.id === "free")!;
  assert.equal(free.monthlyCents, 0);
  assert.equal(free.ctaLabel, "Current Plan");
  assert.equal(FREE_PLAN_ALLOWANCES.aiGenerationsPerMonth, 150);
  assert.equal(FREE_PLAN_ALLOWANCES.scheduledPostsPerDay, 5);
  assert.equal(FREE_PLAN_ALLOWANCES.productWorksGenerationsPerMonth, 1);

  const tw = catalog.find(p => p.id === "threadsworks-pro")!;
  assert.equal(tw.monthlyCents, 700);
  assert.equal(tw.annualCents, 5900);
  assert.equal(tw.supportsAnnualOption, true);
  assert.equal(tw.ctaLabel, "Get ThreadsWorks Pro");
  const savings = calculateAnnualSavings(700, 5900);
  assert.equal(tw.annualSavingsCents, savings.savingsCents);
  assert.equal(tw.annualSavingsCents, 2500);
  assert.equal(tw.annualSavingsPercent, 30);

  const pw = catalog.find(p => p.id === "app-productworks")!;
  assert.equal(pw.monthlyCents, 900);
  assert.equal(pw.supportsAnnualOption, false);
  assert.equal(pw.ctaLabel, "Get ProductWorksPro $9/month");
  assert.equal(pw.activeLabel, "ProductWorksPro Active");
  assert.equal(pw.checkoutReady, true);

  const club = catalog.find(p => p.id === "contentpaysclub")!;
  assert.equal(club.monthlyCents, 2900);
  assert.equal(club.supportsAnnualOption, false);
  assert.equal(club.ctaLabel, "Join ContentPaysClub");

  const bundle = catalog.find(p => p.id === "contentpaysbundle")!;
  assert.equal(bundle.monthlyCents, 10000);
  assert.equal(bundle.supportsAnnualOption, false);
  assert.equal(bundle.ctaLabel, "Get ContentPaysBundle");
});

// =========================================================================
// 2. Checkout Creation, Customer Reuse, Duplicate & Bundle Protection
// =========================================================================

test("Checkout succeeds for ThreadsWorks monthly ($7), ThreadsWorks annual ($59), ProductWorks ($9), Club ($29), and Bundle ($100)", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe();

  const cases: Array<{ planId: string; interval: "monthly" | "yearly"; expectedPrice: string }> = [
    { planId: "threadsworks-pro", interval: "monthly", expectedPrice: "price_tw_monthly_live" },
    { planId: "threadsworks-pro", interval: "yearly", expectedPrice: "price_tw_yearly_live" },
    { planId: "app-productworks", interval: "monthly", expectedPrice: "price_pw_monthly_900" },
    { planId: "contentpaysclub", interval: "monthly", expectedPrice: "price_club_monthly_2900" },
    { planId: "contentpaysbundle", interval: "monthly", expectedPrice: "price_bundle_monthly_10000" },
  ];

  for (const c of cases) {
    const res = await createBillingCheckoutSession(
      db,
      `user_${c.planId}_${c.interval}`,
      "creator@example.com",
      c.planId,
      "https://app.contentpaysus.com/pricing?checkout=success",
      "https://app.contentpaysus.com/pricing?checkout=cancel",
      { billingInterval: c.interval, stripe, env: TEST_ENV }
    );
    assert.ok(res.url.startsWith("https://checkout.stripe.com/"));
    assert.equal(res.planId, c.planId);
    const lastCreated = stripe.createdSessions.at(-1);
    assert.equal(lastCreated.params.line_items[0].price, c.expectedPrice);
    assert.equal(lastCreated.params.metadata.planId, c.planId);
  }
});

test("ProductWorks checkout reports explicit MISSING_CHECKOUT_CONFIG when STRIPE_APP_PRODUCTWORKS_PRICE_ID is unset", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe();
  const missingEnv = { ...TEST_ENV, STRIPE_APP_PRODUCTWORKS_PRICE_ID: "" };

  await assert.rejects(
    () =>
      createBillingCheckoutSession(
        db,
        "user_pw_missing",
        "creator@example.com",
        "app-productworks",
        "https://app.contentpaysus.com/pricing",
        "https://app.contentpaysus.com/pricing",
        { stripe, env: missingEnv }
      ),
    (err: any) => err instanceof CommerceError && err.code === "MISSING_CHECKOUT_CONFIG" && err.statusCode === 503
  );
});

test("Checkout reuses existing Stripe customer ID across legacy and universal records without duplicates", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe({
    customers: {
      cus_legacy_123: { id: "cus_legacy_123", email: "reuse@example.com", livemode: false },
    },
  });

  // Simulate legacy ThreadsWorks record lacking livemode field
  await db.collection("stripe_customers_by_user").doc("user_reuse").set({
    customerId: "cus_legacy_123",
    email: "reuse@example.com",
  });

  await createBillingCheckoutSession(
    db,
    "user_reuse",
    "reuse@example.com",
    "app-productworks",
    "https://app.contentpaysus.com/pricing",
    "https://app.contentpaysus.com/pricing",
    { stripe, env: TEST_ENV }
  );

  const session = stripe.createdSessions.at(-1);
  assert.equal(session.params.customer, "cus_legacy_123");
  assert.equal(session.params.customer_email, undefined);
});

test("Duplicate subscription checkout is blocked with 409 ALREADY_SUBSCRIBED and bundle holders are blocked with 409 COVERED_BY_BUNDLE", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe();

  // User already has ProductWorks Pro active
  await db.collection("stripe_subscriptions").doc("sub_pw_1").set({
    subscriptionId: "sub_pw_1",
    userId: "user_dup",
    customerId: "cus_dup",
    planId: "app-productworks",
    appId: "productworks",
    active: true,
    status: "active",
    livemode: false,
  });

  await assert.rejects(
    () =>
      createBillingCheckoutSession(
        db,
        "user_dup",
        "dup@example.com",
        "app-productworks",
        "https://app.contentpaysus.com/pricing",
        "https://app.contentpaysus.com/pricing",
        { stripe, env: TEST_ENV }
      ),
    (err: any) => err instanceof CommerceError && err.code === "ALREADY_SUBSCRIBED" && err.statusCode === 409
  );

  // User with ContentPaysBundle cannot purchase ProductWorks Pro separately
  await db.collection("stripe_subscriptions").doc("sub_bundle_1").set({
    subscriptionId: "sub_bundle_1",
    userId: "user_bundle",
    customerId: "cus_bundle",
    planId: "contentpaysbundle",
    active: true,
    status: "active",
    livemode: false,
  });

  await assert.rejects(
    () =>
      createBillingCheckoutSession(
        db,
        "user_bundle",
        "bundle@example.com",
        "app-productworks",
        "https://app.contentpaysus.com/pricing",
        "https://app.contentpaysus.com/pricing",
        { stripe, env: TEST_ENV }
      ),
    (err: any) => err instanceof CommerceError && err.code === "COVERED_BY_BUNDLE" && err.statusCode === 409
  );
});

test("Upgrading to ContentPaysBundle while holding individual subscription flags overlap without auto-canceling", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe();

  await db.collection("stripe_subscriptions").doc("sub_tw_existing").set({
    subscriptionId: "sub_tw_existing",
    userId: "user_overlap",
    customerId: "cus_overlap",
    planId: "threadsworks-pro",
    appId: "threadsworks",
    active: true,
    status: "active",
    livemode: false,
  });

  const checkout = await createBillingCheckoutSession(
    db,
    "user_overlap",
    "overlap@example.com",
    "contentpaysbundle",
    "https://app.contentpaysus.com/pricing",
    "https://app.contentpaysus.com/pricing",
    { stripe, env: TEST_ENV }
  );
  assert.deepEqual(checkout.overlappingPlanIds, ["threadsworks-pro"]);

  // After Bundle activates, summary warns about overlap while preserving both active subscriptions
  await db.collection("stripe_subscriptions").doc("sub_bundle_new").set({
    subscriptionId: "sub_bundle_new",
    userId: "user_overlap",
    customerId: "cus_overlap",
    planId: "contentpaysbundle",
    active: true,
    status: "active",
    livemode: false,
  });

  const summary = await getUserCommerceSummary(db, "user_overlap", { env: TEST_ENV });
  assert.ok(summary.overlapWarning, "Overlap warning must be displayed");
  assert.deepEqual(summary.overlapWarning?.overlappingPlanIds, ["threadsworks-pro"]);
  assert.equal(summary.subscriptions.length, 2, "Existing subscription must NOT be auto-canceled");
});

// =========================================================================
// 3. Webhooks, Idempotency, Lifecycle, Purchase History & Shared Brain Sync
// =========================================================================

test("Webhook lifecycle: activation, renewal, failure, cancellation, refund, async payment, and Shared Brain sync without secrets", async () => {
  const prevMode = process.env.MEMBERSHIP_STRIPE_MODE;
  const prevPwPrice = process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID;
  process.env.MEMBERSHIP_STRIPE_MODE = "test";
  process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID = "price_pw_monthly_900";

  try {
    const db = createMemoryFirestore();
    const userId = "user_lifecycle";

    // A. Delayed async checkout session (unpaid) must NOT grant access prematurely
    await db.collection("stripe_checkout_intents").doc("cs_async_1").set({
      sessionId: "cs_async_1",
      userId,
      planId: "threadsworks-pro",
      status: "created",
      livemode: false,
    });
    await handleBillingWebhookEvent(db, {
      id: "evt_async_pending",
      type: "checkout.session.completed",
      livemode: false,
      created: 1700000000,
      data: {
        object: {
          id: "cs_async_1",
          client_reference_id: userId,
          customer: "cus_life",
          subscription: "sub_tw_life",
          payment_status: "unpaid",
          metadata: { userId, planId: "threadsworks-pro", billingInterval: "monthly" },
          livemode: false,
        },
      },
    });
    let ent = await getUserEntitlements(db, userId, { env: TEST_ENV });
    assert.equal(ent.activePlanIds.includes("threadsworks-pro"), false, "Unpaid async session must not activate access");
    let sessStatus = await getCheckoutSessionStatus(db, userId, "cs_async_1", { env: TEST_ENV });
    assert.equal(sessStatus.status, "pending");

    // B. Async payment succeeds -> activates entitlement + records verified purchase + syncs Shared Brain
    await handleBillingWebhookEvent(db, {
      id: "evt_async_paid",
      type: "checkout.session.async_payment_succeeded",
      livemode: false,
      created: 1700000010,
      data: {
        object: {
          id: "cs_async_1",
          client_reference_id: userId,
          customer: "cus_life",
          subscription: "sub_tw_life",
          invoice: "in_tw_1",
          amount_total: 700,
          currency: "usd",
          payment_status: "paid",
          metadata: { userId, planId: "threadsworks-pro", billingInterval: "monthly" },
          livemode: false,
        },
      },
    });
    ent = await getUserEntitlements(db, userId, { env: TEST_ENV });
    assert.ok(ent.activePlanIds.includes("threadsworks-pro"));
    assert.ok(ent.isProSubscriber);

    sessStatus = await getCheckoutSessionStatus(db, userId, "cs_async_1", { env: TEST_ENV });
    assert.equal(sessStatus.status, "confirmed");
    assert.equal(sessStatus.active, true);

    // Verify Shared Brain summary contains ONLY non-sensitive membership flags (zero customer IDs/secrets)
    const brainDoc = await db.collection("users").doc(userId).collection("shared_intelligence").doc("membership_summary").get();
    assert.ok(brainDoc.exists);
    const brainData = brainDoc.data();
    assert.equal(brainData.authoritativeForAccessControl, false);
    assert.ok(brainData.activePlanIds.includes("threadsworks-pro"));
    assert.equal(brainData.stripeCustomerId, undefined);
    assert.equal(brainData.customerId, undefined);

    // C. ProductWorks scoped webhook activation + duplicate replay idempotency
    await db.collection("stripe_checkout_intents").doc("cs_pw_1").set({
      sessionId: "cs_pw_1",
      userId,
      planId: "app-productworks",
      status: "created",
      livemode: false,
    });
    const pwStripe = createFakeStripe({
      subscriptions: {
        sub_pw_life: {
          id: "sub_pw_life",
          customer: "cus_life",
          status: "active",
          livemode: false,
          current_period_end: 1800000000,
          cancel_at_period_end: false,
          metadata: { userId, planId: "app-productworks" },
          items: { data: [{ price: { id: "price_pw_monthly_900" }, quantity: 1 }] },
        },
      },
    });
    const pwEvent = {
      id: "evt_pw_1",
      type: "checkout.session.completed",
      livemode: false,
      created: 1700000050,
      data: {
        object: {
          id: "cs_pw_1",
          client_reference_id: userId,
          customer: "cus_life",
          subscription: "sub_pw_life",
          invoice: "in_pw_1",
          amount_total: 900,
          currency: "usd",
          payment_status: "paid",
          metadata: { userId, planId: "app-productworks" },
        },
      },
    };
    assert.equal(await handleProductWorksBillingEvent(db, pwStripe, pwEvent), true);
    // Replay same event -> idempotent, no duplicate records
    assert.equal(await handleProductWorksBillingEvent(db, pwStripe, pwEvent), true);

    ent = await getUserEntitlements(db, userId, { env: TEST_ENV });
    assert.ok(ent.activePlanIds.includes("app-productworks"));
    assert.ok(ent.accessibleAppIds.includes("productworks"));

    // D. Invoice paid renewal with receipt URL
    await handleBillingWebhookEvent(db, {
      id: "evt_inv_paid",
      type: "invoice.paid",
      livemode: false,
      created: 1700000100,
      data: {
        object: {
          id: "in_tw_1",
          subscription: "sub_tw_life",
          amount_paid: 700,
          currency: "usd",
          hosted_invoice_url: "https://invoice.stripe.com/i/acct_123/test_receipt",
          livemode: false,
        },
      },
    });

    // E. Invoice payment failure marks subscription past_due & records failed invoice
    await handleBillingWebhookEvent(db, {
      id: "evt_inv_fail",
      type: "invoice.payment_failed",
      livemode: false,
      created: 1700000200,
      data: {
        object: {
          id: "in_tw_fail",
          subscription: "sub_tw_life",
          amount_paid: 0,
          currency: "usd",
          livemode: false,
        },
      },
    });
    ent = await getUserEntitlements(db, userId, { env: TEST_ENV });
    assert.equal(ent.activePlanIds.includes("threadsworks-pro"), false, "Payment failure revokes active entitlement");

    // F. Refund updates purchase status to refunded
    await handleBillingWebhookEvent(db, {
      id: "evt_refund_1",
      type: "charge.refunded",
      livemode: false,
      created: 1700000300,
      data: {
        object: {
          id: "ch_1",
          invoice: "in_tw_1",
          amount_refunded: 700,
          currency: "usd",
          receipt_url: "https://pay.stripe.com/receipts/ch_1",
          livemode: false,
        },
      },
    });

    // G. Subscription deleted cancels ProductWorks cleanly
    await handleBillingWebhookEvent(db, {
      id: "evt_sub_del",
      type: "customer.subscription.deleted",
      livemode: false,
      created: 1700000400,
      data: {
        object: {
          id: "sub_pw_life",
          metadata: { userId, planId: "app-productworks" },
        },
      },
    });
    ent = await getUserEntitlements(db, userId, { env: TEST_ENV });
    assert.equal(ent.activePlanIds.includes("app-productworks"), false);

    // Verify purchases list
    const purchases = await getUserPurchases(db, userId, { env: TEST_ENV });
    const refunded = purchases.find(p => p.id === "in_tw_1");
    const pwPurchase = purchases.find(p => p.id === "in_pw_1");
    const failed = purchases.find(p => p.id === "in_tw_fail");
    assert.equal(refunded?.status, "refunded");
    assert.equal(pwPurchase?.status, "paid");
    assert.equal(pwPurchase?.amountPaidCents, 900);
    assert.equal(failed?.status, "failed");
  } finally {
    if (prevMode === undefined) delete process.env.MEMBERSHIP_STRIPE_MODE;
    else process.env.MEMBERSHIP_STRIPE_MODE = prevMode;
    if (prevPwPrice === undefined) delete process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID;
    else process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID = prevPwPrice;
  }
});

// =========================================================================
// 4. HTTP Auth Enforcement, Cross-User Isolation, Portal & Future App Scaling
// =========================================================================

test("HTTP billing routes enforce auth (401), cross-user isolation (403), portal ownership, and future app registration", async () => {
  const db = createMemoryFirestore();
  const stripe = createFakeStripe();

  const futureAppPlan: CommercePlanDefinition = {
    id: "app-launchworks",
    appId: "launchworks",
    name: "LaunchWorks Pro",
    description: "Plan and coordinate product launches.",
    category: "app",
    monthlyCents: 1500,
    annualCents: null,
    oneTimeCents: null,
    currency: "usd",
    billingType: "recurring",
    supportsAnnualOption: false,
    annualSavingsCents: null,
    annualSavingsPercent: null,
    includedEntitlements: ["launchworks"],
    features: ["Full launch orchestration"],
    availabilityStatus: "available",
    displayOrder: 6,
    bundleEligible: true,
    purchasable: true,
    checkoutReady: true,
    ctaLabel: "Get LaunchWorks Pro",
    activeLabel: "Manage Subscription",
  };

  const envWithFuture: NodeJS.ProcessEnv = {
    ...TEST_ENV,
    STRIPE_APP_LAUNCHWORKS_PRICE_ID: "price_future_app_1500",
  };

  // Seed user_a and user_b data
  await db.collection("stripe_customers_by_user").doc("user_a").set({
    customerId: "cus_user_a",
    userId: "user_a",
    livemode: false,
  });
  await db.collection("stripe_purchases").doc("in_a_1").set({
    id: "in_a_1",
    userId: "user_a",
    planId: "app-productworks",
    productName: "ProductWorks Pro",
    amountPaidCents: 900,
    currency: "usd",
    status: "paid",
    livemode: false,
    purchaseDate: "2026-10-01T00:00:00.000Z",
  });
  await db.collection("stripe_purchases").doc("in_b_1").set({
    id: "in_b_1",
    userId: "user_b",
    planId: "contentpaysclub",
    productName: "ContentPaysClub",
    amountPaidCents: 2900,
    currency: "usd",
    status: "paid",
    livemode: false,
    purchaseDate: "2026-10-02T00:00:00.000Z",
  });

  const app = express();
  app.use(express.json());
  app.use(
    "/api/billing",
    createBillingRouter(db, {
      stripe,
      env: envWithFuture,
      extraPlans: [futureAppPlan],
      verifyToken: async (token: string) => {
        if (token === "token_user_a") return { uid: "user_a", email: "a@example.com", email_verified: true };
        if (token === "token_user_b") return { uid: "user_b", email: "b@example.com", email_verified: true };
        throw new Error("Invalid token");
      },
    })
  );

  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Public config automatically includes newly registered future app
    const configRes = await fetch(`${baseUrl}/api/billing/config`);
    const configJson = await configRes.json();
    assert.equal(configRes.status, 200);
    assert.ok(configJson.plans.some((p: any) => p.id === "app-launchworks"), "Future app automatically appears in Available Plans");

    // 2. Unauthenticated checkout & portal rejected with 401
    const unauthCheckout = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: "app-productworks" }),
    });
    assert.equal(unauthCheckout.status, 401);

    const unauthPortal = await fetch(`${baseUrl}/api/billing/portal`, { method: "POST" });
    assert.equal(unauthPortal.status, 401);

    // 3. Cross-user purchase history request rejected with 403
    const crossUserRes = await fetch(`${baseUrl}/api/billing/purchases?userId=user_b`, {
      headers: { Authorization: "Bearer token_user_a" },
    });
    assert.equal(crossUserRes.status, 403);

    // 4. Owner purchase history returns ONLY user_a records
    const ownPurchasesRes = await fetch(`${baseUrl}/api/billing/purchases`, {
      headers: { Authorization: "Bearer token_user_a" },
    });
    const ownPurchasesJson = await ownPurchasesRes.json();
    assert.equal(ownPurchasesRes.status, 200);
    assert.equal(ownPurchasesJson.purchases.length, 1);
    assert.equal(ownPurchasesJson.purchases[0].id, "in_a_1");

    // 5. Unreleased app purchase prevented with 403 UNRELEASED_PLAN
    const unreleasedRes = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token_user_a",
      },
      body: JSON.stringify({ planId: "app-creatorworks" }),
    });
    const unreleasedJson = await unreleasedRes.json();
    assert.equal(unreleasedRes.status, 403);
    assert.equal(unreleasedJson.code, "UNRELEASED_PLAN");

    // 6. Future available app checkout works immediately with zero extra routes
    const futureCheckoutRes = await fetch(`${baseUrl}/api/billing/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token_user_a",
      },
      body: JSON.stringify({ planId: "app-launchworks" }),
    });
    const futureCheckoutJson = await futureCheckoutRes.json();
    assert.equal(futureCheckoutRes.status, 200);
    assert.ok(futureCheckoutJson.url.startsWith("https://checkout.stripe.com/"));

    // 7. Billing portal works for user_a with verified customer & fails 404 for user_b without billing profile
    const portalA = await fetch(`${baseUrl}/api/billing/portal`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token_user_a",
      },
      body: JSON.stringify({ returnUrl: "https://app.contentpaysus.com/pricing" }),
    });
    const portalAJson = await portalA.json();
    assert.equal(portalA.status, 200);
    assert.equal(portalAJson.url, "https://billing.stripe.com/p/session/cus_user_a");

    const portalB = await fetch(`${baseUrl}/api/billing/portal`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer token_user_b",
      },
      body: JSON.stringify({ returnUrl: "https://app.contentpaysus.com/pricing" }),
    });
    assert.equal(portalB.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Verified owner has the same bundle in live and preview, without billing mutations", async (t) => {
  const db = createMemoryFirestore();
  const uid = "firebase-owner-uid";
  const email = "owner@example.com";
  let account = { uid, email, emailVerified: true, disabled: false };
  const lookup = t.mock.method(getAuth(), "getUser", async () => account as UserRecord);

  const product = { id: "existing-product", ownerId: uid, title: "Saved before deployment" };
  await db.collection(PRODUCTWORKS_COLLECTIONS.PRODUCTS).doc(product.id).set(product);
  await db.collection(PRODUCTWORKS_COLLECTIONS.USAGE).doc(uid).set({
    generationMonth: new Date().toISOString().slice(0, 7),
    monthlyCompletedCount: 1
  });
  await db.collection(PRODUCTWORKS_COLLECTIONS.USAGE).doc("other-account").set({
    generationMonth: new Date().toISOString().slice(0, 7),
    monthlyCompletedCount: 1
  });

  const identity = { CONTENTPAYS_FOUNDER_UID: uid, CONTENTPAYS_FOUNDER_EMAIL: email.toUpperCase() };
  for (const [region, mode] of [["us-west1", "live"], ["us-west2", "test"]]) {
    const env = { ...identity, MEMBERSHIP_STRIPE_MODE: mode };
    const summary = await getUserCommerceSummary(db, uid, { env });
    const membership = await readMembershipAccess(db, uid, undefined, env);
    assert.equal(summary.entitlements.isOwner, true, region);
    assert.equal(summary.entitlements.isBundleSubscriber, true, region);
    assert.equal(summary.subscriptions[0]?.source, "founder");
    assert.equal(summary.subscriptions[0]?.canManageBilling, false);
    assert.ok(CONTENT_PAYS_US_APPS.every(app => membership.appIds.includes(app.id)));
    assert.ok(CONTENT_PAYS_US_APPS.every(app => summary.entitlements.accessibleAppIds.includes(app.id)));

    const status = await getProductWorksEntitlementStatus(db, uid, undefined, { env });
    assert.equal(status.tier, "bundle");
    assert.equal(status.canGenerate, true);
    assert.equal(status.remainingFreeGenerations, null);
    const generationInput = { idea: "A practical guide to building a repeatable creator workflow.", format: "guide" as const };
    const start = () => startProductGenerationJob(db, {
      ownerId: uid, input: generationInput, env, taskDispatcher: async () => true
    });
    const generation = await start();
    assert.equal(generation.job.status, "queued");
    await cancelProductGenerationJob(db, uid, generation.job.id);
    const usageRef = db.collection(PRODUCTWORKS_COLLECTIONS.USAGE).doc(uid);
    await usageRef.set({
      dailyDate: new Date().toISOString().slice(0, 10),
      dailyGenerations: status.dailyGenerationsLimit
    }, { merge: true });
    await assert.rejects(start, ProductWorksRateLimitError);
    await usageRef.set({ dailyGenerations: 0 }, { merge: true });

    assert.deepEqual(await getProduct(db, uid, product.id), product);
    await assert.rejects(getProduct(db, "other-account", product.id), /access denied/i);

    const other = await getProductWorksEntitlementStatus(db, "other-account", email, { env });
    assert.equal(other.tier, "free");
    assert.equal(other.canGenerate, false);
  }

  const originalLookupCount = lookup.mock.callCount();
  for (const env of [{ CONTENTPAYS_FOUNDER_EMAIL: email }, { CONTENTPAYS_FOUNDER_UID: uid }]) {
    assert.equal((await getUserEntitlements(db, uid, { env })).isOwner, false);
  }
  assert.equal(lookup.mock.callCount(), originalLookupCount);
  for (const candidate of [
    { ...account, emailVerified: false },
    { ...account, disabled: true },
    { ...account, email: "different@example.com" },
    { ...account, uid: "different-uid" }
  ]) {
    account = candidate;
    assert.equal((await getUserEntitlements(db, uid, { env: identity })).isBundleSubscriber, false);
  }
  assert.equal((await db.collection("stripe_subscriptions").get()).docs.length, 0);
  assert.equal((await db.collection("membership_subscriptions").get()).docs.length, 0);
});

test("Billing owner access requires a valid session for the pinned Firebase account", async (t) => {
  const db = createMemoryFirestore();
  const uid = "firebase-owner-uid";
  const email = "owner@example.com";
  t.mock.method(getAuth(), "getUser", async () => ({ uid, email, emailVerified: true, disabled: false }) as UserRecord);
  const app = express();
  app.use("/billing", createBillingRouter(db, {
    env: { CONTENTPAYS_FOUNDER_UID: uid, CONTENTPAYS_FOUNDER_EMAIL: email },
    async verifyToken(token) {
      if (token === "valid-owner-session") return { uid, email, email_verified: true };
      if (token === "valid-other-session") return { uid: "different-uid", email, email_verified: true };
      throw new Error("Invalid token");
    }
  }));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/billing`;
  const request = (path: string, bearer: string) => fetch(base + path, {
    headers: { Authorization: `Bearer ${bearer}` }
  });
  try {
    const owner = await request("/entitlements", "valid-owner-session");
    assert.equal((await owner.json()).entitlements.isBundleSubscriber, true);
    assert.equal((await request("/founder-stats", "valid-owner-session")).status, 200);
    const spoofed = await request("/entitlements", "valid-other-session");
    assert.equal((await spoofed.json()).entitlements.isBundleSubscriber, false);
    assert.equal((await request("/founder-stats", "valid-other-session")).status, 403);
    assert.equal((await request(`/entitlements?userId=${uid}`, "valid-other-session")).status, 403);
    assert.equal((await request("/entitlements", "forged-owner-session")).status, 401);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
