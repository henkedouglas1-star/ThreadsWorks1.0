import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import {
  createBillingCheckoutSession,
  getCheckoutSessionStatus,
  isUserEligibleForProTrial
} from "../server/billingCheckoutService";
import { handleBillingWebhookEvent } from "../server/billingWebhookService";
import {
  handleCheckoutSessionExpired,
  hasRecoveryEmailConsent,
  isValidStripeRecoveryUrl,
  type TransactionalEmailPayload
} from "../server/billingRecoveryService";
import { notifyAdminOfConfirmedSale } from "../server/billingSalesNotificationService";
import { getUserEntitlements } from "../server/entitlementService";
import {
  isDuplicateEvent,
  resetAnalyticsDedupeForTests,
  sanitizeAnalyticsParams,
  trackAddPaymentInfo,
  trackBeginCheckout,
  trackEvent,
  trackSignUp,
  trackTrialEvent,
  trackVerifiedPurchase
} from "../src/utils/analytics";

function createInMemoryFirestore() {
  const store = new Map<string, Map<string, Record<string, any>>>();
  const getCol = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };

  const makeDocRef = (colName: string, docId: string) => ({
    id: docId,
    async get() {
      const data = getCol(colName).get(docId);
      return {
        id: docId,
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
      };
    },
    async set(data: Record<string, any>, opts?: { merge?: boolean }) {
      const col = getCol(colName);
      const prev = opts?.merge ? col.get(docId) || {} : {};
      col.set(docId, { ...prev, ...data });
    },
    async delete() {
      getCol(colName).delete(docId);
    },
  });

  const makeQuery = (colName: string, filters: Array<[string, string, any]> = []) => ({
    where(field: string, op: string, value: any) {
      return makeQuery(colName, [...filters, [field, op, value]]);
    },
    limit(n: number) {
      return {
        async get() {
          const res = await makeQuery(colName, filters).get();
          return { docs: res.docs.slice(0, n), empty: res.docs.length === 0 };
        },
      };
    },
    async get() {
      const col = getCol(colName);
      const docs: any[] = [];
      for (const [id, data] of col.entries()) {
        const matches = filters.every(([f, op, v]) => {
          if (op === "==") return data[f] === v;
          return false;
        });
        if (matches) {
          docs.push({
            id,
            exists: true,
            ref: makeDocRef(colName, id),
            data: () => ({ ...data }),
          });
        }
      }
      return { docs, empty: docs.length === 0 };
    },
  });

  const db: any = {
    collection(colName: string) {
      return {
        doc: (docId: string) => makeDocRef(colName, docId),
        where: (field: string, op: string, value: any) => makeQuery(colName, [[field, op, value]]),
        get: () => makeQuery(colName).get(),
      };
    },
    async runTransaction(fn: (tx: any) => Promise<any>) {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
      };
      return fn(tx);
    },
    _dump(colName: string, docId: string) {
      return getCol(colName).get(docId);
    },
  };
  return db;
}

const TEST_ENV: NodeJS.ProcessEnv = {
  STRIPE_SECRET_KEY: "sk_test_mock_key_1234567890",
  MEMBERSHIP_STRIPE_MODE: "test",
  STRIPE_MONTHLY_PRICE_ID: "price_test_threadsworks_7_mo",
  STRIPE_YEARLY_PRICE_ID: "price_test_threadsworks_59_yr",
  ADMIN_SALES_NOTIFY_EMAIL: "admin-test@example.com",
};

