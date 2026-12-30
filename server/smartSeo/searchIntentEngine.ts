/**
 * Smart SEO V1 — Automatic Search Intent & Adaptive Intensity Engine
 *
 * Deterministically analyzes the creator's topic, objective, format, and workflow
 * to classify one of 12 search intents, buyer awareness stage, and adaptive SEO
 * intensity (high | medium | low | disabled) with zero extra AI calls.
 */

import {
  type AwarenessStage,
  type DiscoverabilityMode,
  type SearchIntentAnalysis,
  type SearchIntentCategory,
  type SeoIntensity,
  type SmartSeoContextInput,
  normalizeDiscoverabilityMode,
} from "./seoTypes";

const SENSITIVE_OR_PRIVATE_RE =
  /\b(condolence|condolences|sorry for your loss|passed away|funeral|grief|bereavement|miscarriage|terminal illness|divorce|private dm|personal apology|apologize privately|heartbroken over|lost my (mom|dad|mother|father|grandma|grandpa|pet|dog|cat|friend|brother|sister))\b/i;

const HUMOR_OR_CASUAL_RE =
  /\b(funny|joke|humor|humour|hilarious|meme|sarcasm|sarcastic|laugh|lol|roast|tired|vacation|coffee mood|shower thought|random thought|unpopular silly|relatable moment)\b/i;

const PERSONAL_STORY_RE =
  /\b(my story|it took me|years ago|when i started|personal story|confession|behind the scenes|lesson i learned|my biggest mistake|i used to|journey|first sale|what kept me going)\b/i;

const COMPARISON_RE =
  /\b(vs\.?|versus|compare|comparison|better than|alternative to|alternatives|which one|pros and cons|difference between)\b/i;

const TRANSACTIONAL_RE =
  /\b(buy|pricing|price|discount|trial|sign up|signup|book a call|book now|order now|checkout|enroll|enrollment|limited spots|subscribe)\b/i;

const COMMERCIAL_RE =
  /\b(promote|promotion|launch|offer|product|software|service|tool|course|program|coaching|agency|demo|feature|showcase|sell|selling)\b/i;

const PROBLEM_SOLVING_RE =
  /\b(struggling|fix|solve|problem|mistake|mistakes|stuck|why your|stop doing|troubleshoot|overcome|avoid|failing|not working|consistency|consistent|burnout|overwhelm)\b/i;

const EDUCATIONAL_RE =
  /\b(how to|guide|tutorial|step by step|steps|framework|checklist|tips|playbook|blueprint|strategy|explain|explained|beginner|beginners|workflow|system|template)\b/i;

const COMMUNITY_RE =
  /\b(community|creators like|who else|introduce yourself|connect with|networking|fellow|tribe|group|discussion|ask the audience|poll|debate)\b/i;

