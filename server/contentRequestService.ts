import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import { analyzeDiscoverability } from "./smartSeo/smartSEOService";
import {
  CONTENT_REQUEST_GOALS,
  type ContentRequestDestination,
  type ContentRequestGoal,
  type ContentRequestInput,
  type ContentRequestRecord,
  type ContentRequestRefinement,
  type DailyContentRequest,
  type ThirtyDayCampaignPlan,
  type ThirtyDayCategory,
} from "../src/types/contentRequest";

export interface ContentRequestStore {
  listRequests(uid: string): Promise<ContentRequestRecord[]>;
  saveRequest(uid: string, record: ContentRequestRecord): Promise<ContentRequestRecord>;
  deleteRequest(uid: string, id: string): Promise<boolean>;
  listCampaigns(uid: string): Promise<ThirtyDayCampaignPlan[]>;
  getCampaign(uid: string, id: string): Promise<ThirtyDayCampaignPlan | null>;
  saveCampaign(uid: string, plan: ThirtyDayCampaignPlan): Promise<ThirtyDayCampaignPlan>;
  deleteCampaign(uid: string, id: string): Promise<boolean>;
}

export function createInMemoryContentRequestStore(): ContentRequestStore {
  const requests = new Map<string, Map<string, ContentRequestRecord>>();
  const campaigns = new Map<string, Map<string, ThirtyDayCampaignPlan>>();
  const reqMap = (uid: string) => {
    let m = requests.get(uid);
    if (!m) { m = new Map(); requests.set(uid, m); }
    return m;
  };
  const campMap = (uid: string) => {
    let m = campaigns.get(uid);
    if (!m) { m = new Map(); campaigns.set(uid, m); }
    return m;
  };
  return {
    async listRequests(uid) {
      return Array.from(reqMap(uid).values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async saveRequest(uid, record) {
      reqMap(uid).set(record.id, record);
      return record;
    },
    async deleteRequest(uid, id) {
      return reqMap(uid).delete(id);
    },
    async listCampaigns(uid) {
      return Array.from(campMap(uid).values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async getCampaign(uid, id) {
      return campMap(uid).get(id) || null;
    },
    async saveCampaign(uid, plan) {
      campMap(uid).set(plan.id, plan);
      return plan;
    },
    async deleteCampaign(uid, id) {
      return campMap(uid).delete(id);
    },
  };
}

export function createFirestoreContentRequestStore(db: Firestore): ContentRequestStore {
  const reqCol = (uid: string) => db.collection("users").doc(uid).collection("content_requests");
  const campCol = (uid: string) => db.collection("users").doc(uid).collection("thirty_day_campaigns");
  return {
    async listRequests(uid) {
      const snap = await reqCol(uid).orderBy("updatedAt", "desc").limit(100).get();
      return snap.docs.map(d => d.data() as ContentRequestRecord);
    },
    async saveRequest(uid, record) {
      await reqCol(uid).doc(record.id).set(record, { merge: true });
      return record;
    },
    async deleteRequest(uid, id) {
      await reqCol(uid).doc(id).delete();
      return true;
    },
    async listCampaigns(uid) {
      const snap = await campCol(uid).orderBy("updatedAt", "desc").limit(50).get();
      return snap.docs.map(d => d.data() as ThirtyDayCampaignPlan);
    },
    async getCampaign(uid, id) {
      const snap = await campCol(uid).doc(id).get();
      return snap.exists ? (snap.data() as ThirtyDayCampaignPlan) : null;
    },
    async saveCampaign(uid, plan) {
      await campCol(uid).doc(plan.id).set(plan, { merge: true });
      return plan;
    },
    async deleteCampaign(uid, id) {
      await campCol(uid).doc(id).delete();
      return true;
    },
  };
}

export function selectBestDestination(
  requested: ContentRequestDestination,
  roughIdea: string,
  goal: ContentRequestGoal
): Exclude<ContentRequestDestination, "auto"> {
  if (requested !== "auto") return requested;
  const lower = roughIdea.toLowerCase();
  if (/\b(seo|blog|article|guide|long[- ]form|how[- ]to guide)\b/.test(lower)) return "article_generator";
  if (/\b(image|visual|graphic|photo|thumbnail|carousel design|poster)\b/.test(lower)) return "image_generator";
  if (/\b(dm|direct message|inbox|cold message|reply to message)\b/.test(lower)) return "dm_responder";
  if (/\b(comment reply|reply to comment|comment responder)\b/.test(lower)) return "comment_responder";
  if (/\b(launch|30[- ]day|campaign|multi[- ]channel|sequence)\b/.test(lower)) return "campaign_generator";
  if (goal === "educate_customers" && lower.length > 140) return "article_generator";
  return "post_generator";
}

function tokenize(text: string): Set<string> {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 4)
  );
}

/**
 * Compares a candidate request against existing saved requests/campaigns/posts
 * and returns duplicate warnings when Jaccard similarity >= 0.45.
 */
export function detectDuplicateRequests(
  candidateText: string,
  existingItems: Array<{ label: string; text: string }>
): string[] {
  const candTokens = tokenize(candidateText);
  if (candTokens.size === 0) return [];
  const warnings: string[] = [];
  for (const item of existingItems) {
    const otherTokens = tokenize(item.text);
    if (otherTokens.size === 0) continue;
    let overlap = 0;
    for (const t of candTokens) {
      if (otherTokens.has(t)) overlap++;
    }
    const union = candTokens.size + otherTokens.size - overlap;
    const similarity = union > 0 ? overlap / union : 0;
    if (similarity >= 0.45) {
      warnings.push(
        `Similar angle already exists in "${item.label}" (${Math.round(similarity * 100)}% overlap). Consider choosing a fresh angle.`
      );
    }
  }
  return warnings.slice(0, 3);
}

function goalLabel(goal: ContentRequestGoal): string {
  return CONTENT_REQUEST_GOALS.find(g => g.id === goal)?.label || "Start conversations";
}

export function buildFallbackContentRequest(
  input: ContentRequestInput,
  existingTexts: Array<{ label: string; text: string }> = []
): ContentRequestRecord {
  const now = new Date().toISOString();
  const resolvedDestination = selectBestDestination(input.destination, input.roughIdea, input.contentGoal);
  const topic = input.roughIdea.trim();
  const audience = input.audience?.trim() || "creators and solo business owners";
  const problem =
    input.mainProblem?.trim() ||
    `struggling to turn "${topic}" into clear, repeatable action without feeling overwhelmed`;
  const transformation =
    input.desiredTransformation?.trim() ||
    `gain clarity on ${topic}, take one practical next step today, and feel confident about progress`;
  const offer = input.offer?.trim();
  const tone = input.tone?.trim() || "conversational, specific, grounded, and human";
  const cta =
    input.cta?.trim() ||
    (offer
      ? `Invite readers who want help with ${topic} to explore ${offer} naturally`
      : `End with a specific question asking how the reader handles ${topic} right now`);

  const finalRequest = [
    `Create ${resolvedDestination.replace(/_/g, " ")} content for ${audience} focused on "${topic}".`,
    `Address the concrete problem: ${problem}.`,
    `Teach one practical workflow or insight that helps the reader ${transformation}.`,
    `Keep the voice ${tone}, avoid generic motivational filler or unsupported claims,`,
    offer ? `position ${offer} only where it genuinely solves the problem,` : "",
    `and close with this direction: ${cta}.`,
  ]
    .filter(Boolean)
    .join(" ");

  const duplicateWarnings = detectDuplicateRequests(`${topic} ${finalRequest}`, existingTexts);

  return {
    id: `req-${randomUUID().slice(0, 12)}`,
    status: "draft",
    favorite: false,
    resolvedDestination,
    requestTitle: `${goalLabel(input.contentGoal)}: ${topic.slice(0, 64)}`,
    primaryObjective: goalLabel(input.contentGoal),
    targetAudience: audience,
    coreTopic: topic,
    audienceProblem: problem,
    desiredTransformation: transformation,
    mainMessage: `Clear progress with ${topic} comes from one repeatable, concrete habit instead of vague advice.`,
    contentDirection: `Open with a recognizable moment around ${topic}, explain why the usual approach stalls, give one actionable step, and invite a real reply.`,
    suggestedAngles: [
      `Common mistake people make with ${topic} and the specific correction`,
      `A real decision framework for applying ${topic} in 15 minutes`,
      `What changes when ${audience} simplify ${topic} down to one repeatable step`,
    ],
    voiceAndTone: tone,
    requiredPoints: [
      `One concrete situation or example tied to ${topic}`,
      `One actionable next step the reader can apply immediately`,
      ...(input.thingsToInclude ? [input.thingsToInclude.trim()] : []),
    ],
    thingsToAvoid: [
      "Generic motivational filler",
      "Unsupported statistics or fake testimonials",
      "Empty engagement bait like 'Thoughts?' or 'Agree?'",
      "Cold salesperson tone",
      ...(input.thingsToAvoid ? [input.thingsToAvoid.trim()] : []),
    ],
    ctaDirection: cta,
    conversationDirection: `Ask a concrete either/or or personal-experience question about ${topic} that takes 10 seconds to answer.`,
    qualityRequirements: [
      "Specific, human, and immediately useful",
      "No invented claims, testimonials, or numbers",
      "Natural transition into conversation or relevant offer",
    ],
    finalRequest,
    duplicateWarnings,
    createdAt: now,
    updatedAt: now,
  };
}

export async function generateStructuredContentRequest(
  input: ContentRequestInput,
  existingTexts: Array<{ label: string; text: string }> = []
): Promise<ContentRequestRecord> {
  const fallback = buildFallbackContentRequest(input, existingTexts);
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const seoIdeaPlan = analyzeDiscoverability({
      topic: input.roughIdea,
      contentRequest: input.mainProblem || input.roughIdea,
      audience: input.audience,
      productsOrServices: input.offer,
      desiredOutcome: input.desiredTransformation,
      writingStyle: input.tone,
      workflow: "idea_generator",
    });
    const prompt = [
      "You are the ThreadsWorks Content Request Architect.",
      "Turn the user's rough idea and Creator Context into ONE crisp, specific, ready-to-run content request.",
      seoIdeaPlan.enabled ? seoIdeaPlan.promptDirective : "",
      "Rules:",
      "- Never generate vague instructions like 'Write engaging content about my business'.",
      "- Do NOT specify a post count in the finalRequest (the receiving generator controls quantity).",
      "- Avoid generic motivational filler, unsupported claims, fake testimonials, or invented statistics.",
      "- Make the finalRequest concrete, actionable, conversational, and directly executable by the destination generator.",
      wrapUntrustedUserSource("content_request_input", JSON.stringify(input)),
    ].filter(Boolean).join("\n");

    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              requestTitle: { type: Type.STRING },
              primaryObjective: { type: Type.STRING },
              targetAudience: { type: Type.STRING },
              coreTopic: { type: Type.STRING },
              audienceProblem: { type: Type.STRING },
              desiredTransformation: { type: Type.STRING },
              mainMessage: { type: Type.STRING },
              contentDirection: { type: Type.STRING },
              suggestedAngles: { type: Type.ARRAY, items: { type: Type.STRING } },
              voiceAndTone: { type: Type.STRING },
              requiredPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              thingsToAvoid: { type: Type.ARRAY, items: { type: Type.STRING } },
              ctaDirection: { type: Type.STRING },
              conversationDirection: { type: Type.STRING },
              qualityRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
              finalRequest: { type: Type.STRING },
            },
            required: [
              "requestTitle",
              "primaryObjective",
              "targetAudience",
              "coreTopic",
              "audienceProblem",
              "desiredTransformation",
              "mainMessage",
              "contentDirection",
              "suggestedAngles",
              "voiceAndTone",
              "requiredPoints",
              "thingsToAvoid",
              "ctaDirection",
              "conversationDirection",
              "qualityRequirements",
              "finalRequest",
            ],
          },
        },
      },
      2
    );

    const parsed = JSON.parse(res.text || "{}") as Partial<ContentRequestRecord>;
    const merged: ContentRequestRecord = {
      ...fallback,
      requestTitle: parsed.requestTitle?.trim() || fallback.requestTitle,
      primaryObjective: parsed.primaryObjective?.trim() || fallback.primaryObjective,
      targetAudience: parsed.targetAudience?.trim() || fallback.targetAudience,
      coreTopic: parsed.coreTopic?.trim() || fallback.coreTopic,
      audienceProblem: parsed.audienceProblem?.trim() || fallback.audienceProblem,
      desiredTransformation: parsed.desiredTransformation?.trim() || fallback.desiredTransformation,
      mainMessage: parsed.mainMessage?.trim() || fallback.mainMessage,
      contentDirection: parsed.contentDirection?.trim() || fallback.contentDirection,
      suggestedAngles: parsed.suggestedAngles?.length ? parsed.suggestedAngles.slice(0, 5) : fallback.suggestedAngles,
      voiceAndTone: parsed.voiceAndTone?.trim() || fallback.voiceAndTone,
      requiredPoints: parsed.requiredPoints?.length ? parsed.requiredPoints.slice(0, 6) : fallback.requiredPoints,
      thingsToAvoid: parsed.thingsToAvoid?.length ? parsed.thingsToAvoid.slice(0, 6) : fallback.thingsToAvoid,
      ctaDirection: parsed.ctaDirection?.trim() || fallback.ctaDirection,
      conversationDirection: parsed.conversationDirection?.trim() || fallback.conversationDirection,
      qualityRequirements: parsed.qualityRequirements?.length
        ? parsed.qualityRequirements.slice(0, 5)
        : fallback.qualityRequirements,
      finalRequest: parsed.finalRequest?.trim() || fallback.finalRequest,
    };
    merged.duplicateWarnings = detectDuplicateRequests(`${merged.coreTopic} ${merged.finalRequest}`, existingTexts);
    return merged;
  } catch {
    return fallback;
  }
}

