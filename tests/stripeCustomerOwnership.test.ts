import test from "node:test";
import assert from "node:assert/strict";
import { resolveOwnedStripeCustomer } from "../server/stripeCustomerOwnership";

function fakeDb(mapping?: Record<string, any>, indexed: Array<{ id: string; userId: string }> = []) {
  return {
    collection(name: string) {
      return {
        doc(userId: string) {
          return { async get() { const data = name === "stripe_customers_by_user" ? mapping?.[userId] : undefined; return { exists: !!data, data: () => data }; } };
        },
        where(_field: string, _op: string, userId: string) {
          return { limit() { return { async get() { return { docs: name === "stripe_customers" ? indexed.filter(item => item.userId === userId).map(item => ({ id: item.id, data: () => item })) : [] }; } }; } };
        }
      };
    }
  };
}

function fakeStripe(customers: any[]) {
  return {
    customers: {
      async list() { return { data: customers }; },
      async retrieve(id: string) { return customers.find(customer => customer.id === id) || { id, deleted: true }; }
    }
  };
}

test("accepts a customer from the authenticated user's server-owned mapping", async () => {
  const customer = { id: "cus_owned123", metadata: {} };
  const result = await resolveOwnedStripeCustomer(fakeDb({ uid_1: { customerId: customer.id, userId: "uid_1" } }), fakeStripe([customer]), "uid_1");
  assert.equal(result?.id, customer.id);
});

test("ignores client profile IDs and email-only Stripe matches without UID metadata", async () => {
  const customer = { id: "cus_other123", email: "same@example.com", metadata: {} };
  const result = await resolveOwnedStripeCustomer(fakeDb(), fakeStripe([customer]), "uid_1", "same@example.com");
  assert.equal(result, null);
});

test("accepts an email match only when Stripe metadata proves the Firebase UID", async () => {
  const customer = { id: "cus_owned456", email: "same@example.com", metadata: { firebaseUid: "uid_1" } };
  const result = await resolveOwnedStripeCustomer(fakeDb(), fakeStripe([customer]), "uid_1", "same@example.com");
  assert.equal(result?.id, customer.id);
});

test("ignores a cross-user server mapping and malformed customer IDs", async () => {
  const customer = { id: "cus_other789", metadata: { firebaseUid: "uid_2" } };
  const result = await resolveOwnedStripeCustomer(
    fakeDb({ uid_1: { customerId: customer.id, userId: "uid_2" } }, [{ id: "not-a-customer", userId: "uid_1" }]),
    fakeStripe([customer]),
    "uid_1"
  );
  assert.equal(result, null);
});

 test("rejects a stale server mapping when Stripe identifies a different owner", async () => {
  const customer = { id: "cus_conflict123", metadata: { firebaseUid: "uid_2" } };
  assert.equal(await resolveOwnedStripeCustomer(fakeDb({ uid_1: { customerId: customer.id, userId: "uid_1" } }), fakeStripe([customer]), "uid_1"), null);
});
