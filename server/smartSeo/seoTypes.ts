/**
 * Server-side Smart SEO Types & Internal Interfaces
 */

export * from "../../shared/smartSeoTypes";
import type {
  CreatorSeoPreferences,
  DiscoverabilityDataSource,
  DiscoverabilityMode,
  KeywordIntelligenceResult,
  SearchIntentAnalysis,
  SearchIntentCategory,
  SeoIntensity,
  SmartSeoWorkflow,
  TopicSuggestion,
} from "../../shared/smartSeoTypes";

export interface SmartSeoContextInput {
  topic?: string;
  contentRequest?: string;
  niche?: string;
  audience?: string;
  brandIdentity?: string;
  productsOrServices?: string;
  objective?: string;
  desiredOutcome?: string;
  writingStyle?: string;
  contentFormat?: "post" | "thread" | "article" | "campaign" | "hook" | "bio" | "reply" | "dm" | string;
  platform?: "threads" | "web" | "multi" | string;
  campaignContext?: string;
  historicalTopics?: string[];
  historicalWinningPhrases?: string[];
  creatorSeoPreferences?: CreatorSeoPreferences;
  mode?: DiscoverabilityMode | string;
  workflow?: SmartSeoWorkflow;
  businessRelevance?: "omit" | "light_lens" | "full" | string;
  characterLimit?: number;
  userId?: string;
}

export interface SmartSeoAnalysisPlan {
  enabled: boolean;
  mode: DiscoverabilityMode;
  workflow: SmartSeoWorkflow;
  intent: SearchIntentAnalysis;
  keywords: KeywordIntelligenceResult;
  primaryTopic: string;
  selectedPrimaryPhrase: string;
  selectedRelatedPhrases: string[];
  suggestedTopic: TopicSuggestion | null;
  dataSource: DiscoverabilityDataSource;
  promptDirective: string;
}

export interface BatchSlotDiscoverabilityPlan {
  slotIndex: number;
  angleFocus: string;
  searchIntent: SearchIntentCategory;
  intensity: SeoIntensity;
  primaryPhrase: string;
  secondaryPhrases: string[];
  suggestedTopic: string | null;
  avoidPhrasesFromPriorSlots: string[];
}

export interface GrowthSignalEnrichment {
  dataSource: DiscoverabilityDataSource;
  accountAuthorized: boolean;
  verifiedSearchQueries: string[];
  historicalTopTopics: string[];
  historicalWinningPhrases: string[];
  notes: string[];
}
