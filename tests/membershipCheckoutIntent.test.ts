import test from "node:test";
import assert from "node:assert/strict";
import { createMembershipCheckoutIntent, MembershipCheckoutError, MEMBERSHIP_INTENT_COLLECTION, MEMBERSHIP_LOCK_COLLECTION, membershipCheckoutLockId } from "../server/membershipCheckoutIntent";

class MemoryMembershipDb {
  readonly records = new Map<string, Record<string, any>>();
  private tail: Promise<void> = Promise.resolve();

  collection(name: string) {
    const db = this;
    return {
      doc(id: string) {
        const key = `${name}/${id}`;
        return {
          key,
          async get() {
            const value = db.records.get(key);
            return { id, exists: value !== undefined, data: () => value ? { ...value } : undefined };
          },
          async create(value: any) {
            if (db.records.has(key)) throw new Error("already exists");
            db.records.set(key, { ...value });
          },
          async set(value: any) { db.records.set(key, { ...value }); },
          async update(value: any) { db.records.set(key, { ...db.records.get(key), ...value }); },
          async delete() { db.records.delete(key); }
        };
      },
      where(field: string, _op: string, expected: unknown) {
        return {
          async get() {
            const docs = Array.from(db.records.entries())
              .filter(([key, value]) => key.startsWith(`${name}/`) && value[field] === expected)
              .map(([key, value]) => ({ id: key.slice(name.length + 1), data: () => ({ ...value }) }));
            return { docs };
          }
        };
      }
    };
  }

  async runTransaction<T>(callback: (tx: any) => Promise<T>): Promise<T> {
    const prior = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => { release = resolve; });
    await prior;
    try {
      const tx = {
        get: async (ref: any) => ref?.get ? ref.get() : ref?.get ? ref.get() : ref?.then ? ref : undefined,
        create: (ref: any, value: any) => {
          if (this.records.has(ref.key)) throw new Error("already exists");
          this.records.set(ref.key, { ...value });
        },
        set: (ref: any, value: any) => this.records.set(ref.key, { ...value }),
        update: (ref: any, value: any) => this.records.set(ref.key, { ...this.records.get(ref.key), ...value }),
        delete: (ref: any) => this.records.delete(ref.key)
      };
      return await callback(tx);
    } finally { release(); }
  }
}

function configuredEnv() {
  const previous = {
    MEMBERSHIP_CHECKOUT_ENABLED: process.env.MEMBERSHIP_CHECKOUT_ENABLED,
    MEMBERSHIP_STRIPE_MODE: process.env.MEMBERSHIP_STRIPE_MODE,
    STRIPE_CLUB_PRICE_ID: process.env.STRIPE_CLUB_PRICE_ID,
    STRIPE_BUNDLE_PRICE_ID: process.env.STRIPE_BUNDLE_PRICE_ID
  };
  process.env.MEMBERSHIP_CHECKOUT_ENABLED = "true";
  process.env.MEMBERSHIP_STRIPE_MODE = "test";
  process.env.STRIPE_CLUB_PRICE_ID = "price_club_test";
  process.env.STRIPE_BUNDLE_PRICE_ID = "price_bundle_test";
  return () => Object.entries(previous).forEach(([key, value]) => value === undefined ? delete process.env[key] : process.env[key] = value);
}

function stripeMock() {
  const created: any[] = [];
  return {
    created,
    prices: { retrieve: async (id: string) => ({ id, active: true, livemode: false, currency: "usd", unit_amount: id === "price_club_test" ? 2900 : 10000, recurring: { interval: "month", interval_count: 1 } }) },
    checkout: { sessions: {
      create: async (params: any, options: any) => {
        created.push({ params, options });
        return { id: "cs_test_membership", url: "https://checkout.stripe.com/c/pay/test", livemode: false, expires_at: Math.floor(Date.now() / 1000) + 86400 };
      },
      expire: async () => ({ id: "cs_test_membership", status: "expired" })
    } }
  };
}

test("membership checkout creates a single-use Stripe Session with server price and trusted redirects", async () => {
  const restore = configuredEnv();
  try {
    const db = new MemoryMembershipDb();
    const stripe = stripeMock();
    const result = await createMembershipCheckoutIntent(db as any, "member_1", "contentpaysclub", Date.now(), "https://evil.example", stripe);
    assert.equal(result.url, "https://checkout.stripe.com/c/pay/test");
    assert.equal(stripe.created.length, 1);
    const { params, options } = stripe.created[0];
    assert.deepEqual(params.line_items, [{ price: "price_club_test", quantity: 1 }]);
    assert.equal(params.mode, "subscription");
    assert.equal(params.payment_method_types[0], "card");
    assert.equal(new URL(params.success_url).origin, "https://threadsworks.com");
    assert.equal(new URL(params.cancel_url).origin, "https://threadsworks.com");
    assert.equal(new URL(params.success_url).pathname, "/workspace");
    assert.equal(new URL(params.success_url).searchParams.get("section"), "memberships");
    assert.equal(new URL(params.cancel_url).searchParams.get("membership"), "cancelled");
    assert.equal(params.metadata.userId, "member_1");
    assert.equal(params.client_reference_id, options.idempotencyKey);
    const intent = db.records.get(`${MEMBERSHIP_INTENT_COLLECTION}/${options.idempotencyKey}`);
    assert.equal(intent?.checkoutSessionId, "cs_test_membership");
    assert.equal(intent?.status, "ready");
    assert.ok(db.records.has(`${MEMBERSHIP_LOCK_COLLECTION}/${membershipCheckoutLockId("member_1")}`));
  } finally { restore(); }
});

test("membership checkout reuses its single-use session, serializes concurrent starts, and blocks an active plan", async () => {
  const restore = configuredEnv();
  try {
    const db = new MemoryMembershipDb();
    const stripe = stripeMock();
    const concurrent = await Promise.allSettled([
      createMembershipCheckoutIntent(db as any, "member_2", "contentpaysbundle", Date.now(), "https://threadsworks.com", stripe),
      createMembershipCheckoutIntent(db as any, "member_2", "contentpaysbundle", Date.now(), "https://threadsworks.com", stripe)
    ]);
    assert.equal(concurrent.filter(result => result.status === "fulfilled").length, 1);
    const rejected = concurrent.find(result => result.status === "rejected") as PromiseRejectedResult;
    assert.ok(rejected.reason instanceof MembershipCheckoutError);
    assert.equal(rejected.reason.status, 409);
    const first = concurrent.find(result => result.status === "fulfilled") as PromiseFulfilledResult<{url: string; expiresAt: number}>;
    const second = await createMembershipCheckoutIntent(db as any, "member_2", "contentpaysbundle", Date.now(), "https://threadsworks.com", stripe);
    assert.equal(first.value.url, second.url);
    assert.equal(stripe.created.length, 1);

    const activeDb = new MemoryMembershipDb();
    activeDb.records.set("membership_subscriptions/sub_existing", { userId: "member_3", planId: "contentpaysclub", active: true, status: "active", livemode: false });
    await assert.rejects(
      () => createMembershipCheckoutIntent(activeDb as any, "member_3", "contentpaysbundle", Date.now(), undefined, stripeMock()),
      (error: any) => error instanceof MembershipCheckoutError && error.status === 409
    );
  } finally { restore(); }
});
