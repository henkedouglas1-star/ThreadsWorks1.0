import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PublicMarketingPage from "../src/components/PublicMarketingPage";
import { getPublicMarketingRoute } from "../src/marketing/marketingRoutes";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import {
  buildFeatureComparisonRows,
  getAppUpgradeConfig,
  getBundleEcosystemGroups,
  getRecommendedActionForApp,
  getUsageThresholdLevel,
  resolveAppAccessState,
  shouldRecommendBundle,
  userHasAppEntitlement
} from "../src/config/upgradeRegistry";
import { resolveSubscriptionBadgeState } from "../src/components/upgrade/SubscriptionStatus";
import { THREADSWORKS_PLAN_CONFIG } from "../src/config/threadsWorksPlans";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  isDuplicateEvent,
  resetAnalyticsDedupeForTests,
  sanitizeAnalyticsParams
} from "../src/utils/analytics";
import { createBillingRouter } from "../server/billingRoutes";
import { getCommerceCatalog } from "../server/billingRegistry";
import type {
  CommerceEntitlementsSummary,
  CommerceUsageSnapshot,
  UserSubscriptionRecord
} from "../src/types/commerce";

function makeEntitlements(
  overrides: Partial<CommerceEntitlementsSummary> = {}
): CommerceEntitlementsSummary {
  return {
    userId: "u_test",
    activePlanIds: [],
    accessibleAppIds: [],
    isOwner: false,
    isBundleSubscriber: false,
    isClubSubscriber: false,
    isProSubscriber: false,
    mode: "free",
    ...overrides
  };
}

function makeUsage(overrides: Partial<CommerceUsageSnapshot> = {}): CommerceUsageSnapshot {
  return {
    periodKey: "2026-12",
    postsUsed: 0,
    postsLimit: 15,
    postsRemaining: 15,
    postsPercentage: 0,
    isUnlimited: false,
    resetDateIso: "2027-01-01T00:00:00.000Z",
    scheduledPostsPerDayLimit: 5,
    productWorksFreeLimit: 1,
    ...overrides
  };
}

test("Upgrade Registry: canonical ThreadsWorks & ProductWorks pricing, copy, and zero fabricated prices", () => {
  const tw = getAppUpgradeConfig("threadsworks");
  assert.equal(tw.planId, "threadsworks-pro");
  assert.equal(tw.monthlyPriceLabel, THREADSWORKS_PLAN_CONFIG.pro.priceMonthlyLabel);
  assert.equal(tw.annualPriceLabel, THREADSWORKS_PLAN_CONFIG.pro.priceAnnualLabel);
  assert.equal(tw.limitModalHeadline, "You’ve Got More Ideas to Share.");
  assert.equal(tw.limitModalPrimaryCta, "Keep Creating with Pro");

  const pw = getAppUpgradeConfig("productworks");
  assert.equal(pw.planId, "app-productworks");
  assert.equal(pw.monthlyPriceLabel, "$9/month");
  assert.equal(pw.limitModalHeadline, "Ready to Create Your Next Digital Product?");
  assert.equal(pw.limitModalPrimaryCta, "Unlock ProductWorks Pro");

  // Sub-tools map cleanly to parent ThreadsWorks plan
  const growth = getAppUpgradeConfig("growth");
  assert.equal(growth.planId, "threadsworks-pro");
  assert.equal(growth.name, "Growth Operator");

  // Feature comparison rows generated dynamically
  const rows = buildFeatureComparisonRows(tw);
  assert.ok(rows.length >= 5);
  assert.ok(rows.some((r) => r.free.includes("15 posts")));
});

