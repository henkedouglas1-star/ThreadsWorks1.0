import test from "node:test";
import assert from "node:assert/strict";
import type { Firestore } from "firebase-admin/firestore";
import { checkFunnelPro } from "../server/funnelworksUsageService";

test("Launch Kit grants access only from qualifying server-owned subscriptions", async () => {
  const oldMode = process.env.MEMBERSHIP_STRIPE_MODE;
  const oldFounder = process.env.CONTENTPAYS_FOUNDER_EMAIL;
  process.env.MEMBERSHIP_STRIPE_MODE = "live";
  delete process.env.CONTENTPAYS_FOUNDER_EMAIL;
  const uid = "test-owner";
  const valid = { userId: uid, active: true, status: "active", livemode: true, planId: "app-productworks" };
  try {
    const cases: [string, Record<string, unknown>[], boolean][] = [
      ["manipulated profile only", [], false],
      ["ProductWorks", [valid], true],
      ["FunnelWorks", [{ ...valid, planId: "app-funnelworks" }], true],
      ["bundle", [{ ...valid, planId: "contentpaysbundle" }], true],
      ["unrelated plan", [{ ...valid, planId: "threadsworks-pro" }], false],
      ["cancelled", [{ ...valid, status: "canceled" }], false],
      ["inactive", [{ ...valid, active: false }], false],
      ["test mode", [{ ...valid, livemode: false }], false],
      ["foreign owner", [{ ...valid, userId: "other" }], false],
      ["unknown plan", [{ ...valid, planId: "unknown" }], false],
    ];
    for (const [label, records, expected] of cases) {
      const db = { collection(name: string) {
        assert.notEqual(name, "users", "client profile must not be consulted");
        const query = { where() { return query; }, async get() {
          return { docs: (name === "stripe_subscriptions" ? records : []).map(data => ({ data: () => data })) };
        } };
        return query;
      } } as unknown as Firestore;
      assert.equal(await checkFunnelPro(db, uid, "untrusted@example.com"), expected, label);
    }
  } finally {
    if (oldMode === undefined) delete process.env.MEMBERSHIP_STRIPE_MODE; else process.env.MEMBERSHIP_STRIPE_MODE = oldMode;
    if (oldFounder === undefined) delete process.env.CONTENTPAYS_FOUNDER_EMAIL; else process.env.CONTENTPAYS_FOUNDER_EMAIL = oldFounder;
  }
});
