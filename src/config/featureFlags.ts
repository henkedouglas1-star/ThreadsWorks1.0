/**
 * Client-side Feature Flags reader for Unified Application Consolidation V1.
 *
 * Reads Vite env vars (`VITE_*`) and optional reversible localStorage overrides
 * so consolidation UI can be toggled cleanly without code redeployment.
 */

import {
  CLIENT_FEATURE_FLAGS_STORAGE_KEY,
  resolveConsolidationFlags,
  type ConsolidationFeatureFlags
} from "../../shared/featureFlags";
import {
  safeGetLocalStorage,
  safeRemoveLocalStorage,
  safeSetLocalStorage
} from "../lib/safeStorage";

function readViteEnv(): Record<string, string | undefined> {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    if (metaEnv && typeof metaEnv === "object") {
      return metaEnv;
    }
  } catch {
    // Non-Vite Node/SSR environment
  }
  return typeof process !== "undefined" && process.env ? process.env : {};
}

function readClientOverrides(): Partial<ConsolidationFeatureFlags> {
  try {
    const raw = safeGetLocalStorage(CLIENT_FEATURE_FLAGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<ConsolidationFeatureFlags>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getClientConsolidationFlags(): ConsolidationFeatureFlags {
  return resolveConsolidationFlags(readViteEnv(), readClientOverrides());
}

export function setClientConsolidationFlagOverride(
  flag: keyof ConsolidationFeatureFlags,
  enabled: boolean
): ConsolidationFeatureFlags {
  const current = readClientOverrides();
  const next: Partial<ConsolidationFeatureFlags> = { ...current, [flag]: enabled };
  safeSetLocalStorage(CLIENT_FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(next));
  return resolveConsolidationFlags(readViteEnv(), next);
}

export function resetClientConsolidationFlagOverrides(): ConsolidationFeatureFlags {
  safeRemoveLocalStorage(CLIENT_FEATURE_FLAGS_STORAGE_KEY);
  return resolveConsolidationFlags(readViteEnv());
}
