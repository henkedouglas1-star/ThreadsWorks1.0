import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  APP_HUB_FIRST_SALE_FEATURE,
  APP_HUB_REGISTRY,
  APP_HUB_SECTIONS,
  getAppHubEntriesBySection,
  getAppHubEntryById,
  getAppHubInventoryStats,
  getMembershipSummaryLabel,
  hasActiveFullAccessMembership,
  resolveAppHubMembershipState,
  searchAppHubEntries
} from "../src/data/appHubRegistry";
import {
  createDefaultAppHubPreferences,
  getAppHubPrefsStorageKey,
  loadAppHubPreferences,
  recordRecentAppOpen,
  saveAppHubPreferences,
  toggleFavoriteApp,
  toggleSectionCollapsed
} from "../src/lib/appHubPreferences";
import { isContentPaysUsInfoPath, isContentPaysUsPublicPath } from "../src/lib/authContract";
import type { CommerceEntitlementsSummary } from "../src/types/commerce";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

function makeMemoryStorage(): Pick<Storage, "getItem" | "setItem"> & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    }
  };
}

function makeEntitlements(overrides: Partial<CommerceEntitlementsSummary> = {}): CommerceEntitlementsSummary {
  return {
    userId: "creator-1",
    activePlanIds: [],
    accessibleAppIds: [],
    isOwner: false,
    isProSubscriber: false,
    isClubSubscriber: false,
    isBundleSubscriber: false,
    mode: "free",
    ...overrides
  };
}

test("1. App Hub registry is single source of truth with zero duplicate IDs and all 21 specialized apps mapped", () => {
  const ids = APP_HUB_REGISTRY.map((entry) => entry.id);
  const uniqueIds = new Set(ids);
  assert.equal(uniqueIds.size, ids.length, "Every App Hub entry must have a unique ID");

  // Every specialized app in CONTENT_PAYS_US_APPS must appear exactly once in APP_HUB_REGISTRY
  for (const app of CONTENT_PAYS_US_APPS) {
    const matches = APP_HUB_REGISTRY.filter((entry) => entry.ecosystemAppId === app.id);
    assert.equal(
      matches.length,
      1,
      `Specialized app ${app.id} (${app.name}) must appear exactly once in APP_HUB_REGISTRY`
    );
  }

  // Dynamic inventory stats match actual registry entries (no hardcoded counts)
  const stats = getAppHubInventoryStats();
  assert.equal(stats.totalEntries, APP_HUB_REGISTRY.length);
  assert.equal(stats.ecosystemAppCount, CONTENT_PAYS_US_APPS.length);
  assert.equal(stats.availableCount + stats.inDevelopmentCount, APP_HUB_REGISTRY.length);

  const sectionSum = Object.values(stats.bySection).reduce((sum, count) => sum + count, 0);
  assert.equal(sectionSum, APP_HUB_REGISTRY.length);
});

