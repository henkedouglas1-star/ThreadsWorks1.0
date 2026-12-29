/**
 * ThreadsWorks Smart SEO & Content Discoverability Engine V1 — Central Service
 *
 * Single reusable orchestrator combining:
 * - searchIntentEngine (12 intents + adaptive high/medium/low/disabled intensity)
 * - keywordIntelligence (multi-industry, zero hardcoded marketing bias)
 * - topicIntelligence (contextual topic suggestions + batch cluster planner)
 * - discoverabilityValidator (deterministic quality & anti-stuffing checks)
 * - seoPromptBuilder (token-efficient directives with 0 extra AI calls)
 * - growthSignalsProvider (account-isolated optional analytics enrichment)
 *
 * Graceful fallback guarantee: if Smart SEO enrichment ever encounters an
 * unexpected error, core content generation proceeds unaffected.
 */

import {
  type BatchSlotDiscoverabilityPlan,
  type CreatorSeoPreferences,
  type DiscoverabilityMetadata,
  type SmartSeoAnalysisPlan,
  type SmartSeoContextInput,
  isSmartSeoEnabled,
  normalizeDiscoverabilityMode,
} from "./seoTypes";
import { analyzeSearchIntent } from "./searchIntentEngine";
import { generateKeywordIntelligence } from "./keywordIntelligence";
import { buildBatchClusterPlan, suggestContextualTopic } from "./topicIntelligence";
import {
  buildDiscoverabilityMetadata,
  stripMetadataLeakage,
  validatePostDiscoverability,
} from "./discoverabilityValidator";
import { buildSmartSeoPromptDirective } from "./seoPromptBuilder";
import { resolveAccountGrowthSignals } from "./growthSignalsProvider";

export * from "./seoTypes";
export {
  analyzeSearchIntent,
  generateKeywordIntelligence,
  suggestContextualTopic,
  buildBatchClusterPlan,
  validatePostDiscoverability,
  buildDiscoverabilityMetadata,
  stripMetadataLeakage,
  buildSmartSeoPromptDirective,
  resolveAccountGrowthSignals,
};

/**
 * Automatically derives CreatorSeoPreferences from existing Creator Context /
 * UserProfile / GenerationIntelligenceSnapshot so creators never have to
 * re-enter information they already provided.
 */
