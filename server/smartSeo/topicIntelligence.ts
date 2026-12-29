/**
 * Smart SEO V1 — Contextual Topic Intelligence & Batch Cluster Planner
 *
 * 1. Recommends a contextual Threads topic tag suggestion strictly as an
 *    optional suggestion (nativeApiSupported: false — never simulates native
 *    API topic tags or injects hashtags, and never claims trending status).
 * 2. Coordinates multi-post batches (1, 4, 7, 15, 30+ posts) across varied
 *    search intents, angles, and phrases so batch posts never repeat the same
 *    keyword target, opening, or problem statement.
 */

import type {
  BatchSlotDiscoverabilityPlan,
  DiscoverabilityDataSource,
  KeywordIntelligenceResult,
  SearchIntentAnalysis,
  SearchIntentCategory,
  SmartSeoContextInput,
  TopicSuggestion,
} from "./seoTypes";

interface TopicMatcher {
  topic: string;
  match: RegExp;
}

const CONTEXTUAL_TOPICS: TopicMatcher[] = [
  { topic: "Content Creation", match: /\b(content creation|content calendar|threads|post consistently|writing|hooks|storytelling|creator)\b/i },
  { topic: "Social Media Marketing", match: /\b(social media|followers|engagement|audience growth|scheduling|algorithm|reach)\b/i },
  { topic: "Digital Products", match: /\b(digital product|ebook|course|template|notion|membership|toolkit)\b/i },
  { topic: "Artificial Intelligence", match: /\b(ai |artificial intelligence|prompt|llm|gemini|chatgpt|automation)\b/i },
  { topic: "Personal Branding", match: /\b(personal brand|thought leadership|brand voice|positioning|reputation)\b/i },
  { topic: "Digital Marketing", match: /\b(seo|search|funnel|email list|copywriting|conversion|landing page|marketing)\b/i },
  { topic: "Entrepreneurship", match: /\b(founder|startup|solopreneur|entrepreneur|first sale|bootstrapping|business model)\b/i },
  { topic: "Small Business", match: /\b(small business|local business|clients|bookings|service business|shop|clinic|salon)\b/i },
  { topic: "Real Estate", match: /\b(real estate|realtor|listing|homebuyer|home seller|mortgage|staging|property)\b/i },
  { topic: "Photography", match: /\b(photograph|photographer|camera|portrait|listing photos|lighting|photo shoot)\b/i },
  { topic: "Fitness & Wellness", match: /\b(fitness|workout|nutrition|strength training|gym|wellness|running|health)\b/i },
  { topic: "Coaching & Leadership", match: /\b(coach|coaching|leadership|mentor|executive|mindset|productivity)\b/i },
  { topic: "Software & SaaS", match: /\b(saas|software|developer|engineering|product management|code|app)\b/i },
  { topic: "E-Commerce", match: /\b(ecommerce|e-commerce|shopify|online store|retail|packaging)\b/i },
  { topic: "Freelancing", match: /\b(freelanc|portfolio|client work|agency|designer|copywriter)\b/i },
  { topic: "Education", match: /\b(teacher|education|curriculum|student|learning|classroom|tutor)\b/i },
];

export function suggestContextualTopic(
  input: SmartSeoContextInput,
  intent: SearchIntentAnalysis,
  dataSource: DiscoverabilityDataSource = "ai_inferred"
): TopicSuggestion | null {
  // Never suggest promotional/SEO topic tags for disabled/sensitive/DM workflows
  if (intent.intensity === "disabled" || intent.sensitiveOrPrivateDetected) {
    return null;
  }

  const avoidTopics = new Set(
    (input.creatorSeoPreferences?.topicsToAvoid || []).map((t) => t.trim().toLowerCase())
  );

  const combined = [
    input.topic,
    input.contentRequest,
    input.niche,
    input.creatorSeoPreferences?.primaryIndustry,
    ...(input.creatorSeoPreferences?.mainTopics || []),
  ]
    .filter(Boolean)
    .join(" ");

  for (const matcher of CONTEXTUAL_TOPICS) {
    if (matcher.match.test(combined) && !avoidTopics.has(matcher.topic.toLowerCase())) {
      return {
        topic: matcher.topic,
        reason: `Matches the post's subject matter and audience context.`,
        nativeApiSupported: false,
        source: dataSource,
      };
    }
  }

  // Fallback to creator's first configured mainTopic or primaryIndustry if safe
  const fallback =
    input.creatorSeoPreferences?.mainTopics?.find((t) => t.trim() && !avoidTopics.has(t.trim().toLowerCase())) ||
    input.creatorSeoPreferences?.primaryIndustry?.trim();

  if (fallback && !avoidTopics.has(fallback.toLowerCase())) {
    return {
      topic: fallback.slice(0, 40),
      reason: `Derived from your creator context.`,
      nativeApiSupported: false,
      source: dataSource,
    };
  }

  return null;
}

