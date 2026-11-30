import test from "node:test";
import assert from "node:assert/strict";
import { BillingCheckoutError, claimProductWorksCheckout, isConfiguredProductWorksPrice } from "../server/billingCheckoutService";

class MemoryBillingDb {
  readonly records = new Map<string, Record<string, any>>();
  collection(name: string) {
    const db = this;
    return {
      doc(id: string) {
        const key = `${name}/${id}`;
        return { key, async get() { const data = db.records.get(key); return { exists: !!data, data: () => data }; } };
      },
      where(field: string, _op: string, value: unknown) {
        return { async get() { return { docs: [...db.records.entries()].filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value).map(([id, data]) => ({ id: id.slice(name.length + 1), data: () => data })) }; } };
      }
    };
  }
  async runTransaction<T>(callback: (tx: any) => Promise<T>): Promise<T> {
    const tx = {
      get: async (ref: any) => ref?.get ? ref.get() : ref?.then ? ref : undefined,
      set: (ref: any, data: any) => this.records.set(ref.key, data),
      delete: (ref: any) => this.records.delete(ref.key)
    };
    return callback(tx);
  }
}

test("ProductWorks accepts only the active configured $9 USD monthly price in the matching Stripe mode", () => {
  const price = { id: "price_productworks", active: true, livemode: false, currency: "usd", unit_amount: 900, recurring: { interval: "month", interval_count: 1 } };
  assert.equal(isConfiguredProductWorksPrice(price, price.id, "test"), true);
  for (const invalid of [
    { ...price, active: false }, { ...price, livemode: true }, { ...price, unit_amount: 700 },
    { ...price, currency: "eur" }, { ...price, recurring: { interval: "year", interval_count: 1 } },
    { ...price, recurring: { interval: "month", interval_count: 12 } }
  ]) assert.equal(isConfiguredProductWorksPrice(invalid, price.id, "test"), false);
});

test("checkout lock blocks a second concurrent ProductWorks purchase and releases after completion", async () => {
  const db = new MemoryBillingDb();
  const first = await claimProductWorksCheckout(db as any, "user_1", false, 1000);
  await assert.rejects(() => claimProductWorksCheckout(db as any, "user_1", false, 1001), (error: any) => error instanceof BillingCheckoutError && error.status === 409);
  await first.release();
  const second = await claimProductWorksCheckout(db as any, "user_1", false, 1002);
  await second.release();
});

test("an existing active ProductWorks subscription blocks duplicate checkout but an inactive record does not", async () => {
  const db = new MemoryBillingDb();
  db.records.set("stripe_subscriptions/sub_1", { userId: "user_1", planId: "app-productworks", active: true, status: "active", livemode: false });
  await assert.rejects(() => claimProductWorksCheckout(db as any, "user_1", false, 1000), (error: any) => error instanceof BillingCheckoutError && error.status === 409);
  db.records.set("stripe_subscriptions/sub_1", { userId: "user_1", planId: "app-productworks", active: false, status: "canceled", livemode: false });
  const retry = await claimProductWorksCheckout(db as any, "user_1", false, 1001);
  await retry.release();
});

test("lock expires safely after an interrupted checkout", async () => {
  const db = new MemoryBillingDb();
  const first = await claimProductWorksCheckout(db as any, "user_1", false, 1000);
  await assert.rejects(() => claimProductWorksCheckout(db as any, "user_1", false, 1001));
  const afterExpiry = await claimProductWorksCheckout(db as any, "user_1", false, 302000);
  await afterExpiry.release();
  await first.release();
});

import { handleProductWorksBillingEvent } from "../server/billingWebhookService";

test("ProductWorks deletion is final for same-second events and incomplete item lists cannot grant access", async () => {
  const oldMode = process.env.MEMBERSHIP_STRIPE_MODE;
  const oldPrice = process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID;
  process.env.MEMBERSHIP_STRIPE_MODE = "test";
  process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID = "price_productworks";
  try {
    const db = new MemoryBillingDb();
    const key = "stripe_subscriptions/sub_1";
    db.records.set(key, { userId: "user_1", customerId: "cus_1", planId: "app-productworks", livemode: false, active: true });
    const sub = { customer: "cus_1", livemode: false, status: "active", items: { data: [{ quantity: 1, price: { id: "price_productworks" } }], has_more: true } };
    const stripe = { subscriptions: { retrieve: async () => sub } };
    const event = { type: "customer.subscription.updated", created: 100, livemode: false, data: { object: { id: "sub_1" } } };
    await handleProductWorksBillingEvent(db as any, stripe, event);
    assert.equal(db.records.get(key)?.active, false);
    sub.items.has_more = false;
    await handleProductWorksBillingEvent(db as any, stripe, { ...event, type: "customer.subscription.deleted", created: 101 });
    assert.equal(db.records.get(key)?.status, "canceled");
    await handleProductWorksBillingEvent(db as any, stripe, { ...event, created: 101 });
    assert.equal(db.records.get(key)?.active, false);
  } finally {
    if (oldMode === undefined) delete process.env.MEMBERSHIP_STRIPE_MODE; else process.env.MEMBERSHIP_STRIPE_MODE = oldMode;
    if (oldPrice === undefined) delete process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID; else process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID = oldPrice;
  }
});
