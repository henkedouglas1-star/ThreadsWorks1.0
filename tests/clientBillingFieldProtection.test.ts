import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("user Firestore rules allow safe profile setup but reserve payment fields for trusted server writes", () => {
  const rules = fs.readFileSync("firestore.rules", "utf8");
  assert.match(rules, /function hasSafeInitialBillingProfile\(\)/);
  assert.match(rules, /allow create:\s*if canAccessUser\(userId\) && hasSafeInitialBillingProfile\(\);/);
  assert.match(rules, /allow update:\s*if canAccessUser\(userId\)[\s\S]*?diff\(resource\.data\)\.affectedKeys\(\)\.hasAny\(\[([\s\S]*?)\]\);/);
  const updateRule = rules.match(/allow update:\s*if canAccessUser\(userId\)[\s\S]*?diff\(resource\.data\)\.affectedKeys\(\)\.hasAny\(\[([\s\S]*?)\]\);/)?.[1] || "";
  for (const field of [
    "subscriptionStatus", "subscriptionTier", "subscriptionActive", "activePlanIds",
    "stripeCustomerId", "stripeSubscriptionId", "stripePriceId", "billingInterval",
    "currentPeriodEnd", "cancelAtPeriodEnd", "lastPaymentDate", "nextBillingDate"
  ]) assert.ok(updateRule.includes(`'${field}'`), `billing field ${field} must be protected from client updates`);
  assert.match(rules, /data\.subscriptionActive == false/);
  assert.match(rules, /data\.activePlanIds\.size\(\) == 0/);
  assert.match(rules, /data\.subscriptionTier == 'free'/);
  assert.doesNotMatch(rules, /match \/users\/\{userId\} \{\s*allow read, write:/);
});
