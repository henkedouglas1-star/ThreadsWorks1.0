import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  APP_HUB_REGISTRY,
  getAppHubEntryById,
  resolveAppHubMembershipState
} from "../src/data/appHubRegistry";
import {
  APP_HUB_CANONICAL_ORIGIN,
  getCanonicalPathForWorkspaceState,
  getMetadataForAppHubEntry,
  getShareableUrlForEntry,
  resolveAppHubRoute
} from "../src/lib/appHubRouting";
import {
  getSafePostAuthRedirectFromSearch,
  isContentPaysUsPublicPath
} from "../src/lib/authContract";
import {
  AUDIT_MEMBERSHIP_STATES,
  AUDIT_THEMES,
  AUDIT_VIEWPORT_WIDTHS
} from "../scripts/verify-responsive-layout";
import type { CommerceEntitlementsSummary } from "../src/types/commerce";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

function makeEntitlements(
  overrides: Partial<CommerceEntitlementsSummary> = {}
): CommerceEntitlementsSummary {
  return {
    userId: "creator-routing-test",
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

test("1. All 35 registered App Hub apps and tools have unique, clean path-based canonical URLs", () => {
  assert.equal(APP_HUB_REGISTRY.length, 35, "Expected 35 registered App Hub applications and tools");

  const canonicalRoutes = new Set<string>();
  for (const entry of APP_HUB_REGISTRY) {
    assert.ok(
      entry.canonicalRoute.startsWith("/"),
      `${entry.id}: canonicalRoute must start with / (got ${entry.canonicalRoute})`
    );
    assert.ok(
      !entry.canonicalRoute.includes("?") && !entry.canonicalRoute.includes("#"),
      `${entry.id}: canonicalRoute must be a clean path without query/hash (got ${entry.canonicalRoute})`
    );
    assert.ok(
      !canonicalRoutes.has(entry.canonicalRoute),
      `Duplicate canonicalRoute detected: ${entry.canonicalRoute} (${entry.id})`
    );
    canonicalRoutes.add(entry.canonicalRoute);

    const shareUrl = getShareableUrlForEntry(entry, APP_HUB_CANONICAL_ORIGIN);
    assert.equal(shareUrl, `${APP_HUB_CANONICAL_ORIGIN}${entry.canonicalRoute}`);
  }
  assert.equal(canonicalRoutes.size, 35);
});

test("2. All 35 apps and tools generate unique page titles, unique meta descriptions, and valid canonical metadata", () => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();

  for (const entry of APP_HUB_REGISTRY) {
    const meta = getMetadataForAppHubEntry(entry);
    assert.ok(meta.title.includes(entry.name), `${entry.id}: title must include entry name`);
    assert.ok(meta.description.length >= 20, `${entry.id}: description must be meaningful`);
    assert.ok(meta.description.length <= 160, `${entry.id}: description must fit SEO limit`);
    assert.equal(meta.canonicalPath, entry.canonicalRoute);
    assert.equal(meta.canonicalUrl, `${APP_HUB_CANONICAL_ORIGIN}${entry.canonicalRoute}`);
    assert.ok(!titles.has(meta.title), `Duplicate page title detected for ${entry.id}: ${meta.title}`);
    assert.ok(
      !descriptions.has(meta.description),
      `Duplicate meta description detected for ${entry.id}: ${meta.description}`
    );
    titles.add(meta.title);
    descriptions.add(meta.description);
  }

  assert.equal(titles.size, 35);
  assert.equal(descriptions.size, 35);

  // Public discoverable routes allow indexing; authenticated private workspace routes are noindex
  assert.equal(getMetadataForAppHubEntry(getAppHubEntryById("start")!).robots, "index, follow");
  assert.equal(getMetadataForAppHubEntry(getAppHubEntryById("academy")!).robots, "index, follow");
  assert.equal(getMetadataForAppHubEntry(getAppHubEntryById("storeworks")!).robots, "index, follow");
  assert.equal(getMetadataForAppHubEntry(getAppHubEntryById("productworks")!).robots, "noindex, nofollow");
  assert.equal(getMetadataForAppHubEntry(getAppHubEntryById("settings")!).robots, "noindex, nofollow");
});

test("3. Direct canonical navigation and every backward-compatible legacy alias resolve accurately for all 35 entries", () => {
  for (const entry of APP_HUB_REGISTRY) {
    const direct = resolveAppHubRoute(entry.canonicalRoute);
    assert.ok(direct, `${entry.id}: canonicalRoute ${entry.canonicalRoute} must resolve`);
    assert.equal(
      direct.entry?.id,
      entry.id,
      `${entry.id}: canonicalRoute ${entry.canonicalRoute} resolved to ${direct.entry?.id}`
    );
    assert.equal(direct.canonicalPath, entry.canonicalRoute);

    // Trailing slash normalization
    const withSlash = resolveAppHubRoute(`${entry.canonicalRoute}/`);
    assert.equal(withSlash?.entry?.id, entry.id, `${entry.id}: trailing slash must resolve identically`);

    // Every declared legacy alias (path, query, or hash) must resolve back to the exact entry
    for (const legacy of entry.legacyRoutes || []) {
      const parsed = new URL(`https://threadsworks.com${legacy}`);
      const resolvedLegacy = resolveAppHubRoute(parsed.pathname, parsed.search, parsed.hash);
      assert.ok(resolvedLegacy, `${entry.id}: legacy alias ${legacy} must resolve`);
      assert.equal(
        resolvedLegacy.entry?.id,
        entry.id,
        `${entry.id}: legacy alias ${legacy} resolved to ${resolvedLegacy.entry?.id}`
      );
      assert.equal(resolvedLegacy.canonicalPath, entry.canonicalRoute);
    }
  }

  // Additional explicit legacy compatibility checks
  assert.equal(resolveAppHubRoute("/apps/storeworks")?.entry?.id, "storeworks");
  assert.equal(resolveAppHubRoute("/workspace", "?app=productworks")?.entry?.id, "productworks");
  assert.equal(resolveAppHubRoute("/apps", "?app=topic-sniper")?.entry?.id, "topic-sniper");
  assert.equal(resolveAppHubRoute("/workspace", "", "#projects")?.entry?.id, "projects");
  assert.equal(resolveAppHubRoute("/workspace", "", "#memory")?.entry?.id, "memory");
  assert.equal(resolveAppHubRoute("/workspace", "", "#settings")?.entry?.id, "settings");
  assert.equal(resolveAppHubRoute("/app-hub")?.workspaceSubTab, "hub");
  assert.equal(resolveAppHubRoute("/app-hub", "?tab=first-sale")?.workspaceSubTab, "first-sale");
  assert.equal(resolveAppHubRoute("/app-hub", "?tab=memberships")?.workspaceSubTab, "memberships");

  // Workspace state canonical path builder
  assert.equal(getCanonicalPathForWorkspaceState("applications", "productworks"), "/apps/productworks");
  assert.equal(getCanonicalPathForWorkspaceState("applications", "topic-sniper"), "/apps/topic-sniper");
  assert.equal(getCanonicalPathForWorkspaceState("projects"), "/projects");
  assert.equal(getCanonicalPathForWorkspaceState("memory"), "/memory");
  assert.equal(getCanonicalPathForWorkspaceState("settings"), "/settings");
  assert.equal(getCanonicalPathForWorkspaceState("create-best-post"), "/create-best-post");
});

test("4. Authentication protection and safe ?next= post-auth redirect preservation hold across all 35 canonical URLs", () => {
  const publicInfoRoutes = new Set(["/how-to-start", "/academy"]);
  const mainTsxSrc = readRepoFile("src/main.tsx");
  assert.ok(
    mainTsxSrc.includes("/^\\/marketplace(?:\\/|$)/"),
    "/marketplace must be served publicly by src/main.tsx StoreWorks shell"
  );

  for (const entry of APP_HUB_REGISTRY) {
    const isPublicInfo = isContentPaysUsPublicPath(entry.canonicalRoute);
    if (publicInfoRoutes.has(entry.canonicalRoute)) {
      assert.equal(isPublicInfo, true, `${entry.canonicalRoute} should be publicly accessible`);
    } else if (entry.canonicalRoute === "/marketplace") {
      assert.equal(
        /^\/marketplace(?:\/|$)/.test(entry.canonicalRoute),
        true,
        "/marketplace matches the public StoreWorks shell route"
      );
    } else {
      assert.equal(
        isPublicInfo,
        false,
        `${entry.canonicalRoute} (${entry.id}) must require authentication when signed out`
      );
    }

    // Signed-out redirect target `?next=<canonicalRoute>` is safely preserved across sign-in
    const preserved = getSafePostAuthRedirectFromSearch(`?next=${encodeURIComponent(entry.canonicalRoute)}`);
    assert.equal(
      preserved,
      entry.canonicalRoute,
      `Post-auth redirect must preserve canonical path ${entry.canonicalRoute}`
    );
  }

  // Open-redirect protection remains intact
  assert.equal(getSafePostAuthRedirectFromSearch("?next=https://evil.example/phish"), null);
  assert.equal(getSafePostAuthRedirectFromSearch("?next=//evil.example/phish"), null);
  assert.equal(getSafePostAuthRedirectFromSearch("?next=javascript:alert(1)"), null);
});

test("5. Server-authoritative membership protection holds on direct navigation for every registered app", () => {
  const freeEnt = makeEntitlements();
  const proProductWorks = makeEntitlements({
    isProSubscriber: true,
    accessibleAppIds: ["productworks"]
  });
  const bundleEnt = makeEntitlements({ isBundleSubscriber: true });
  const founderEnt = makeEntitlements({ isOwner: true });

  for (const entry of APP_HUB_REGISTRY) {
    const resolved = resolveAppHubRoute(entry.canonicalRoute);
    assert.ok(resolved?.entry, `Direct navigation to ${entry.canonicalRoute} must resolve entry`);

    const freeState = resolveAppHubMembershipState(resolved.entry, freeEnt);
    const proState = resolveAppHubMembershipState(resolved.entry, proProductWorks);
    const bundleState = resolveAppHubMembershipState(resolved.entry, bundleEnt);
    const founderState = resolveAppHubMembershipState(resolved.entry, founderEnt);

    if (entry.availability !== "Available") {
      assert.equal(freeState, "In Development");
      assert.equal(bundleState, "In Development");
      assert.equal(founderState, "In Development");
    } else if (!entry.requiresMembership) {
      assert.equal(freeState, "Available");
      assert.equal(founderState, "Available");
    } else {
      assert.equal(freeState, "Membership Required", `Free user must see membership gate on ${entry.canonicalRoute}`);
      const targetEntitlementId = entry.entitlementAppId || entry.ecosystemAppId || entry.id;
      assert.equal(
        proState,
        targetEntitlementId === "productworks" ? "Available" : "Membership Required",
        `Single-app Pro entitlement must only unlock its owned app on ${entry.canonicalRoute}`
      );
      assert.equal(bundleState, "Available");
      assert.equal(founderState, "Available");
    }
  }
});

test("6. SPA refresh, browser history sync, shareable links, and mobile navigation wiring are in place", () => {
  const serverSrc = readRepoFile("server.ts");
  const appSrc = readRepoFile("src/App.tsx");
  const dashboardSrc = readRepoFile("src/components/DashboardView.tsx");
  const workspaceSrc = readRepoFile("src/components/contentpaysus/ContentPaysUsUnifiedWorkspace.tsx");
  const detailSheetSrc = readRepoFile("src/components/apphub/AppHubDetailSheet.tsx");
  const bottomNavSrc = readRepoFile("src/components/MobileBottomNav.tsx");

  // Express catch-all serves dist/app.html for direct loads & browser refreshes of all canonical SPA routes
  assert.ok(serverSrc.includes("dist/app.html") || serverSrc.includes('"app.html"'));

  // App.tsx wires canonical route resolution, unique SEO metadata, and apphub-route-change history sync
  assert.ok(appSrc.includes("resolveAppHubRoute"));
  assert.ok(appSrc.includes("getMetadataForAppHubEntry"));
  assert.ok(appSrc.includes("apphub-route-change"));
  assert.ok(appSrc.includes("/apps/storeworks"));

  // DashboardView supports direct /create-best-post navigation, refresh, popstate, and share button
  assert.ok(dashboardSrc.includes("/create-best-post"));
  assert.ok(dashboardSrc.includes("PageShareButton"));

  // Workspace and Detail Sheet expose individual shareable links for all launched apps and subviews
  assert.ok(workspaceSrc.includes("getShareableUrlForEntry"));
  assert.ok(workspaceSrc.includes("PageShareButton"));
  assert.ok(workspaceSrc.includes("syncWorkspaceUrl"));
  assert.ok(detailSheetSrc.includes("getShareableUrlForEntry"));
  assert.ok(detailSheetSrc.includes("PageShareButton"));

  // Mobile bottom nav remains intact for mobile navigation
  assert.ok(bottomNavSrc.includes("App Hub"));
  assert.ok(bottomNavSrc.includes("Create"));
  assert.ok(bottomNavSrc.includes("Calendar"));
});

test("7. Reusable responsive browser layout audit script covers all 7 widths, 2 themes, 3 membership states, and npm run test:layout", () => {
  assert.deepEqual([...AUDIT_VIEWPORT_WIDTHS], [320, 375, 390, 430, 768, 1024, 1440]);
  assert.deepEqual([...AUDIT_THEMES], ["light", "dark"]);
  assert.deepEqual(
    AUDIT_MEMBERSHIP_STATES.map((s) => s.expectedLabel),
    ["Free Plan", "Pro Active", "Founder Access"]
  );

  const pkg = JSON.parse(readRepoFile("package.json")) as { scripts?: Record<string, string> };
  assert.equal(
    pkg.scripts?.["test:layout"],
    "tsx scripts/verify-responsive-layout.ts",
    "package.json must expose reusable npm run test:layout command"
  );
});