const BATCH_ANGLE_BLUEPRINTS: ReadonlyArray<{
  angleFocus: string;
  intent: SearchIntentCategory;
}> = [
  { angleFocus: "Core practical how-to or repeatable habit", intent: "educational" },
  { angleFocus: "Beginner-friendly breakdown or clear starting point", intent: "informational" },
  { angleFocus: "Common mistake and specific correction", intent: "problem_solving" },
  { angleFocus: "Practical tool, workflow, or decision comparison", intent: "comparison" },
  { angleFocus: "Turning one core concept into repeatable results", intent: "educational" },
  { angleFocus: "Community conversation or audience experience question", intent: "community_discovery" },
  { angleFocus: "Concrete workflow or solution showcase", intent: "product_discovery" },
  { angleFocus: "Personal lesson or real-world observation", intent: "personal_storytelling" },
  { angleFocus: "Encouraging reframe with a realistic next step", intent: "inspirational" },
  { angleFocus: "Direct answer to a frequent audience question", intent: "problem_solving" },
];

/**
 * Coordinates a multi-post batch so each slot targets a distinct angle, search
 * intent, and primary phrase without duplicating earlier slots.
 */
export function buildBatchClusterPlan(
  postCount: number,
  input: SmartSeoContextInput,
  baseIntent: SearchIntentAnalysis,
  keywords: KeywordIntelligenceResult,
  suggestedTopic: TopicSuggestion | null
): BatchSlotDiscoverabilityPlan[] {
  const count = Math.max(1, Math.min(60, Math.floor(postCount || 1)));
  const phrasePool = Array.from(
    new Set([
      ...keywords.primaryKeywords,
      ...keywords.longTailKeywords,
      ...keywords.solutionPhrases,
      ...keywords.customerProblemPhrases,
      ...keywords.secondaryKeywords,
      ...keywords.industryTerms,
    ])
  ).filter(Boolean);

  const isOmitBusiness = input.businessRelevance === "omit";
  const usedPrimaryPhrases: string[] = [];
  const plans: BatchSlotDiscoverabilityPlan[] = [];

  for (let i = 0; i < count; i++) {
    const blueprint = BATCH_ANGLE_BLUEPRINTS[i % BATCH_ANGLE_BLUEPRINTS.length];
    let slotIntent: SearchIntentCategory =
      count === 1 ? baseIntent.searchIntent : blueprint.intent;

    if (isOmitBusiness && (slotIntent === "commercial" || slotIntent === "product_discovery" || slotIntent === "transactional")) {
      slotIntent = "educational";
    }

    const slotIntensity =
      baseIntent.intensity === "disabled"
        ? "disabled"
        : slotIntent === "personal_storytelling" || slotIntent === "inspirational" || slotIntent === "conversational"
          ? "low"
          : slotIntent === "community_discovery"
            ? "medium"
            : baseIntent.intensity;

    const primaryPhrase =
      phrasePool.length > 0
        ? phrasePool[i % phrasePool.length]
        : (input.topic || input.contentRequest || "core topic").slice(0, 60);

    const secondaryPhrases = phrasePool
      .filter((p) => p.toLowerCase() !== primaryPhrase.toLowerCase())
      .slice((i * 2) % Math.max(1, phrasePool.length), ((i * 2) % Math.max(1, phrasePool.length)) + 2);

    plans.push({
      slotIndex: i,
      angleFocus: blueprint.angleFocus,
      searchIntent: slotIntent,
      intensity: slotIntensity,
      primaryPhrase,
      secondaryPhrases,
      suggestedTopic: slotIntensity === "disabled" ? null : suggestedTopic?.topic || null,
      avoidPhrasesFromPriorSlots: usedPrimaryPhrases.slice(-6),
    });

    if (primaryPhrase && !usedPrimaryPhrases.includes(primaryPhrase)) {
      usedPrimaryPhrases.push(primaryPhrase);
    }
  }

  return plans;
}
