import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Type, ThinkingLevel } from "@google/genai";
import { getAI, callGenerateContentWithRetry } from "./geminiClient";
import { wrapUntrustedUserSource } from "./productworksService";
import type {
  CampaignAssetRecord,
  CampaignAssetType,
  CampaignBrief,
  CampaignQualityWarning,
  CampaignRecord,
  CampaignSourceInput,
} from "../src/types/campaignGenerator";

export interface CampaignStore {
  list(uid: string): Promise<CampaignRecord[]>;
  get(uid: string, id: string): Promise<CampaignRecord | null>;
  save(uid: string, campaign: CampaignRecord): Promise<CampaignRecord>;
  delete(uid: string, id: string): Promise<boolean>;
}

export function createInMemoryCampaignStore(): CampaignStore {
  const map = new Map<string, Map<string, CampaignRecord>>();
  const userMap = (uid: string) => {
    let m = map.get(uid);
    if (!m) { m = new Map(); map.set(uid, m); }
    return m;
  };
  return {
    async list(uid) {
      return Array.from(userMap(uid).values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(uid, id) {
      return userMap(uid).get(id) || null;
    },
    async save(uid, campaign) {
      userMap(uid).set(campaign.id, campaign);
      return campaign;
    },
    async delete(uid, id) {
      return userMap(uid).delete(id);
    },
  };
}

export function createFirestoreCampaignStore(db: Firestore): CampaignStore {
  const col = (uid: string) => db.collection("users").doc(uid).collection("campaigns_orchestrator");
  return {
    async list(uid) {
      const snap = await col(uid).orderBy("updatedAt", "desc").limit(50).get();
      return snap.docs.map(d => d.data() as CampaignRecord);
    },
    async get(uid, id) {
      const snap = await col(uid).doc(id).get();
      return snap.exists ? (snap.data() as CampaignRecord) : null;
    },
    async save(uid, campaign) {
      await col(uid).doc(campaign.id).set(campaign, { merge: true });
      return campaign;
    },
    async delete(uid, id) {
      await col(uid).doc(id).delete();
      return true;
    },
  };
}

export function buildFallbackCampaignBrief(source: CampaignSourceInput): CampaignBrief {
  const idea = source.mainIdea.trim();
  const audience = source.audience.trim() || "creators and solo business owners";
  const offer = source.offer.trim() || "your core offer";
  const transformation =
    source.desiredTransformation.trim() ||
    `turn "${idea}" into a clear, repeatable workflow with measurable momentum`;

  return {
    coreMessage: `${idea} works best when ${audience} focus on one clear, repeatable system rather than scattered effort.`,
    audienceProblem: `${audience} want results from ${idea}, but get stuck between inconsistent execution and unclear next steps.`,
    desiredTransformation: transformation,
    mainPromise: `Practical, honest guidance that helps ${audience} apply ${idea} immediately without hype or guesswork.`,
    contentAngle: `Show the real mechanism behind ${idea} through concrete decisions, mistakes to avoid, and peer-to-peer dialogue.`,
    supportingPoints: [
      `Clarify why standard approaches to ${idea} stall early`,
      `Break ${idea} into a simple repeatable workflow`,
      `Connect real reader questions directly to ${offer} when relevant`,
    ],
    contentPillars: [
      `Problem recognition & clarity around ${idea}`,
      `Actionable education & frameworks`,
      `Stories, proof & real conversations`,
      `Honest offer positioning for ${offer}`,
    ],
    emotionalDirection: "Clarity, relief, grounded confidence, and practical momentum",
    offerPositioning: `Position ${offer} as the natural, low-pressure tool for readers who want to apply ${idea} faster.`,
    ctaStrategy: source.cta.trim() || `Mix conversation questions with clear invitations to explore ${offer}.`,
    conversationStrategy: `Use specific either/or choices, real-experience questions, and thoughtful comment/DM follow-ups.`,
    recommendedSequence: [
      "Day 1–2: Recognition & core perspective (Threads posts + visual)",
      "Day 3–4: Educational breakdown & evergreen SEO article",
      "Day 5: Story & conversation starter with comment follow-ups",
      "Day 6–7: FAQ, natural offer showcase, and DM follow-up drafts",
    ],
  };
}

export async function generateCampaignBrief(source: CampaignSourceInput): Promise<CampaignBrief> {
  const fallback = buildFallbackCampaignBrief(source);
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          "You are the ThreadsWorks Campaign Strategist.",
          "Create a cohesive Campaign Brief that will serve as shared context for all downstream campaign assets (posts, articles, images, comments, DMs).",
          "Rules: Never invent statistics, testimonials, features, or unsupported promises. Respect user restrictions.",
          wrapUntrustedUserSource("campaign_source", JSON.stringify(source)),
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              coreMessage: { type: Type.STRING },
              audienceProblem: { type: Type.STRING },
              desiredTransformation: { type: Type.STRING },
              mainPromise: { type: Type.STRING },
              contentAngle: { type: Type.STRING },
              supportingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              contentPillars: { type: Type.ARRAY, items: { type: Type.STRING } },
              emotionalDirection: { type: Type.STRING },
              offerPositioning: { type: Type.STRING },
              ctaStrategy: { type: Type.STRING },
              conversationStrategy: { type: Type.STRING },
              recommendedSequence: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              "coreMessage",
              "audienceProblem",
              "desiredTransformation",
              "mainPromise",
              "contentAngle",
              "supportingPoints",
              "contentPillars",
              "emotionalDirection",
              "offerPositioning",
              "ctaStrategy",
              "conversationStrategy",
              "recommendedSequence",
            ],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as Partial<CampaignBrief>;
    return {
      coreMessage: parsed.coreMessage?.trim() || fallback.coreMessage,
      audienceProblem: parsed.audienceProblem?.trim() || fallback.audienceProblem,
      desiredTransformation: parsed.desiredTransformation?.trim() || fallback.desiredTransformation,
      mainPromise: parsed.mainPromise?.trim() || fallback.mainPromise,
      contentAngle: parsed.contentAngle?.trim() || fallback.contentAngle,
      supportingPoints: parsed.supportingPoints?.length ? parsed.supportingPoints.slice(0, 6) : fallback.supportingPoints,
      contentPillars: parsed.contentPillars?.length ? parsed.contentPillars.slice(0, 6) : fallback.contentPillars,
      emotionalDirection: parsed.emotionalDirection?.trim() || fallback.emotionalDirection,
      offerPositioning: parsed.offerPositioning?.trim() || fallback.offerPositioning,
      ctaStrategy: parsed.ctaStrategy?.trim() || fallback.ctaStrategy,
      conversationStrategy: parsed.conversationStrategy?.trim() || fallback.conversationStrategy,
      recommendedSequence: parsed.recommendedSequence?.length
        ? parsed.recommendedSequence.slice(0, 8)
        : fallback.recommendedSequence,
    };
  } catch {
    return fallback;
  }
}

