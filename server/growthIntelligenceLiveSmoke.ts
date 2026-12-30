import { collectGrowthIntelligence } from "./growthIntelligenceService";

/** Standalone provider acceptance: no HTTP server, no Firebase auth bypass, no writes. */
export async function runGrowthIntelligenceProviderSmoke(env: NodeJS.ProcessEnv, transport?: typeof fetch, now?: () => number) {
  const result = await collectGrowthIntelligence({
    env, transport, now,
    readThreads: async () => { throw new Error("Not part of provider smoke"); },
    readRevenue: async () => { throw new Error("Not part of provider smoke"); },
  });
  const providers = Object.fromEntries((["search", "analytics", "youtube", "bing", "indexing"] as const).map(key => [
    key, { status: result[key].status },
  ]));
  const inspections = Array.isArray(result.indexing.data) ? result.indexing.data as Array<{status?: string; verdict?: string}> : [];
  const inspected = inspections.filter(item => item.status === "ok").length;
  const indexed = inspections.filter(item => item.status === "ok" && item.verdict === "PASS").length;
  return {
    scope: "live-read-only-provider-smoke",
    checkedAt: result.lastSync,
    providerReadPass: Object.values(providers).every(p => p.status === "ok") && inspected === 9,
    providers,
    articleInspections: { expected: 9, inspected, indexed, needsReview: inspected - indexed },
    // A successful read is not a finding that every URL is indexed.
    remainingAcceptance: ["Firebase administrator and revocation checks", "deployed dashboard and mobile layout", "compare results to provider consoles", "investigate non-PASS article indexing verdicts", "Threads and Stripe snapshots"],
  };
}
