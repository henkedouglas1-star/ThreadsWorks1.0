import test from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_LIMIT_REACHED_MESSAGE,
  FREE_MONTHLY_GENERATION_LIMIT,
  checkAndReserveGeneration,
  commitGeneration,
  getCurrentMonthPeriodKey,
  getGenerationUsage,
} from "../server/generationLimitService";
import {
  FREE_PLAN_ALLOWANCES,
  PRO_TRIAL_DAYS,
  getBillingRegistry,
} from "../server/billingRegistry";
import { createBillingCheckoutSession } from "../server/billingCheckoutService";
import { handleBillingWebhookEvent } from "../server/billingWebhookService";
import { getUserEntitlements } from "../server/entitlementService";

/** Minimal in-memory Firestore double supporting transactions, docs, and simple queries. */
function createMockFirestore() {
  const store = new Map<string, Record<string, any>>();

  const makeDocRef = (path: string) => ({
    id: path.split("/").pop() || "",
    path,
    async get() {
      const data = store.get(path);
      return {
        id: path.split("/").pop() || "",
        exists: data !== undefined,
        data: () => (data ? { ...data } : undefined),
        get: (field: string) => (data ? data[field] : undefined),
      };
    },
    async set(data: Record<string, any>, opts?: { merge?: boolean }) {
      const prev = opts?.merge ? store.get(path) || {} : {};
      store.set(path, { ...prev, ...data });
    },
    async delete() {
      store.delete(path);
    },
    collection(sub: string) {
      return makeColRef(`${path}/${sub}`);
    },
  });

  const makeColRef = (colPath: string) => {
    const queryDocs = (filters: Array<{ field: string; value: any }>) => {
      const prefix = `${colPath}/`;
      const results: any[] = [];
      for (const [key, val] of store.entries()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        if (rest.includes("/")) continue;
        if (filters.every(f => val[f.field] === f.value)) {
          results.push({
            id: rest,
            exists: true,
            data: () => ({ ...val }),
            get: (field: string) => val[field],
          });
        }
      }
      return { empty: results.length === 0, docs: results };
    };

    const makeQuery = (filters: Array<{ field: string; value: any }>) => ({
      where(field: string, _op: string, value: any) {
        return makeQuery([...filters, { field, value }]);
      },
      limit() {
        return makeQuery(filters);
      },
      async get() {
        return queryDocs(filters);
      },
    });

    return {
      doc: (id: string) => makeDocRef(`${colPath}/${id}`),
      where: (field: string, _op: string, value: any) => makeQuery([{ field, value }]),
      async get() {
        return queryDocs([]);
      },
    };
  };

  return {
    _store: store,
    collection: (name: string) => makeColRef(name),
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
      };
      return await fn(tx);
    },
  } as any;
}

test("1. Free plan limit is exactly 15 generated posts/month and Pro price/product remain unchanged", () => {
  assert.equal(FREE_MONTHLY_GENERATION_LIMIT, 15);
  assert.equal(FREE_PLAN_ALLOWANCES.aiGenerationsPerMonth, 15);
  assert.equal(PRO_TRIAL_DAYS, 7);
  assert.match(CANONICAL_LIMIT_REACHED_MESSAGE, /15/);
  assert.match(CANONICAL_LIMIT_REACHED_MESSAGE, /7-day Pro trial/i);

  const proPlan = getBillingRegistry().find(p => p.id === "threadsworks-pro");
  assert.ok(proPlan, "threadsworks-pro plan must exist");
  assert.equal(proPlan.monthlyCents, 700, "Pro monthly price must remain $7 (700 cents)");
  assert.equal(proPlan.annualCents, 5900, "Pro annual price must remain $59 (5900 cents)");
});

test("2. Free users can generate up to 15 posts, 16th post is blocked, and batch generation cannot bypass the limit", async () => {
  const db = createMockFirestore();
  const uid = "free-user-15-test";

  // Generate and commit 12 single posts
  for (let i = 1; i <= 12; i++) {
    const res = await checkAndReserveGeneration(db, uid, "free@example.com", true, 1);
    assert.equal(res.allowed, true, `Post #${i} should be allowed`);
    await commitGeneration(db, uid, res.reservationId, 1);
  }

  // Attempting a 4-post batch at 12/15 (12 + 4 = 16 > 15) MUST be blocked
  const batchBlocked = await checkAndReserveGeneration(db, uid, "free@example.com", true, 4);
  assert.equal(batchBlocked.allowed, false, "Batch exceeding remaining 3 posts must be blocked");
  assert.equal(batchBlocked.remaining, 3);

  // A 3-post batch at 12/15 (12 + 3 = 15 <= 15) IS allowed and brings user to 15/15
  const batchAllowed = await checkAndReserveGeneration(db, uid, "free@example.com", true, 3);
  assert.equal(batchAllowed.allowed, true, "3-post batch fitting exact 15/15 allowance should succeed");
  await commitGeneration(db, uid, batchAllowed.reservationId, 3);

  // 16th single post MUST be blocked
  const sixteenth = await checkAndReserveGeneration(db, uid, "free@example.com", true, 1);
  assert.equal(sixteenth.allowed, false, "16th post must be blocked");
  assert.equal(sixteenth.used, 15);
  assert.equal(sixteenth.remaining, 0);
});

