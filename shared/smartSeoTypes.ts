/**
 * ThreadsWorks Smart SEO & Content Discoverability Engine V1 — Shared Types
 *
 * Single source of truth for discoverability modes, intent categories,
 * creator SEO preferences, quality checks, and structured metadata shared
 * between backend generation pipelines and frontend UI components.
 */

export type DiscoverabilityMode = "smart" | "search_optimized" | "natural";

export type SeoIntensity = "high" | "medium" | "low" | "disabled";

export type SearchIntentCategory =
  | "informational"
  | "educational"
  | "commercial"
  | "transactional"
  | "navigational"
  | "problem_solving"
  | "comparison"
  | "product_discovery"
  | "community_discovery"
  | "conversational"
  | "inspirational"
  | "personal_storytelling";

export type AwarenessStage =
  | "unaware"
  | "problem_aware"
  | "solution_aware"
  | "product_aware"
  | "most_aware";

export type DiscoverabilityDataSource =
  | "ai_inferred"
  | "historical_account"
  | "verified_analytics";

export type SmartSeoWorkflow =
  | "content_generator"
  | "batch_generator"
  | "campaign_generator"
  | "idea_generator"
  | "hook_generator"
  | "bio_generator"
  | "article_generator"
  | "content_planner"
  | "growth_operator"
  | "post_responder"
  | "comment_responder"
  | "dm_responder"
  | "productworks"
  | "improve_discovery";

export interface CreatorSeoPreferences {
  primaryIndustry?: string;
  targetAudience?: string;
  mainTopics?: string[];
  audienceProblems?: string[];
  productsAndServices?: string[];
  geographicMarket?: string;
  preferredTerminology?: string[];
  keywordsToPrioritize?: string[];
  keywordsToAvoid?: string[];
  topicsToAvoid?: string[];
  contentObjectives?: string[];
  discoverabilityMode?: DiscoverabilityMode;
}

export interface SearchIntentAnalysis {
  searchIntent: SearchIntentCategory;
  awarenessStage: AwarenessStage;
  intensity: SeoIntensity;
  audienceWantsToKnow: string;
  audienceProblem: string;
  naturalLanguageCue: string;
  desiredSolution: string;
  searchableQuestions: string[];
  desiredOutcome: string;
  sensitiveOrPrivateDetected: boolean;
}

export interface KeywordIntelligenceResult {
  primaryKeywords: string[];
  secondaryKeywords: string[];
  longTailKeywords: string[];
  semanticPhrases: string[];
  relatedConcepts: string[];
  customerProblemPhrases: string[];
  solutionPhrases: string[];
  industryTerms: string[];
  naturalSearchQuestions: string[];
  commercialIntentPhrases: string[];
  relevantEntities: string[];
  audienceVocabulary: string[];
  geographicTerms: string[];
  dataSource: DiscoverabilityDataSource;
}

export interface TopicSuggestion {
  topic: string;
  reason: string;
  nativeApiSupported: false;
  source: DiscoverabilityDataSource;
}

export interface DiscoverabilityQualityChecks {
  naturalLanguage: boolean;
  characterLimit: boolean;
  keywordStuffingDetected: boolean;
  topicRelevant: boolean;
  roboticSeoDetected?: boolean;
  unsupportedStatsDetected?: boolean;
  repetitivePhrasingDetected?: boolean;
  metadataLeakDetected?: boolean;
  warnings?: string[];
}

export interface DiscoverabilityMetadata {
  mode: DiscoverabilityMode;
  intensity: SeoIntensity;
  primaryTopic: string;
  searchIntent: SearchIntentCategory;
  primaryPhrase: string;
  relatedPhrases: string[];
  suggestedTopic: string | null;
  dataSource: DiscoverabilityDataSource;
  qualityChecks: DiscoverabilityQualityChecks;
  heuristicNotes?: string[];
  outdated?: boolean;
  topicDecision?: "pending" | "accepted" | "dismissed";
}

export const DISCOVERABILITY_MODES: readonly {
  id: DiscoverabilityMode;
  label: string;
  badge?: string;
  description: string;
}[] = [
  {
    id: "smart",
    label: "Smart SEO",
    badge: "Recommended",
    description:
      "Automatically balances search relevance, discoverability, engagement, readability, and your authentic voice.",
  },
  {
    id: "search_optimized",
    label: "Search Optimized",
    description:
      "Prioritizes evergreen clarity, searchable questions, and relevant phrases while staying conversational.",
  },
  {
    id: "natural",
    label: "Natural",
    description:
      "Prioritizes authentic expression, storytelling, and human conversation with deliberate keyword targeting off.",
  },
] as const;

export const DISCOVERABILITY_MODE_STORAGE_KEY = "threadsworks_discoverability_mode";

export function normalizeDiscoverabilityMode(raw: unknown): DiscoverabilityMode {
  const val = String(raw || "")
    .trim()
    .toLowerCase();
  if (val === "search_optimized" || val === "search-optimized" || val === "search") {
    return "search_optimized";
  }
  if (val === "natural" || val === "off" || val === "none") {
    return "natural";
  }
  return "smart";
}

export function formatSearchIntentLabel(intent: SearchIntentCategory | string): string {
  const map: Record<string, string> = {
    informational: "Informational",
    educational: "Educational",
    commercial: "Commercial",
    transactional: "Transactional",
    navigational: "Navigational",
    problem_solving: "Problem-solving",
    comparison: "Comparison",
    product_discovery: "Product discovery",
    community_discovery: "Community discovery",
    conversational: "Conversational",
    inspirational: "Inspirational",
    personal_storytelling: "Personal storytelling",
  };
  return map[String(intent || "").toLowerCase()] || "Informational";
}

export function formatDiscoverabilityModeLabel(mode: DiscoverabilityMode | string): string {
  const normalized = normalizeDiscoverabilityMode(mode);
  if (normalized === "search_optimized") return "Search Optimized";
  if (normalized === "natural") return "Natural";
  return "Smart SEO";
}

export function formatDataSourceLabel(source: DiscoverabilityDataSource | string): string {
  if (source === "verified_analytics") return "Verified analytics";
  if (source === "historical_account") return "Account history";
  return "AI-inferred";
}

/**
 * Safe runtime feature flag for instant rollback if needed.
 * Enabled by default unless SMART_SEO_ENABLED="false" (server) or VITE_SMART_SEO_ENABLED="false" (client).
 */
export function isSmartSeoEnabled(): boolean {
  if (typeof process !== "undefined" && process.env) {
    if (String(process.env.SMART_SEO_ENABLED || "").trim().toLowerCase() === "false") {
      return false;
    }
  }
  try {
    const metaEnv = (import.meta as any)?.env;
    if (metaEnv && String(metaEnv.VITE_SMART_SEO_ENABLED || "").trim().toLowerCase() === "false") {
      return false;
    }
  } catch {
    // Non-Vite Node runtime
  }
  return true;
}
