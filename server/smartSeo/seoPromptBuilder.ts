/**
 * Smart SEO V1 — Token-Efficient Prompt Builder
 *
 * Builds compact, adaptive discoverability directives injected directly into
 * existing ThreadsWorks generation prompts (0 extra AI calls, minimal tokens).
 */

import type {
  BatchSlotDiscoverabilityPlan,
  DiscoverabilityMode,
  KeywordIntelligenceResult,
  SearchIntentAnalysis,
  SmartSeoWorkflow,
  TopicSuggestion,
} from "./seoTypes";

export function buildSmartSeoPromptDirective(params: {
  mode: DiscoverabilityMode;
  workflow: SmartSeoWorkflow;
  intent: SearchIntentAnalysis;
  keywords: KeywordIntelligenceResult;
  primaryTopic: string;
  selectedPrimaryPhrase: string;
  selectedRelatedPhrases: string[];
  suggestedTopic: TopicSuggestion | null;
  characterLimit?: number;
  batchPlan?: BatchSlotDiscoverabilityPlan[];
}): string {
  const {
    mode,
    workflow,
    intent,
    primaryTopic,
    selectedPrimaryPhrase,
    selectedRelatedPhrases,
    characterLimit = 500,
    batchPlan,
  } = params;

  // Disabled mode (Natural mode, DM Responder, or sensitive/private topics)
  if (intent.intensity === "disabled" || workflow === "dm_responder" || mode === "natural") {
    return [
      "Discoverability mode: NATURAL (keyword targeting disabled).",
      "Write purely for authentic human connection, clarity, and the creator's natural voice.",
      "Do NOT inject SEO keywords, hashtag collections, or promotional phrasing.",
    ].join(" ");
  }

  // Long-form Article Generator SEO Strategy
  if (workflow === "article_generator") {
    const phraseList = [selectedPrimaryPhrase, ...selectedRelatedPhrases].filter(Boolean).join(", ");
    const questionList = params.keywords.naturalSearchQuestions.slice(0, 3).join(" | ");
    return [
      `Smart SEO Long-Form Article Strategy (${mode}, intent=${intent.searchIntent}, awareness=${intent.awarenessStage}):`,
      `Primary topic: "${primaryTopic}". Primary keyword: "${selectedPrimaryPhrase}".`,
      phraseList ? `Related phrases (use naturally where helpful, never stuff): ${phraseList}.` : "",
      questionList ? `Direct questions readers may search: ${questionList}.` : "",
      "Structure with logical H1 -> H2 -> H3 hierarchy, clear introduction, direct practical answers, concrete examples, descriptive alt text suggestions, meaningful internal links, useful FAQ section where relevant, and a contextual non-pushy CTA.",
      "Strict integrity: never invent citations, statistics, rankings, search volume, fake expertise, or unsupported comparative claims.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Workflow-specific light guidance
  if (workflow === "hook_generator") {
    return `Smart SEO Hook Guidance (${intent.intensity}): Signal the subject ("${primaryTopic}") naturally in the opening line using audience language (${selectedPrimaryPhrase}) without sacrificing curiosity or sounding robotic.`;
  }

  if (workflow === "bio_generator") {
    return `Smart SEO Bio Positioning: Clearly state who the creator helps, their niche ("${primaryTopic}"), and natural searchable terminology (${selectedPrimaryPhrase}) so the right audience immediately recognizes relevance.`;
  }

  if (workflow === "post_responder" || workflow === "comment_responder") {
    return `Smart SEO Conversation-First Guidance (${intent.intensity}): Prioritize a genuine, helpful reply first. Include clear topical relevance ("${primaryTopic}") only if it flows naturally; never force keywords or pitch.`;
  }

  if (workflow === "productworks") {
    return `Smart SEO Public Asset Positioning: Make public-facing titles, summaries, and marketing copy immediately clear for "${primaryTopic}" using natural buyer language (${selectedPrimaryPhrase}). Do not alter private lesson tone into sales jargon.`;
  }

  if (workflow === "improve_discovery") {
    const related = selectedRelatedPhrases.slice(0, 3).join(", ");
    return [
      `Improve Discovery Rewrite (${mode}, intent=${intent.searchIntent}):`,
      `Strengthen topic clarity around "${primaryTopic}" and weave natural audience language (${selectedPrimaryPhrase}${related ? `; optional: ${related}` : ""}) ONLY where it improves specificity.`,
      `Preserve the creator's exact meaning, facts, and voice. Remove filler/repetition. Stay strictly under ${characterLimit} characters per part.`,
      "Never add hashtag blocks, robotic SEO phrasing, fabricated stats, or internal metadata labels.",
    ].join(" ");
  }

  // Standard Threads Content Generator / Batch / Campaign / Idea / Growth Operator
  const intensityRule =
    intent.intensity === "high"
      ? `HIGH discoverability (${mode}): Make the core subject ("${primaryTopic}") unmistakably clear in the opening line and naturally weave 1–2 relevant audience phrases (e.g., "${selectedPrimaryPhrase}"${selectedRelatedPhrases[0] ? `, "${selectedRelatedPhrases[0]}"` : ""}) without ever sounding like an SEO article.`
      : intent.intensity === "medium"
        ? `MEDIUM discoverability (${mode}): Keep the topic ("${primaryTopic}") clear and use natural audience phrasing ("${selectedPrimaryPhrase}") only if it sharpens the post; prioritize authentic voice and conversation.`
        : `LOW discoverability (${mode}): Prioritize humor, story, emotion, and human voice. Leave phrasing completely natural — do NOT force keywords into this post.`;

  const batchVarietyLine =
    batchPlan && batchPlan.length > 1
      ? `Batch topical variety (${batchPlan.length} slots): Distribute distinct angles & intents (${batchPlan
          .slice(0, 7)
          .map((s) => `#${s.slotIndex + 1} ${s.searchIntent}: "${s.primaryPhrase}"`)
          .join("; ")}). Never repeat the same primary phrase, opening line, or problem statement across posts.`
      : "";

  const geoLine =
    params.keywords.geographicTerms.length > 0
      ? `Geographic relevance (user-provided): ${params.keywords.geographicTerms.join(", ")}.`
      : "";

  return [
    `Smart SEO & Discoverability (${intent.searchIntent}, ${intent.awarenessStage}):`,
    intensityRule,
    batchVarietyLine,
    geoLine,
    `Threads constraints: keep each part <= ${characterLimit} chars, zero automatic hashtag collections, zero unsolicited links or ThreadsWorks branding, zero internal SEO labels or JSON in post text, and never fabricate statistics or rankings.`,
  ]
    .filter(Boolean)
    .join(" ");
}