function platformForAssetType(assetType: CampaignAssetType): CampaignAssetRecord["platform"] {
  if (assetType === "article_guide" || assetType === "faq_item") return "blog";
  if (assetType === "image_prompt") return "visual";
  if (assetType === "dm_response") return "dm";
  return "threads";
}

function buildFallbackAsset(
  campaignId: string,
  source: CampaignSourceInput,
  brief: CampaignBrief,
  assetType: CampaignAssetType,
  toneOverride?: string
): CampaignAssetRecord {
  const now = new Date().toISOString();
  const tone = toneOverride || source.tone || "conversational, grounded, specific";
  const idea = source.mainIdea.trim();
  const offer = source.offer.trim() || "your offer";

  const templates: Record<CampaignAssetType, { title: string; body: string }> = {
    threads_post: {
      title: `Threads Post — ${idea.slice(0, 48)}`,
      body: `${brief.audienceProblem}\n\nHere is the shift that changes it:\n${brief.coreMessage}\n\nStart with one small step today: ${brief.supportingPoints[0] || idea}.\n\nWhich part of ${idea} trips you up most right now?`,
    },
    educational_post: {
      title: `Educational Post — ${idea.slice(0, 48)}`,
      body: `A simple 3-part way to approach ${idea}:\n\n1. ${brief.supportingPoints[0] || "Clarify the real bottleneck"}\n2. ${brief.supportingPoints[1] || "Build one repeatable workflow"}\n3. ${brief.supportingPoints[2] || "Measure real conversations"}\n\nWhich step would save you the most time this week?`,
    },
    conversation_starter: {
      title: `Conversation Starter — ${idea.slice(0, 44)}`,
      body: `Honest question for ${source.audience || "creators"}:\n\nWhen it comes to ${idea}, do you struggle more with knowing what to focus on or staying consistent once you start?\n\nReply with A or B—curious where most people get stuck.`,
    },
    story_post: {
      title: `Story Post — ${idea.slice(0, 48)}`,
      body: `Most people think ${idea} requires more hours.\n\nIn reality, ${brief.contentAngle}\n\nOnce you simplify the process, ${brief.desiredTransformation}.\n\nWhat was the last process you simplified that immediately felt lighter?`,
    },
    promotional_post: {
      title: `Promotional Post — ${offer.slice(0, 48)}`,
      body: `If you are trying to ${brief.desiredTransformation}, you don't need another complicated checklist.\n\n${brief.offerPositioning}\n\n${brief.ctaStrategy}`,
    },
    article_guide: {
      title: `Complete Guide: ${idea}`,
      body: `# ${idea}: A Practical Guide for ${source.audience || "Creators"}\n\n## Why This Matters\n${brief.audienceProblem}\n\n## The Core Approach\n${brief.coreMessage}\n\n## Key Steps\n${brief.supportingPoints.map((p, i) => `${i + 1}. ${p}`).join("\n")}\n\n## Next Step\n${brief.ctaStrategy}`,
    },
    image_prompt: {
      title: `Visual Prompt — ${idea.slice(0, 48)}`,
      body: `Editorial visual representing "${idea}" for ${source.audience || "creators"}. Mood: ${brief.emotionalDirection}. Clean composition with generous negative space for deterministic headline overlay. No embedded AI text or watermarks.`,
    },
    comment_response: {
      title: `Comment Response Draft — ${idea.slice(0, 42)}`,
      body: `Appreciate you sharing that perspective. One thing that helps with ${idea} is starting with ${brief.supportingPoints[0] || "the simplest repeatable step"}—how have you been testing it lately?`,
    },
    dm_response: {
      title: `DM Response Draft — ${idea.slice(0, 45)}`,
      body: `Hey! Saw your question about ${idea}. Happy to help—are you mainly trying to solve ${brief.audienceProblem.slice(0, 90)} right now?`,
    },
    cta_variation: {
      title: `CTA Variations — ${offer.slice(0, 46)}`,
      body: `1. Soft reply CTA: Reply with your biggest roadblock on ${idea} and I'll share a practical next step.\n2. Educational CTA: Save this framework and test Step 1 this week.\n3. Offer CTA: ${brief.ctaStrategy}`,
    },
    faq_item: {
      title: `FAQ — ${idea.slice(0, 50)}`,
      body: `Q: Who is this approach to ${idea} built for?\nA: ${source.audience || "Creators"} who want to ${brief.desiredTransformation}.\n\nQ: How does ${offer} fit in?\nA: ${brief.offerPositioning}`,
    },
    promo_summary: {
      title: `Short Promotional Summary — ${offer.slice(0, 40)}`,
      body: `${brief.mainPromise} ${brief.offerPositioning} ${brief.ctaStrategy}`,
    },
  };

  const tpl = templates[assetType];
  return {
    id: `asset-${assetType}-${randomUUID().slice(0, 8)}`,
    campaignId,
    ...(source.sourceAssetId ? { sourceAssetId: source.sourceAssetId } : {}),
    assetType,
    platform: platformForAssetType(assetType),
    title: tpl.title,
    body: tpl.body,
    tone,
    status: "ready",
    approvalStatus: "draft",
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generates a single campaign asset type from the shared Campaign Brief.
 * Staged per-asset so partial failures never destroy completed assets.
 */
export async function generateSingleCampaignAsset(
  campaignId: string,
  source: CampaignSourceInput,
  brief: CampaignBrief,
  assetType: CampaignAssetType,
  toneOverride?: string
): Promise<CampaignAssetRecord> {
  const fallback = buildFallbackAsset(campaignId, source, brief, assetType, toneOverride);
  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const ai = getAI();
    const res = await callGenerateContentWithRetry(
      ai,
      {
        model: "gemini-2.5-flash",
        contents: [
          `You are generating ONE specific campaign asset of type "${assetType}" for a ThreadsWorks campaign.`,
          "Use the shared Campaign Brief so messaging stays cohesive across the campaign.",
          "Rules: Be specific, human, conversational, and useful. Never invent stats, testimonials, or features. Avoid generic AI filler or empty 'Thoughts?' endings.",
          toneOverride ? `Requested tone override: ${toneOverride}` : "",
          wrapUntrustedUserSource("campaign_context", JSON.stringify({ source, brief, assetType })),
        ]
          .filter(Boolean)
          .join("\n"),
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              body: { type: Type.STRING },
            },
            required: ["title", "body"],
          },
        },
      },
      2
    );
    const parsed = JSON.parse(res.text || "{}") as { title?: string; body?: string };
    return {
      ...fallback,
      title: parsed.title?.trim() || fallback.title,
      body: parsed.body?.trim() || fallback.body,
    };
  } catch {
    return fallback;
  }
}