export function deriveCreatorSeoPreferences(source: {
  creatorContext?: any;
  profile?: any;
  explicitPreferences?: Partial<CreatorSeoPreferences>;
}): CreatorSeoPreferences {
  const ctx = source.creatorContext || {};
  const prof = source.profile || {};
  const explicit = source.explicitPreferences || {};

  const splitCsv = (val: unknown): string[] => {
    if (Array.isArray(val)) {
      return val.map((v) => String(v || "").trim()).filter(Boolean);
    }
    return String(val || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  };

  const mainTopics = [
    ...splitCsv(explicit.mainTopics),
    ...splitCsv(ctx.whatYouTalkAbout),
    ...splitCsv(prof.niche),
    ...(Array.isArray(prof.contentPillars)
      ? prof.contentPillars.map((p: any) => String(p?.title || "").trim()).filter(Boolean)
      : []),
  ].slice(0, 10);

  const productsAndServices = [
    ...splitCsv(explicit.productsAndServices),
    ...splitCsv(ctx.offer || prof.offer || prof.businessConcept),
  ].slice(0, 6);

  const keywordsToAvoid = [
    ...splitCsv(explicit.keywordsToAvoid),
    ...splitCsv(ctx.wordsToAvoid || prof.wordsToAvoid),
  ].slice(0, 12);

  return {
    primaryIndustry:
      explicit.primaryIndustry ||
      String(ctx.niche || prof.niche || prof.industry || "").trim() ||
      undefined,
    targetAudience:
      explicit.targetAudience ||
      String(ctx.audience || ctx.whoYouHelp || prof.audience || "").trim() ||
      undefined,
    mainTopics: mainTopics.length > 0 ? Array.from(new Set(mainTopics)) : undefined,
    audienceProblems:
      explicit.audienceProblems?.length ? explicit.audienceProblems : undefined,
    productsAndServices:
      productsAndServices.length > 0 ? Array.from(new Set(productsAndServices)) : undefined,
    geographicMarket: explicit.geographicMarket?.trim() || undefined,
    preferredTerminology:
      explicit.preferredTerminology?.length
        ? explicit.preferredTerminology
        : splitCsv(ctx.wordsYouUse).slice(0, 8),
    keywordsToPrioritize: explicit.keywordsToPrioritize?.length
      ? explicit.keywordsToPrioritize
      : undefined,
    keywordsToAvoid:
      keywordsToAvoid.length > 0 ? Array.from(new Set(keywordsToAvoid)) : undefined,
    topicsToAvoid: explicit.topicsToAvoid?.length ? explicit.topicsToAvoid : undefined,
    contentObjectives: explicit.contentObjectives?.length ? explicit.contentObjectives : undefined,
    discoverabilityMode: normalizeDiscoverabilityMode(
      explicit.discoverabilityMode || prof.discoverabilityMode || ctx.discoverabilityMode
    ),
  };
}

/**
 * Primary entry point: builds a complete SmartSeoAnalysisPlan synchronously
 * with zero additional AI calls and graceful fallback protection.
 */
export function analyzeDiscoverability(
  input: SmartSeoContextInput,
  batchSize = 1
): SmartSeoAnalysisPlan & { batchPlan: BatchSlotDiscoverabilityPlan[] } {
  const mode = normalizeDiscoverabilityMode(
    input.mode ?? input.creatorSeoPreferences?.discoverabilityMode
  );
  const workflow = input.workflow || "content_generator";

  if (!isSmartSeoEnabled()) {
    const disabledIntent = analyzeSearchIntent({ ...input, mode: "natural" });
    return {
      enabled: false,
      mode: "natural",
      workflow,
      intent: { ...disabledIntent, intensity: "disabled" },
      keywords: {
        primaryKeywords: [],
        secondaryKeywords: [],
        longTailKeywords: [],
        semanticPhrases: [],
        relatedConcepts: [],
        customerProblemPhrases: [],
        solutionPhrases: [],
        industryTerms: [],
        naturalSearchQuestions: [],
        commercialIntentPhrases: [],
        relevantEntities: [],
        audienceVocabulary: [],
        geographicTerms: [],
        dataSource: "ai_inferred",
      },
      primaryTopic: String(input.topic || input.contentRequest || "General").trim().slice(0, 80),
      selectedPrimaryPhrase: "",
      selectedRelatedPhrases: [],
      suggestedTopic: null,
      dataSource: "ai_inferred",
      promptDirective: "",
      batchPlan: [],
    };
  }

  try {
    const intent = analyzeSearchIntent({ ...input, mode, workflow });
    const signals = resolveAccountGrowthSignals({
      userId: input.userId,
      historicalTopics: input.historicalTopics,
      historicalWinningPhrases: input.historicalWinningPhrases,
    });
    const keywords = generateKeywordIntelligence(input, intent, signals);
    const suggestedTopic = suggestContextualTopic(input, intent, keywords.dataSource);

    const primaryTopic =
      String(
        input.topic ||
          keywords.primaryKeywords[0] ||
          input.contentRequest ||
          input.creatorSeoPreferences?.primaryIndustry ||
          "Creator insights"
      )
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, 80);

    const selectedPrimaryPhrase =
      intent.intensity === "disabled"
        ? ""
        : keywords.primaryKeywords[0] ||
          keywords.longTailKeywords[0] ||
          keywords.solutionPhrases[0] ||
          primaryTopic;

    const selectedRelatedPhrases =
      intent.intensity === "disabled"
        ? []
        : Array.from(
            new Set([
              ...keywords.secondaryKeywords,
              ...keywords.solutionPhrases,
              ...keywords.longTailKeywords,
              ...keywords.industryTerms,
            ])
          )
            .filter((p) => p.toLowerCase() !== selectedPrimaryPhrase.toLowerCase())
            .slice(0, 4);

    const batchPlan =
      batchSize > 1
        ? buildBatchClusterPlan(batchSize, input, intent, keywords, suggestedTopic)
        : [];

    const promptDirective = buildSmartSeoPromptDirective({
      mode,
      workflow,
      intent,
      keywords,
      primaryTopic,
      selectedPrimaryPhrase,
      selectedRelatedPhrases,
      suggestedTopic,
      characterLimit: input.characterLimit || 500,
      batchPlan,
    });

    return {
      enabled: true,
      mode,
      workflow,
      intent,
      keywords,
      primaryTopic,
      selectedPrimaryPhrase,
      selectedRelatedPhrases,
      suggestedTopic,
      dataSource: keywords.dataSource,
      promptDirective,
      batchPlan,
    };
  } catch (err) {
    console.warn("[SmartSEO] Graceful fallback activated:", (err as any)?.message || err);
    return {
      enabled: false,
      mode,
      workflow,
      intent: {
        searchIntent: "informational",
        awarenessStage: "problem_aware",
        intensity: "disabled",
        audienceWantsToKnow: "",
        audienceProblem: "",
        naturalLanguageCue: "Conversational",
        desiredSolution: "",
        searchableQuestions: [],
        desiredOutcome: "",
        sensitiveOrPrivateDetected: false,
      },
      keywords: {
        primaryKeywords: [],
        secondaryKeywords: [],
        longTailKeywords: [],
        semanticPhrases: [],
        relatedConcepts: [],
        customerProblemPhrases: [],
        solutionPhrases: [],
        industryTerms: [],
        naturalSearchQuestions: [],
        commercialIntentPhrases: [],
        relevantEntities: [],
        audienceVocabulary: [],
        geographicTerms: [],
        dataSource: "ai_inferred",
      },
      primaryTopic: String(input.topic || input.contentRequest || "General").slice(0, 80),
      selectedPrimaryPhrase: "",
      selectedRelatedPhrases: [],
      suggestedTopic: null,
      dataSource: "ai_inferred",
      promptDirective: "",
      batchPlan: [],
    };
  }
}