test("2. Category organization covers all 5 canonical OS sections with exact expected apps", () => {
  assert.deepEqual(
    APP_HUB_SECTIONS.map((s) => s.id),
    ["quick-access", "core-tools", "create-and-sell", "connect-and-grow", "automate-and-scale"]
  );

  const quickAccessIds = getAppHubEntriesBySection("quick-access").map((e) => e.id);
  for (const required of ["start", "partner-hub", "share-earn", "projects", "academy", "memory", "settings"]) {
    assert.ok(quickAccessIds.includes(required), `Quick Access must include ${required}`);
  }

  const coreToolIds = getAppHubEntriesBySection("core-tools").map((e) => e.id);
  for (const required of [
    "create-content",
    "create-best-post",
    "post-responder",
    "messenger",
    "influencer-intel",
    "topic-sniper",
    "calendar",
    "analytics"
  ]) {
    assert.ok(coreToolIds.includes(required), `Core Tools must include ${required}`);
  }

  const createSellIds = getAppHubEntriesBySection("create-and-sell").map((e) => e.id);
  for (const required of [
    "creatorworks",
    "productworks",
    "storeworks",
    "funnelworks",
    "offerworks",
    "salesworks",
    "deliveryworks",
    "contentworks"
  ]) {
    assert.ok(createSellIds.includes(required), `Create & Sell must include ${required}`);
  }

  const connectGrowIds = getAppHubEntriesBySection("connect-and-grow").map((e) => e.id);
  for (const required of [
    "threadsworks",
    "communityworks",
    "meetingworks",
    "proofworks",
    "teamworks",
    "affiliateworks"
  ]) {
    assert.ok(connectGrowIds.includes(required), `Connect & Grow must include ${required}`);
  }

  const automateScaleIds = getAppHubEntriesBySection("automate-and-scale").map((e) => e.id);
  for (const required of [
    "demandworks",
    "growthworks",
    "adsworks",
    "financeworks",
    "automationworks",
    "projectz"
  ]) {
    assert.ok(automateScaleIds.includes(required), `Automate & Scale must include ${required}`);
  }

  // Zero fake placeholder apps: CRMWorks & IntelligenceWorks are NOT invented as fake registry entries
  assert.equal(getAppHubEntryById("crmworks"), undefined);
  assert.equal(getAppHubEntryById("intelligenceworks"), undefined);
});

test("3. Outcome-aware search resolves all 7 Prompt 09 creator intent queries accurately", () => {
  const createProduct = searchAppHubEntries("Create a product");
  assert.ok(
    createProduct.entries.some((e) => e.id === "productworks"),
    '"Create a product" should surface ProductWorks'
  );

  const writePost = searchAppHubEntries("Write a post");
  assert.ok(
    writePost.entries.some((e) => e.id === "create-content" || e.id === "create-best-post"),
    '"Write a post" should surface Create Content / Create Best Post'
  );

  const findCustomers = searchAppHubEntries("Find customers");
  assert.ok(
    findCustomers.entries.some(
      (e) => e.id === "demandworks" || e.id === "salesworks" || e.id === "influencer-intel"
    ),
    '"Find customers" should surface customer discovery / sales apps'
  );

  const scheduleContent = searchAppHubEntries("Schedule content");
  assert.ok(
    scheduleContent.entries.some((e) => e.id === "calendar"),
    '"Schedule content" should surface Calendar'
  );

  const firstSale = searchAppHubEntries("Make my first sale");
  assert.equal(firstSale.matchesFirstSale, true, '"Make my first sale" should highlight First Sale Engine');
  assert.equal(APP_HUB_FIRST_SALE_FEATURE.tagline, "Turn your knowledge into income.");

  const affiliateMarketing = searchAppHubEntries("Affiliate marketing");
  assert.ok(
    affiliateMarketing.entries.some((e) => e.id === "partner-hub"),
    '"Affiliate marketing" should surface Partner Hub'
  );
  assert.ok(
    affiliateMarketing.entries.some((e) => e.id === "share-earn" || e.id === "affiliateworks"),
    '"Affiliate marketing" should also surface Share & Earn / AffiliateWorks'
  );

  const replyToPosts = searchAppHubEntries("Reply to posts");
  assert.ok(
    replyToPosts.entries.some((e) => e.id === "post-responder"),
    '"Reply to posts" should surface Post Responder'
  );

  // Alias search for CRM -> SalesWorks and IntelligenceWorks -> Memory / Project Z
  const crmSearch = searchAppHubEntries("CRM");
  assert.ok(crmSearch.entries.some((e) => e.id === "salesworks"), '"CRM" should map to SalesWorks');

  const intelSearch = searchAppHubEntries("IntelligenceWorks");
  assert.ok(
    intelSearch.entries.some((e) => e.id === "memory" || e.id === "projectz"),
    '"IntelligenceWorks" should map to Memory / Project Z'
  );
});

