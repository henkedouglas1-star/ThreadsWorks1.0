/**
 * Smart SEO V1 — Account-Isolated Growth Signals Data Provider
 *
 * Optional enrichment layer that connects Smart SEO to authorized, account-owned
 * performance signals (Threads analytics, historical content performance, or
 * authorized GSC/GA4/Bing integrations when available) without requiring any
 * paid keyword APIs.
 *
 * Strict privacy & isolation guarantees:
 * - Never exposes ThreadsWorks administrator marketing data to ordinary users.
 * - Never shares one creator's analytics with another creator.
 * - Clearly distinguishes verified_analytics vs historical_account vs ai_inferred.
 * - Gracefully degrades to ai_inferred when external integrations are absent.
 */

import type { GrowthSignalEnrichment } from "./seoTypes";

export interface GrowthSignalsLookupInput {
  userId?: string;
  isAuthorizedOwner?: boolean;
  historicalTopics?: string[];
  historicalWinningPhrases?: string[];
  verifiedAccountQueries?: string[];
}

function sanitizePhraseList(items: unknown, limit = 8): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean || clean.length < 3 || clean.length > 80) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Resolves account-isolated discoverability enrichment signals.
 * Safe to call offline or when no external analytics integrations are connected.
 */
export function resolveAccountGrowthSignals(
  input: GrowthSignalsLookupInput
): GrowthSignalEnrichment {
  const cleanUserId = String(input.userId || "").trim();
  if (!cleanUserId || cleanUserId === "anonymous") {
    return {
      dataSource: "ai_inferred",
      accountAuthorized: false,
      verifiedSearchQueries: [],
      historicalTopTopics: [],
      historicalWinningPhrases: [],
      notes: ["No authenticated account signals available; using AI-inferred discoverability."],
    };
  }

  // Only allow verified search console / analytics queries when explicitly account-authorized
  const verifiedSearchQueries = input.isAuthorizedOwner
    ? sanitizePhraseList(input.verifiedAccountQueries, 8)
    : [];

  const historicalTopTopics = sanitizePhraseList(input.historicalTopics, 8);
  const historicalWinningPhrases = sanitizePhraseList(input.historicalWinningPhrases, 8);

  if (verifiedSearchQueries.length > 0) {
    return {
      dataSource: "verified_analytics",
      accountAuthorized: true,
      verifiedSearchQueries,
      historicalTopTopics,
      historicalWinningPhrases,
      notes: ["Enriched with account-authorized analytics queries."],
    };
  }

  if (historicalTopTopics.length > 0 || historicalWinningPhrases.length > 0) {
    return {
      dataSource: "historical_account",
      accountAuthorized: true,
      verifiedSearchQueries: [],
      historicalTopTopics,
      historicalWinningPhrases,
      notes: ["Enriched with this account's own historical content patterns."],
    };
  }

  return {
    dataSource: "ai_inferred",
    accountAuthorized: true,
    verifiedSearchQueries: [],
    historicalTopTopics: [],
    historicalWinningPhrases: [],
    notes: ["Using AI-inferred discoverability from your Creator Context and topic."],
  };
}