/**
 * Sanitizes any accidental SEO metadata leakage from a generated post and
 * returns validated DiscoverabilityMetadata kept strictly separate from text.
 */
export function finalizePostWithDiscoverability<T extends { singlePost?: string; threadParts?: string[] }>(
  post: T,
  plan: SmartSeoAnalysisPlan,
  options?: {
    characterLimit?: number;
    sourceRequestText?: string;
    slotPlan?: BatchSlotDiscoverabilityPlan;
  }
): T & { discoverability: DiscoverabilityMetadata } {
  const cleanedParts = Array.isArray(post.threadParts)
    ? post.threadParts.map((p) => stripMetadataLeakage(String(p || "")))
    : undefined;
  const cleanedSingle =
    typeof post.singlePost === "string"
      ? stripMetadataLeakage(post.singlePost)
      : cleanedParts?.[0] || "";

  const discoverability = buildDiscoverabilityMetadata({
    text: cleanedSingle,
    parts: cleanedParts && cleanedParts.length > 0 ? cleanedParts : [cleanedSingle],
    plan,
    characterLimit: options?.characterLimit || 500,
    sourceRequestText: options?.sourceRequestText,
    slotOverride: options?.slotPlan
      ? {
          searchIntent: options.slotPlan.searchIntent,
          intensity: options.slotPlan.intensity,
          primaryPhrase: options.slotPlan.primaryPhrase,
          secondaryPhrases: options.slotPlan.secondaryPhrases,
          suggestedTopic: options.slotPlan.suggestedTopic,
        }
      : undefined,
  });

  return {
    ...post,
    ...(typeof post.singlePost === "string" ? { singlePost: cleanedSingle } : {}),
    ...(cleanedParts ? { threadParts: cleanedParts } : {}),
    discoverability,
  };
}
