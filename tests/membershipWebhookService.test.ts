import test from "node:test";
import assert from "node:assert/strict";
import { handleMembershipEvent, MEMBERSHIP_SUBSCRIPTIONS } from "../server/membershipWebhookService";
import { MEMBERSHIP_INTENT_COLLECTION, MEMBERSHIP_LOCK_COLLECTION, membershipCheckoutLockId } from "../server/membershipCheckoutIntent";

class MemoryWebhookDb {
  records = new Map<string, Record<string, any>>();
  collection(name: string) {
    const db = this;
    return {
      doc(id: string) {
        const key = `${name}/${id}`;
        return {
          key,
          async get() { const value = db.records.get(key); return { id, exists: value !== undefined, data: () => value ? { ...value } : undefined }; }
        };
      },
      where(field: string, _operator: string, value: unknown) {
        return { async get() { return { docs: Array.from(db.records.entries()).filter(([key, item]) => key.startsWith(`${name}/`) && item[field] === value).map(([key,item]) => ({ id:key.slice(name.length+1), data:()=>({...item}) })) }; } };
      }
    };
  }
  async runTransaction<T>(callback: (tx: any) => Promise<T>): Promise<T> {
    const writes: Array<{ type: string; key: string; value?: any }> = [];
    const tx = {
      get: async (ref: any) => ref?.get ? ref.get() : ref?.get ? ref.get() : undefined,
      create: (ref: any, value: any) => writes.push({ type: "create", key: ref.key, value }),
      update: (ref: any, value: any) => writes.push({ type: "update", key: ref.key, value }),
      set: (ref: any, value: any) => writes.push({ type: "set", key: ref.key, value }),
      delete: (ref: any) => writes.push({ type: "delete", key: ref.key })
    };
    const result = await callback(tx);
    for (const write of writes) {
      if (write.type === "delete") this.records.delete(write.key);
      else if (write.type === "update") this.records.set(write.key, { ...this.records.get(write.key), ...write.value });
      else if (write.type === "create" && this.records.has(write.key)) throw new Error("already exists");
      else this.records.set(write.key, { ...write.value });
    }
    return result;
  }
}

test("checkout webhook consumes the matching intent and releases the membership checkout lock", async () => {
  const previous = { mode: process.env.MEMBERSHIP_STRIPE_MODE, club: process.env.STRIPE_CLUB_PRICE_ID, bundle: process.env.STRIPE_BUNDLE_PRICE_ID };
  process.env.MEMBERSHIP_STRIPE_MODE = "test";
  process.env.STRIPE_CLUB_PRICE_ID = "price_club_test";
  process.env.STRIPE_BUNDLE_PRICE_ID = "price_bundle_test";
  try {
    const db = new MemoryWebhookDb();
    const now = Math.floor(Date.now() / 1000) * 1000 + 500;
    const reference = `mbr_${"a".repeat(64)}`;
    const userId = "membership-owner";
    const session = {
      id: "cs_test_membership",
      client_reference_id: reference,
      created: Math.floor(now / 1000),
      mode: "subscription",
      payment_status: "paid",
      subscription: "sub_membership",
      customer: "cus_membership",
      livemode: false
    };
    const price = { id: "price_club_test", currency: "usd", unit_amount: 2900, recurring: { interval: "month", interval_count: 1 } };
    let subscription = { id: "sub_membership", customer: "cus_membership", livemode: false, status: "active", items: { data: [{ quantity: 1, price }], has_more: false } };
    db.records.set(`${MEMBERSHIP_INTENT_COLLECTION}/${reference}`, {
      userId, planId: "contentpaysclub", reference, checkoutSessionId: session.id, priceId: price.id,
      livemode: false, createdAt: now, expiresAt: now + 60_000, status: "ready"
    });
    db.records.set(`${MEMBERSHIP_LOCK_COLLECTION}/${membershipCheckoutLockId(userId)}`, { userId, reference, expiresAt: now + 60_000 });
    const stripe = { subscriptions: { retrieve: async () => subscription } };
    const event = { id: "evt_checkout", type: "checkout.session.completed", created: Math.floor(now / 1000), livemode: false, data: { object: session } };

    assert.equal(await handleMembershipEvent(db as any, stripe, { ...event, data: { object: { ...session, created: session.created - 1 } } }), true);
    assert.equal(db.records.has(`${MEMBERSHIP_SUBSCRIPTIONS}/sub_membership`), false);
    assert.equal(await handleMembershipEvent(db as any, stripe, event), true);
    const saved = db.records.get(`${MEMBERSHIP_SUBSCRIPTIONS}/sub_membership`);
    assert.equal(saved?.userId, userId);
    assert.equal(saved?.planId, "contentpaysclub");
    assert.equal(saved?.active, true);
    assert.equal(db.records.get(`${MEMBERSHIP_INTENT_COLLECTION}/${reference}`)?.consumedAt > 0, true);
    assert.equal(db.records.has(`${MEMBERSHIP_LOCK_COLLECTION}/${membershipCheckoutLockId(userId)}`), false);

    // A signed deletion must revoke access even if Stripe retrieval still reports active.
    subscription = { ...subscription, status: "active" };
    assert.equal(await handleMembershipEvent(db as any, stripe, {
      id: "evt_canceled", type: "customer.subscription.deleted", created: event.created + 10, livemode: false,
      data: { object: { id: subscription.id } }
    }), true);
    const canceled = db.records.get(`${MEMBERSHIP_SUBSCRIPTIONS}/sub_membership`);
    assert.equal(canceled?.active, false);
    assert.equal(canceled?.status, "canceled");
    await handleMembershipEvent(db as any, stripe, {
      id: "evt_same_second", type: "customer.subscription.updated", created: event.created + 10, livemode: false,
      data: { object: { id: subscription.id } }
    });
    assert.equal(db.records.get(`${MEMBERSHIP_SUBSCRIPTIONS}/sub_membership`)?.active, false);
    // Older lifecycle events cannot restore the revoked membership.
    await handleMembershipEvent(db as any, stripe, {
      id: "evt_old", type: "customer.subscription.updated", created: event.created + 5, livemode: false,
      data: { object: { id: subscription.id } }
    });
    assert.equal(db.records.get(`${MEMBERSHIP_SUBSCRIPTIONS}/sub_membership`)?.active, false);
  } finally {
    for (const [key, value] of Object.entries({ MEMBERSHIP_STRIPE_MODE: previous.mode, STRIPE_CLUB_PRICE_ID: previous.club, STRIPE_BUNDLE_PRICE_ID: previous.bundle })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
