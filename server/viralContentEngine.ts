/**
 * ThreadsWorks Solution-Led, Happiness-First Content Engine (V3)
 *
 * Single centralized content-generation, hidden planning, Specificity Lock,
 * Anti-AI Filter, Batch Diversity, and Quality Gate engine reused across:
 * single-post, 4-post, 7-post, content requests, scheduled content,
 * promotional content, and Viral & Conversation flows.
 *
 * North Star: Reader Happiness & Positive Emotional Shift (25%)
 * Content Structure: Recognition -> Revelation -> Result -> Invitation
 */

import { detectEssayToneDefects, detectFormulaicOpener, hasConversationTrigger } from "./writeDiversityEngine";

export type ViralMode = "spark_replies" | "hot_take" | "relatable" | "story";

export type QuickRewriteAction =
  | "optimize"
  | "spicier"
  | "shorter"
  | "more_replyable"
  | "more_entertaining"
  | "improve_discovery";

export type PrimaryIntent = "teach" | "entertain" | "inspire" | "connect" | "story" | "sell";
export type ReplyType = "choice" | "experience" | "example" | "disagreement" | "question" | "story";

export interface HiddenContentPlan {
  primary_intent: PrimaryIntent;
  reader_outcome: string;
  audience_slice: string;
  reader_problem: string;
  solution_path: string;
  emotional_shift: string;
  reply_type: ReplyType;
  offer_fit: {
    relevant: boolean;
    product: string | null;
    reason: string;
  };
}

export interface TopReplyExemplar {
  text: string;
  replies: number;
  views: number;
  reposts: number;
}

export interface ReplyMagnetScoreResult {
  score: number;
  tier: "Viral Magnet" | "Strong" | "Needs Punch";
  signals: string[];
  tip: string;
}

export const SOLUTION_LED_STRUCTURE = "Recognition -> Revelation -> Result -> Invitation";

export const HAPPINESS_FIRST_SALES_ARC =
  "Recognition -> Entertainment -> Education -> Positive Reframe -> Invitation";

export const QUALITY_RUBRIC_WEIGHTS = {
  readerHappiness: 0.25,
  educationalUsefulness: 0.20,
  solutionPath: 0.20,
  inspirationAndChange: 0.15,
  engagementAndReply: 0.10,
  offerFitAndSales: 0.10
} as const;

export const QUALITY_RUBRIC_THRESHOLDS = {
  minCategoryScore: 6,
  targetOverallScore: 8.0
} as const;

export const BATCH_FORMAT_VARIETY = [
  "Practical insight",
  "Counterintuitive opinion",
  "Relatable observation",
  "Short story or lesson",
  "Myth versus reality",
  "Mini-framework",
  "Specific mistake and correction",
  "Decision or comparison",
  "Debate-worthy perspective",
  "Entertaining creator or business observation"
] as const;

export const PRIMARY_INTENT_ROTATION: readonly PrimaryIntent[] = [
  "teach",
  "entertain",
  "connect",
  "inspire",
  "story",
  "teach",
  "sell"
];

export const REPLY_TYPE_ROTATION: readonly ReplyType[] = [
  "choice",
  "experience",
  "question",
  "disagreement",
  "example",
  "story"
];

const THREADSWORKS_RELEVANCE_RE =
  /\b(threads|threadsworks|post(?:s|ing)?|content|hook(?:s)?|repl(?:y|ies)|conversation(?:s)?|schedul(?:e|ing)|calendar|audience|creator(?:s)?|draft(?:s)?|publish(?:ing)?|writing|ideas?)\b/i;

/**
 * Infers the 8 hidden content planning fields from Creator Context and the request
 * without requiring the user to fill anything manually.
 * Varies primary_intent and reply_type across batch slots to guarantee batch diversity.
 */
