import { test } from "node:test";
import assert from "node:assert/strict";
import { applyNewerBusinessProfileToDefaultTab, buildDefaultSavedTab } from "../server/savedTabsService";

const older = "2026-01-01T00:00:00.000Z";
const newer = "2026-02-01T00:00:00.000Z";

test("newer business profile refreshes the default content context without replacing generation preferences", () => {
  const tab = { ...buildDefaultSavedTab("creator-a", { offer: "Old offer" }), updatedAt: older };
  const updated = applyNewerBusinessProfileToDefaultTab(tab, { offer: "New offer", audience: "New audience", updatedAt: newer });
  assert.equal(updated.myBusiness.offer, "New offer");
  assert.equal(updated.myBusiness.audience, "New audience");
  assert.deepEqual(updated.generationPreferences, tab.generationPreferences);
  assert.deepEqual(updated.ctaConfig.contentDestinations, tab.ctaConfig.contentDestinations);
  assert.equal(updated.userId, tab.userId);
  assert.equal(tab.myBusiness.offer, "Old offer");
});

test("custom tabs and newer manually saved default tabs retain their settings", () => {
  const tab = { ...buildDefaultSavedTab("creator-a", { offer: "Manual offer" }), updatedAt: newer };
  assert.equal(applyNewerBusinessProfileToDefaultTab(tab, { offer: "Old offer", updatedAt: older }), tab);
  const custom = { ...tab, id: "custom", updatedAt: older };
  assert.equal(applyNewerBusinessProfileToDefaultTab(custom, { offer: "New offer", updatedAt: newer }), custom);
  assert.equal(applyNewerBusinessProfileToDefaultTab(tab, { offer: "Invalid", updatedAt: "invalid" }), tab);
});
