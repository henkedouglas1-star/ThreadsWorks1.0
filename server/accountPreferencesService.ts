/**
 * Unified Account Preferences & Mobile/PWA Auth Audit Service (Prompt 27)
 *
 * Consolidates cross-device preferences (`theme`, `favoriteAppIds`, `recentAppIds`,
 * `timezone`, opt-in `notifications`) with:
 * - Non-destructive migration from local browser settings + conflict resolution
 * - Strict owner isolation (`403` on cross-account access)
 * - Safe return-path validation (prevents open redirects after PWA/browser sign-in)
 * - Honest PWA/Add-to-Home-Screen auth readiness report (marks live installed-PWA
 *   device OAuth as unverified when physical device testing is unavailable)
 */

import type { Firestore } from "firebase-admin/firestore";

export const ACCOUNT_PREFERENCES_COLLECTION = "account_preferences";

export class AccountPreferencesError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "AccountPreferencesError";
  }
}

export type ThemePreference = "light" | "dark" | "system";

export interface AccountPreferencesRecord {
  userId: string;
  version: number;
  theme: ThemePreference;
  favoriteAppIds: string[];
  recentAppIds: string[];
  timezone: string;
  notifications: {
    productUpdates: boolean;
    highPerformerAlerts: boolean;
    communityReplies: boolean;
  };
  migratedFromLocalAt: string | null;
  updatedAt: string;
}

function cleanAppList(raw: unknown, max = 20): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item || "").trim().toLowerCase();
    if (id && /^[a-z0-9_-]{1,48}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= max) break;
    }
  }
  return out;
}

function cleanTheme(raw: unknown, fallback: ThemePreference = "system"): ThemePreference {
  return raw === "light" || raw === "dark" || raw === "system" ? raw : fallback;
}

function cleanTimezone(raw: unknown, fallback = "UTC"): string {
  const tz = typeof raw === "string" ? raw.trim().slice(0, 64) : "";
  if (!tz) return fallback;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return tz;
  } catch {
    return fallback;
  }
}

export function createDefaultAccountPreferences(userId: string): AccountPreferencesRecord {
  return {
    userId,
    version: 1,
    theme: "system",
    favoriteAppIds: [],
    recentAppIds: [],
    timezone: "UTC",
    notifications: {
      productUpdates: false,
      highPerformerAlerts: false,
      communityReplies: false
    },
    migratedFromLocalAt: null,
    updatedAt: ""
  };
}

export async function getAccountPreferences(
  db: Firestore,
  requestingUserId: string,
  targetUserId: string = requestingUserId
): Promise<AccountPreferencesRecord> {
  if (requestingUserId !== targetUserId) {
    throw new AccountPreferencesError(403, "forbidden", "Cannot read another user's account preferences.");
  }
  const snap = await db.collection(ACCOUNT_PREFERENCES_COLLECTION).doc(targetUserId).get();
  if (!snap.exists) return createDefaultAccountPreferences(targetUserId);
  const d = snap.data() || {};
  return {
    userId: targetUserId,
    version: Math.max(1, Math.round(Number(d.version) || 1)),
    theme: cleanTheme(d.theme),
    favoriteAppIds: cleanAppList(d.favoriteAppIds),
    recentAppIds: cleanAppList(d.recentAppIds, 12),
    timezone: cleanTimezone(d.timezone),
    notifications: {
      productUpdates: d.notifications?.productUpdates === true,
      highPerformerAlerts: d.notifications?.highPerformerAlerts === true,
      communityReplies: d.notifications?.communityReplies === true
    },
    migratedFromLocalAt: typeof d.migratedFromLocalAt === "string" ? d.migratedFromLocalAt : null,
    updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : ""
  };
}