test("4. Favorites, Recently Used, and Collapsible Sections persist per-user and prune invalid IDs", () => {
  const storage = makeMemoryStorage();
  const uid = "uid-creator-42";

  let prefs = createDefaultAppHubPreferences();
  prefs = toggleFavoriteApp(prefs, "productworks");
  prefs = toggleFavoriteApp(prefs, "storeworks");
  prefs = toggleFavoriteApp(prefs, "nonexistent-fake-app");
  assert.deepEqual(prefs.favoriteIds, ["storeworks", "productworks"]);

  // Toggle off favorite
  prefs = toggleFavoriteApp(prefs, "productworks");
  assert.deepEqual(prefs.favoriteIds, ["storeworks"]);

  // Record recently used (deduped & most recent first)
  prefs = recordRecentAppOpen(prefs, "post-responder");
  prefs = recordRecentAppOpen(prefs, "partner-hub");
  prefs = recordRecentAppOpen(prefs, "post-responder");
  prefs = recordRecentAppOpen(prefs, "fake-entry");
  assert.deepEqual(prefs.recentIds, ["post-responder", "partner-hub"]);

  // Toggle collapsible section
  prefs = toggleSectionCollapsed(prefs, "automate-and-scale");
  assert.equal(prefs.collapsedSections["automate-and-scale"], true);

  saveAppHubPreferences(uid, prefs, storage);
  assert.ok(storage.data[getAppHubPrefsStorageKey(uid)]);

  // Inject stale/corrupted IDs into persisted JSON to verify safe sanitization
  storage.data[getAppHubPrefsStorageKey(uid)] = JSON.stringify({
    favoriteIds: ["storeworks", "deleted-app-id", "storeworks"],
    recentIds: ["post-responder", "ghost-app"],
    collapsedSections: { "automate-and-scale": true }
  });

  const reloaded = loadAppHubPreferences(uid, storage);
  assert.deepEqual(reloaded.favoriteIds, ["storeworks"]);
  assert.deepEqual(reloaded.recentIds, ["post-responder"]);
  assert.equal(reloaded.collapsedSections["automate-and-scale"], true);

  // Different UID gets isolated preferences
  const otherUser = loadAppHubPreferences("uid-other", storage);
  assert.deepEqual(otherUser.favoriteIds, []);
  assert.deepEqual(otherUser.recentIds, []);
});

test("5. Server-authoritative membership resolution never locks Founder or Bundle accounts and preserves honest In Development status", () => {
  const offerWorks = getAppHubEntryById("offerworks")!;
  const deliveryWorks = getAppHubEntryById("deliveryworks")!;
  const storeWorks = getAppHubEntryById("storeworks")!;
  const partnerHub = getAppHubEntryById("partner-hub")!;
  const adsWorks = getAppHubEntryById("adsworks")!;

  assert.ok(offerWorks && deliveryWorks && storeWorks && partnerHub && adsWorks);

  // Free user: free apps are Available, paid available apps show Membership Required, unbuilt apps show In Development
  const freeEnt = makeEntitlements();
  assert.equal(resolveAppHubMembershipState(storeWorks, freeEnt), "Available");
  assert.equal(resolveAppHubMembershipState(partnerHub, freeEnt), "Available");
  assert.equal(resolveAppHubMembershipState(offerWorks, freeEnt), "Membership Required");
  assert.equal(resolveAppHubMembershipState(deliveryWorks, freeEnt), "Membership Required");
  assert.equal(resolveAppHubMembershipState(adsWorks, freeEnt), "In Development");
  assert.equal(hasActiveFullAccessMembership(freeEnt, "free"), false);
  assert.equal(getMembershipSummaryLabel(freeEnt, "free").label, "Free Plan");

  // Single-app Pro subscriber: unlocks their owned app only
  const proOfferWorks = makeEntitlements({
    isProSubscriber: true,
    accessibleAppIds: ["offerworks"]
  });
  assert.equal(resolveAppHubMembershipState(offerWorks, proOfferWorks), "Available");
  assert.equal(resolveAppHubMembershipState(deliveryWorks, proOfferWorks), "Membership Required");
  assert.equal(resolveAppHubMembershipState(adsWorks, proOfferWorks), "In Development");

  // Bundle subscriber: unlocks all available apps cleanly
  const bundleEnt = makeEntitlements({ isBundleSubscriber: true });
  assert.equal(resolveAppHubMembershipState(offerWorks, bundleEnt), "Available");
  assert.equal(resolveAppHubMembershipState(deliveryWorks, bundleEnt), "Available");
  assert.equal(resolveAppHubMembershipState(adsWorks, bundleEnt), "In Development");
  assert.equal(hasActiveFullAccessMembership(bundleEnt), true);
  assert.equal(getMembershipSummaryLabel(bundleEnt).label, "ContentPaysBundle");

  // Founder complimentary maximum membership (server isOwner): zero locks, zero upgrade nagging
  const founderEnt = makeEntitlements({ isOwner: true });
  for (const entry of APP_HUB_REGISTRY) {
    if (entry.availability === "Available") {
      assert.equal(
        resolveAppHubMembershipState(entry, founderEnt),
        "Available",
        `Founder account must never see Membership Required on ${entry.id}`
      );
    }
  }
  assert.equal(hasActiveFullAccessMembership(founderEnt), true);
  const founderSummary = getMembershipSummaryLabel(founderEnt);
  assert.equal(founderSummary.label, "Founder Access");
  assert.equal(founderSummary.isOwner, true);
});

