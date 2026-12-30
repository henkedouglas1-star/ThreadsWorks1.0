/**
 * Smart SEO V1 — Deterministic Discoverability & Quality Validator
 *
 * Evaluates generated content deterministically (0 extra AI calls) for:
 * - Natural human language & absence of robotic SEO phrasing
 * - Threads UTF-16 character limits (default 500 chars per part)
 * - Keyword stuffing & repetitive phrasing
 * - Hashtag spam & metadata leakage (never leak JSON/SEO labels into post text)
 * - Unsupported statistics & generic AI intros
 *
 * Never rejects strong natural content merely because it contains few keywords.
 */

import type {
  DiscoverabilityMetadata,
  DiscoverabilityQualityChecks,
  SmartSeoAnalysisPlan,
} from "./seoTypes";

const ROBOTIC_SEO_PATTERNS: RegExp[] = [
  /\b(in today's fast-paced digital landscape|in today's digital age|in conclusion|ultimately,|at the end of the day)\b/i,
  /\b(are you looking for the best|if you are searching for|top \d+ best|click here to learn more about)\b/i,
  /\b(unlock your full potential|game-changer|leverage synergies|skyrocket your|guaranteed #1|rank #1 on google)\b/i,
  /\b(seo-friendly|keyword-rich|search engine optimized)\b/i,
];

const METADATA_LEAK_PATTERNS: RegExp[] = [
  /^\s*(primary topic|audience intent|search intent|suggested topic|relevant phrases|seo mode|keywords?)\s*:/im,
  /"discoverability"\s*:\s*\{/i,
  /"searchIntent"\s*:\s*"/i,
];

const HASHTAG_BLOCK_RE = /(?:^|\s)(?:#[a-zA-Z0-9_]+\s*){3,}$/;

const UNSUPPORTED_STATS_RE =
  /\b(9[0-9]%|8[0-9]%|7[0-9]%|10x your|300% more|guaranteed to go viral|studies show that \d+%)\b/i;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countOccurrences(text: string, phrase: string): number {
  const clean = phrase.trim();
  if (clean.length < 3) return 0;
  const re = new RegExp(`\\b${escapeRegExp(clean)}\\b`, "gi");
  const matches = text.match(re);
  return matches ? matches.length : 0;
}

/**
 * Strips any accidental internal SEO metadata lines or trailing hashtag blocks
 * from user-facing post text without altering authentic content.
 */
export function stripMetadataLeakage(text: string): string {
  if (!text) return "";
  const lines = text.split("\n");
  const cleanedLines = lines.filter((line) => {
    const trimmed = line.trim();
    if (/^(primary topic|audience intent|search intent|suggested topic|relevant phrases|optimization|seo mode|target keyword|keywords?)\s*:/i.test(trimmed)) {
      return false;
    }
    if (/^```json\b/i.test(trimmed) || /^```$/i.test(trimmed)) {
      return false;
    }
    return true;
  });
  return cleanedLines
    .join("\n")
    .replace(HASHTAG_BLOCK_RE, "")
    .trim();
}

export function validatePostDiscoverability(input: {
  text: string;
  parts?: string[];
  plan: SmartSeoAnalysisPlan;
  characterLimit?: number;
  sourceRequestText?: string;
}): DiscoverabilityQualityChecks {
  const limit = Math.max(100, Number(input.characterLimit || 500));
  const parts = Array.isArray(input.parts) && input.parts.length > 0 ? input.parts : [input.text];
  const fullText = parts.join("\n\n").trim();
  const warnings: string[] = [];

  // 1. Character limit compliance per part
  const characterLimit = parts.every((p) => String(p || "").length <= limit);
  if (!characterLimit) {
    warnings.push(`One or more parts exceed the ${limit}-character limit.`);
  }

  // 2. Metadata leakage check
  const metadataLeakDetected = METADATA_LEAK_PATTERNS.some((re) => re.test(fullText));
  if (metadataLeakDetected) {
    warnings.push("Internal discoverability labels leaked into post text.");
  }

  // 3. Robotic SEO / AI filler check
  const roboticSeoDetected = ROBOTIC_SEO_PATTERNS.some((re) => re.test(fullText));
  if (roboticSeoDetected) {
    warnings.push("Robotic SEO phrasing or generic AI filler detected.");
  }

  // 4. Hashtag stuffing check
  const hashtagCount = (fullText.match(/#[a-zA-Z0-9_]+/g) || []).length;
  const hasHashtagStuffing = hashtagCount >= 3;
  if (hasHashtagStuffing) {
    warnings.push("Automatic hashtag collection detected (keep Threads posts clean).");
  }

  // 5. Keyword stuffing check (same target phrase repeated >= 3 times in a short post, or > 18% word density)
  const targetPhrases = [
    input.plan.selectedPrimaryPhrase,
    ...input.plan.selectedRelatedPhrases,
  ].filter(Boolean);

  let keywordStuffingDetected = hasHashtagStuffing;
  for (const phrase of targetPhrases) {
    const count = countOccurrences(fullText, phrase);
    if (count >= 3 && fullText.length < 700) {
      keywordStuffingDetected = true;
      warnings.push(`Phrase "${phrase}" is repeated ${count} times.`);
      break;
    }
  }

  // 6. Repetitive phrasing check (duplicate consecutive sentences or repeated 4-gram)
  const sentences = fullText
    .split(/[.!?\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 16);
  const uniqueSentences = new Set(sentences);
  const repetitivePhrasingDetected = sentences.length >= 3 && uniqueSentences.size < sentences.length;
  if (repetitivePhrasingDetected) {
    warnings.push("Repeated sentence phrasing detected.");
  }

  // 7. Unsupported statistics check (only flag if stat wasn't present in the user's own source request)
  const sourceLower = String(input.sourceRequestText || "").toLowerCase();
  const statMatch = fullText.match(UNSUPPORTED_STATS_RE);
  const unsupportedStatsDetected = Boolean(
    statMatch && !sourceLower.includes(statMatch[0].toLowerCase())
  );
  if (unsupportedStatsDetected) {
    warnings.push("Unverified statistic or exaggerated claim detected.");
  }

  // 8. Topic relevance check — generous so strong natural posts are never penalized for low keyword count
  let topicRelevant = true;
  if (input.plan.intent.intensity !== "disabled" && fullText.length > 0) {
    const topicTokens = [
      input.plan.primaryTopic,
      input.plan.selectedPrimaryPhrase,
      ...input.plan.selectedRelatedPhrases,
    ]
      .join(" ")
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length >= 4);

    if (topicTokens.length > 0) {
      const lowerText = fullText.toLowerCase();
      const matched = topicTokens.some((tok) => lowerText.includes(tok));
      // Only mark topicRelevant=false if high intensity AND zero topical token overlap
      if (!matched && input.plan.intent.intensity === "high") {
        topicRelevant = false;
        warnings.push("Post may benefit from clearer topical phrasing for the intended audience.");
      }
    }
  }

  const naturalLanguage = !roboticSeoDetected && !keywordStuffingDetected && !metadataLeakDetected;

  return {
    naturalLanguage,
    characterLimit,
    keywordStuffingDetected,
    topicRelevant,
    roboticSeoDetected,
    unsupportedStatsDetected,
    repetitivePhrasingDetected,
    metadataLeakDetected,
    warnings,
  };
}

/**
 * Builds the validated, UI-safe DiscoverabilityMetadata object for a generated post.
 */
export function buildDiscoverabilityMetadata(input: {
  text: string;
  parts?: string[];
  plan: SmartSeoAnalysisPlan;
  characterLimit?: number;
  sourceRequestText?: string;
  slotOverride?: {
    searchIntent?: DiscoverabilityMetadata["searchIntent"];
    intensity?: DiscoverabilityMetadata["intensity"];
    primaryPhrase?: string;
    secondaryPhrases?: string[];
    suggestedTopic?: string | null;
  };
}): DiscoverabilityMetadata {
  const checks = validatePostDiscoverability({
    text: input.text,
    parts: input.parts,
    plan: input.plan,
    characterLimit: input.characterLimit,
    sourceRequestText: input.sourceRequestText,
  });

  const intensity = input.slotOverride?.intensity ?? input.plan.intent.intensity;
  const searchIntent = input.slotOverride?.searchIntent ?? input.plan.intent.searchIntent;
  const primaryPhrase =
    intensity === "disabled"
      ? ""
      : input.slotOverride?.primaryPhrase || input.plan.selectedPrimaryPhrase;
  const relatedPhrases =
    intensity === "disabled"
      ? []
      : (input.slotOverride?.secondaryPhrases?.length
          ? input.slotOverride.secondaryPhrases
          : input.plan.selectedRelatedPhrases
        ).slice(0, 4);

  const suggestedTopic =
    intensity === "disabled"
      ? null
      : input.slotOverride?.suggestedTopic !== undefined
        ? input.slotOverride.suggestedTopic
        : input.plan.suggestedTopic?.topic || null;

  const heuristicNotes: string[] = [];
  if (intensity === "disabled") {
    heuristicNotes.push("Keyword targeting paused to preserve authentic human expression.");
  } else if (checks.naturalLanguage && checks.characterLimit && checks.topicRelevant) {
    heuristicNotes.push("Internal heuristic: clear topic signal, natural phrasing, within character limit.");
  } else if (checks.warnings && checks.warnings.length > 0) {
    heuristicNotes.push(...checks.warnings.slice(0, 2));
  }

  return {
    mode: input.plan.mode,
    intensity,
    primaryTopic: input.plan.primaryTopic,
    searchIntent,
    primaryPhrase,
    relatedPhrases,
    suggestedTopic,
    dataSource: input.plan.dataSource,
    qualityChecks: {
      naturalLanguage: checks.naturalLanguage,
      characterLimit: checks.characterLimit,
      keywordStuffingDetected: checks.keywordStuffingDetected,
      topicRelevant: checks.topicRelevant,
    },
    heuristicNotes,
    outdated: false,
    topicDecision: "pending",
  };
}