test("Access States & Strategic Recommendations: Free, Approaching Limit, Limit Reached, Pro, Bundle, Multi-App, Coming Soon", () => {
  const freeEnt = makeEntitlements();

  // 1. New free user
  assert.equal(resolveAppAccessState("threadsworks", freeEnt, makeUsage({ postsUsed: 0, postsRemaining: 15 })), "Free");
  assert.equal(getRecommendedActionForApp("Free"), "Try Free");
  assert.equal(shouldRecommendBundle(freeEnt), false, "Single-app free user should see Individual Pro recommended first");

  // 2. Returning free user
  assert.equal(
    resolveAppAccessState("threadsworks", freeEnt, makeUsage({ postsUsed: 6, postsRemaining: 9, postsPercentage: 40 })),
    "Free Access Remaining"
  );

  // 3. Approaching limits (75% awareness, 90% recommend, 100% reached)
  assert.equal(getUsageThresholdLevel(50, false), "normal");
  assert.equal(getUsageThresholdLevel(75, false), "awareness");
  assert.equal(getUsageThresholdLevel(92, false), "recommend");
  assert.equal(getUsageThresholdLevel(100, false), "reached");
  assert.equal(getUsageThresholdLevel(100, true), "unlimited");

  // 4. User reaching limit
  const limitState = resolveAppAccessState(
    "threadsworks",
    freeEnt,
    makeUsage({ postsUsed: 15, postsRemaining: 0, postsPercentage: 100 })
  );
  assert.equal(limitState, "Limit Reached");
  assert.equal(getRecommendedActionForApp(limitState), "Upgrade");

  // 5. Individual Pro subscriber
  const proEnt = makeEntitlements({
    isProSubscriber: true,
    activePlanIds: ["threadsworks-pro"],
    accessibleAppIds: ["threadsworks"]
  });
  assert.equal(resolveAppAccessState("threadsworks", proEnt, makeUsage({ isUnlimited: true })), "Pro");
  assert.equal(userHasAppEntitlement("threadsworks", proEnt), true);
  assert.equal(shouldRecommendBundle(proEnt), false, "Single-app Pro user not pushed to bundle yet");

  // 6. Bundle subscriber
  const bundleEnt = makeEntitlements({
    isBundleSubscriber: true,
    activePlanIds: ["contentpaysbundle"],
    accessibleAppIds: CONTENT_PAYS_US_APPS.map((a) => a.id)
  });
  assert.equal(resolveAppAccessState("threadsworks", bundleEnt), "Included in Bundle");
  assert.equal(userHasAppEntitlement("productworks", bundleEnt), true);
  assert.equal(shouldRecommendBundle(bundleEnt), false);

  // 7. User with multiple individual subscriptions -> Bundle recommendation makes financial sense
  const multiEnt = makeEntitlements({
    isProSubscriber: true,
    activePlanIds: ["threadsworks-pro", "app-productworks"],
    accessibleAppIds: ["threadsworks", "productworks"]
  });
  assert.equal(shouldRecommendBundle(multiEnt), true);

  // 8. Planned / Coming Soon app never appears as immediately available
  const plannedApp = CONTENT_PAYS_US_APPS.find((a) => a.availability === "Planned");
  if (plannedApp) {
    assert.equal(resolveAppAccessState(plannedApp.id, freeEnt), "Coming Soon");
    assert.equal(getRecommendedActionForApp("Coming Soon"), "Coming Soon");
  }
});

test("Bundle Ecosystem Groups discover all registered apps and clearly separate Available vs In Development/Planned", () => {
  const groups = getBundleEcosystemGroups();
  assert.deepEqual(
    groups.map((g) => g.category),
    ["Create & Sell", "Connect & Grow", "Automate & Scale"]
  );
  const totalDiscovered = groups.reduce((acc, g) => acc + g.apps.length, 0);
  assert.equal(totalDiscovered, CONTENT_PAYS_US_APPS.length);
  const twEntry = groups.flatMap((g) => g.apps).find((a) => a.id === "threadsworks");
  assert.equal(twEntry?.availability, "Available");
});

test("SubscriptionStatus badge handles Expired, Pending Cancellation, Failed Payment, Trialing, Pro, Bundle, Founder", () => {
  // Expired / Free
  assert.equal(resolveSubscriptionBadgeState(makeEntitlements(), []).tone, "free");

  // Founder
  assert.equal(resolveSubscriptionBadgeState(makeEntitlements({ isOwner: true }), []).tone, "founder");

  // Pending cancellation
  const cancelSub: UserSubscriptionRecord = {
    subscriptionId: "sub_cancel",
    planId: "threadsworks-pro",
    name: "ThreadsWorks Pro",
    status: "active",
    active: true,
    priceCents: 700,
    currency: "usd",
    billingInterval: "monthly",
    currentPeriodEnd: "2027-01-15T00:00:00.000Z",
    cancelAtPeriodEnd: true,
    includedBenefits: [],
    coveredByBundle: false,
    canManageBilling: true,
    source: "stripe_subscriptions"
  };
  assert.equal(resolveSubscriptionBadgeState(makeEntitlements({ isProSubscriber: true }), [cancelSub]).label, "Canceling Soon");

  // Failed payment (past_due)
  const failedSub: UserSubscriptionRecord = {
    ...cancelSub,
    subscriptionId: "sub_pastdue",
    status: "past_due",
    cancelAtPeriodEnd: false
  };
  assert.equal(resolveSubscriptionBadgeState(makeEntitlements(), [failedSub]).label, "Payment Attention Needed");

  // Trialing
  const trialSub: UserSubscriptionRecord = {
    ...cancelSub,
    subscriptionId: "sub_trial",
    status: "trialing",
    cancelAtPeriodEnd: false
  };
  assert.equal(resolveSubscriptionBadgeState(makeEntitlements({ isProSubscriber: true }), [trialSub]).tone, "trial");
});