export function inferHiddenContentPlan(input: {
  contentRequest?: string;
  audience?: string;
  offer?: string;
  desiredResult?: string;
  businessRelevance?: "omit" | "light_lens" | "full" | string;
  slotIndex?: number;
  viralMode?: ViralMode | string;
}): HiddenContentPlan {
  const slotIdx = Math.max(0, Number(input.slotIndex || 0));
  const req = String(input.contentRequest || "").trim();
  const audienceSlice = String(input.audience || "").trim().slice(0, 110) || "solo creators building an audience";
  const offerText = String(input.offer || "").trim();
  const desired = String(input.desiredResult || "").trim();

  const viralMode = normalizeViralMode(input.viralMode);
  const intentRotation: PrimaryIntent[] =
    viralMode === "hot_take"
      ? ["entertain", "teach", "connect", "inspire", "story", "teach", "sell"]
      : viralMode === "relatable"
        ? ["connect", "entertain", "story", "teach", "inspire", "connect", "sell"]
        : viralMode === "story"
          ? ["story", "teach", "inspire", "connect", "entertain", "story", "sell"]
          : [...PRIMARY_INTENT_ROTATION];

  const isOmitBusiness = input.businessRelevance === "omit";
  let primary_intent = intentRotation[slotIdx % intentRotation.length];
  if (isOmitBusiness && primary_intent === "sell") {
    primary_intent = "teach";
  }

  const reply_type = REPLY_TYPE_ROTATION[slotIdx % REPLY_TYPE_ROTATION.length];

  const mentionsThreadsWorkflow =
    THREADSWORKS_RELEVANCE_RE.test(req) || THREADSWORKS_RELEVANCE_RE.test(offerText);
  const offerRelevant = !isOmitBusiness && (mentionsThreadsWorkflow || Boolean(offerText));

  return {
    primary_intent,
    reader_outcome: desired
      ? `Understand one clear next step toward ${desired.slice(0, 90)}, feel clearer and more confident, and reply naturally.`
      : "Leave with one specific useful idea, a realistic next step, lighter confidence, and a natural reason to reply.",
    audience_slice: audienceSlice,
    reader_problem: req
      ? `Navigating "${req.slice(0, 100)}" without wasting effort on vague advice or flat posts.`
      : "Showing up consistently without seeing real clarity, replies, or momentum.",
    solution_path:
      "Replace vague effort with one concrete decision, example, or repeatable step the reader can apply today.",
    emotional_shift: "From stuck or uncertain -> clearer, understood, relieved, and confident progress is possible.",
    reply_type,
    offer_fit: {
      relevant: offerRelevant,
      product: offerRelevant ? (offerText ? offerText.slice(0, 80) : "ThreadsWorks") : null,
      reason: offerRelevant
        ? "Naturally relevant when the reader wants less friction turning ideas into sharper, conversation-starting posts."
        : "Topic is non-commercial or unrelated — deliver pure value with zero product plug."
    }
  };
}

/**
 * Generates a diverse hidden plan across every slot in a multi-post batch
 * so no two consecutive posts repeat the same intent, reply type, or format.
 */
export function buildBatchDiversityPlan(
  count: number,
  context: {
    contentRequest?: string;
    audience?: string;
    offer?: string;
    desiredResult?: string;
    businessRelevance?: string;
    viralMode?: ViralMode | string;
  }
): Array<HiddenContentPlan & { slotNumber: number; format: string }> {
  const safeCount = Math.max(1, Math.min(50, Math.floor(count || 1)));
  return Array.from({ length: safeCount }, (_, idx) => ({
    slotNumber: idx + 1,
    format: BATCH_FORMAT_VARIETY[idx % BATCH_FORMAT_VARIETY.length],
    ...inferHiddenContentPlan({ ...context, slotIndex: idx })
  }));
}

export const CONTENT_QUALITY_CORE_STANDARD = `ThreadsWorks Solution-Led, Happiness-First Quality Standard (>= 8/10 overall, NO category < 6/10):
- North Star — Reader Happiness (25%): Leave the reader clearer, relieved, understood, and confident progress is possible — NEVER fake positivity.
- Structure: Recognition -> Revelation -> Result -> Invitation. Never only complain about a problem or give generic motivation without a practical next step.
- Educational (20%) + Solution Path (20%): Teach one specific idea and show a realistic next step, decision, or example (Specificity Lock: concrete person, situation, decision, behavior, example, action, or outcome).
- Inspiration (15%) + Entertainment/Shareability/Reply (10%): Hold attention with humor, contrast, recognition, or story; give borrowable language (never "share this") and a specific reply path (never "Thoughts?"/"Agree?").
- Solution-Led Offer Fit (10%): Position ThreadsWorks/relevant offers ONLY when genuinely helpful for the reader's workflow — never force into unrelated posts, never pitch before delivering value, ZERO false urgency, fear, guilt, or unsupported promises.`;

