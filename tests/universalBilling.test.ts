import test from "node:test";
import assert from "node:assert";
import { getBillingRegistry, resolvePlanAccess } from "../server/billingRegistry";

test("Billing Registry contains all 20 ContentPaysApps plus bundle and club", () => {
  const registry = getBillingRegistry();
  assert.ok(registry.length >= 22, "Registry should have at least 22 plans (20 apps + bundle + club + pro)");

  const bundlePlan = registry.find(p => p.id === "contentpaysbundle");
  assert.ok(bundlePlan, "ContentPaysBundle plan must exist");
  assert.strictEqual(bundlePlan.monthlyCents, 10000);
  assert.ok(bundlePlan.includesApps.length >= 20, "Bundle must include all 20 apps");

  const clubPlan = registry.find(p => p.id === "contentpaysclub");
  assert.ok(clubPlan, "ContentPaysClub plan must exist");
  assert.strictEqual(clubPlan.monthlyCents, 2900);
});

test("resolvePlanAccess correctly maps plan IDs to accessible application IDs", () => {
  const bundleAccess = resolvePlanAccess(["contentpaysbundle"]);
  assert.ok(bundleAccess.includes("creatorworks"));
  assert.ok(bundleAccess.includes("demandworks"));
  assert.ok(bundleAccess.includes("threadsworks"));

  const singleAppAccess = resolvePlanAccess(["app-creatorworks"]);
  assert.deepStrictEqual(singleAppAccess, ["creatorworks"]);
});