test("6. StoreWorks, Partner Hub, Share & Earn, Post Responder, Messenger, and Start routes resolve cleanly", () => {
  const storeWorks = getAppHubEntryById("storeworks")!;
  assert.equal(storeWorks.canonicalRoute, "/marketplace");
  assert.deepEqual(storeWorks.action, { type: "marketplace", path: "/marketplace" });

  const partnerHub = getAppHubEntryById("partner-hub")!;
  assert.equal(partnerHub.canonicalRoute, "/partner-hub");
  assert.deepEqual(partnerHub.action, { type: "subtab", subtab: "partner-hub" });

  const shareEarn = getAppHubEntryById("share-earn")!;
  assert.equal(shareEarn.canonicalRoute, "/share-earn");
  assert.deepEqual(shareEarn.action, { type: "tab", tab: "share" });

  const postResponder = getAppHubEntryById("post-responder")!;
  assert.equal(postResponder.canonicalRoute, "/post-responder");
  assert.deepEqual(postResponder.action, { type: "subtab", subtab: "post-responder" });

  const messenger = getAppHubEntryById("messenger")!;
  assert.equal(messenger.canonicalRoute, "/messenger");
  assert.deepEqual(messenger.action, { type: "subtab", subtab: "messenger" });

  const start = getAppHubEntryById("start")!;
  assert.equal(start.name, "Start");
  assert.equal(start.canonicalRoute, "/how-to-start");
  assert.equal(isContentPaysUsInfoPath("/how-to-start"), true);
  assert.equal(isContentPaysUsInfoPath("/start"), true);
  assert.equal(isContentPaysUsPublicPath("/start"), true);
  assert.equal(isContentPaysUsInfoPath("/app-hub"), false);
  assert.equal(isContentPaysUsInfoPath("/workspace"), false);
});

test("7. Global navigation uses App Hub and Start labels while preserving legacy route compatibility", () => {
  const topNavSrc = readRepoFile("src/components/TopNav.tsx");
  const bottomNavSrc = readRepoFile("src/components/MobileBottomNav.tsx");
  const marketplaceShellSrc = readRepoFile("src/components/storeworks/MarketplaceShell.tsx");
  const appSrc = readRepoFile("src/App.tsx");

  assert.ok(topNavSrc.includes("<span>App Hub</span>"), "TopNav must display App Hub");
  assert.ok(topNavSrc.includes("<span>Start</span>"), "TopNav must display Start");
  assert.ok(topNavSrc.includes('id="topnav-workspace-btn"'), "TopNav preserves workspace button ID");
  assert.ok(topNavSrc.includes('id="topnav-how-to-start-btn"'), "TopNav preserves how-to-start button ID");

  assert.ok(bottomNavSrc.includes(">App Hub</span>"), "MobileBottomNav must display App Hub");
  assert.ok(bottomNavSrc.includes('id="mobile-nav-workspace"'), "MobileBottomNav preserves workspace nav ID");

  assert.ok(marketplaceShellSrc.includes("App Hub"), "StoreWorks MarketplaceShell links back to App Hub");

  // Backward-compatible legacy routes preserved alongside canonical new routes
  for (const legacyRoute of [
    '"/workspace": "apps"',
    '"/apps": "apps"',
    '"/dashboard": "apps"',
    '"/app-hub": "apps"',
    '"/partner": "partner"',
    '"/share-earn": "share"',
    '"/post-responder": "responder"',
    '"/messenger": "messenger"'
  ]) {
    assert.ok(appSrc.includes(legacyRoute), `App.tsx must preserve route mapping ${legacyRoute}`);
  }
});