test("Phase 1 & Issue #199: checkout enables after_expiration.recovery, consent_collection, and enforces one-time 7-day Pro trial eligibility", async () => {
  const db = createInMemoryFirestore();
  const capturedParams: any[] = [];

  const mockStripe = {
    prices: {
      retrieve: async (id: string) => ({
        id,
        active: true,
        currency: "usd",
        unit_amount: 700,
        recurring: { interval: "month", interval_count: 1 },
        livemode: false,
      }),
    },
    customers: { list: async () => ({ data: [] }) },
    checkout: {
      sessions: {
        create: async (params: any) => {
          capturedParams.push(params);
          return {
            id: `cs_test_session_${capturedParams.length}`,
            url: `https://checkout.stripe.com/c/pay/cs_test_session_${capturedParams.length}`,
            livemode: false,
          };
        },
      },
    },
  };

  // Eligible new free user receives 7-day trial + recovery + promotions consent
  assert.equal(await isUserEligibleForProTrial(db, "user_trial_1"), true);
  const first = await createBillingCheckoutSession(
    db,
    "user_trial_1",
    "creator1@example.com",
    "threadsworks-pro",
    "https://threadsworks.com/pricing?checkout=success",
    "https://threadsworks.com/pricing?checkout=cancel",
    { stripe: mockStripe, env: TEST_ENV }
  );

  assert.equal(first.sessionId, "cs_test_session_1");
  assert.deepEqual(capturedParams[0].after_expiration, {
    recovery: { enabled: true, allow_promotion_codes: false },
  });
  assert.deepEqual(capturedParams[0].consent_collection, { promotions: "auto" });
  assert.equal(capturedParams[0].payment_method_collection, "always");
  assert.equal(capturedParams[0].subscription_data.trial_period_days, 7);

  // Mark prior trial used (e.g., after prior canceled trial) -> repeat trial must be denied!
  await db.collection("users").doc("user_trial_1").set({ proTrialUsed: true }, { merge: true });
  assert.equal(await isUserEligibleForProTrial(db, "user_trial_1"), false);

  await createBillingCheckoutSession(
    db,
    "user_trial_1",
    "creator1@example.com",
    "threadsworks-pro",
    "https://threadsworks.com/pricing?checkout=success",
    "https://threadsworks.com/pricing?checkout=cancel",
    { stripe: mockStripe, env: TEST_ENV }
  );
  assert.equal(capturedParams[1].subscription_data.trial_period_days, undefined);
  assert.equal(capturedParams[1].metadata.trialApplied, "false");
});

test("Phase 1: checkout.session.expired sends consent-aware recovery email once, validates Stripe URL, suppresses after payment, and tracks recovered conversions", async () => {
  const db = createInMemoryFirestore();
  const sentEmails: TransactionalEmailPayload[] = [];
  const emailSender = async (payload: TransactionalEmailPayload) => {
    sentEmails.push(payload);
    return { sent: true, provider: "resend" as const, status: "sent" as const, messageId: `msg_${sentEmails.length}` };
  };

  assert.equal(isValidStripeRecoveryUrl("https://checkout.stripe.com/c/recover/cs_test_1"), "https://checkout.stripe.com/c/recover/cs_test_1");
  assert.equal(isValidStripeRecoveryUrl("https://evil.example.com/phish"), null);
  assert.equal(hasRecoveryEmailConsent({ consent: { promotions: "opt_out" } }, { checkoutRecoveryConsent: true }).consented, false);
  assert.equal(hasRecoveryEmailConsent({ consent: { promotions: "opt_in" } }, null).consented, true);

  // 1. Without consent -> skipped, 0 emails sent
  const noConsent = await handleCheckoutSessionExpired(
    db,
    {
      id: "evt_exp_1",
      type: "checkout.session.expired",
      livemode: false,
      data: {
        object: {
          id: "cs_exp_no_consent",
          client_reference_id: "user_rec_1",
          customer_details: { email: "user1@example.com" },
          metadata: { userId: "user_rec_1", planId: "threadsworks-pro" },
          consent: { promotions: "opt_out" },
          after_expiration: { recovery: { url: "https://checkout.stripe.com/c/recover/cs_exp_no_consent" } },
        },
      },
    },
    { emailSender }
  );
  assert.equal(noConsent.action, "skipped_no_consent");
  assert.equal(sentEmails.length, 0);

  // 2. With opt-in consent + valid Stripe recovery URL -> sent once; duplicate webhook skipped atomically
  const expEvent = {
    id: "evt_exp_2",
    type: "checkout.session.expired",
    livemode: false,
    data: {
      object: {
        id: "cs_exp_valid_1",
        client_reference_id: "user_rec_2",
        customer_details: { email: "user2@example.com" },
        metadata: { userId: "user_rec_2", planId: "threadsworks-pro" },
        consent: { promotions: "opt_in" },
        after_expiration: { recovery: { url: "https://checkout.stripe.com/c/recover/cs_exp_valid_1" } },
      },
    },
  };
  const firstAttempt = await handleCheckoutSessionExpired(db, expEvent, { emailSender });
  assert.equal(firstAttempt.action, "sent");
  assert.equal(sentEmails.length, 1);
  assert.ok(sentEmails[0].text.includes("https://checkout.stripe.com/c/recover/cs_exp_valid_1"));

  const duplicateAttempt = await handleCheckoutSessionExpired(db, expEvent, { emailSender });
  assert.equal(duplicateAttempt.action, "duplicate_skipped");
  assert.equal(sentEmails.length, 1);

  // 3. User completes recovered checkout -> marks recovery record as recovered + sends 1 admin sale notification
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_recovered_complete",
      type: "checkout.session.completed",
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "cs_recovered_2",
          recovered_from: "cs_exp_valid_1",
          client_reference_id: "user_rec_2",
          customer: "cus_rec_2",
          subscription: "sub_rec_2",
          invoice: "in_rec_2",
          payment_status: "paid",
          amount_total: 700,
          currency: "usd",
          mode: "subscription",
          livemode: false,
          metadata: { userId: "user_rec_2", planId: "threadsworks-pro", billingInterval: "monthly" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );

  const recDoc = db._dump("stripe_checkout_recoveries", "cs_exp_valid_1");
  assert.equal(recDoc.recovered, true);
  assert.equal(recDoc.status, "recovered");
  assert.equal(recDoc.recoveredVia, "stripe_recovery_link");

  // 4. Subsequent expired session for same already-paid user is suppressed
  const suppressed = await handleCheckoutSessionExpired(
    db,
    {
      id: "evt_exp_after_paid",
      type: "checkout.session.expired",
      livemode: false,
      data: {
        object: {
          id: "cs_exp_after_paid",
          client_reference_id: "user_rec_2",
          customer_details: { email: "user2@example.com" },
          metadata: { userId: "user_rec_2", planId: "threadsworks-pro" },
          consent: { promotions: "opt_in" },
          after_expiration: { recovery: { url: "https://checkout.stripe.com/c/recover/cs_exp_after_paid" } },
        },
      },
    },
    { emailSender }
  );
  assert.equal(suppressed.action, "suppressed_already_paid");
});

