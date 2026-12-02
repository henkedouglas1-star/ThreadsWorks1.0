import {
  APP_HUB_REGISTRY,
  getAppHubEntryById,
  type AppHubEntry
} from "../data/appHubRegistry";

export const APP_HUB_CANONICAL_ORIGIN = "https://threadsworks.com";

export type ResolvedAppHubSubTab =
  | "hub"
  | "first-sale"
  | "applications"
  | "projects"
  | "academy"
  | "memberships"
  | "memory"
  | "settings"
  | "partner-hub"
  | "post-responder"
  | "messenger"
  | "create-best-post";

export interface ResolvedAppHubRoute {
  /** The matching canonical AppHubEntry if this route targets one of the 35 apps/tools */
  entry: AppHubEntry | null;
  /** Top-level authenticated App tab (`apps`, `engine`, `calendar`, `analytics`, `influencer`, `partner`, `share`, `responder`, `messenger`, `profile`) */
  appTab: string;
  /** When `appTab === "apps"`, the exact subtab to render inside ContentPaysUsUnifiedWorkspace / DashboardView */
  workspaceSubTab?: ResolvedAppHubSubTab;
  /** When opening a specialized ecosystem app, its exact app ID */
  ecosystemAppId?: string | null;
  /** Whether this route belongs to an external SPA shell (e.g. /marketplace) or public info page (/how-to-start, /academy) */
  isExternalShell?: boolean;
  /** Normalized canonical path for history & sharing */
  canonicalPath: string;
}

export interface AppHubPageMetadata {
  title: string;
  description: string;
  canonicalPath: string;
  canonicalUrl: string;
  shareTitle: string;
  shareDescription: string;
  robots: "index, follow" | "noindex, nofollow";
}

function normalizePath(rawPathname: string): string {
  const clean = (rawPathname || "/").split("?")[0].split("#")[0].trim() || "/";
  if (clean === "/") return "/";
  return clean.replace(/\/+$/, "").toLowerCase();
}

/**
 * Returns the full shareable canonical URL for any registered App Hub entry.
 */
export function getShareableUrlForEntry(
  entry: Pick<AppHubEntry, "canonicalRoute">,
  origin?: string
): string {
  const base =
    (origin ||
      (typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : APP_HUB_CANONICAL_ORIGIN))
      .replace(/\/+$/, "");
  const path = entry.canonicalRoute.startsWith("/")
    ? entry.canonicalRoute
    : `/${entry.canonicalRoute}`;
  return `${base}${path}`;
}

/**
 * Computes unique, descriptive page metadata for any registered App Hub entry.
 */
export function getMetadataForAppHubEntry(entry: AppHubEntry): AppHubPageMetadata {
  const canonicalPath = entry.canonicalRoute;
  const canonicalUrl = `${APP_HUB_CANONICAL_ORIGIN}${canonicalPath}`;
  const isPublicIndexable =
    canonicalPath === "/how-to-start" ||
    canonicalPath === "/academy" ||
    canonicalPath === "/marketplace";

  const title = `${entry.name} — ${entry.tagline} | ThreadsWorks`;
  const description = entry.description.slice(0, 160);

  return {
    title,
    description,
    canonicalPath,
    canonicalUrl,
    shareTitle: `${entry.name} | ContentPaysUs on ThreadsWorks`,
    shareDescription: entry.tagline,
    robots: isPublicIndexable ? "index, follow" : "noindex, nofollow"
  };
}

/**
 * Builds the canonical URL for any App Hub subtab or specialized app ID.
 */
export function getCanonicalPathForWorkspaceState(
  subTab: ResolvedAppHubSubTab,
  ecosystemAppId?: string | null
): string {
  if (subTab === "applications" && ecosystemAppId) {
    const entry = getAppHubEntryById(ecosystemAppId);
    if (entry) return entry.canonicalRoute;
    return `/apps/${encodeURIComponent(ecosystemAppId)}`;
  }
  switch (subTab) {
    case "projects":
      return "/projects";
    case "memory":
      return "/memory";
    case "settings":
      return "/settings";
    case "partner-hub":
      return "/partner-hub";
    case "post-responder":
      return "/post-responder";
    case "messenger":
      return "/messenger";
    case "create-best-post":
      return "/create-best-post";
    case "academy":
      return "/academy";
    case "first-sale":
      return "/app-hub?tab=first-sale";
    case "memberships":
      return "/app-hub?tab=memberships";
    case "hub":
    default:
      return "/app-hub";
  }
}