/**
 * Practical warning-based quality audit for a campaign.
 * Never returns an arbitrary numeric score.
 */
export function auditCampaignQuality(campaign: CampaignRecord): CampaignQualityWarning[] {
  const warnings: CampaignQualityWarning[] = [];
  if (!campaign.brief) {
    warnings.push({
      severity: "error",
      code: "MISSING_BRIEF",
      message: "Generate and review the Campaign Brief before publishing campaign assets.",
    });
  }
  if (campaign.assets.length === 0) {
    warnings.push({
      severity: "warning",
      code: "NO_ASSETS",
      message: "No campaign assets have been generated yet.",
    });
    return warnings;
  }
  const failed = campaign.assets.filter(a => a.status === "failed");
  if (failed.length > 0) {
    warnings.push({
      severity: "error",
      code: "FAILED_ASSETS",
      message: `${failed.length} asset(s) failed generation. Retry only the failed asset(s) without regenerating the rest.`,
    });
  }
  const approved = campaign.assets.filter(a => a.approvalStatus === "approved");
  if (approved.length === 0) {
    warnings.push({
      severity: "warning",
      code: "NONE_APPROVED",
      message: "Review and approve at least one asset before scheduling.",
    });
  }
  const promoCount = campaign.assets.filter(
    a => a.assetType === "promotional_post" || a.assetType === "promo_summary"
  ).length;
  if (campaign.assets.length >= 3 && promoCount / campaign.assets.length > 0.5) {
    warnings.push({
      severity: "warning",
      code: "HIGH_PROMO_RATIO",
      message: "More than half of your campaign assets are direct promotions. Add educational or conversation posts for balance.",
    });
  }
  const openingHooks = new Map<string, number>();
  for (const a of campaign.assets) {
    const hook = a.body.split(/\n/)[0]?.trim().toLowerCase().slice(0, 48) || "";
    if (hook) openingHooks.set(hook, (openingHooks.get(hook) || 0) + 1);
  }
  for (const [hook, count] of openingHooks.entries()) {
    if (count > 1) {
      warnings.push({
        severity: "warning",
        code: "REPETITIVE_HOOK",
        message: `Multiple assets share the same opening line ("${hook}..."). Vary your hooks.`,
      });
    }
  }
  return warnings;
}