test("Phase 2 & Phase 3: Stripe webhook signature verification, full payment lifecycle, delayed payment, renewal, cancellation, and idempotent admin sale notifications with zero sensitive payment data", async () => {
  const stripe = new Stripe(["sk", "test", "mock_sig_only_000000000000"].join("_"));
  const webhookSecret = "whsec_test_secret_1234567890abcdef";
  const payload = JSON.stringify({
    id: "evt_sig_verify_1",
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    data: { object: { id: "cs_sig_1" } },
  });

  // Valid Stripe signature succeeds; tampered payload fails closed
  const validHeader = stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
  const verifiedEvent = stripe.webhooks.constructEvent(payload, validHeader, webhookSecret);
  assert.equal(verifiedEvent.id, "evt_sig_verify_1");
  assert.throws(() => stripe.webhooks.constructEvent(payload + " ", validHeader, webhookSecret));

  const db = createInMemoryFirestore();
  const adminEmails: TransactionalEmailPayload[] = [];
  const emailSender = async (p: TransactionalEmailPayload) => {
    adminEmails.push(p);
    return { sent: true, provider: "resend" as const, status: "sent" as const, messageId: `adm_${adminEmails.length}` };
  };

  // 1. Delayed payment pending -> does NOT activate Pro or notify admin
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_pending_1",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_delayed_1",
          client_reference_id: "user_life_1",
          payment_status: "unpaid",
          metadata: { userId: "user_life_1", planId: "threadsworks-pro" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );
  let ent = await getUserEntitlements(db, "user_life_1", { env: TEST_ENV });
  assert.equal(ent.isProSubscriber, false);
  assert.equal(adminEmails.length, 0);

  // 2. Delayed payment succeeds -> activates Pro + sends 1 sanitized admin sale notification
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_async_ok_1",
      type: "checkout.session.async_payment_succeeded",
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "cs_delayed_1",
          client_reference_id: "user_life_1",
          customer: "cus_life_1",
          subscription: "sub_life_1",
          invoice: "in_life_1",
          payment_status: "paid",
          amount_total: 700,
          currency: "usd",
          livemode: false,
          metadata: { userId: "user_life_1", planId: "threadsworks-pro", billingInterval: "monthly" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );
  ent = await getUserEntitlements(db, "user_life_1", { env: TEST_ENV });
  assert.equal(ent.isProSubscriber, true);
  assert.equal(adminEmails.length, 1);
  assert.equal(adminEmails[0].to, "admin-test@example.com");
  assert.ok(adminEmails[0].text.includes("ThreadsWorks Pro"));
  assert.ok(adminEmails[0].text.includes("$7.00 USD"));
  assert.ok(adminEmails[0].text.includes("in_life_1"));
  assert.ok(!/4242|pm_|card_|cvc|sk_test/i.test(adminEmails[0].text));

  // 3. Paired invoice.paid for SAME invoice id -> idempotently deduplicated (NO duplicate email)
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_inv_same_1",
      type: "invoice.paid",
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "in_life_1",
          subscription: "sub_life_1",
          amount_paid: 700,
          currency: "usd",
          livemode: false,
          metadata: { userId: "user_life_1", planId: "threadsworks-pro" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );
  assert.equal(adminEmails.length, 1);

  // 4. Subscription renewal (new invoice id) -> sends 1 renewal sale notification
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_inv_renew_2",
      type: "invoice.paid",
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "in_life_renew_2",
          subscription: "sub_life_1",
          amount_paid: 700,
          currency: "usd",
          livemode: false,
          metadata: { userId: "user_life_1", planId: "threadsworks-pro" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );
  assert.equal(adminEmails.length, 2);

  // 5. Subscription cancellation -> removes Pro entitlement immediately
  await handleBillingWebhookEvent(
    db,
    {
      id: "evt_sub_del_1",
      type: "customer.subscription.deleted",
      livemode: false,
      data: {
        object: {
          id: "sub_life_1",
          status: "canceled",
          metadata: { userId: "user_life_1", planId: "threadsworks-pro" },
        },
      },
    },
    { emailSender, env: TEST_ENV }
  );
  ent = await getUserEntitlements(db, "user_life_1", { env: TEST_ENV });
  assert.equal(ent.isProSubscriber, false);

  // 6. $0 trial start never triggers a paid sale notification
  const zeroSale = await notifyAdminOfConfirmedSale(
    db,
    {
      transactionRef: "cs_zero_trial",
      eventType: "checkout.session.completed",
      planId: "threadsworks-pro",
      amountPaidCents: 0,
      currency: "usd",
    },
    { emailSender, env: TEST_ENV }
  );
  assert.equal(zeroSale.action, "skipped_non_paid");
  assert.equal(adminEmails.length, 2);
});

