import { APP_HUB_REGISTRY, getAppHubEntryById, type AppHubSectionId } from "../data/appHubRegistry";

export interface AppHubUserPreferences {
  favoriteIds: string[];
  recentIds: string[];
  collapsedSections: Partial<Record<AppHubSectionId, boolean>>;
}

const MAX_RECENT_ITEMS = 8;
const MAX_FAVORITE_ITEMS = 12;

export function getAppHubPrefsStorageKey(uid?: string | null): string {
  return `threadsworks:apphub:prefs:${uid || "anonymous"}`;
}

export function createDefaultAppHubPreferences(): AppHubUserPreferences {
  return {
    favoriteIds: [],
    recentIds: [],
    collapsedSections: {}
  };
}

function sanitizeValidIds(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set(APP_HUB_REGISTRY.map((e) => e.id));
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && validSet.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function loadAppHubPreferences(
  uid?: string | null,
  storage?: Pick<Storage, "getItem">
): AppHubUserPreferences {
  const store = storage || (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return createDefaultAppHubPreferences();
  try {
    const raw = store.getItem(getAppHubPrefsStorageKey(uid));
    if (!raw) return createDefaultAppHubPreferences();
    const parsed = JSON.parse(raw) as Partial<AppHubUserPreferences>;
    const collapsedSections: Partial<Record<AppHubSectionId, boolean>> = {};
    if (parsed.collapsedSections && typeof parsed.collapsedSections === "object") {
      for (const [k, v] of Object.entries(parsed.collapsedSections)) {
        if (typeof v === "boolean") {
          collapsedSections[k as AppHubSectionId] = v;
        }
      }
    }
    return {
      favoriteIds: sanitizeValidIds(parsed.favoriteIds, MAX_FAVORITE_ITEMS),
      recentIds: sanitizeValidIds(parsed.recentIds, MAX_RECENT_ITEMS),
      collapsedSections
    };
  } catch {
    return createDefaultAppHubPreferences();
  }
}

export function saveAppHubPreferences(
  uid: string | null | undefined,
  prefs: AppHubUserPreferences,
  storage?: Pick<Storage, "setItem">
): void {
  const store = storage || (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(getAppHubPrefsStorageKey(uid), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures cleanly.
  }
}

export function toggleFavoriteApp(
  prefs: AppHubUserPreferences,
  appId: string
): AppHubUserPreferences {
  if (!getAppHubEntryById(appId)) return prefs;
  const exists = prefs.favoriteIds.includes(appId);
  const favoriteIds = exists
    ? prefs.favoriteIds.filter((id) => id !== appId)
    : [appId, ...prefs.favoriteIds].slice(0, MAX_FAVORITE_ITEMS);
  return { ...prefs, favoriteIds };
}

export function recordRecentAppOpen(
  prefs: AppHubUserPreferences,
  appId: string
): AppHubUserPreferences {
  if (!getAppHubEntryById(appId)) return prefs;
  const recentIds = [appId, ...prefs.recentIds.filter((id) => id !== appId)].slice(
    0,
    MAX_RECENT_ITEMS
  );
  return { ...prefs, recentIds };
}

export function toggleSectionCollapsed(
  prefs: AppHubUserPreferences,
  sectionId: AppHubSectionId
): AppHubUserPreferences {
  const current = Boolean(prefs.collapsedSections[sectionId]);
  return {
    ...prefs,
    collapsedSections: {
      ...prefs.collapsedSections,
      [sectionId]: !current
    }
  };
}
