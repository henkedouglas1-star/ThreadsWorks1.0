import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { THREADSWORKS_PLAN_CONFIG } from "../src/config/threadsWorksPlans";
import { FREE_MONTHLY_GENERATION_LIMIT } from "../server/generationLimitService";
import { FREE_PLAN_ALLOWANCES, PRO_TRIAL_DAYS, getBillingRegistry } from "../server/billingRegistry";
import { buildThreadsAuthorizeUrl, THREADS_OAUTH_APP_ID, THREADS_OAUTH_AUTHORIZE_URL } from "../server/threadsOAuth";
import { ContentPaysUsHome } from "../src/components/contentpaysus/ContentPaysUsHome";
import { PUBLIC_MARKETING_ROUTES, getPublicMarketingRoute } from "../src/marketing/marketingRoutes";
import { PUBLIC_GUIDE_ARTICLES } from "../src/marketing/guidesRegistry";
import { renderGuideRouteHtml, renderPublicRouteHtml } from "../server/seoPrerender";

const BASE_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
  <head><title>Base</title></head>
  <body><div id="root"></div></body>
</html>`;

const OBSOLETE_FREE_ALLOWANCE_PATTERN =
  /\b(?:60\s+free\s+(?:monthly\s+)?(?:threads\s+)?posts|60\+\s+posts|150\s+(?:free\s+)?(?:monthly\s+)?(?:AI\s+)?(?:generations|generated\s+posts)|150\/mo)\b/i;

test("1. Single source of truth stays synchronized across billing registry, quota enforcement, and UI config", () => {
  assert.equal(THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth, 15);
  assert.equal(FREE_MONTHLY_GENERATION_LIMIT, THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth);
  assert.equal(FREE_PLAN_ALLOWANCES.aiGenerationsPerMonth, THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth);
  assert.equal(FREE_PLAN_ALLOWANCES.scheduledPostsPerDay, THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay);
  assert.equal(PRO_TRIAL_DAYS, THREADSWORKS_PLAN_CONFIG.pro.trialDays);

  const proPlan = getBillingRegistry().find((p) => p.id === "threadsworks-pro");
  assert.ok(proPlan, "threadsworks-pro must exist in billing registry");
  assert.equal(proPlan.monthlyCents, 700);
  assert.equal(proPlan.annualCents, 5900);
});

test("2. Rendered ContentPaysUsHome displays 15 free generated posts/month, Start your 7-day Pro trial CTA, and zero obsolete allowances", () => {
  const html = renderToStaticMarkup(
    React.createElement(ContentPaysUsHome, {
      onNavigate: () => {},
      isAuthenticated: false,
    })
  );

  assert.doesNotMatch(html, OBSOLETE_FREE_ALLOWANCE_PATTERN, "Homepage must not contain outdated 60 or 150 Free plan copy");
  assert.match(html, /15 free generated posts\/month/i);
  assert.match(html, /15 generated posts per month/i);
  assert.match(html, /5 scheduled Threads posts per day/i);
  assert.match(html, /No credit card required/i);
  assert.match(html, /Get Started Free/);
  assert.match(html, /Start your 7-day Pro trial/);
  assert.match(html, /\$7\/month or \$59\/year/);
  assert.match(html, /Payment method required\./);
  assert.ok(
    html.includes(`href="${THREADSWORKS_PLAN_CONFIG.pro.upgradePathMonthly}"`) ||
      html.includes(`href="${THREADSWORKS_PLAN_CONFIG.pro.upgradePathMonthly.replace(/&/g, "&amp;")}"`),
    "Homepage Pro trial CTA must route to the Pro trial upgrade path"
  );
});

test("3. Prerendered /pricing page displays canonical Free (15/mo) and Pro ($7/mo or $59/yr) 7-day trial CTA and disclosure", () => {
  const pricingRoute = getPublicMarketingRoute("/pricing");
  assert.ok(pricingRoute, "/pricing route must exist");
  const html = renderPublicRouteHtml(BASE_TEMPLATE, pricingRoute);

  assert.doesNotMatch(html, OBSOLETE_FREE_ALLOWANCE_PATTERN, "/pricing must not contain outdated Free plan allowances");
  assert.match(html, /15 generated posts per month/i);
  assert.match(html, /5 scheduled Threads posts per day/i);
  assert.match(html, /No credit card required/i);
  assert.match(html, /Get Started Free/);
  assert.match(html, /Start your 7-day Pro trial/);
  assert.match(html, /\$7\/month or \$59\/year/);
  assert.match(html, /Payment method required\./);
  assert.ok(
    html.includes(THREADSWORKS_PLAN_CONFIG.pro.upgradePathMonthly.replace(/&/g, "&amp;")),
    "/pricing Pro trial CTA must link to /pricing?start_trial=pro&interval=monthly"
  );
});

test("4. Zero prerendered public marketing pages or guides contain obsolete 60-post or 150-generation Free allowances", () => {
  for (const route of PUBLIC_MARKETING_ROUTES) {
    const html = renderPublicRouteHtml(BASE_TEMPLATE, route);
    assert.doesNotMatch(
      html,
      OBSOLETE_FREE_ALLOWANCE_PATTERN,
      `Public route ${route.path} rendered obsolete Free allowance copy`
    );
  }

  for (const guide of PUBLIC_GUIDE_ARTICLES) {
    const html = renderGuideRouteHtml(BASE_TEMPLATE, guide);
    assert.doesNotMatch(
      html,
      OBSOLETE_FREE_ALLOWANCE_PATTERN,
      `Public guide ${guide.path} rendered obsolete Free allowance copy`
    );
  }
});

test("5. Threads OAuth uses canonical threads.com host and Creator Toolkit auth/entitlement guards remain intact", () => {
  const authUrl = buildThreadsAuthorizeUrl({
    clientId: THREADS_OAUTH_APP_ID,
    scope: "threads_basic,threads_content_publish,threads_manage_insights",
    state: "test.state",
  });
  assert.ok(authUrl.startsWith(THREADS_OAUTH_AUTHORIZE_URL));
  assert.ok(!authUrl.includes("threads.net/oauth/authorize"));

  const creatorToolkitRoutes = readFileSync("server/creatorToolkitRoutes.ts", "utf8");
  assert.ok(creatorToolkitRoutes.includes("Sign in to access Creator Toolkit."), "Creator Toolkit private routes must require authentication");
  assert.ok(creatorToolkitRoutes.includes("isAffiliateItemType"), "Creator Toolkit must enforce affiliate disclosure on affiliate_tool and partner_offer");
  assert.ok(creatorToolkitRoutes.includes("aiSuggestionsEnabled"), "Creator Toolkit must enforce Free vs Pro AI suggestion entitlements");
});
