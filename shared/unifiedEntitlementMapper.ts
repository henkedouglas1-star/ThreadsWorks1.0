/**
 * Legacy-to-Consolidated Entitlement Compatibility Mapper (Phase 2).
 *
 * Guarantees that every existing customer subscription, Stripe plan,
 * single-app entitlement, ThreadsWorks Pro plan, ContentPaysBundle plan,
 * and Founder override seamlessly grants access to the appropriate
 * consolidated primary application without changing Stripe products or prices.
 */

import {
  UNIFIED_APPLICATIONS,
  resolveLegacyIdToUnifiedApp,
  type UnifiedAppId
} from "./unifiedAppsRegistry";

export interface ConsolidatedEntitlementSummary {
  /** Legacy accessible app IDs preserved verbatim */
  legacyAccessibleAppIds: string[];
  /** Consolidated primary application IDs unlocked via legacy, Pro, Bundle, or Owner entitlements */
  unifiedAccessibleAppIds: UnifiedAppId[];
  /** Map of unified app -> which legacy entitlements unlocked it */
  unlockedByMap: Record<UnifiedAppId, string[]>;
}

/**
 * Expands a list of server-verified legacy accessible app IDs (and plan flags)
 * into their corresponding consolidated UnifiedAppId entitlements.
 *
 * Pure and deterministic — usable on both server (`entitlementService.ts`) and
 * client (`upgradeRegistry.ts`).
 */
export function mapLegacyEntitlementsToUnifiedApps(input: {
  accessibleAppIds?: readonly string[] | null;
  activePlanIds?: readonly string[] | null;
  isBundleSubscriber?: boolean;
  isProSubscriber?: boolean;
  isOwner?: boolean;
}): ConsolidatedEntitlementSummary {
  const legacySet = new Set<string>(
    (input.accessibleAppIds ?? [])
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      .map((id) => id.trim().toLowerCase())
  );

  const planSet = new Set<string>(
    (input.activePlanIds ?? [])
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      .map((id) => id.trim().toLowerCase())
  );

  const unlockedByMap: Record<UnifiedAppId, string[]> = {
    productworks: [],
    threadsworks: [],
    salesworks: [],
    communityworks: [],
    growthworks: [],
    automationworks: [],
    financeworks: []
  };

  const grant = (appId: UnifiedAppId, reason: string) => {
    if (!unlockedByMap[appId].includes(reason)) {
      unlockedByMap[appId].push(reason);
    }
  };

  // Bundle or Founder/Owner unlocks all 7 consolidated applications
  if (input.isBundleSubscriber || input.isOwner || planSet.has("contentpaysbundle")) {
    const reason = input.isOwner ? "owner" : "contentpaysbundle";
    for (const app of UNIFIED_APPLICATIONS) {
      grant(app.id, reason);
    }
  }

  // ThreadsWorks Pro unlocks ThreadsWorks unified creation suite
  if (input.isProSubscriber || planSet.has("threadsworks-pro")) {
    grant("threadsworks", "threadsworks-pro");
  }

  // Map individual app plans (`app-productworks`, `app-offerworks`, etc.)
  for (const planId of planSet) {
    if (planId.startsWith("app-")) {
      const legacyAppId = planId.slice("app-".length);
      legacySet.add(legacyAppId);
    }
  }

  // Map every legacy accessible app ID to its consolidated primary application
  for (const legacyAppId of legacySet) {
    const resolved = resolveLegacyIdToUnifiedApp(legacyAppId);
    if (resolved) {
      grant(resolved.unifiedApp.id, legacyAppId);
    }
  }

  const unifiedAccessibleAppIds = UNIFIED_APPLICATIONS.map((a) => a.id).filter(
    (appId) => unlockedByMap[appId].length > 0
  );

  return {
    legacyAccessibleAppIds: Array.from(legacySet).sort(),
    unifiedAccessibleAppIds,
    unlockedByMap
  };
}

/**
 * Checks whether a user has access to a target app (either a UnifiedAppId or
 * any legacy ecosystem/tool ID) via direct or consolidated entitlement mapping.
 */
export function hasConsolidatedAppAccess(
  targetAppOrLegacyId: string,
  input: {
    accessibleAppIds?: readonly string[] | null;
    activePlanIds?: readonly string[] | null;
    isBundleSubscriber?: boolean;
    isProSubscriber?: boolean;
    isOwner?: boolean;
  }
): boolean {
  const clean = (targetAppOrLegacyId || "").trim().toLowerCase();
  if (!clean) return false;
  if (input.isOwner || input.isBundleSubscriber) return true;

  const summary = mapLegacyEntitlementsToUnifiedApps(input);
  if (summary.legacyAccessibleAppIds.includes(clean)) return true;

  const resolved = resolveLegacyIdToUnifiedApp(clean);
  if (!resolved) return false;

  return summary.unifiedAccessibleAppIds.includes(resolved.unifiedApp.id);
}