test("Conversion Analytics: allowlists non-sensitive upgrade params, strips PII, and deduplicates events", () => {
  resetAnalyticsDedupeForTests();
  const clean = sanitizeAnalyticsParams({
    application_id: "threadsworks",
    feature_id: "unlimited_posts",
    entry_point: "limit_modal",
    current_plan: "free",
    selected_plan: "threadsworks-pro",
    usage_percentage: 100,
    device_category: "mobile",
    email: "secret@example.com",
    draftText: "Private user draft should never leak"
  });

  assert.equal(clean.application_id, "threadsworks");
  assert.equal(clean.feature_id, "unlimited_posts");
  assert.equal(clean.usage_percentage, 100);
  assert.equal(clean.device_category, "mobile");
  assert.equal(clean.email, undefined);
  assert.equal(clean.draftText, undefined);

  assert.equal(isDuplicateEvent("upgrade_modal_opened", clean, 1000), false);
  assert.equal(isDuplicateEvent("upgrade_modal_opened", clean, 1500), true);
  assert.equal(isDuplicateEvent("upgrade_modal_opened", clean, 6000), false);
});

test("Billing API: missing Stripe price config fails closed, unauthorized API blocked (401), and /summary returns server-authoritative usage", async () => {
  // Missing pricing configuration fails closed (never placeholder price IDs)
  const catalogWithoutPrices = getCommerceCatalog({ env: {} });
  const twPlan = catalogWithoutPrices.find((p) => p.id === "threadsworks-pro");
  assert.ok(twPlan);
  assert.equal(twPlan.checkoutReady, false);

  // Minimal in-memory Firestore mock for /api/billing/summary
  const fakeDb: any = {
    collection: () => ({
      where: () => ({
        where: () => ({ get: async () => ({ docs: [] }) }),
        get: async () => ({ docs: [] })
      }),
      doc: () => ({
        get: async () => ({ exists: false, data: () => undefined }),
        collection: () => ({
          doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) })
        })
      })
    })
  };

  const app = express();
  app.use(express.json());
  app.use(
    "/api/billing",
    createBillingRouter(fakeDb, {
      env: {},
      verifyToken: async (token) => {
        if (token === "valid_user") return { uid: "u_free_1", email: "free@example.com" };
        throw new Error("INVALID");
      }
    })
  );

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    // Unauthorized blocked (401)
    const unauthRes = await fetch(`${base}/api/billing/summary`);
    assert.equal(unauthRes.status, 401);

    // Authenticated summary includes server-authoritative usage snapshot
    const sumRes = await fetch(`${base}/api/billing/summary`, {
      headers: { Authorization: "Bearer valid_user" }
    });
    assert.equal(sumRes.status, 200);
    const data = (await sumRes.json()) as any;
    assert.equal(data.success, true);
    assert.equal(data.summary.usage.postsLimit, 15);
    assert.equal(data.summary.usage.postsUsed, 0);
    assert.equal(data.summary.usage.postsRemaining, 15);
    assert.equal(data.summary.usage.isUnlimited, false);
    assert.ok(data.summary.usage.resetDateIso);
  } finally {
    server.close();
  }
});


test("Public pricing: SSR exposes all three plans, shared availability and expandable comparison without authentication", () => {
  const route = getPublicMarketingRoute("/pricing");
  assert.ok(route);
  const html = renderToStaticMarkup(React.createElement(PublicMarketingPage, { route }));
  for (const expected of [
    "$0/month", "15 generated posts per month", "$7/month", "$59/year",
    "Start your 7-day Pro trial", "ContentPaysBundle", "$100/month",
    "Create &amp; Sell", "Connect &amp; Grow", "Automate &amp; Scale",
    "Available", "In Development", "Compare Free", 'aria-expanded="false"'
  ]) assert.ok(html.includes(expected), `Missing public pricing content: ${expected}`);
});