const REFINEMENT_DIRECTIONS: Record<ContentRequestRefinement, string> = {
  more_specific: "Sharpen the request with one concrete scenario, specific audience detail, and measurable practical step.",
  more_conversational: "Make the voice warmer, peer-to-peer, and centered on sparking genuine back-and-forth replies.",
  more_educational: "Emphasize teaching one clear step-by-step method, mental model, or correction readers can apply immediately.",
  more_entertaining: "Add contrast, surprise, relatable recognition, or a memorable analogy without forced jokes.",
  more_inspiring: "Highlight realistic momentum, relief, and believable progress without generic motivational clichés.",
  more_sales_focused: "Strengthen the natural bridge from the reader's problem to the creator's offer with low-pressure clarity.",
  more_personal: "Anchor the request in a grounded first-person observation, lesson learned, or behind-the-scenes moment.",
};

export async function refineContentRequest(
  record: ContentRequestRecord,
  refinement: ContentRequestRefinement
): Promise<ContentRequestRecord> {
  const directive = REFINEMENT_DIRECTIONS[refinement] || REFINEMENT_DIRECTIONS.more_specific;
  const fallback: ContentRequestRecord = {
    ...record,
    voiceAndTone: `${record.voiceAndTone}; refined to be ${refinement.replace(/_/g, " ")}`,
    finalRequest: `${record.finalRequest} Refinement focus: ${directive}`,
    updatedAt: new Date().toISOString(),
  };
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "Refine this ThreadsWorks Content Request according to the requested adjustment while preserving all verified facts and Creator Context.",
          `Adjustment: ${directive}`,
          wrapUntrustedUserSource("existing_request", JSON.stringify(record)),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mainMessage: { type: Type.STRING },
              contentDirection: { type: Type.STRING },
              voiceAndTone: { type: Type.STRING },
              ctaDirection: { type: Type.STRING },
              conversationDirection: { type: Type.STRING },
              finalRequest: { type: Type.STRING },
            },
            required: ["mainMessage", "contentDirection", "voiceAndTone", "ctaDirection", "conversationDirection", "finalRequest"],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as Partial<ContentRequestRecord>;
    return {
      ...record,
      mainMessage: parsed.mainMessage?.trim() || fallback.mainMessage,
      contentDirection: parsed.contentDirection?.trim() || fallback.contentDirection,
      voiceAndTone: parsed.voiceAndTone?.trim() || fallback.voiceAndTone,
      ctaDirection: parsed.ctaDirection?.trim() || fallback.ctaDirection,
      conversationDirection: parsed.conversationDirection?.trim() || fallback.conversationDirection,
      finalRequest: parsed.finalRequest?.trim() || fallback.finalRequest,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

interface ArcDayBlueprint {
  category: ThirtyDayCategory;
  phase: string;
  angleTemplate: (seed: string, audience: string, offer: string) => string;
  mode: string;
  generator: Exclude<ContentRequestDestination, "auto">;
}

const THIRTY_DAY_ARC: ArcDayBlueprint[] = [
  { category: "Education", phase: "Establish problem", angleTemplate: (s, a) => `Why ${a} keep getting stuck on ${s} (the hidden root cause)`, mode: "Practical insight", generator: "post_generator" },
  { category: "Personal story", phase: "Build recognition", angleTemplate: (s) => `The turning point that changed how I approach ${s}`, mode: "Short story", generator: "post_generator" },
  { category: "Question", phase: "Spark conversation", angleTemplate: (s, a) => `The single hardest part of ${s} for ${a} right now`, mode: "Either/or question", generator: "post_generator" },
  { category: "Myth", phase: "Shift perspective", angleTemplate: (s) => `The popular myth about ${s} that quietly slows progress`, mode: "Myth vs reality", generator: "post_generator" },
  { category: "Framework", phase: "Teach solution", angleTemplate: (s) => `A 3-step repeatable workflow to make ${s} feel lighter`, mode: "Mini-framework", generator: "article_generator" },
  { category: "Mistake", phase: "Teach correction", angleTemplate: (s) => `One common ${s} mistake that costs trust—and the 5-minute fix`, mode: "Mistake & correction", generator: "post_generator" },
  { category: "Behind the scenes", phase: "Build trust", angleTemplate: (s) => `How I actually organize my weekly ${s} routine in real life`, mode: "Visual breakdown", generator: "image_generator" },
  { category: "Opinion", phase: "New perspective", angleTemplate: (s) => `A counterintuitive belief about ${s} that saves hours every week`, mode: "Counterintuitive opinion", generator: "post_generator" },
  { category: "Conversation starter", phase: "Deepen dialogue", angleTemplate: (s) => `Two competing ways to handle ${s}—which side are you on?`, mode: "Debate prompt", generator: "post_generator" },
  { category: "Education", phase: "Teach concept", angleTemplate: (s, a) => `How ${a} can measure real momentum in ${s} without vanity metrics`, mode: "Checklist", generator: "post_generator" },
  { category: "Case example", phase: "Show proof", angleTemplate: (s) => `A realistic before-and-after example of simplifying ${s}`, mode: "Walkthrough", generator: "post_generator" },
  { category: "Encouragement", phase: "Build belief", angleTemplate: (s, a) => `Why ${a} are closer to a breakthrough with ${s} than they think`, mode: "Grounded reframe", generator: "post_generator" },
  { category: "Community-building", phase: "Connect audience", angleTemplate: (s) => `Invite peers to share one ${s} win or lesson from this week`, mode: "Community thread", generator: "comment_responder" },
  { category: "Framework", phase: "Deep guide", angleTemplate: (s, a) => `The complete beginner-friendly guide to ${s} for ${a}`, mode: "Evergreen guide", generator: "article_generator" },
  { category: "Offer-related content", phase: "Soft offer bridge", angleTemplate: (s, _a, o) => `How ${o} removes the friction around ${s} without extra busywork`, mode: "Solution-led showcase", generator: "post_generator" },
  { category: "Objection handling", phase: "Address hesitation", angleTemplate: (s) => `What if you feel like you don't have enough time for ${s}?`, mode: "Objection reframe", generator: "post_generator" },
  { category: "Personal story", phase: "Relatable lesson", angleTemplate: (s) => `An honest setback with ${s} and the exact adjustment that worked`, mode: "Lesson story", generator: "post_generator" },
  { category: "Mistake", phase: "Precision fix", angleTemplate: (s) => `Why overcomplicating ${s} kills consistency—and what to cut first`, mode: "Simplification", generator: "post_generator" },
  { category: "Question", phase: "Audience research", angleTemplate: (s) => `Fill-in-the-blank: The one thing that would make ${s} easier for me is ___`, mode: "Fill-in-the-blank", generator: "post_generator" },
  { category: "Education", phase: "Visual asset", angleTemplate: (s) => `A clean one-glance visual summary of the ${s} system`, mode: "Branded graphic", generator: "image_generator" },
  { category: "Opinion", phase: "Authority stance", angleTemplate: (s) => `Why consistency in ${s} beats occasional intensity every single time`, mode: "Perspective", generator: "post_generator" },
  { category: "Case example", phase: "Practical application", angleTemplate: (s, a) => `How a busy ${a} can execute ${s} in 20 minutes a day`, mode: "Real-world example", generator: "post_generator" },
  { category: "Objection handling", phase: "Build confidence", angleTemplate: (s) => `Why people hesitate before investing in ${s}—and how to evaluate fit`, mode: "Transparent breakdown", generator: "dm_responder" },
  { category: "Behind the scenes", phase: "Show craft", angleTemplate: (s) => `The tools, prompts, and habits behind my ${s} workflow`, mode: "Process peek", generator: "post_generator" },
  { category: "Myth", phase: "Challenge assumption", angleTemplate: (s) => `You don't need a massive audience to win with ${s}—here's why`, mode: "Myth bust", generator: "post_generator" },
  { category: "Offer-related content", phase: "Present offer", angleTemplate: (s, _a, o) => `Who ${o} is built for (and who should skip it) when solving ${s}`, mode: "Honest invitation", generator: "campaign_generator" },
  { category: "Conversation starter", phase: "Engage replies", angleTemplate: (s) => `Ask readers for one real example of ${s} that inspired them lately`, mode: "Example prompt", generator: "post_generator" },
  { category: "Framework", phase: "Reinforce transformation", angleTemplate: (s) => `The 7-day reset plan to get back on track with ${s}`, mode: "Action plan", generator: "article_generator" },
  { category: "Encouragement", phase: "Momentum", angleTemplate: (s) => `Small compounding wins in ${s} that look invisible until they click`, mode: "Positive shift", generator: "post_generator" },
  { category: "Offer-related content", phase: "Clear action path", angleTemplate: (s, _a, o) => `Your simple next step to turn ${s} into a repeatable system with ${o}`, mode: "Clear invitation", generator: "post_generator" },
];

export interface ThirtyDayCampaignInput {
  seedWord: string;
  audience?: string;
  offer?: string;
  expertise?: string;
  desiredTransformation?: string;
  objective?: ContentRequestGoal;
  tone?: string;
  cta?: string;
}

export function buildSingleDayRequest(
  dayNumber: number,
  seedWord: string,
  audience: string,
  offer: string,
  tone: string,
  cta: string,
  customAngle?: string,
  existingTexts: Array<{ label: string; text: string }> = []
): DailyContentRequest {
  const blueprint = THIRTY_DAY_ARC[(dayNumber - 1) % THIRTY_DAY_ARC.length];
  const angle = customAngle?.trim() || blueprint.angleTemplate(seedWord, audience, offer);
  const finalRequest = `Create a ${tone} ${blueprint.mode.toLowerCase()} (${blueprint.category}) for ${audience} focused on "${angle}". Connect directly to "${seedWord}", teach one concrete, practical takeaway without generic filler or unsupported claims, and close by inviting a genuine reply${
    blueprint.category === "Offer-related content" ? ` while naturally positioning ${offer} (${cta})` : ""
  }.`;
  const dupes = detectDuplicateRequests(`${angle} ${finalRequest}`, existingTexts);
  return {
    id: `day-${dayNumber}-${randomUUID().slice(0, 8)}`,
    dayNumber,
    category: blueprint.category,
    contentObjective: blueprint.phase,
    uniqueAngle: angle,
    contentMode: blueprint.mode,
    hookDirection: `Open with a specific, recognizable observation about "${angle.slice(0, 75)}"`,
    coreLesson: `Give one concrete behavior, decision, or step tied to ${seedWord} that ${audience} can use today.`,
    conversationGoal: `Invite ${audience} to reply with their real experience or choice regarding ${seedWord}.`,
    ctaDirection:
      blueprint.category === "Offer-related content"
        ? cta
        : `Low-pressure reply prompt tied to Day ${dayNumber}'s specific angle`,
    recommendedGenerator: blueprint.generator,
    finalRequest,
    approved: false,
    status: "draft",
    ...(dupes.length ? { duplicateWarning: dupes[0] } : {}),
  };
}

export function buildThirtyDayCampaign(
  input: ThirtyDayCampaignInput,
  existingTexts: Array<{ label: string; text: string }> = []
): ThirtyDayCampaignPlan {
  const now = new Date().toISOString();
  const seed = input.seedWord.trim();
  const audience = input.audience?.trim() || "creators and solo entrepreneurs";
  const offer = input.offer?.trim() || "your flagship offer";
  const tone = input.tone?.trim() || "conversational, helpful, grounded";
  const objective = input.objective || "start_conversations";
  const cta = input.cta?.trim() || `Invite interested readers to reply or explore ${offer}`;
  const transformation =
    input.desiredTransformation?.trim() ||
    `move from inconsistent effort around ${seed} to a clear, repeatable system that builds trust and opportunities`;

  const days: DailyContentRequest[] = [];
  for (let d = 1; d <= 30; d++) {
    days.push(buildSingleDayRequest(d, seed, audience, offer, tone, cta, undefined, existingTexts));
  }

  return {
    id: `camp30-${randomUUID().slice(0, 12)}`,
    seedWord: seed,
    campaignTitle: `30 Days of ${seed}`,
    centralCampaignIdea: `A 30-day multi-format content arc turning "${seed}" into practical education, real conversations, and natural demand for ${offer}.`,
    targetAudience: audience,
    audienceProblem: `${audience} know "${seed}" matters, but struggle to turn it into clear daily actions and consistent conversations.`,
    desiredTransformation: transformation,
    corePromise: `30 distinct, non-repetitive daily angles that educate, engage, and build natural trust around ${seed}.`,
    mainContentPillars: [
      `Clarity & fundamentals of ${seed}`,
      `Common mistakes, myths & practical frameworks for ${seed}`,
      `Real stories, behind-the-scenes proof & community conversations`,
      `Objection handling & natural bridge to ${offer}`,
    ],
    recommendedCtaDirection: cta,
    objective,
    tone,
    status: "draft",
    days,
    createdAt: now,
    updatedAt: now,
  };
}

export async function generateThirtyDayCampaign(
  input: ThirtyDayCampaignInput,
  existingTexts: Array<{ label: string; text: string }> = []
): Promise<ThirtyDayCampaignPlan> {
  const base = buildThirtyDayCampaign(input, existingTexts);
  if (!process.env.GEMINI_API_KEY) return base;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "You are the ThreadsWorks 30-Day Campaign Architect.",
          "Refine the campaign brief and pillars for this one-word 30-day campaign seed so it feels sharply tailored to the creator's audience and offer.",
          "Never invent statistics, fake testimonials, or unsupported claims.",
          wrapUntrustedUserSource("thirty_day_seed", JSON.stringify(input)),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              campaignTitle: { type: Type.STRING },
              centralCampaignIdea: { type: Type.STRING },
              audienceProblem: { type: Type.STRING },
              desiredTransformation: { type: Type.STRING },
              corePromise: { type: Type.STRING },
              mainContentPillars: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedCtaDirection: { type: Type.STRING },
            },
            required: [
              "campaignTitle",
              "centralCampaignIdea",
              "audienceProblem",
              "desiredTransformation",
              "corePromise",
              "mainContentPillars",
              "recommendedCtaDirection",
            ],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as Partial<ThirtyDayCampaignPlan>;
    return {
      ...base,
      campaignTitle: parsed.campaignTitle?.trim() || base.campaignTitle,
      centralCampaignIdea: parsed.centralCampaignIdea?.trim() || base.centralCampaignIdea,
      audienceProblem: parsed.audienceProblem?.trim() || base.audienceProblem,
      desiredTransformation: parsed.desiredTransformation?.trim() || base.desiredTransformation,
      corePromise: parsed.corePromise?.trim() || base.corePromise,
      mainContentPillars: parsed.mainContentPillars?.length
        ? parsed.mainContentPillars.slice(0, 6)
        : base.mainContentPillars,
      recommendedCtaDirection: parsed.recommendedCtaDirection?.trim() || base.recommendedCtaDirection,
    };
  } catch {
    return base;
  }
}