test("Phase 4: GA4 validates sign_up, begin_checkout, add_payment_info, purchase deduplication, campaign attribution, and zero PII", () => {
  const fired: Array<[string, Record<string, any>]> = [];
  const storage = new Map<string, string>();
  const sessStorage = new Map<string, string>();
  sessStorage.set(
    "tw_acquisition_attribution_v1",
    JSON.stringify({
      landing_page: "/pricing",
      utm_source: "threads",
      utm_medium: "organic",
      utm_campaign: "pro_trial_launch",
    })
  );

  (globalThis as any).window = {
    __TW_ANALYTICS_TEST_ALLOW__: true,
    location: { hostname: "threadsworks.com", origin: "https://threadsworks.com", pathname: "/pricing", search: "" },
    innerWidth: 1280,
    gtag: (_cmd: string, name: string, params: Record<string, any>) => {
      fired.push([name, params]);
    },
  };
  (globalThis as any).localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  };
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => sessStorage.get(k) ?? null,
    setItem: (k: string, v: string) => sessStorage.set(k, v),
  };

  try {
    resetAnalyticsDedupeForTests();
    const cleaned = sanitizeAnalyticsParams({
      plan_id: "threadsworks-pro",
      value: 7,
      currency: "USD",
      email: "private@example.com",
      name: "Douglas",
      user_id: "uid_123",
    });
    assert.equal(cleaned.plan_id, "threadsworks-pro");
    assert.equal(cleaned.email, undefined);
    assert.equal(cleaned.name, undefined);
    assert.equal(cleaned.user_id, undefined);

    assert.equal(trackSignUp("password"), true);
    assert.equal(trackBeginCheckout({ planId: "threadsworks-pro", value: 7, currency: "USD" }), true);
    assert.equal(trackAddPaymentInfo({ planId: "threadsworks-pro", value: 7, currency: "USD" }), true);
    assert.equal(trackTrialEvent("trial_started", { planId: "threadsworks-pro", transactionId: "cs_trial_12345678" }), true);

    // Unverified direct purchase call is blocked
    assert.equal(trackEvent("purchase", { transaction_id: "cs_paid_12345678", value: 7, currency: "USD" }), false);

    // Verified purchase fires once and is permanently deduplicated by transaction_id
    assert.equal(
      trackVerifiedPurchase({ transactionId: "cs_paid_12345678", value: 7, currency: "USD", planId: "threadsworks-pro" }),
      true
    );
    assert.equal(
      trackVerifiedPurchase({ transactionId: "cs_paid_12345678", value: 7, currency: "USD", planId: "threadsworks-pro" }),
      false
    );

    const names = fired.map(([n]) => n);
    assert.deepEqual(names, ["sign_up", "begin_checkout", "add_payment_info", "trial_started", "purchase"]);

    // Verify attribution preserved on every event and zero PII leaked
    for (const [, params] of fired) {
      assert.equal(params.utm_source, "threads");
      assert.equal(params.utm_campaign, "pro_trial_launch");
      assert.equal(params.landing_page, "/pricing");
      assert.equal(params.email, undefined);
    }

    assert.equal(
      isDuplicateEvent("begin_checkout", { plan_id: "threadsworks-pro", selected_plan: "threadsworks-pro" }, Date.now()),
      true
    );
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
    delete (globalThis as any).sessionStorage;
  }
});
