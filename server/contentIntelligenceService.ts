/**
 * Content Intelligence & Reusable Campaign Planning Service (Prompt 20)
 *
 * Strengthens existing Creator Context, Content Engine, Post Art, and Scheduler without
 * building a duplicate generation engine:
 * - Goal-driven weekly plans & reusable campaign templates (reproducible via idempotency keys)
 * - Context-aware drafting via `resolveSharedContext` (strictly respecting exclusions & opt-out)
 * - Subjective content quality rubric (specificity, usefulness, voice, variety, hooks, CTA)
 *   explicitly separated from measured analytics (zero fake virality scores)
 * - Centralized per-channel limits (Threads 500-char parts, optional Instagram draft-only with
 *   no implied external publishing, X 280, LinkedIn 3000)
 * - Reusable brand art prompt library & bounded image retry/cost controls
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { resolveSharedContext } from "./sharedIntelligenceResolver";
import { emitDomainEvent } from "./domainEventService";

export const CONTENT_CAMPAIGNS_COLLECTION = "content_intelligence_campaigns";
export const BRAND_ART_PROMPTS_COLLECTION = "content_brand_art_prompts";

export type SupportedDraftChannel = "threads" | "instagram" | "x" | "linkedin";
export type CampaignGoal =
  | "audience_growth"
  | "lead_magnet"
  | "offer_launch"
  | "authority_education"
  | "conversation_starters";

export const CHANNEL_LIMITS: Record<
  SupportedDraftChannel,
  { maxCharsPerPart: number; maxParts: number; externalPublishingSupported: boolean; note: string }
> = {
  threads: {
    maxCharsPerPart: 500,
    maxParts: 20,
    externalPublishingSupported: true,
    note: "Threads supports single posts and multi-part threads up to 500 characters per part."
  },
  instagram: {
    maxCharsPerPart: 2200,
    maxParts: 1,
    externalPublishingSupported: false,
    note: "Instagram drafts are copy-ready only; automatic external Instagram publishing is not enabled."
  },
  x: {
    maxCharsPerPart: 280,
    maxParts: 10,
    externalPublishingSupported: false,
    note: "X drafts are copy-ready only; automatic external X publishing is not enabled."
  },
  linkedin: {
    maxCharsPerPart: 3000,
    maxParts: 1,
    externalPublishingSupported: false,
    note: "LinkedIn drafts are copy-ready only; automatic external LinkedIn publishing is not enabled."
  }
};

export interface ContentCampaignTemplate {
  id: string;
  label: string;
  goal: CampaignGoal;
  recommendedDays: number;
  summary: string;
  slotStructure: Array<{
    dayOffset: number;
    angle: "story" | "mechanism" | "objection" | "checklist" | "conversation" | "offer_invite";
    promptFocus: string;
  }>;
}

export const CONTENT_CAMPAIGN_TEMPLATES: readonly ContentCampaignTemplate[] = [
  {
    id: "weekly_first_sale_sprint",
    label: "7-Day First Sale Momentum Plan",
    goal: "offer_launch",
    recommendedDays: 7,
    summary: "Balances useful teaching, authentic conversations, and one clear offer invitation without repetitive hype.",
    slotStructure: [
      { dayOffset: 0, angle: "mechanism", promptFocus: "Explain one clear mechanism behind the outcome your offer delivers." },
      { dayOffset: 1, angle: "conversation", promptFocus: "Ask one grounded, neutral question that invites readers to share their current approach." },
      { dayOffset: 2, angle: "checklist", promptFocus: "Share a 3-step actionable checklist readers can finish in 15 minutes." },
      { dayOffset: 3, angle: "story", promptFocus: "Walk through a real lesson or workflow improvement from your own work." },
      { dayOffset: 4, angle: "objection", promptFocus: "Address one common practical trade-off honestly without guarantees." },
      { dayOffset: 5, angle: "mechanism", promptFocus: "Show a concrete before/after process comparison." },
      { dayOffset: 6, angle: "offer_invite", promptFocus: "Invite interested readers to view your offer or free lead magnet with a clear next step." }
    ]
  },
  {
    id: "weekly_lead_magnet_capture",
    label: "4-Post Lead Magnet Discovery Plan",
    goal: "lead_magnet",
    recommendedDays: 7,
    summary: "Connects practical daily posts directly to a consent-based FunnelWorks lead magnet.",
    slotStructure: [
      { dayOffset: 0, angle: "checklist", promptFocus: "Highlight one quick win inside the free resource." },
      { dayOffset: 2, angle: "mechanism", promptFocus: "Explain why most creators overcomplicate this workflow." },
      { dayOffset: 4, angle: "conversation", promptFocus: "Ask which part of the process takes readers the longest." },
      { dayOffset: 6, angle: "offer_invite", promptFocus: "Share the free resource link with transparent expectations." }
    ]
  },
  {
    id: "weekly_authority_builder",
    label: "5-Post Authority & Trust Plan",
    goal: "authority_education",
    recommendedDays: 7,
    summary: "Builds peer-to-peer authority using specific observations and practical takeaways.",
    slotStructure: [
      { dayOffset: 0, angle: "mechanism", promptFocus: "Break down one repeatable system you actually use." },
      { dayOffset: 1, angle: "story", promptFocus: "Share one specific experiment and what you observed." },
      { dayOffset: 3, angle: "checklist", promptFocus: "Provide a scannable decision framework." },
      { dayOffset: 4, angle: "objection", promptFocus: "Clarify one misconception with calm, objective evidence." },
      { dayOffset: 6, angle: "conversation", promptFocus: "Invite peers to compare notes on their workflow." }
    ]
  }
];

export interface BrandArtPromptTemplate {
  id: string;
  label: string;
  aspectRatio: "1:1" | "4:5" | "16:10";
  styleDirection: string;
  promptBlueprint: string;
}

export const BRAND_ART_PROMPT_TEMPLATES: readonly BrandArtPromptTemplate[] = [
  {
    id: "editorial_minimal_card",
    label: "Editorial Minimal Quote / Insight Card",
    aspectRatio: "1:1",
    styleDirection: "Clean high-contrast typography, generous margins, zero cluttered icons",
    promptBlueprint: "Minimal editorial layout in brand colors with calm lighting and clear negative space for headline overlay."
  },
  {
    id: "framework_diagram_visual",
    label: "3-Step Process Visual",
    aspectRatio: "4:5",
    styleDirection: "Structured geometric diagram cards with crisp alignment and mobile readability",
    promptBlueprint: "Clean modern 3-step visual diagram representing a creator workflow, high contrast, uncluttered."
  },
  {
    id: "marketplace_cover_visual",
    label: "16:10 Resource / Offer Cover",
    aspectRatio: "16:10",
    styleDirection: "16:10 safe-area composition with centered focal element and subtle brand accent",
    promptBlueprint: "Editorial digital product cover background in 16:10 ratio, clean margin safe area, subtle texture."
  }
];

export const MAX_IMAGE_RETRIES_PER_CAMPAIGN = 3;
export const MAX_IMAGES_PER_CAMPAIGN = 4;

export class ContentIntelligenceError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ContentIntelligenceError";
  }
}

// =========================================================================
// CENTRALIZED PER-CHANNEL CONSTRAINT CHECKER
// =========================================================================

export interface ChannelConstraintResult {
  channel: SupportedDraftChannel;
  valid: boolean;
  externalPublishingSupported: boolean;
  maxCharsPerPart: number;
  maxParts: number;
  partCount: number;
  violations: string[];
}

export function checkChannelConstraints(
  channel: SupportedDraftChannel,
  parts: string[]
): ChannelConstraintResult {
  const spec = CHANNEL_LIMITS[channel] || CHANNEL_LIMITS.threads;
  const cleaned = (Array.isArray(parts) ? parts : []).map((p) => String(p || "").trim()).filter(Boolean);
  const violations: string[] = [];

  if (cleaned.length === 0) {
    violations.push("Draft cannot be empty.");
  }
  if (cleaned.length > spec.maxParts) {
    violations.push(`${channel} allows at most ${spec.maxParts} part(s); got ${cleaned.length}.`);
  }
  cleaned.forEach((part, idx) => {
    if (part.length > spec.maxCharsPerPart) {
      violations.push(
        `Part ${idx + 1} is ${part.length} chars, exceeding the ${spec.maxCharsPerPart}-character ${channel} limit.`
      );
    }
  });

  return {
    channel,
    valid: violations.length === 0,
    externalPublishingSupported: spec.externalPublishingSupported,
    maxCharsPerPart: spec.maxCharsPerPart,
    maxParts: spec.maxParts,
    partCount: cleaned.length,
    violations
  };
}

// =========================================================================
// SUBJECTIVE CONTENT QUALITY FEEDBACK (NEVER FAKE VIRALITY SCORES)
// =========================================================================

const GENERIC_AI_PHRASES = [
  "in today's fast-paced world",
  "game-changer",
  "unlock your full potential",
  "delve into",
  "tapestry",
  "level up your life",
  "guaranteed results"
];

export interface SubjectiveQualityFeedback {
  assessmentType: "subjective_heuristic";
  disclaimer: string;
  measuredPerformance: null;
  dimensions: {
    specificity: { rating: "strong" | "fair" | "needs_work"; note: string };
    usefulness: { rating: "strong" | "fair" | "needs_work"; note: string };
    voice: { rating: "strong" | "fair" | "needs_work"; note: string };
    variety: { rating: "strong" | "fair" | "needs_work"; note: string };
    hooks: { rating: "strong" | "fair" | "needs_work"; note: string };
    cta: { rating: "strong" | "fair" | "needs_work"; note: string };
  };
  suggestions: string[];
  channelCheck: ChannelConstraintResult;
}

export function evaluateContentQualityFeedback(input: {
  parts: string[];
  channel?: SupportedDraftChannel;
  recentDrafts?: string[];
  brandVoiceHints?: string[];
  requireCta?: boolean;
}): SubjectiveQualityFeedback {
  const channel: SupportedDraftChannel = input.channel || "threads";
  const parts = (input.parts || []).map((p) => String(p || "").trim()).filter(Boolean);
  const fullText = parts.join("\n");
  const lower = fullText.toLowerCase();
  const channelCheck = checkChannelConstraints(channel, parts);
  const suggestions: string[] = [];

  // Specificity: numbers, concrete nouns/examples, absence of generic fluff
  const matchedGeneric = GENERIC_AI_PHRASES.filter((p) => lower.includes(p));
  const hasConcreteDetail = /\d+/.test(fullText) || /\b(step|example|checklist|minutes|days|template|workflow)\b/i.test(fullText);
  const specificityRating =
    matchedGeneric.length > 0 ? "needs_work" : hasConcreteDetail && fullText.length >= 60 ? "strong" : "fair";
  if (matchedGeneric.length > 0) {
    suggestions.push(`Remove generic phrasing (${matchedGeneric.join(", ")}) and replace with a concrete observation.`);
  }
  if (!hasConcreteDetail) {
    suggestions.push("Add one concrete number, timeframe, or real workflow example.");
  }

  // Usefulness: actionable takeaway
  const hasAction = /\b(start|write|pick|check|ask|compare|test|share|focus|use|try|build)\b/i.test(fullText);
  const usefulnessRating = hasAction && fullText.length >= 50 ? "strong" : fullText.length >= 30 ? "fair" : "needs_work";
  if (usefulnessRating !== "strong") {
    suggestions.push("Include one clear step or decision the reader can apply today.");
  }

  // Voice: neutral, non-presumptuous framing (per ThreadsWorks Core Engine rules)
  const presumptuous = /\b(i know you struggle|you probably fail|stop making these mistakes)\b/i.test(fullText);
  const voiceRating = presumptuous ? "needs_work" : matchedGeneric.length === 0 ? "strong" : "fair";
  if (presumptuous) {
    suggestions.push("Use neutral, evidence-based framing rather than assuming the reader's pain points.");
  }

  // Variety: compare opening line against recentDrafts
  const opening = (parts[0] || "").slice(0, 32).toLowerCase();
  const repeatsOpening = (input.recentDrafts || []).some(
    (d) => opening.length >= 16 && String(d || "").trim().toLowerCase().startsWith(opening)
  );
  const varietyRating = repeatsOpening ? "needs_work" : "strong";
  if (repeatsOpening) {
    suggestions.push("Opening line closely repeats a recent draft — vary the angle or hook structure.");
  }

  // Hook clarity: concise opening line
  const firstLine = (parts[0] || "").split(/\n/)[0] || "";
  const hooksRating =
    firstLine.length >= 15 && firstLine.length <= 140 ? "strong" : firstLine.length > 0 ? "fair" : "needs_work";
  if (hooksRating !== "strong") {
    suggestions.push("Tighten the first line to 15–140 characters so it reads cleanly on mobile.");
  }

  // CTA relevance
  const lastPart = parts[parts.length - 1] || "";
  const hasCtaOrQuestion = /\?|\b(reply|comment|link|guide|checklist|resource|share|try)\b/i.test(lastPart);
  const ctaRating = hasCtaOrQuestion ? "strong" : input.requireCta ? "needs_work" : "fair";
  if (!hasCtaOrQuestion && input.requireCta) {
    suggestions.push("Add one clear, low-pressure next step or open question at the end.");
  }

  if (!channelCheck.valid) {
    suggestions.push(...channelCheck.violations);
  }

  return {
    assessmentType: "subjective_heuristic",
    disclaimer:
      "Subjective editorial feedback only — not a virality prediction or measured performance metric. Real results come from verified post analytics.",
    measuredPerformance: null,
    dimensions: {
      specificity: {
        rating: specificityRating,
        note: specificityRating === "strong" ? "Concrete, specific wording detected." : "Could be grounded in a sharper example."
      },
      usefulness: {
        rating: usefulnessRating,
        note: usefulnessRating === "strong" ? "Contains an actionable takeaway." : "Add a clearer step readers can apply."
      },
      voice: {
        rating: voiceRating,
        note: voiceRating === "strong" ? "Neutral, peer-to-peer tone." : "Avoid generic or presumptuous phrasing."
      },
      variety: {
        rating: varietyRating,
        note: varietyRating === "strong" ? "Distinct from recent openings." : "Very similar to a recent draft opening."
      },
      hooks: {
        rating: hooksRating,
        note: hooksRating === "strong" ? "Scannable opening line." : "Refine opening line length for mobile feeds."
      },
      cta: {
        rating: ctaRating,
        note: ctaRating === "strong" ? "Includes a natural reader next step." : "Optional: add a clear next step or question."
      }
    },
    suggestions,
    channelCheck
  };
}

// =========================================================================
// REPRODUCIBLE GOAL-DRIVEN CAMPAIGN PLANS (IDEMPOTENT + EXCLUSION-SAFE)
// =========================================================================

export interface CampaignDraftSlot {
  slotId: string;
  dayOffset: number;
  angle: string;
  channel: SupportedDraftChannel;
  parts: string[];
  autoScheduled: false;
  deliveryMode: "draft_only";
  qualityFeedback: SubjectiveQualityFeedback;
}

export interface ContentCampaignPlanRecord {
  id: string;
  userId: string;
  idempotencyKey: string;
  templateId: string;
  goal: CampaignGoal;
  channel: SupportedDraftChannel;
  audience: string;
  offerTitle: string;
  topics: string[];
  projectId: string | null;
  contextSourceIds: string[];
  contextOptedOut: boolean;
  excludedTopics: string[];
  slots: CampaignDraftSlot[];
  imageGenCount: number;
  imageRetryCount: number;
  reusedAlbumAssetIds: string[];
  createdAt: string;
  updatedAt: string;
}

export async function createOrGetCampaignPlan(
  db: Firestore,
  userId: string,
  input: {
    templateId?: string;
    goal?: CampaignGoal;
    channel?: SupportedDraftChannel;
    audience?: string;
    offerTitle?: string;
    topics?: string[];
    excludedTopics?: string[];
    projectId?: string | null;
    idempotencyKey?: string;
    reusedAlbumAssetIds?: string[];
  }
): Promise<{ campaign: ContentCampaignPlanRecord; deduplicated: boolean }> {
  const template =
    CONTENT_CAMPAIGN_TEMPLATES.find((t) => t.id === input.templateId) ||
    CONTENT_CAMPAIGN_TEMPLATES.find((t) => t.goal === input.goal) ||
    CONTENT_CAMPAIGN_TEMPLATES[0];

  const channel: SupportedDraftChannel =
    input.channel && input.channel in CHANNEL_LIMITS ? input.channel : "threads";
  const excludedTopics = (Array.isArray(input.excludedTopics) ? input.excludedTopics : [])
    .map((t) => String(t || "").trim().toLowerCase())
    .filter(Boolean);

  // Resolve Shared Intelligence while strictly respecting opt-out and excluded topics
  const resolved = await resolveSharedContext(
    { userId, appId: "threadsworks", projectId: input.projectId || undefined },
    db
  );
  const contextOptedOut = Boolean(resolved.consentApplied?.optedOutAll || resolved.consentApplied?.optedOutApp);
  const resolvedAudience = !contextOptedOut ? String(resolved.resolvedFields?.audience?.value || "").trim() : "";
  const resolvedOffer = !contextOptedOut ? String(resolved.resolvedFields?.primaryOffer?.value || "").trim() : "";

  const audience = String(input.audience || resolvedAudience || "independent creators").trim().slice(0, 140);
  const offerTitle = String(input.offerTitle || resolvedOffer || "your core resource").trim().slice(0, 140);

  const rawTopics = (Array.isArray(input.topics) ? input.topics : [])
    .map((t) => String(t || "").trim().slice(0, 80))
    .filter(Boolean)
    .filter((t) => !excludedTopics.some((ex) => t.toLowerCase().includes(ex)));
  const topics = rawTopics.length > 0 ? rawTopics : ["practical creator workflow"];

  const idempotencyKey =
    String(input.idempotencyKey || "").trim().slice(0, 120) ||
    createHash("sha256")
      .update(JSON.stringify({ userId, templateId: template.id, channel, audience, offerTitle, topics, excludedTopics }))
      .digest("hex")
      .slice(0, 32);

  const docId = createHash("sha256").update(`${userId}:${idempotencyKey}`).digest("hex").slice(0, 40);
  const docRef = db.collection(CONTENT_CAMPAIGNS_COLLECTION).doc(docId);
  const existing = await docRef.get();
  if (existing.exists) {
    const data = existing.data() as ContentCampaignPlanRecord;
    if (data.userId !== userId) {
      throw new ContentIntelligenceError(403, "forbidden", "Access denied.");
    }
    return { campaign: data, deduplicated: true };
  }

  const maxChars = CHANNEL_LIMITS[channel].maxCharsPerPart;
  const slots: CampaignDraftSlot[] = template.slotStructure.map((slot, idx) => {
    const topic = topics[idx % topics.length];
    const draftLine = [
      `${slot.promptFocus}`,
      `Topic: ${topic} for ${audience}.`,
      slot.angle === "offer_invite"
        ? `Next step: explore ${offerTitle} when ready.`
        : `Takeaway: pick one concrete 15-minute step to test today.`
    ]
      .join(" ")
      .slice(0, maxChars);

    const parts = [draftLine];
    return {
      slotId: `slot_${idx + 1}`,
      dayOffset: slot.dayOffset,
      angle: slot.angle,
      channel,
      parts,
      autoScheduled: false,
      deliveryMode: "draft_only",
      qualityFeedback: evaluateContentQualityFeedback({
        parts,
        channel,
        requireCta: slot.angle === "offer_invite" || slot.angle === "conversation"
      })
    };
  });

  const now = new Date().toISOString();
  const campaign: ContentCampaignPlanRecord = {
    id: docId,
    userId,
    idempotencyKey,
    templateId: template.id,
    goal: template.goal,
    channel,
    audience,
    offerTitle,
    topics,
    projectId: input.projectId || null,
    contextSourceIds: contextOptedOut ? [] : resolved.traceableSourceIds || [],
    contextOptedOut,
    excludedTopics,
    slots,
    imageGenCount: 0,
    imageRetryCount: 0,
    reusedAlbumAssetIds: Array.isArray(input.reusedAlbumAssetIds)
      ? input.reusedAlbumAssetIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 12)
      : [],
    createdAt: now,
    updatedAt: now
  };

  await docRef.set(campaign);
  await emitDomainEvent(
    {
      userId,
      projectId: campaign.projectId,
      sourceAppId: "threadsworks",
      eventType: "content.generated",
      provenance: "ai_hypothesis",
      entityType: "content_campaign_plan",
      entityId: campaign.id,
      summary: `Created ${template.label} (${slots.length} ${channel} drafts; not auto-scheduled).`,
      payload: { templateId: template.id, channel, slotCount: slots.length, autoScheduled: false },
      idempotencyKey: `content-intel:campaign:${campaign.id}`
    },
    db
  ).catch(() => {});

  return { campaign, deduplicated: false };
}

export async function recordCampaignImageAttempt(
  db: Firestore,
  userId: string,
  campaignId: string,
  options: { isRetry?: boolean; reuseAlbumAssetId?: string }
): Promise<{ campaign: ContentCampaignPlanRecord; billedImageCall: boolean }> {
  const ref = db.collection(CONTENT_CAMPAIGNS_COLLECTION).doc(campaignId);
  const snap = await ref.get();
  if (!snap.exists) throw new ContentIntelligenceError(404, "not_found", "Campaign plan not found.");
  const campaign = snap.data() as ContentCampaignPlanRecord;
  if (campaign.userId !== userId) throw new ContentIntelligenceError(403, "forbidden", "Access denied.");

  // Reusing an existing album asset is always free and never consumes image quota
  if (options.reuseAlbumAssetId) {
    const assetId = String(options.reuseAlbumAssetId).trim().slice(0, 120);
    const reusedAlbumAssetIds = Array.from(new Set([...(campaign.reusedAlbumAssetIds || []), assetId])).slice(0, 20);
    const updated = { ...campaign, reusedAlbumAssetIds, updatedAt: new Date().toISOString() };
    await ref.set({ reusedAlbumAssetIds, updatedAt: updated.updatedAt }, { merge: true });
    return { campaign: updated, billedImageCall: false };
  }

  if (options.isRetry && campaign.imageRetryCount >= MAX_IMAGE_RETRIES_PER_CAMPAIGN) {
    throw new ContentIntelligenceError(
      429,
      "image_retry_limit_reached",
      `Image retry cap reached (${campaign.imageRetryCount}/${MAX_IMAGE_RETRIES_PER_CAMPAIGN}) for this campaign.`
    );
  }
  if (!options.isRetry && campaign.imageGenCount >= MAX_IMAGES_PER_CAMPAIGN) {
    throw new ContentIntelligenceError(
      429,
      "image_generation_limit_reached",
      `Image generation cap reached (${campaign.imageGenCount}/${MAX_IMAGES_PER_CAMPAIGN}). Reuse an album asset to avoid extra cost.`
    );
  }

  const nextGen = options.isRetry ? campaign.imageGenCount : campaign.imageGenCount + 1;
  const nextRetry = options.isRetry ? campaign.imageRetryCount + 1 : campaign.imageRetryCount;
  const updatedAt = new Date().toISOString();
  await ref.set({ imageGenCount: nextGen, imageRetryCount: nextRetry, updatedAt }, { merge: true });
  return {
    campaign: { ...campaign, imageGenCount: nextGen, imageRetryCount: nextRetry, updatedAt },
    billedImageCall: true
  };
}