/**
 * Resolves any canonical path OR backward-compatible legacy path/query/hash into
 * the authoritative AppHubEntry + App tab + workspace subtab + ecosystem app ID.
 */
export function resolveAppHubRoute(
  pathname: string,
  search = "",
  hash = ""
): ResolvedAppHubRoute | null {
  const normalized = normalizePath(pathname);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const cleanHash = (hash || "").replace(/^#/, "").trim().toLowerCase();

  // 1. Legacy query-param / hash deep-links on /workspace, /apps, /app-hub, /dashboard
  if (
    normalized === "/workspace" ||
    normalized === "/apps" ||
    normalized === "/app-hub" ||
    normalized === "/dashboard"
  ) {
    const requestedApp = (params.get("app") || "").trim().toLowerCase();
    const requestedTool = (params.get("tool") || "").trim().toLowerCase();
    const requestedTab = (params.get("tab") || "").trim().toLowerCase();

    if (requestedApp) {
      const entry = getAppHubEntryById(requestedApp);
      if (entry) return routeFromEntry(entry);
    }
    if (requestedTool) {
      const entry = getAppHubEntryById(requestedTool);
      if (entry) return routeFromEntry(entry);
    }
    if (requestedTab) {
      if (requestedTab === "first-sale" || requestedTab === "memberships") {
        return {
          entry: null,
          appTab: "apps",
          workspaceSubTab: requestedTab,
          ecosystemAppId: null,
          canonicalPath: `/app-hub?tab=${requestedTab}`
        };
      }
      const entry = getAppHubEntryById(requestedTab);
      if (entry) return routeFromEntry(entry);
    }
    if (cleanHash === "projects" || cleanHash === "memory" || cleanHash === "settings") {
      const entry = getAppHubEntryById(cleanHash);
      if (entry) return routeFromEntry(entry);
    }
    return {
      entry: null,
      appTab: "apps",
      workspaceSubTab: "hub",
      ecosystemAppId: null,
      canonicalPath: "/app-hub"
    };
  }

  // 2. Direct canonical /apps/:slug paths
  if (normalized.startsWith("/apps/")) {
    const slug = decodeURIComponent(normalized.slice("/apps/".length)).trim().toLowerCase();
    const entry = getAppHubEntryById(slug);
    if (entry) return routeFromEntry(entry);
  }

  // 3. Exact canonicalRoute match across all 35 registry entries
  const directMatch = APP_HUB_REGISTRY.find(
    (entry) => normalizePath(entry.canonicalRoute) === normalized
  );
  if (directMatch) {
    return routeFromEntry(directMatch);
  }

  // 4. Exact path-based legacyRoutes alias match across all 35 registry entries
  const legacyMatch = APP_HUB_REGISTRY.find((entry) =>
    (entry.legacyRoutes || []).some((legacy) => {
      if (legacy.includes("?") || legacy.includes("#")) return false;
      return normalizePath(legacy) === normalized;
    })
  );
  if (legacyMatch) {
    return routeFromEntry(legacyMatch);
  }

  return null;
}

function routeFromEntry(entry: AppHubEntry): ResolvedAppHubRoute {
  if (entry.action.type === "marketplace") {
    return {
      entry,
      appTab: "apps",
      isExternalShell: true,
      canonicalPath: entry.canonicalRoute
    };
  }
  if (entry.action.type === "route") {
    return {
      entry,
      appTab: entry.id === "start" ? "how-to-start" : "apps",
      isExternalShell: true,
      canonicalPath: entry.canonicalRoute
    };
  }
  if (entry.action.type === "tab") {
    return {
      entry,
      appTab: entry.action.tab,
      canonicalPath: entry.canonicalRoute
    };
  }
  if (entry.action.type === "subtab") {
    return {
      entry,
      appTab: "apps",
      workspaceSubTab: entry.action.subtab,
      ecosystemAppId: null,
      canonicalPath: entry.canonicalRoute
    };
  }
  return {
    entry,
    appTab: "apps",
    workspaceSubTab: "applications",
    ecosystemAppId: entry.action.appId,
    canonicalPath: entry.canonicalRoute
  };
}

/**
 * Returns every registered entry along with its canonical URL, shareable URL,
 * and unique metadata — useful for audits, sitemaps, and regression tests.
 */
export function getAllCanonicalAppHubRoutes(): Array<{
  entry: AppHubEntry;
  metadata: AppHubPageMetadata;
  shareUrl: string;
}> {
  return APP_HUB_REGISTRY.map((entry) => ({
    entry,
    metadata: getMetadataForAppHubEntry(entry),
    shareUrl: getShareableUrlForEntry(entry)
  }));
}