export interface QualityRubricScores {
  readerHappiness: number;
  educationalUsefulness: number;
  solutionPath: number;
  inspirationAndChange: number;
  engagementAndReply: number;
  offerFitAndSales: number;
}

export interface ContentQualityEvaluation {
  scores: QualityRubricScores;
  overall: number; // 0.0 - 10.0 weighted
  minCategoryScore: number;
  passed: boolean;
  specificityLocked: boolean;
  hardDefects: string[];
  signals: string[];
  tip: string;
}

const GENERIC_MOTIVATIONAL_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'generic motivational filler ("Believe in yourself")', pattern: /\bbelieve\s+in\s+yourself\b/i },
  { label: 'generic motivational filler ("Never give up")', pattern: /\bnever\s+give\s+up\b/i },
  { label: 'generic motivational filler ("Success is a journey")', pattern: /\bsuccess\s+is\s+(?:a\s+journey|not\s+overnight)\b/i },
  { label: 'generic motivational filler ("Dream big")', pattern: /\bdream\s+big\b/i },
  { label: 'generic motivational filler ("Consistency is key")', pattern: /\bconsistency\s+is\s+key\b/i },
  { label: 'generic motivational filler ("Keep showing up and success will come")', pattern: /\bkeep\s+showing\s+up\s+and\s+success\s+will\s+come\b/i },
  { label: 'generic motivational filler ("Stay consistent and you will succeed")', pattern: /\bstay\s+consistent\s+and\s+(?:watch|you(?:'ll| will)\s+(?:win|succeed))\b/i },
  { label: 'generic motivational filler ("Your only limit is you")', pattern: /\byour\s+only\s+limit\s+is\s+(?:you|yourself)\b/i },
  { label: 'vague cliché ("In today\'s digital world")', pattern: /\bin\s+today(?:'s|’s)\s+digital\s+world\b/i },
  { label: 'vague cliché ("is more important than ever")', pattern: /\bis\s+more\s+important\s+than\s+ever\b/i },
  { label: 'vague cliché ("adapt or get left behind")', pattern: /\badapt\s+or\s+get\s+left\s+behind\b/i },
  { label: 'repetitive listicle opener ("Here are five tips")', pattern: /\bhere\s+are\s+(?:\d+|three|four|five|six|seven|ten)\s+tips\s+to\b/i },
  { label: 'fake positivity cliché', pattern: /\b(?:just\s+think\s+positive|good\s+vibes\s+only|this\s+product\s+will\s+make\s+you\s+happy)\b/i }
];

const VAGUE_WITHOUT_CONCRETE_RE = /\b(?:improve\s+your\s+mindset|build\s+your\s+brand|stay\s+consistent|work\s+harder)\b/i;

const FORCED_ENGAGEMENT_BAIT_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'forced "share this" bait', pattern: /\b(?:share|send)\s+this\s+(?:with\s+(?:someone|a\s+\w+)|to\s+someone|if\s+you|right\s+now)\b/i },
  { label: 'forced "repost if" bait', pattern: /\brepost\s+(?:this\s+)?if\s+you\s+agree\b/i },
  { label: 'forced "drop a emoji/like" bait', pattern: /\b(?:drop\s+a\s+[^\w\s]|like\s+if\s+you\s+agree|comment\s+"yes"\s+if)\b/i },
  { label: 'lazy "Agree?" ending', pattern: /(?:^|[\n.!?]\s*)agree\?\s*$/i },
  { label: 'lazy "What do you think?" ending', pattern: /(?:^|[\n.!?]\s*)what\s+do\s+you\s+think\?\s*$/i }
];

const PREACHY_OR_MANIPULATIVE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'desperate engagement plea', pattern: /\b(?:please\s+(?:like|share|reply|engage|follow)|nobody\s+(?:reads|cares\s+about)\s+my\s+posts|algorithm\s+hates\s+me)\b/i },
  { label: 'judgmental/preachy framing', pattern: /\bif\s+you(?:'re|\s+are)\s+not\s+doing\s+this,?\s+you(?:'re|\s+are)\s+(?:lazy|failing|falling\s+behind)\b/i },
  { label: 'manipulative fear or guilt', pattern: /\b(?:you(?:'ll|\s+will)\s+regret\s+this\s+forever|don't\s+let\s+your\s+future\s+self\s+hate\s+you)\b/i },
  { label: 'fake scarcity or false urgency', pattern: /\b(?:only\s+\d+\s+spots?\s+left|price\s+doubles\s+at\s+midnight|act\s+now\s+before\s+it(?:'s|\s+is)\s+too\s+late)\b/i },
  { label: 'unsupported income promise', pattern: /\b(?:guaranteed\s+income|make\s+\$?\d+k\s+(?:a\s+month|per\s+month|overnight)\s+guaranteed|get\s+rich\s+quick)\b/i }
];

const UNSOLICITED_AD_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'ad-like urgency pitch', pattern: /\b(?:limited\s+time\s+offer|act\s+now|don't\s+miss\s+out|buy\s+now|sign\s+up\s+today\s+and\s+save|exclusive\s+discount)\b/i }
];

const CONCRETE_SPECIFICITY_RE =
  /\b(\d+|one|two|three|step|first|second|example|for example|say you|imagine|minute|hour|day|week|line|post|reply|hook|client|reader|audience|offer|product|draft|decision|mistake|sentence|problem|detail|foothold|workbook|beginner|expert|creator)\b/i;

/**
 * Verifies the Specificity Lock: the draft must include concrete person/situation/
 * decision/behavior/example/action/outcome language rather than pure vague abstractions.
 */
export function passesSpecificityLock(parts: string[]): boolean {
  const text = (Array.isArray(parts) ? parts : []).join("\n").trim();
  if (!text) return false;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 10) return false;
  const hasConcrete = CONCRETE_SPECIFICITY_RE.test(text);
  if (!hasConcrete) return false;
  // If it uses a vague cliché ("improve your mindset", "build your brand", "stay consistent")
  // it must ALSO provide concrete explanation/contrast (at least 16 words + specific example/action)
  if (VAGUE_WITHOUT_CONCRETE_RE.test(text) && words.length < 16) {
    return false;
  }
  return true;
}

/**
 * Detects hard quality defects that disqualify a candidate draft and trigger
 * automatic rewrite/repair before returning to the user.
 */
export function detectContentQualityDefects(
  parts: string[],
  options?: { isPromotionalRequest?: boolean }
): string[] {
  const text = (Array.isArray(parts) ? parts : []).join("\n").trim();
  if (!text) return ["Draft is empty."];

  const defects: string[] = [...detectEssayToneDefects(parts)];

  for (const rule of GENERIC_MOTIVATIONAL_PATTERNS) {
    if (rule.pattern.test(text)) {
      defects.push(`Contains ${rule.label}; replace with a concrete, practical observation or realistic positive reframe.`);
    }
  }
  for (const rule of FORCED_ENGAGEMENT_BAIT_PATTERNS) {
    if (rule.pattern.test(text)) {
      defects.push(`Contains ${rule.label}; earn shares and replies with a specific question, choice, or concrete take.`);
    }
  }
  for (const rule of PREACHY_OR_MANIPULATIVE_PATTERNS) {
    if (rule.pattern.test(text)) {
      defects.push(`Contains ${rule.label}; rewrite with genuine clarity, confidence, and peer-to-peer respect.`);
    }
  }
  if (!options?.isPromotionalRequest) {
    for (const rule of UNSOLICITED_AD_PATTERNS) {
      if (rule.pattern.test(text)) {
        defects.push(`Sounds like an unsolicited ad (${rule.label}); lead with useful insight instead of sales copy.`);
      }
    }
  }
  if (VAGUE_WITHOUT_CONCRETE_RE.test(text) && !passesSpecificityLock(parts)) {
    defects.push("Fails Specificity Lock: uses vague advice without explaining concretely what to do.");
  }

  return defects;
}

/**
 * Evaluates a draft against the centralized 6-category Solution-Led Quality Gate:
 * - Reader happiness & positive emotional shift: 25%
 * - Educational usefulness: 20%
 * - Solution path: 20%
 * - Inspiration & change: 15%
 * - Entertainment, shareability, & reply potential: 10%
 * - Offer fit & sales relevance: 10%
 *
 * Minimum bar: no category < 6/10, overall >= 8.0/10, passes Specificity Lock, zero hard defects.
 */
export function evaluateContentQualityRubric(
  draft: { hook?: string; singlePost?: string; threadParts?: string[] },
  options?: { isPromotionalRequest?: boolean }
): ContentQualityEvaluation {
  const parts =
    Array.isArray(draft.threadParts) && draft.threadParts.length > 0
      ? draft.threadParts.map((p) => String(p || "").trim()).filter(Boolean)
      : [String(draft.singlePost || draft.hook || "").trim()].filter(Boolean);

  if (parts.length === 0) {
    return {
      scores: {
        readerHappiness: 0,
        educationalUsefulness: 0,
        solutionPath: 0,
        inspirationAndChange: 0,
        engagementAndReply: 0,
        offerFitAndSales: 0
      },
      overall: 0,
      minCategoryScore: 0,
      passed: false,
      specificityLocked: false,
      hardDefects: ["Draft is empty."],
      signals: [],
      tip: "Add a specific opening line and useful solution path."
    };
  }

  const firstPart = parts[0];
  const hookLine = (draft.hook || firstPart.split(/\n+/)[0] || "").trim();
  const fullText = parts.join("\n\n");
  const words = fullText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const hardDefects = detectContentQualityDefects(parts, options);
  const specificityLocked = passesSpecificityLock(parts);
  const formulaic = detectFormulaicOpener(hookLine);
  const hasReplyPath = hasConversationTrigger(parts);
  const hasLineBreaks = parts.some((p) => p.includes("\n"));

  const hasContrastOrSurprise =
    /\b(instead of|not\s+[a-z]+,\s*but|everyone\s+[a-z]+|actually|turns out|weirdly|opposite|myth|reality|vs\.?|versus|stops|breaks|beats|don't\s+have|wasn't|cannot|rarely|better question|not louder|spiritually empty|one step behind)\b/i.test(fullText) ||
    /(?:\.|—|\n)\s*(?:but|yet|until|except|they\s+have|it\s+was|try:|not:)\b/i.test(fullText);

  const hasUsefulActionOrInsight =
    /\b(how to|because|here(?:'s| is) why|turns out|fix|swap|replace|test|try|use|ask|write|cut|keep|start with|stop|means|works when|reason|show|teach|solve|explain|useful|clearer|easier|lesson|gives you|comes from)\b/i.test(fullText);

  const hasSolutionNextStep =
    /\b(try|swap|cut|start with|started|show|add one|solve one|focus on|ask|pick one|fill in|next step|next time|publish|foothold|teach|give(?:s)?\s+(?:the\s+reader|them)|place\s+to\s+stand|choice|decision|works when|fix|use|build|explain|understand|instead)\b/i.test(fullText);

  const hasPositiveShiftOrReframe =
    /\b(easier|clearer|clarity|relief|confidence|possible|proof|faster path|next step|foothold|trust|connection|human|improved|useful|helps|solve|understand|understood|better|win|beats|start(?:s|ed)?|begins|goal|try|pick one|fill in|place\s+to\s+stand|choice|door|actually)\b/i.test(fullText);

  const hasHumanTone =
    /\b(i|you|your|we|they|their|people|creators|honestly|real|actually|funny|wild|weird|truth|feels)\b/i.test(fullText);

  const signals: string[] = [];
  const fixes: string[] = [];

  // 1. Reader Happiness & Positive Emotional Shift (25%)
  let readerHappiness = 6.5;
  if (hasPositiveShiftOrReframe && hasHumanTone) {
    readerHappiness += 1.5;
    signals.push("Positive emotional shift (clarity/relief/hope)");
  } else {
    fixes.push("Leave the reader with clearer relief, confidence, or a practical next step.");
  }
  if (hasUsefulActionOrInsight && detectEssayToneDefects(parts).length === 0) readerHappiness += 1.0;
  if (wordCount < 10) readerHappiness -= 2.0;
  if (PREACHY_OR_MANIPULATIVE_PATTERNS.some((r) => r.pattern.test(fullText))) readerHappiness -= 4.0;
  if (GENERIC_MOTIVATIONAL_PATTERNS.some((r) => r.pattern.test(fullText))) readerHappiness -= 3.0;

  // 2. Educational Usefulness (20%)
  let educationalUsefulness = 6.5;
  if (hasUsefulActionOrInsight) {
    educationalUsefulness += 1.5;
    signals.push("Clear educational takeaway");
  } else {
    fixes.push("Teach one concrete takeaway, explanation, or practical application.");
  }
  if (specificityLocked && wordCount >= 14) educationalUsefulness += 1.0;
  if (wordCount < 10) educationalUsefulness -= 2.0;
  if (GENERIC_MOTIVATIONAL_PATTERNS.some((r) => r.pattern.test(fullText))) educationalUsefulness -= 3.5;

  // 3. Solution Path (20%)
  let solutionPath = 6.0;
  if (hasSolutionNextStep) {
    solutionPath += 2.0;
    signals.push("Actionable solution path");
  } else {
    fixes.push("Show a realistic next step or solution path, not just the problem.");
  }
  if (specificityLocked) solutionPath += 1.0;
  else solutionPath -= 2.0;
  if (GENERIC_MOTIVATIONAL_PATTERNS.some((r) => r.pattern.test(fullText))) solutionPath -= 3.0;

  // 4. Inspiration & Believable Change (15%)
  let inspirationAndChange = 6.5;
  if (hasPositiveShiftOrReframe && specificityLocked) {
    inspirationAndChange += 2.0;
    signals.push("Believable progress & positive reframe");
  } else if (hasPositiveShiftOrReframe) {
    inspirationAndChange += 1.0;
  }
  if (GENERIC_MOTIVATIONAL_PATTERNS.some((r) => r.pattern.test(fullText))) inspirationAndChange -= 3.5;
  if (PREACHY_OR_MANIPULATIVE_PATTERNS.some((r) => r.pattern.test(fullText))) inspirationAndChange -= 3.5;

  // 5. Entertainment, Shareability & Reply Potential (10%)
  let engagementAndReply = 5.5;
  if (hasReplyPath) {
    engagementAndReply += 2.5;
    signals.push("Natural reply path");
  } else {
    fixes.push("Add a specific question, either/or choice, or invitation connected to the post.");
  }
  if (hasContrastOrSurprise) engagementAndReply += 1.0;
  if (hasLineBreaks && hookLine.length >= 16 && hookLine.length <= 135) engagementAndReply += 0.5;
  if (FORCED_ENGAGEMENT_BAIT_PATTERNS.some((r) => r.pattern.test(fullText))) engagementAndReply -= 3.5;
  if (detectEssayToneDefects(parts).length > 0) engagementAndReply -= 2.5;
  if (formulaic && !hasContrastOrSurprise) engagementAndReply -= 1.5;

  // 6. Offer Fit & Sales Relevance (10%)
  // Value-first posts without forced ads score strongly; unsolicited ad-speak or manipulation fails.
  let offerFitAndSales = 8.0;
  if (hasUsefulActionOrInsight && hasPositiveShiftOrReframe) offerFitAndSales += 0.5;
  if (!options?.isPromotionalRequest && UNSOLICITED_AD_PATTERNS.some((r) => r.pattern.test(fullText))) {
    offerFitAndSales -= 4.5;
  }
  if (PREACHY_OR_MANIPULATIVE_PATTERNS.some((r) => r.pattern.test(fullText))) {
    offerFitAndSales -= 4.5;
  }

  const clamp10 = (n: number) => Math.round(Math.max(1, Math.min(10, n)) * 10) / 10;
  const scores: QualityRubricScores = {
    readerHappiness: clamp10(readerHappiness),
    educationalUsefulness: clamp10(educationalUsefulness),
    solutionPath: clamp10(solutionPath),
    inspirationAndChange: clamp10(inspirationAndChange),
    engagementAndReply: clamp10(engagementAndReply),
    offerFitAndSales: clamp10(offerFitAndSales)
  };

  const overall =
    Math.round(
      (scores.readerHappiness * QUALITY_RUBRIC_WEIGHTS.readerHappiness +
        scores.educationalUsefulness * QUALITY_RUBRIC_WEIGHTS.educationalUsefulness +
        scores.solutionPath * QUALITY_RUBRIC_WEIGHTS.solutionPath +
        scores.inspirationAndChange * QUALITY_RUBRIC_WEIGHTS.inspirationAndChange +
        scores.engagementAndReply * QUALITY_RUBRIC_WEIGHTS.engagementAndReply +
        scores.offerFitAndSales * QUALITY_RUBRIC_WEIGHTS.offerFitAndSales) *
        10
    ) / 10;

  const minCategoryScore = Math.min(...Object.values(scores));
  const passed =
    hardDefects.length === 0 &&
    specificityLocked &&
    minCategoryScore >= QUALITY_RUBRIC_THRESHOLDS.minCategoryScore &&
    overall >= QUALITY_RUBRIC_THRESHOLDS.targetOverallScore;

  const tip =
    hardDefects[0] ||
    fixes[0] ||
    (passed
      ? "Hits the 8+/10 Solution-Led Happiness bar — publish and drop your First Reply right away."
      : "Sharpen the concrete solution step, positive reframe, or closing reply question.");

  return {
    scores,
    overall,
    minCategoryScore,
    passed,
    specificityLocked,
    hardDefects,
    signals,
    tip
  };
}

export function normalizeViralMode(raw: unknown): ViralMode {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "hot_take" || val === "relatable" || val === "story" || val === "spark_replies") {
    return val;
  }
  return "spark_replies";
}

export function normalizeQuickRewriteAction(raw: unknown): QuickRewriteAction {
  const val = String(raw || "").trim().toLowerCase();
  if (
    val === "spicier" ||
    val === "shorter" ||
    val === "more_replyable" ||
    val === "more_entertaining" ||
    val === "improve_discovery"
  ) {
    return val;
  }
  return "optimize";
}

export function getViralModeDirective(mode?: ViralMode | string): string {
  const normalized = normalizeViralMode(mode);
  switch (normalized) {
    case "hot_take":
      return "Viral Mode (HOT TAKE): Lead with a sharp, likable contrarian take + concrete solution reframe so readers want to agree or push back.";
    case "relatable":
      return "Viral Mode (RELATABLE): Capture a real everyday moment with sharp humor, relief, and one practical takeaway readers repost.";
    case "story":
      return "Viral Mode (STORY / VALUE): Open with a vivid hook, teach one practical lesson + next step, and land on an inspiring reply question (never invent fake stories).";
    case "spark_replies":
    default:
      return "Viral Mode (SPARK REPLIES): Follow Recognition -> Revelation -> Result -> Invitation to leave readers clearer and eager to reply.";
  }
}

export function getQuickRewriteInstruction(action?: QuickRewriteAction | string): string {
  const normalized = normalizeQuickRewriteAction(action);
  switch (normalized) {
    case "spicier":
      return "Rewrite this draft to be noticeably SPICIER and sharper: take a clearer, bolder stance, sharpen the contrast, cut hedging ('maybe', 'sometimes', 'it depends'), and leave the reader with a concrete next step and positive reframe while staying 100% factually truthful.";
    case "shorter":
      return "Rewrite this draft to be SHORTER and punchier: cut 30–45% of the words, strip every filler sentence, and distill it into 1–3 razor-sharp spoken-word lines that deliver clarity, a concrete takeaway, and a natural reply hook.";
    case "more_replyable":
      return "Rewrite this draft to maximize REPLIES on Meta Threads: keep the educational insight and solution step, tighten the setup, and transform the ending into an irresistible 5-second reply magnet (a specific either/or choice, fill-in-the-blank, experience prompt, or concrete question — never 'Thoughts?' or 'Agree?').";
    case "more_entertaining":
      return "Rewrite this draft to be MORE ENTERTAINING and better worded: upgrade bland verbs to vivid everyday language, improve rhythm and comedic/dramatic line-break timing, add warmth and voice energy so it makes the reader smile and feel understood, and preserve 100% factual truth.";
    case "improve_discovery":
      return "IMPROVE DISCOVERY rewrite: analyze the existing post's intended audience, clarify the core subject in the opening line, weave 1–2 natural searchable audience phrases only where they increase specificity, remove filler and repetition, preserve the creator's exact meaning, facts, and authentic voice, stay strictly <= characterLimit per part, and NEVER add hashtag blocks, robotic SEO jargon, fabricated stats, or internal metadata labels.";
    case "optimize":
    default:
      return "Apply the Solution-Led Happiness-First quality standard (Recognition -> Revelation -> Result -> Invitation; Reader Happiness 25%, Educational 20%, Solution Path 20%, Inspiration 15%, Engagement/Reply 10%, Offer Fit 10%): sharpen the hook, pass the Specificity Lock with a concrete example or next step, include a specific reply path, preserve factual accuracy, keep every part <= characterLimit, match hook to exact start of threadParts[0], and provide honest realistic 1-100 quality scores with one actionable tip.";
  }
}

/**
 * Safely sanitizes user-pasted "Write Like Me" voice samples.
 * Caps count and length to keep prompts fast and token-efficient.
 */
export function sanitizeVoiceSamples(rawSamples: unknown): string[] {
  let items: string[] = [];
  if (Array.isArray(rawSamples)) {
    items = rawSamples.map((s) => String(s || "").trim());
  } else if (typeof rawSamples === "string" && rawSamples.trim()) {
    items = rawSamples
      .split(/\n\s*---+\s*\n|\n{3,}/)
      .map((s) => s.trim());
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of items) {
    const normalized = item.replace(/\r\n/g, "\n").trim();
    if (normalized.length < 15) continue;
    const clipped = normalized.slice(0, 450);
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(clipped);
    if (cleaned.length >= 5) break;
  }
  return cleaned;
}

/**
 * Extracts the creator's highest-reply posts from synced Threads analytics
 * so the generator mirrors what actually sparks replies on their account.
 */
export function extractTopReplyExemplars(
  posts: Array<{
    text?: string;
    replies?: number;
    views?: number;
    reposts?: number;
    quotes?: number;
    likes?: number;
  }>,
  maxItems = 4
): TopReplyExemplar[] {
  if (!Array.isArray(posts) || posts.length === 0) return [];

  const scored = posts
    .map((p) => {
      const text = String(p?.text || "").replace(/\r\n/g, "\n").trim();
      const replies = Math.max(0, Number(p?.replies || 0));
      const views = Math.max(0, Number(p?.views || 0));
      const reposts = Math.max(0, Number(p?.reposts || 0));
      const quotes = Math.max(0, Number(p?.quotes || 0));
      const likes = Math.max(0, Number(p?.likes || 0));
      const conversationScore = replies * 8 + quotes * 6 + reposts * 5 + likes + views * 0.04;
      return { text, replies, views, reposts, likes, conversationScore };
    })
    .filter((p) => p.text.length >= 20 && (p.replies > 0 || p.views >= 30 || p.likes >= 3))
    .sort((a, b) => {
      if ((a.replies > 0) !== (b.replies > 0)) return a.replies > 0 ? -1 : 1;
      return b.conversationScore - a.conversationScore;
    });

  const seen = new Set<string>();
  const out: TopReplyExemplar[] = [];
  for (const item of scored) {
    const clipped = item.text.slice(0, 320);
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      text: clipped,
      replies: item.replies,
      views: item.views,
      reposts: item.reposts
    });
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Deterministic Reply-Magnet Score (0–100) backed by the centralized
 * Solution-Led Happiness-First 6-category quality gate.
 */
export function scoreReplyMagnet(
  draft: {
    hook?: string;
    singlePost?: string;
    threadParts?: string[];
  },
  options?: { isPromotionalRequest?: boolean }
): ReplyMagnetScoreResult {
  const evalResult = evaluateContentQualityRubric(draft, options);
  const score = Math.max(20, Math.min(99, Math.round(evalResult.overall * 10)));
  const tier: ReplyMagnetScoreResult["tier"] =
    evalResult.passed || score >= 82
      ? "Viral Magnet"
      : score >= 68
        ? "Strong"
        : "Needs Punch";

  return {
    score,
    tier,
    signals: evalResult.signals,
    tip: evalResult.tip
  };
}