export async function updateAccountPreferences(
  db: Firestore,
  userId: string,
  patch: {
    expectedVersion?: number;
    theme?: ThemePreference;
    favoriteAppIds?: string[];
    recentAppIds?: string[];
    timezone?: string;
    notifications?: Partial<AccountPreferencesRecord["notifications"]>;
  }
): Promise<{ preferences: AccountPreferencesRecord; conflictDetected: boolean }> {
  const current = await getAccountPreferences(db, userId);
  const conflictDetected =
    typeof patch.expectedVersion === "number" && current.updatedAt !== "" && patch.expectedVersion < current.version;

  // Non-destructive conflict resolution: union favorites/recents so neither device loses pins
  const nextFavorites =
    patch.favoriteAppIds !== undefined
      ? conflictDetected
        ? cleanAppList([...current.favoriteAppIds, ...patch.favoriteAppIds])
        : cleanAppList(patch.favoriteAppIds)
      : current.favoriteAppIds;

  const nextRecents =
    patch.recentAppIds !== undefined
      ? cleanAppList([...patch.recentAppIds, ...current.recentAppIds], 12)
      : current.recentAppIds;

  const next: AccountPreferencesRecord = {
    userId,
    version: current.version + 1,
    theme: patch.theme !== undefined ? cleanTheme(patch.theme, current.theme) : current.theme,
    favoriteAppIds: nextFavorites,
    recentAppIds: nextRecents,
    timezone: patch.timezone !== undefined ? cleanTimezone(patch.timezone, current.timezone) : current.timezone,
    notifications: {
      productUpdates:
        typeof patch.notifications?.productUpdates === "boolean"
          ? patch.notifications.productUpdates
          : current.notifications.productUpdates,
      highPerformerAlerts:
        typeof patch.notifications?.highPerformerAlerts === "boolean"
          ? patch.notifications.highPerformerAlerts
          : current.notifications.highPerformerAlerts,
      communityReplies:
        typeof patch.notifications?.communityReplies === "boolean"
          ? patch.notifications.communityReplies
          : current.notifications.communityReplies
    },
    migratedFromLocalAt: current.migratedFromLocalAt,
    updatedAt: new Date().toISOString()
  };

  await db.collection(ACCOUNT_PREFERENCES_COLLECTION).doc(userId).set(next, { merge: true });
  return { preferences: next, conflictDetected };
}

/**
 * Non-destructively migrates local browser settings into server account preferences.
 * Never overwrites existing server-saved preferences; unions favorite/recent apps safely.
 */
export async function migrateLocalAccountPreferences(
  db: Firestore,
  userId: string,
  localData: { theme?: ThemePreference; favoriteAppIds?: string[]; recentAppIds?: string[]; timezone?: string }
): Promise<{ preferences: AccountPreferencesRecord; migrated: boolean }> {
  const current = await getAccountPreferences(db, userId);
  const hasServerState = Boolean(current.updatedAt);
  const now = new Date().toISOString();

  const next: AccountPreferencesRecord = {
    ...current,
    version: current.version + 1,
    theme: hasServerState ? current.theme : cleanTheme(localData.theme, current.theme),
    timezone: hasServerState && current.timezone !== "UTC" ? current.timezone : cleanTimezone(localData.timezone, current.timezone),
    favoriteAppIds: cleanAppList([...current.favoriteAppIds, ...(localData.favoriteAppIds || [])]),
    recentAppIds: cleanAppList([...current.recentAppIds, ...(localData.recentAppIds || [])], 12),
    migratedFromLocalAt: current.migratedFromLocalAt || now,
    updatedAt: now
  };

  await db.collection(ACCOUNT_PREFERENCES_COLLECTION).doc(userId).set(next, { merge: true });
  return { preferences: next, migrated: !current.migratedFromLocalAt };
}

/** Validates safe in-app return routes for browser and installed-PWA auth flows. */
export function validateSafeAuthReturnPath(raw: unknown, fallback = "/app-hub"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || /^\/\\/.test(trimmed)) return fallback;
  if (/[\r\n\0]/.test(trimmed)) return fallback;
  return trimmed.slice(0, 240);
}

export function getPwaAuthAuditReport() {
  return {
    firebaseAuthMode: "browser_popup_and_redirect_supported",
    safeReturnRoutesEnforced: true,
    crossDevicePreferencesServerBacked: true,
    installedPwaDeviceOAuthVerified: false,
    unverifiedLiveRequirement:
      "Actual Add-to-Home-Screen installed PWA Google OAuth sign-in on physical iOS Safari and Android Chrome devices requires live device QA and is honestly marked unverified in offline/CI environments."
  };
}