const INSPIRATIONAL_RE =
  /\b(inspire|inspiration|motivat|encourage|hope|keep going|don't give up|mindset shift|believe|possible|breakthrough|momentum)\b/i;

const NAVIGATIONAL_RE =
  /\b(link in bio|website|official|podcast|newsletter|youtube channel|app hub|dashboard|toolkit|directory)\b/i;

function sanitizeShort(val: unknown, maxLen = 140): string {
  return String(val || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Classifies search intent, awareness stage, and adaptive SEO intensity.
 */
export function analyzeSearchIntent(input: SmartSeoContextInput): SearchIntentAnalysis {
  const mode: DiscoverabilityMode = normalizeDiscoverabilityMode(
    input.mode ?? input.creatorSeoPreferences?.discoverabilityMode
  );
  const workflow = input.workflow || "content_generator";
  const textBlob = [
    input.topic,
    input.contentRequest,
    input.objective,
    input.desiredOutcome,
    input.campaignContext,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  const lowerBlob = textBlob.toLowerCase();
  const audienceLabel =
    sanitizeShort(input.audience || input.creatorSeoPreferences?.targetAudience, 80) ||
    "target readers";
  const topicLabel =
    sanitizeShort(input.topic || input.contentRequest, 90) || "this topic";

  // 1. Disabled guardrails: DM responder, sensitive personal topics, or Natural mode
  const sensitiveOrPrivateDetected =
    workflow === "dm_responder" ||
    input.contentFormat === "dm" ||
    SENSITIVE_OR_PRIVATE_RE.test(lowerBlob);

  // 2. Determine search intent category
  let searchIntent: SearchIntentCategory = "informational";
  if (workflow === "dm_responder" || sensitiveOrPrivateDetected) {
    searchIntent = "conversational";
  } else if (HUMOR_OR_CASUAL_RE.test(lowerBlob)) {
    searchIntent = "conversational";
  } else if (PERSONAL_STORY_RE.test(lowerBlob)) {
    searchIntent = "personal_storytelling";
  } else if (COMPARISON_RE.test(lowerBlob)) {
    searchIntent = "comparison";
  } else if (TRANSACTIONAL_RE.test(lowerBlob) && input.businessRelevance !== "omit") {
    searchIntent = "transactional";
  } else if (
    COMMERCIAL_RE.test(lowerBlob) &&
    input.businessRelevance !== "omit"
  ) {
    searchIntent = /\b(discover|best|top|recommend|review|tool|software|app)\b/i.test(lowerBlob)
      ? "product_discovery"
      : "commercial";
  } else if (PROBLEM_SOLVING_RE.test(lowerBlob)) {
    searchIntent = "problem_solving";
  } else if (EDUCATIONAL_RE.test(lowerBlob) || workflow === "article_generator") {
    searchIntent = "educational";
  } else if (COMMUNITY_RE.test(lowerBlob) || workflow === "comment_responder" || workflow === "post_responder") {
    searchIntent = "community_discovery";
  } else if (INSPIRATIONAL_RE.test(lowerBlob)) {
    searchIntent = "inspirational";
  } else if (NAVIGATIONAL_RE.test(lowerBlob)) {
    searchIntent = "navigational";
  } else if (workflow === "bio_generator") {
    searchIntent = "navigational";
  }

  // 3. Determine buyer / reader awareness stage
  let awarenessStage: AwarenessStage = "problem_aware";
  if (searchIntent === "transactional" || searchIntent === "navigational") {
    awarenessStage = "most_aware";
  } else if (searchIntent === "commercial" || searchIntent === "product_discovery" || searchIntent === "comparison") {
    awarenessStage = "product_aware";
  } else if (searchIntent === "educational" || searchIntent === "problem_solving") {
    awarenessStage = "solution_aware";
  } else if (searchIntent === "conversational" || searchIntent === "inspirational" || searchIntent === "personal_storytelling") {
    awarenessStage = "unaware";
  }

  // 4. Determine Adaptive SEO Intensity
  let intensity: SeoIntensity = "medium";

  if (sensitiveOrPrivateDetected || mode === "natural") {
    intensity = "disabled";
  } else if (workflow === "article_generator") {
    intensity = "high";
  } else if (workflow === "post_responder" || workflow === "comment_responder") {
    intensity = mode === "search_optimized" ? "medium" : "low";
  } else if (
    searchIntent === "conversational" ||
    searchIntent === "inspirational" ||
    HUMOR_OR_CASUAL_RE.test(lowerBlob)
  ) {
    intensity = "low";
  } else if (searchIntent === "personal_storytelling") {
    // Pure personal story stays low; story with clear educational lesson stays medium
    intensity = EDUCATIONAL_RE.test(lowerBlob) || PROBLEM_SOLVING_RE.test(lowerBlob) ? "medium" : "low";
  } else if (
    searchIntent === "educational" ||
    searchIntent === "problem_solving" ||
    searchIntent === "comparison" ||
    searchIntent === "commercial" ||
    searchIntent === "product_discovery" ||
    searchIntent === "transactional"
  ) {
    intensity = "high";
  } else {
    intensity = mode === "search_optimized" ? "high" : "medium";
  }

  // In Search Optimized mode, lift medium -> high unless sensitive/humor/personal-story
  if (mode === "search_optimized" && intensity === "medium") {
    intensity = "high";
  }

  // 5. Build concise intent reasoning (internal only unless Insights panel opened)
  const audienceProblem =
    sanitizeShort(
      input.creatorSeoPreferences?.audienceProblems?.[0] ||
        (PROBLEM_SOLVING_RE.test(lowerBlob) ? topicLabel : ""),
      120
    ) || `Finding practical, clear guidance on ${topicLabel}`;

  const desiredOutcome =
    sanitizeShort(input.desiredOutcome, 120) ||
    `Clearer understanding and a realistic next step for ${audienceLabel}`;

  const desiredSolution =
    sanitizeShort(
      input.productsOrServices || input.creatorSeoPreferences?.productsAndServices?.[0],
      100
    ) || `Actionable workflow or insight for ${topicLabel}`;

  const searchableQuestions = buildSearchableQuestions(topicLabel, searchIntent);

  return {
    searchIntent,
    awarenessStage,
    intensity,
    audienceWantsToKnow: `How ${audienceLabel} can apply ${topicLabel} clearly and practically`,
    audienceProblem,
    naturalLanguageCue: sanitizeShort(input.writingStyle, 80) || "Clear, conversational, human phrasing",
    desiredSolution,
    searchableQuestions,
    desiredOutcome,
    sensitiveOrPrivateDetected,
  };
}

function buildSearchableQuestions(topic: string, intent: SearchIntentCategory): string[] {
  const clean = topic.replace(/[?!.]+$/g, "").trim();
  if (!clean || clean.length < 3) return [];
  const short = clean.length > 65 ? clean.slice(0, 65).trim() : clean;

  switch (intent) {
    case "educational":
    case "problem_solving":
      return [
        `How to approach ${short.toLowerCase()}`,
        `Common mistakes with ${short.toLowerCase()}`,
      ];
    case "comparison":
      return [`Which option works best for ${short.toLowerCase()}?`];
    case "commercial":
    case "product_discovery":
      return [`What helps with ${short.toLowerCase()}?`];
    default:
      return [`What matters most about ${short.toLowerCase()}?`];
  }
}