test("3. Monthly quota reset works cleanly when period changes", async () => {
  const db = createMockFirestore();
  const uid = "free-user-reset-test";

  // Seed prior month with 15/15 used
  await db.collection("generation_usage").doc(uid).set({
    userId: uid,
    count: 15,
    period: "2020-01",
    inFlight: 0,
  });

  const usage = await getGenerationUsage(db, uid, "free@example.com", true);
  assert.equal(usage.used, 0);
  assert.equal(usage.remaining, 15);
  assert.equal(usage.period, getCurrentMonthPeriodKey());

  const allowed = await checkAndReserveGeneration(db, uid, "free@example.com", true, 1);
  assert.equal(allowed.allowed, true);
});

test("4. Pro Stripe checkout adds a 7-day free trial using the existing Pro price without creating new products", async () => {
  const db = createMockFirestore();
  let capturedParams: any = null;

  const mockStripe = {
    prices: {
      retrieve: async (id: string) => ({
        id,
        active: true,
        livemode: false,
        currency: "usd",
        unit_amount: 700,
        recurring: { interval: "month" },
      }),
    },
    checkout: {
      sessions: {
        create: async (params: any) => {
          capturedParams = params;
          return { id: "cs_test_trial_1", url: "https://checkout.stripe.com/c/pay/cs_test_trial_1", livemode: false };
        },
      },
    },
  } as any;

  const testEnv = {
    ...process.env,
    STRIPE_MODE: "test",
    STRIPE_SECRET_KEY: "sk_test_dummy",
    STRIPE_MONTHLY_PRICE_ID: "price_existing_pro_monthly_700",
  };

  const res = await createBillingCheckoutSession(
    db,
    "u-trial-1",
    "trial@example.com",
    "threadsworks-pro",
    "https://threadsworks.com/pricing?checkout=success",
    "https://threadsworks.com/pricing?checkout=cancel",
    {
      billingInterval: "monthly",
      stripe: mockStripe,
      env: testEnv,
    }
  );

  assert.equal(res.sessionId, "cs_test_trial_1");
  assert.equal(capturedParams.line_items[0].price, "price_existing_pro_monthly_700");
  assert.equal(capturedParams.payment_method_collection, "always");
  assert.equal(capturedParams.subscription_data.trial_period_days, 7);
  assert.equal(capturedParams.subscription_data.metadata.planId, "threadsworks-pro");
});

test("5. Trial webhook activates Pro with $0 charge today, existing Pro stays unlimited, and trial cancellation revokes Pro access", async () => {
  const db = createMockFirestore();
  const uid = "u-trial-webhook";

  // 1) checkout.session.completed for 7-day trial ($0 today, no_payment_required)
  await handleBillingWebhookEvent(db, {
    id: "evt_trial_start_1",
    type: "checkout.session.completed",
    livemode: false,
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: "cs_trial_1",
        client_reference_id: uid,
        customer: "cus_trial_1",
        subscription: "sub_trial_1",
        payment_status: "no_payment_required",
        amount_total: 0,
        currency: "usd",
        metadata: { userId: uid, planId: "threadsworks-pro", billingInterval: "monthly" },
      },
    },
  });

  const subDoc = await db.collection("stripe_subscriptions").doc("sub_trial_1").get();
  assert.equal(subDoc.get("status"), "trialing");
  assert.equal(subDoc.get("active"), true);
  assert.equal(subDoc.get("priceCents"), 700, "Existing Pro $7 price preserved for post-trial billing");

  // No immediate fake paid purchase recorded during $0 trial start
  const purchaseDoc = await db.collection("user_purchases").doc("cs_trial_1").get();
  assert.equal(purchaseDoc.exists, false, "No immediate charge record should be created during trial start");

  // User has full Pro entitlement & unlimited generations during trial
  const entDuringTrial = await getUserEntitlements(db, uid);
  assert.equal(entDuringTrial.isProSubscriber, true);
  const trialGen = await checkAndReserveGeneration(db, uid, "trial@example.com", true, 30);
  assert.equal(trialGen.allowed, true);
  assert.equal(trialGen.isPro, true);

  // 2) Cancel during trial -> customer.subscription.deleted revokes Pro access immediately
  await handleBillingWebhookEvent(db, {
    id: "evt_trial_cancel_1",
    type: "customer.subscription.deleted",
    livemode: false,
    created: Math.floor(Date.now() / 1000) + 10,
    data: {
      object: {
        id: "sub_trial_1",
        customer: "cus_trial_1",
        status: "canceled",
        metadata: { userId: uid, planId: "threadsworks-pro", billingInterval: "monthly" },
      },
    },
  });

  const entAfterCancel = await getUserEntitlements(db, uid);
  assert.equal(entAfterCancel.isProSubscriber, false, "Canceling during trial must revoke Pro access");
});
