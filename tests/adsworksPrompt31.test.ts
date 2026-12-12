import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  AdsWorksError,
  attemptLiveCampaignLaunch,
  createAdCampaignDraft,
  getAdCampaignDraft,
  getAdsProviderStatus,
  normalizeReadOnlyAdMetrics
} from "../server/adsWorksService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  return {
    store,
    collection(col: string) {
      return {
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 31: editable drafts work, sensitive targeting & live launch/spend are blocked, owner isolation enforced", async () => {
  const status = getAdsProviderStatus();
  assert.equal(status.liveIntegrationEnabled, false);
  assert.equal(status.autoLaunchEnabled, false);
  assert.equal(status.spendExecutionEnabled, false);

  assert.throws(() => attemptLiveCampaignLaunch(), (e: any) => e instanceof AdsWorksError && e.status === 403);

  const db = createMockDb();

  // Attempting immediate launch is blocked (403)
  await assert.rejects(
    () =>
      createAdCampaignDraft(db, "u1", {
        name: "Blocked Launch",
        audienceDescription: "Independent creators",
        launchImmediately: true
      }),
    (e: any) => e instanceof AdsWorksError && e.code === "live_ad_spend_disabled"
  );

  // Sensitive protected-class targeting is blocked (422)
  await assert.rejects(
    () =>
      createAdCampaignDraft(db, "u1", {
        name: "Bad Targeting",
        audienceDescription: "People experiencing financial hardship or medical condition"
      }),
    (e: any) => e instanceof AdsWorksError && e.status === 422 && e.code === "sensitive_targeting_blocked"
  );

  // Valid draft saved strictly as draft_only with 0 spend executed
  const draft = await createAdCampaignDraft(db, "u1", {
    name: "First Sale Checklist Promo",
    objective: "leads",
    audienceDescription: "Solo educators and digital creators",
    plannedDailyBudgetCents: 1500,
    variants: [{ headline: "Ship Your First Checklist", primaryText: "Practical 15-minute template.", ctaLabel: "Get Checklist" }]
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.liveLaunched, false);
  assert.equal(draft.spendExecutedCents, 0);

  // Cross-account read denied (403)
  await assert.rejects(
    () => getAdCampaignDraft(db, "intruder", draft.id),
    (e: any) => e instanceof AdsWorksError && e.status === 403
  );
});

test("Prompt 31: read-only metrics handle authorized fixtures, missing permissions, and revoked tokens honestly", () => {
  const revoked = normalizeReadOnlyAdMetrics({ provider: "meta_ads", tokenState: "revoked", grantedScopes: ["ads_read"] });
  assert.equal(revoked.status, "reauthorization_required");
  assert.equal(revoked.metrics.impressions, null);
  assert.equal(revoked.dataBasis, "unavailable");

  const missingPerm = normalizeReadOnlyAdMetrics({ provider: "meta_ads", tokenState: "valid", grantedScopes: [] });
  assert.equal(missingPerm.status, "missing_permission");
  assert.ok(missingPerm.missingPermissionNote?.includes("ads_read"));

  const ok = normalizeReadOnlyAdMetrics({
    provider: "meta_ads",
    tokenState: "valid",
    grantedScopes: ["ads_read"],
    attributionWindow: "7d_click",
    dataBasis: "actual",
    rawMetrics: { impressions: 4200, clicks: 115, spendCents: 2450, conversions: 9 }
  });
  assert.equal(ok.status, "ok");
  assert.equal(ok.dataBasis, "actual");
  assert.equal(ok.metrics.impressions, 4200);
  assert.equal(ok.metrics.spendCents, 2450);
});

test("Prompt 31: final roadmap audit confirms all Prompts 14-31 regression suites are present", () => {
  const requiredSuites = [
    "tests/sharedIntelligencePrompt14.test.ts",
    "tests/firstSaleEnginePrompt15.test.ts",
    "tests/offerSalesPrompt16.test.ts",
    "tests/paidMarketplacePrompt17.test.ts",
    "tests/productworksExpansionPrompt18.test.ts",
    "tests/funnelworksPrompt19.test.ts",
    "tests/contentIntelligencePrompt20.test.ts",
    "tests/demandTopicPrompt21.test.ts",
    "tests/analyticsGrowthPrompt22.test.ts",
    "tests/connectedWorkflowsPrompt23.test.ts",
    "tests/academyPrompt24.test.ts",
    "tests/communityPrompt25.test.ts",
    "tests/partnerAffiliatePrompt26.test.ts",
    "tests/accountMobilePrompt27.test.ts",
    "tests/automationworksPrompt28.test.ts",
    "tests/meetingTeamPrompt29.test.ts",
    "tests/financeworksPrompt30.test.ts",
    "tests/adsworksPrompt31.test.ts"
  ];
  for (const suite of requiredSuites) {
    assert.ok(existsSync(suite), `Missing roadmap suite: ${suite}`);
  }
});