test("8. Duplicate legacy Command Center and user-facing Manuscripts wording are completely removed", () => {
  const dashboardSrc = readRepoFile("src/components/DashboardView.tsx");
  const legalSrc = readRepoFile("src/components/LegalModals.tsx");
  const launcherSrc = readRepoFile("src/components/apphub/AppHubLauncher.tsx");
  const workspaceSrc = readRepoFile("src/components/contentpaysus/ContentPaysUsUnifiedWorkspace.tsx");
  const settingsSrc = readRepoFile("src/components/apphub/AppHubSettingsPanel.tsx");

  assert.ok(!dashboardSrc.includes("COMMAND CENTER MODULES"), "Legacy Command Center grid must be removed");
  assert.ok(!dashboardSrc.includes("creatorAppsList"), "Duplicate legacy app array must be removed from DashboardView");
  assert.ok(!/manuscript/i.test(dashboardSrc), "DashboardView must not display Manuscripts wording");
  assert.ok(!/manuscript/i.test(legalSrc), "LegalModals must not display Manuscripts wording");

  // App Hub OS layout, ThemeProvider reuse, and Settings consolidation checks
  assert.ok(launcherSrc.includes("grid-cols-3"), "AppHubLauncher uses 3-column mobile OS icon grid");
  assert.ok(launcherSrc.includes("Creator OS"), "AppHubLauncher displays compact Creator OS label");
  assert.ok(
    launcherSrc.includes("Everything you need to build your creator business."),
    "AppHubLauncher includes required subtitle"
  );
  assert.ok(launcherSrc.includes("useOptionalTheme"), "AppHubLauncher reuses global ThemeProvider");
  assert.ok(settingsSrc.includes("useOptionalTheme"), "AppHubSettingsPanel reuses global ThemeProvider");
  assert.ok(
    settingsSrc.includes("useOptionalThreadsConnection"),
    "AppHubSettingsPanel reuses global ThreadsConnectionContext"
  );
  assert.ok(
    workspaceSrc.includes("fetchCommerceEntitlements"),
    "ContentPaysUsUnifiedWorkspace resolves entitlements from server API"
  );
});

test("9. Prompt 07 durable 7-post generation and Post Responder screenshot capability remain intact", () => {
  const contentEngineSrc = readRepoFile("src/components/ContentEngineView.tsx");
  const postResponderSrc = readRepoFile("src/components/PostResponder.tsx");

  assert.ok(
    contentEngineSrc.includes("/api/generate-posts-jobs"),
    "Prompt 07 durable chunked generation endpoint remains intact in ContentEngineView"
  );
  assert.ok(
    contentEngineSrc.includes("initialEngineMode"),
    "ContentEngineView supports direct Post Responder and Messenger entry modes"
  );
  assert.ok(
    postResponderSrc.includes("image") || postResponderSrc.includes("screenshot") || postResponderSrc.includes("file"),
    "PostResponder preserves screenshot/image upload support"
  );
});

