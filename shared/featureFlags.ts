/**
 * Centralized Feature Flags for ThreadsWorks Unified Application Consolidation V1.
 *
 * Designed to be safely imported on both server (Node/Express) and client (Vite/React)
 * with reversible env/localStorage overrides and strict isolation for experimental AI agents.
 */

export interface ConsolidationFeatureFlags {
  /** Master flag for 7-application consolidation architecture & legacy compatibility mapping */
  unifiedConsolidationV1: boolean;
  /** Enables consolidated 9-studio workspace navigation inside ThreadsWorks */
  unifiedStudiosV1: boolean;
  /** Enables the 7-objective Application Hub redesign with recent activity & continue bar */
  unifiedAppHubV1: boolean;
  /** Strictly isolates experimental Project Z / multi-agent capabilities inside AutomationWorks */
  experimentalAutomationAgents: boolean;
  /** Enables unified cross-application workflow handoff orchestration */
  unifiedCrossAppHandoffsV1: boolean;
}

export const DEFAULT_CONSOLIDATION_FLAGS: Readonly<ConsolidationFeatureFlags> = Object.freeze({
  unifiedConsolidationV1: true,
  unifiedStudiosV1: true,
  unifiedAppHubV1: true,
  experimentalAutomationAgents: false,
  unifiedCrossAppHandoffsV1: true
});

export const FLAG_ENV_KEYS: Record<keyof ConsolidationFeatureFlags, string[]> = {
  unifiedConsolidationV1: ["UNIFIED_CONSOLIDATION_V1", "VITE_UNIFIED_CONSOLIDATION_V1"],
  unifiedStudiosV1: ["UNIFIED_STUDIOS_V1", "VITE_UNIFIED_STUDIOS_V1"],
  unifiedAppHubV1: ["UNIFIED_APP_HUB_V1", "VITE_UNIFIED_APP_HUB_V1"],
  experimentalAutomationAgents: [
    "EXPERIMENTAL_AUTOMATION_AGENTS",
    "VITE_EXPERIMENTAL_AUTOMATION_AGENTS"
  ],
  unifiedCrossAppHandoffsV1: [
    "UNIFIED_CROSS_APP_HANDOFFS_V1",
    "VITE_UNIFIED_CROSS_APP_HANDOFFS_V1"
  ]
};

export const CLIENT_FEATURE_FLAGS_STORAGE_KEY = "tw_consolidation_feature_flags_v1";

function parseBooleanFlag(raw: unknown): boolean | undefined {
  if (typeof raw === "boolean") return raw;
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }
  return undefined;
}

export function resolveConsolidationFlags(
  envSource?: Record<string, string | undefined>,
  overrides?: Partial<ConsolidationFeatureFlags>
): ConsolidationFeatureFlags {
  const env =
    envSource ??
    (typeof process !== "undefined" && process.env ? process.env : {});

  const resolved: ConsolidationFeatureFlags = { ...DEFAULT_CONSOLIDATION_FLAGS };

  (Object.keys(FLAG_ENV_KEYS) as Array<keyof ConsolidationFeatureFlags>).forEach((flagKey) => {
    for (const envKey of FLAG_ENV_KEYS[flagKey]) {
      const parsed = parseBooleanFlag(env[envKey]);
      if (parsed !== undefined) {
        resolved[flagKey] = parsed;
        break;
      }
    }
    if (overrides && typeof overrides[flagKey] === "boolean") {
      resolved[flagKey] = overrides[flagKey]!;
    }
  });

  // Safety invariant: disabling the master flag cleanly reverts dependent consolidation views.
  if (!resolved.unifiedConsolidationV1) {
    resolved.unifiedStudiosV1 = false;
    resolved.unifiedAppHubV1 = false;
  }

  return resolved;
}

export function isExperimentalAutomationEnabled(
  envSource?: Record<string, string | undefined>,
  overrides?: Partial<ConsolidationFeatureFlags>
): boolean {
  return resolveConsolidationFlags(envSource, overrides).experimentalAutomationAgents;
}
