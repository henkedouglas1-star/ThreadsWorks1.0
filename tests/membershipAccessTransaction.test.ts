import { test } from "node:test";
import assert from "node:assert/strict";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { readMembershipAccess } from "../server/membershipAccessService";

test("membership access uses the supplied transaction and scoped plans", async () => {
  const previous = process.env.MEMBERSHIP_STRIPE_MODE;
  process.env.MEMBERSHIP_STRIPE_MODE = "test";
  try {
    const query = { get: async () => { throw new Error("Nontransactional read"); } };
    const db = { collection: () => ({ where: () => query }) } as unknown as Firestore;
    let planId = "contentpaysclub";
    const tx = { get: async (actual: unknown) => {
      assert.equal(actual, query);
      return { docs: [{ data: () => ({ userId: "synthetic", active: true, status: "active", livemode: false, planId }) }] };
    } } as unknown as Transaction;
    assert.equal((await readMembershipAccess(db, "synthetic", tx)).appIds.includes("threadsworks"), false);
    planId = "contentpaysbundle";
    assert.equal((await readMembershipAccess(db, "synthetic", tx)).appIds.includes("threadsworks"), true);
  } finally {
    if (previous === undefined) delete process.env.MEMBERSHIP_STRIPE_MODE;
    else process.env.MEMBERSHIP_STRIPE_MODE = previous;
  }
});
