/**
 * Per-UID Recent Activity & "Continue Where You Left Off" Tracker.
 *
 * Persists lightweight navigation/studio state per authenticated user so
 * creators can resume any of the 7 unified applications or 9 ThreadsWorks
 * studios immediately without losing context.
 */

import { safeGetLocalStorage, safeSetLocalStorage } from "./safeStorage";
import type { ThreadsWorksStudioId, UnifiedAppId } from "../../shared/unifiedAppsRegistry";

export interface UnifiedActivityEntry {
  id: string;
  appId: UnifiedAppId;
  stageId?: string;
  studioId?: ThreadsWorksStudioId;
  label: string;
  subtitle?: string;
  route: string;
  updatedAt: string;
}

const STORAGE_PREFIX = "tw_unified_activity_v1_";
const MAX_ITEMS = 8;
const memoryFallbackStore = new Map<string, string>();

function getStorageKey(uid?: string | null): string {
  const cleanUid = (uid || "guest").trim() || "guest";
  return `${STORAGE_PREFIX}${cleanUid}`;
}

export function loadUnifiedRecentActivity(uid?: string | null): UnifiedActivityEntry[] {
  try {
    const key = getStorageKey(uid);
    const raw = safeGetLocalStorage(key) ?? memoryFallbackStore.get(key) ?? null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is UnifiedActivityEntry =>
          Boolean(item) &&
          typeof item.id === "string" &&
          typeof item.appId === "string" &&
          typeof item.label === "string" &&
          typeof item.route === "string"
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function recordUnifiedActivity(
  uid: string | null | undefined,
  entry: Omit<UnifiedActivityEntry, "id" | "updatedAt">
): UnifiedActivityEntry[] {
  const key = `${entry.appId}:${entry.stageId || ""}:${entry.studioId || ""}`;
  const now = new Date().toISOString();
  const nextEntry: UnifiedActivityEntry = {
    ...entry,
    id: key,
    updatedAt: now
  };
  const existing = loadUnifiedRecentActivity(uid).filter((item) => item.id !== key);
  const updated = [nextEntry, ...existing].slice(0, MAX_ITEMS);
  const serialized = JSON.stringify(updated);
  const storageKey = getStorageKey(uid);
  if (!safeSetLocalStorage(storageKey, serialized)) {
    memoryFallbackStore.set(storageKey, serialized);
  }
  return updated;
}

export function getLastUnifiedActivity(uid?: string | null): UnifiedActivityEntry | null {
  const items = loadUnifiedRecentActivity(uid);
  return items[0] ?? null;
}
