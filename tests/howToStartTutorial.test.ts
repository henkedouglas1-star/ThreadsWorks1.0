import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  CONTENT_PAYS_US_ACADEMY,
  CONTENT_PAYS_US_APPS,
  ECOSYSTEM_CATEGORY_TABS
} from "../src/data/contentPaysUsRegistry";
import {
  APP_TUTORIAL_GUIDES,
  CREATOR_BUSINESS_JOURNEY,
  FIRST_POST_STEPS,
  GETTING_STARTED_ITEMS,
  HOW_TO_START_FAQS,
  HOW_TO_START_TOC
} from "../src/data/howToStartGuide";
import {
  isContentPaysUsInfoPath,
  isContentPaysUsPublicPath,
  resolveAppScreen
} from "../src/lib/authContract";
import {
  buildSitemapXml,
  buildStructuredDataForRoute,
  getCanonicalUrl,
  getPublicMarketingRoute
} from "../src/marketing/marketingRoutes";
import { renderPublicRouteHtml } from "../server/seoPrerender";

const BASE_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <meta name="description" content="Placeholder" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;

test("/how-to-start is accessible to both public visitors and authenticated users", () => {
  assert.equal(isContentPaysUsInfoPath("/how-to-start"), true);
  assert.equal(isContentPaysUsPublicPath("/how-to-start"), true);

  const unauthenticatedScreen = resolveAppScreen({
    authStatus: "unauthenticated",
    user: null,
    handshakeStatus: null,
    isPublicMarketingRoute: true,
    authPortalMode: null
  });
  assert.equal(unauthenticatedScreen, "marketing");

  const authenticatedScreen = resolveAppScreen({
    authStatus: "authenticated",
    user: { uid: "creator-123" },
    handshakeStatus: null,
    isPublicMarketingRoute: true,
    authPortalMode: null
  });
  assert.equal(authenticatedScreen, "workspace");
});

test("/how-to-start SEO metadata, structured data (WebPage, HowTo, FAQPage), sitemap, and prerender are complete", () => {
  const route = getPublicMarketingRoute("/how-to-start");
  assert.ok(route, "/how-to-start must be registered in PUBLIC_MARKETING_ROUTES");
  assert.equal(route.outputFile, "how-to-start.html");
  assert.equal(route.h1, "How To Start");
  assert.equal(
    route.lead,
    "Everything you need to know about building, growing, and monetizing your creator business with ContentPaysUs."
  );

  const schemas = buildStructuredDataForRoute(route);
  const types = schemas.map((s) => s["@type"]);
  assert.ok(types.includes("WebPage"), "Must emit WebPage JSON-LD");
  assert.ok(types.includes("HowTo"), "Must emit HowTo JSON-LD");
  assert.ok(types.includes("FAQPage"), "Must emit FAQPage JSON-LD");
  assert.ok(types.includes("Organization"), "Must emit Organization JSON-LD");

  const html = renderPublicRouteHtml(BASE_TEMPLATE, route);
  assert.ok(html.includes(`<link rel="canonical" href="${getCanonicalUrl("/how-to-start")}" />`));
  assert.ok(html.includes("<h1>How To Start</h1>") || /<h1[^>]*>How To Start<\/h1>/.test(html));

  const sitemap = buildSitemapXml("2026-11-28");
  assert.ok(sitemap.includes("<loc>https://threadsworks.com/how-to-start</loc>"));
});

test("How To Start covers every required section and all 20 applications from the single registry source of truth", () => {
  assert.deepEqual(
    HOW_TO_START_TOC.map((item) => item.id),
    [
      "getting-started",
      "create-your-first-post",
      "build-your-creator-business",
      "application-directory",
      "academy",
      "faq"
    ]
  );

  assert.equal(GETTING_STARTED_ITEMS.length, 6);
  assert.equal(FIRST_POST_STEPS.length, 8);
  assert.ok(HOW_TO_START_FAQS.length >= 5);

  // Verify exact 8 creator journey stages
  assert.deepEqual(
    CREATOR_BUSINESS_JOURNEY.map((stage) => stage.stage),
    ["Learn", "Identify", "Build", "Attract", "Connect", "Sell", "Deliver", "Grow"]
  );

  // Verify exact 1:1 coverage with CONTENT_PAYS_US_APPS (all 20 apps, zero missing or orphaned)
  const registryIds = CONTENT_PAYS_US_APPS.map((app) => app.id).sort();
  const tutorialIds = Object.keys(APP_TUTORIAL_GUIDES).sort();
  assert.deepEqual(tutorialIds, registryIds, "APP_TUTORIAL_GUIDES must match CONTENT_PAYS_US_APPS 1:1");
  assert.equal(ECOSYSTEM_CATEGORY_TABS.length, 3);

  // Verify every app tutorial has valid guidance and destination route
  for (const app of CONTENT_PAYS_US_APPS) {
    const guide = APP_TUTORIAL_GUIDES[app.id];
    assert.ok(guide.whenToUse.length > 20, `Missing whenToUse for ${app.id}`);
    assert.ok(guide.howToUseSteps.length >= 3, `Need at least 3 usage steps for ${app.id}`);
    assert.ok(guide.directDestinationPath.startsWith("/"), `Invalid destination path for ${app.id}`);

    if (app.id === "threadsworks") {
      assert.equal(guide.directDestinationPath, "/create");
    } else if (app.id === "productworks") {
      assert.equal(guide.directDestinationPath, "/productworks");
      assert.equal(app.availability, "In Development");
      assert.match(guide.howToUseSteps[0], /In Development/i);
    } else {
      assert.equal(guide.directDestinationPath, `/workspace?app=${app.id}`);
    }
  }

  // Academy link points to /learn
  assert.equal(CONTENT_PAYS_US_ACADEMY.path, "/learn");
});

test("How To Start navigation links exist in public header, public footer, authenticated Sidebar, and TopNav", () => {
  const layoutSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/contentpaysus/ContentPaysUsLayout.tsx"),
    "utf-8"
  );
  const sidebarSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/Sidebar.tsx"),
    "utf-8"
  );
  const topNavSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/TopNav.tsx"),
    "utf-8"
  );
  const pageSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/contentpaysus/ContentPaysUsHowToStart.tsx"),
    "utf-8"
  );

  assert.match(layoutSource, /name:\s*"How To Start",\s*path:\s*"\/how-to-start"/);
  assert.match(layoutSource, /href="\/how-to-start"/);
  assert.match(sidebarSource, /id:\s*"how-to-start",\s*label:\s*"How To Start"/);
  assert.match(topNavSource, /id="topnav-how-to-start-btn"/);
  assert.match(topNavSource, /id="topnav-mobile-how-to-start-btn"/);

  // Ensure component pulls live data from single source of truth registries and uses PageShareButton
  assert.match(pageSource, /CONTENT_PAYS_US_APPS/);
  assert.match(pageSource, /getToolsForApp/);
  assert.match(pageSource, /MEMBERSHIP_PLANS/);
  assert.match(pageSource, /PageShareButton/);
});