test("10. Shared ResponsiveBrandHeader separates mobile Row 1 (brand + theme/settings) and Row 2 (membership badges) across Free, Pro, and Founder states", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AppHubLauncher } = await import("../src/components/apphub/AppHubLauncher");
  const sharedHeaderSrc = readRepoFile("src/components/shared/ResponsiveBrandHeader.tsx");
  const launcherSrc = readRepoFile("src/components/apphub/AppHubLauncher.tsx");
  const topNavSrc = readRepoFile("src/components/TopNav.tsx");
  const marketplaceShellSrc = readRepoFile("src/components/storeworks/MarketplaceShell.tsx");

  // Shared header uses CSS Grid two-row mobile layout and single-row desktop flexbox layout
  assert.ok(
    sharedHeaderSrc.includes("grid-cols-[minmax(0,1fr)_auto]"),
    "ResponsiveBrandHeader uses 2-column CSS Grid on mobile"
  );
  assert.ok(
    sharedHeaderSrc.includes("col-span-2"),
    "ResponsiveBrandHeader places badges on dedicated Row 2 spanning full width on mobile"
  );
  assert.ok(
    sharedHeaderSrc.includes("md:flex md:items-center md:justify-between"),
    "ResponsiveBrandHeader preserves single-row desktop layout on md+"
  );
  assert.ok(
    launcherSrc.includes("ResponsiveBrandHeader"),
    "AppHubLauncher delegates header layout to shared ResponsiveBrandHeader"
  );
  assert.ok(
    launcherSrc.includes('"Search apps or goals"'),
    'AppHubLauncher shortens mobile search placeholder to "Search apps or goals"'
  );
  assert.ok(
    topNavSrc.includes("overflow-x-clip") && topNavSrc.includes("flex-wrap sm:flex-nowrap"),
    "Global TopNav prevents horizontal overflow across mobile and tablet widths"
  );
  assert.ok(
    marketplaceShellSrc.includes("overflow-x-clip"),
    "StoreWorks MarketplaceShell prevents horizontal overflow on compact mobile screens"
  );

  // Render AppHubLauncher for Free, Pro, and Founder Access states and verify structure + zero duplicate button IDs
  const states: Array<{ label: string; entitlements: CommerceEntitlementsSummary; sub: string }> = [
    { label: "Free Plan", entitlements: makeEntitlements(), sub: "free" },
    { label: "Pro Active", entitlements: makeEntitlements({ isProSubscriber: true }), sub: "active" },
    { label: "Founder Access", entitlements: makeEntitlements({ isOwner: true }), sub: "active" }
  ];

  for (const state of states) {
    const html = renderToStaticMarkup(
      React.createElement(AppHubLauncher, {
        entitlements: state.entitlements,
        subscriptionStatus: state.sub,
        activeProjectsCount: 2,
        preferences: createDefaultAppHubPreferences(),
        onLaunchEntry: () => {},
        onOpenFirstSaleEngine: () => {},
        onOpenMemberships: () => {},
        onOpenSettings: () => {},
        onToggleFavorite: () => {},
        onToggleSection: () => {}
      })
    );

    assert.ok(html.includes('data-testid="apphub-header"'), `${state.label}: renders shared ResponsiveBrandHeader`);
    assert.ok(html.includes('data-testid="apphub-header-brand"'), `${state.label}: renders Row 1 brand zone`);
    assert.ok(html.includes('data-testid="apphub-header-actions"'), `${state.label}: renders Row 1 actions zone`);
    assert.ok(html.includes('data-testid="apphub-header-badges"'), `${state.label}: renders Row 2 badges zone`);
    assert.ok(html.includes(state.label), `${state.label}: renders membership indicator label`);
    assert.ok(
      html.includes('placeholder="Search apps or goals"'),
      `${state.label}: uses concise mobile search placeholder "Search apps or goals"`
    );
    assert.equal(
      (html.match(/id="apphub-theme-toggle"/g) || []).length,
      1,
      `${state.label}: single unique theme toggle button`
    );
    assert.equal(
      (html.match(/id="apphub-settings-btn"/g) || []).length,
      1,
      `${state.label}: single unique settings button`
    );
    assert.equal(
      (html.match(/id="apphub-membership-badge"/g) || []).length,
      1,
      `${state.label}: single unique membership badge button`
    );
  }
});
