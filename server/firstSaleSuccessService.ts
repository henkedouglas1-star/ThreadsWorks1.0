import type { Firestore } from "firebase-admin/firestore";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";
import { loadBusinessProfile, saveBusinessProfile } from "./businessProfileService";
import { emitDomainEvent, listDomainEvents, sanitizeDomainEventText } from "./domainEventService";
import {
  computeFirstSaleEngineState,
  type FirstSaleEngineState,
  type FirstSaleMilestone,
  type FirstSaleSnapshot
} from "./ecosystemDomainLogic";

export type FirstSaleStage = "foundation" | "build" | "attract" | "convert" | "operate";
export type FirstSaleReadiness = "exploring" | "building" | "ready_to_sell" | "selling";
export type MilestoneEvidenceType = "verified" | "self_reported" | "skipped" | "pending";

export interface FirstSaleBaseline {
  targetAudience: string;
  coreProblem: string;
  starterOffer: string;
  readiness: FirstSaleReadiness;
  updatedAt: string;
}

export interface FirstSaleStepOverride {
  stepId: string;
  status: "skipped" | "self_reported_complete";
  note?: string;
  updatedAt: string;
}

export interface WeeklyReviewEntry {
  id: string;
  weekStart: string;
  shippedSummary: string;
  conversationsCount: number;
  offersMadeCount: number;
  nextWeekFocus: string;
  createdAt: string;
}

export interface FirstSalePersonalState {
  userId: string;
  baseline: FirstSaleBaseline | null;
  overrides: Record<string, FirstSaleStepOverride>;
  weeklyReviews: WeeklyReviewEntry[];
  updatedAt: string;
}

export interface SuccessScoreFactor {
  id:
    | "customer_clarity"
    | "validated_offer"
    | "conversations_and_content"
    | "offers_and_delivery"
    | "verified_first_sale";
  label: string;
  earnedPoints: number;
  maxPoints: number;
  evidenceType: "verified" | "self_reported" | "mixed" | "missing";
  evidenceSummary: string;
  missingInputs: string[];
}

export interface SuccessScoreResult {
  rubricVersion: "1.0";
  score: number;
  maxScore: 100;
  band: "Foundation" | "Building" | "Market-Ready" | "Active Pipeline" | "First Sale Verified";
  verifiedPoints: number;
  selfReportedPoints: number;
  factors: SuccessScoreFactor[];
  missingInputs: string[];
  disclaimer: string;
}

export interface DraftHandoffLink {
  targetAppId: "threadsworks" | "storeworks";
  targetPath: string;
  label: string;
  suggestedTopic: string;
}

export interface EnrichedFirstSaleMilestone extends FirstSaleMilestone {
  stage: FirstSaleStage;
  stageLabel: string;
  completionCriteria: string;
  estimatedEffort: string;
  deepLinkPath: string;
  academyPath: string | null;
  academyLabel: string | null;
  evidenceType: MilestoneEvidenceType;
  skipped: boolean;
  skipReason?: string;
  manualNote?: string;
  canSkip: boolean;
  canSelfReport: boolean;
  draftHandoff?: DraftHandoffLink;
}

export interface FirstSaleStageSummary {
  id: FirstSaleStage;
  label: string;
  description: string;
  completedCount: number;
  totalCount: number;
}

export interface NextBestActionRecommendation {
  milestone: EnrichedFirstSaleMilestone;
  reason: string;
  primaryActionLabel: string;
  deepLinkPath: string;
  estimatedEffort: string;
  completionCriteria: string;
  academyPath: string | null;
  academyLabel: string | null;
  draftHandoff?: DraftHandoffLink;
}

export interface EnhancedFirstSaleEngineState extends Omit<FirstSaleEngineState, "milestones" | "nextRecommendedMilestone"> {
  milestones: EnrichedFirstSaleMilestone[];
  nextRecommendedMilestone: EnrichedFirstSaleMilestone | null;
  nextBestAction: NextBestActionRecommendation | null;
  stages: FirstSaleStageSummary[];
  successScore: SuccessScoreResult;
  baseline: FirstSaleBaseline | null;
  recentOutcomes: Array<{
    id: string;
    eventType: string;
    sourceAppId: string;
    summary: string;
    provenance: string;
    occurredAt: string;
  }>;
  weeklyReviews: WeeklyReviewEntry[];
  celebrationUnlocked: boolean;
  isReturningCreator: boolean;
  guidedVsExplorerNote: string;
}

const COLLECTION = "first_sale_profiles";

const STAGE_META: Record<FirstSaleStage, { label: string; description: string }> = {
  foundation: {
    label: "Foundation",
    description: "Clarify who you help, their concrete problem, and a clear starter offer."
  },
  build: {
    label: "Build",
    description: "Turn your expertise into a downloadable digital product and launch drafts."
  },
  attract: {
    label: "Attract",
    description: "Publish helpful content and connect attention to an opt-in or offer bridge."
  },
  convert: {
    label: "Convert",
    description: "Start real buyer conversations, run sessions, and publish a clear storefront listing."
  },
  operate: {
    label: "Operate",
    description: "Prepare smooth digital delivery and verify your first paying customer."
  }
};

interface MilestoneMetadata {
  stage: FirstSaleStage;
  completionCriteria: string;
  estimatedEffort: string;
  deepLinkPath: string;
  academyPath: string | null;
  academyLabel: string | null;
  canSkip: boolean;
  canSelfReport: boolean;
  draftHandoff?: DraftHandoffLink;
}

const MILESTONE_METADATA: Record<string, MilestoneMetadata> = {
  creator_assessment: {
    stage: "foundation",
    completionCriteria: "Save your target audience, positioning, or voice in Shared Intelligence / CreatorWorks.",
    estimatedEffort: "~5 min",
    deepLinkPath: "/apps/creatorworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Audience & Positioning",
    canSkip: false,
    canSelfReport: true
  },
  buyer_demand: {
    stage: "foundation",
    completionCriteria: "Record at least one real buyer problem or research note in DemandWorks.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/apps/demandworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Validating Real Problems",
    canSkip: true,
    canSelfReport: true
  },
  offer_definition: {
    stage: "foundation",
    completionCriteria: "Define a starter offer with promise and price in Business Profile or OfferWorks.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/apps/offerworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Structuring Your First Offer",
    canSkip: false,
    canSelfReport: true
  },
  product_creation: {
    stage: "build",
    completionCriteria: "Create at least one digital product in ProductWorks or upload a resource.",
    estimatedEffort: "~20 min",
    deepLinkPath: "/apps/productworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Building a Practical First Product",
    canSkip: false,
    canSelfReport: true
  },
  product_promotion: {
    stage: "build",
    completionCriteria: "Prepare grounded promotional drafts for your product and send them to ThreadsWorks.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/apps/productworks",
    academyPath: "/academy/first-1000-followers",
    academyLabel: "First 1,000 Followers: Value-First Promotion",
    canSkip: true,
    canSelfReport: true,
    draftHandoff: {
      targetAppId: "threadsworks",
      targetPath: "/apps/threadsworks",
      label: "Draft promo post in ThreadsWorks",
      suggestedTopic: "Share one practical lesson from your digital product and invite replies"
    }
  },
  content_momentum: {
    stage: "attract",
    completionCriteria: "Generate, save, or schedule helpful posts in ThreadsWorks.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/apps/threadsworks",
    academyPath: "/academy/first-1000-followers",
    academyLabel: "First 1,000 Followers: Daily Content Momentum",
    canSkip: false,
    canSelfReport: true,
    draftHandoff: {
      targetAppId: "threadsworks",
      targetPath: "/apps/threadsworks",
      label: "Create your next thread in ThreadsWorks",
      suggestedTopic: "Write a clear educational breakdown solving your audience's #1 bottleneck"
    }
  },
  funnel_bridge: {
    stage: "attract",
    completionCriteria: "Create an opt-in, landing page, or offer bridge in FunnelWorks.",
    estimatedEffort: "~15 min",
    deepLinkPath: "/apps/funnelworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Connecting Content to Offers",
    canSkip: true,
    canSelfReport: true
  },
  buyer_pipeline: {
    stage: "convert",
    completionCriteria: "Log at least one warm lead or buyer conversation in SalesWorks CRM.",
    estimatedEffort: "~5 min",
    deepLinkPath: "/apps/salesworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Turning Replies Into Conversations",
    canSkip: false,
    canSelfReport: true
  },
  discovery_meetings: {
    stage: "convert",
    completionCriteria: "Schedule or log a buyer discovery or feedback session in MeetingWorks.",
    estimatedEffort: "~15 min",
    deepLinkPath: "/apps/meetingworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Listening to First Buyers",
    canSkip: true,
    canSelfReport: true
  },
  storefront_listing: {
    stage: "convert",
    completionCriteria: "Publish at least one listing in StoreWorks / Free Marketplace.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/marketplace",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Publishing Your Storefront",
    canSkip: false,
    canSelfReport: false,
    draftHandoff: {
      targetAppId: "storeworks",
      targetPath: "/marketplace",
      label: "Publish listing in StoreWorks Marketplace",
      suggestedTopic: "Publish your starter guide or toolkit with a clear description and 16:10 cover"
    }
  },
  delivery_readiness: {
    stage: "operate",
    completionCriteria: "Configure digital product delivery and buyer onboarding in DeliveryWorks.",
    estimatedEffort: "~10 min",
    deepLinkPath: "/apps/deliveryworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Delivering Great Buyer Experiences",
    canSkip: true,
    canSelfReport: true
  },
  verified_first_sale: {
    stage: "operate",
    completionCriteria:
      "Record an eligible verified real customer sale (strictly excludes test payments, self-purchases, refunds, SaaS subscription fees, and manual self-claims).",
    estimatedEffort: "Milestone",
    deepLinkPath: "/apps/financeworks",
    academyPath: "/academy/first-sale",
    academyLabel: "First Sale Academy: Closing Your First Customer",
    canSkip: false,
    canSelfReport: false
  }
};

export function computeSuccessScore(params: {
  milestones: EnrichedFirstSaleMilestone[];
  baseline: FirstSaleBaseline | null;
  verifiedCreatorSalesCount: number;
}): SuccessScoreResult {
  const byId = new Map(params.milestones.map((m) => [m.id, m]));
  const pointsFor = (ids: string[], ptsEach: number): { verified: number; selfReported: number; missing: string[] } => {
    let verified = 0;
    let selfReported = 0;
    const missing: string[] = [];
    for (const id of ids) {
      const m = byId.get(id);
      if (!m) continue;
      if (m.evidenceType === "verified") verified += ptsEach;
      else if (m.evidenceType === "self_reported") selfReported += ptsEach;
      else missing.push(m.title);
    }
    return { verified, selfReported, missing };
  };

  const makeFactor = (
    id: SuccessScoreFactor["id"],
    label: string,
    maxPoints: number,
    verified: number,
    selfReported: number,
    evidenceSummary: string,
    missingInputs: string[]
  ): SuccessScoreFactor => {
    const earnedPoints = Math.min(maxPoints, verified + selfReported);
    const evidenceType: SuccessScoreFactor["evidenceType"] =
      earnedPoints === 0
        ? "missing"
        : verified > 0 && selfReported > 0
        ? "mixed"
        : verified > 0
        ? "verified"
        : "self_reported";
    return { id, label, earnedPoints, maxPoints, evidenceType, evidenceSummary, missingInputs };
  };

  // Factor 1: Customer Clarity (20 pts)
  const f1 = pointsFor(["creator_assessment", "buyer_demand"], 10);
  const hasBaselineClarity = Boolean(params.baseline?.targetAudience && params.baseline?.coreProblem);
  const f1Verified = Math.min(20, f1.verified + (hasBaselineClarity && f1.verified < 10 ? 5 : 0));
  const f1Self = Math.min(20 - f1Verified, f1.selfReported);
  const factor1 = makeFactor(
    "customer_clarity",
    "Customer Clarity",
    20,
    f1Verified,
    f1Self,
    f1Verified + f1Self > 0
      ? "Grounded in saved creator positioning, audience profile, and buyer problem research."
      : "No saved audience clarity or buyer problem research yet.",
    f1.missing
  );

  // Factor 2: Validated Offer & Product (20 pts)
  const f2 = pointsFor(["offer_definition", "product_creation"], 10);
  const factor2 = makeFactor(
    "validated_offer",
    "Validated Offer & Product",
    20,
    f2.verified,
    f2.selfReported,
    f2.verified + f2.selfReported > 0
      ? "Backed by saved starter offer definition and/or digital product package."
      : "No starter offer or digital product saved yet.",
    f2.missing
  );

  // Factor 3: Content & Buyer Conversations (20 pts)
  const f3 = pointsFor(["content_momentum", "buyer_pipeline"], 10);
  const factor3 = makeFactor(
    "conversations_and_content",
    "Content & Conversations",
    20,
    f3.verified,
    f3.selfReported,
    f3.verified + f3.selfReported > 0
      ? "Measured from actual ThreadsWorks drafts/posts and SalesWorks buyer conversations (never follower counts)."
      : "No ThreadsWorks posts or logged buyer conversations yet.",
    f3.missing
  );

  // Factor 4: Offers Made & Delivery Ready (20 pts)
  const f4 = pointsFor(["storefront_listing", "delivery_readiness"], 10);
  const factor4 = makeFactor(
    "offers_and_delivery",
    "Storefront & Delivery Readiness",
    20,
    f4.verified,
    f4.selfReported,
    f4.verified + f4.selfReported > 0
      ? "Measured from published storefront listings and configured buyer delivery."
      : "No published storefront listing or delivery setup yet.",
    f4.missing
  );

  // Factor 5: Actual Verified First Sale (20 pts — strictly verified only!)
  const hasVerifiedSale = params.verifiedCreatorSalesCount > 0;
  const factor5 = makeFactor(
    "verified_first_sale",
    "Verified First Sale",
    20,
    hasVerifiedSale ? 20 : 0,
    0,
    hasVerifiedSale
      ? `${params.verifiedCreatorSalesCount} eligible verified customer sale(s) confirmed.`
      : "No eligible verified customer sale yet (excludes test payments, self-purchases, refunds, and SaaS fees).",
    hasVerifiedSale ? [] : ["Earn & Document Your First Verified Sale"]
  );

  const factors = [factor1, factor2, factor3, factor4, factor5];
  const verifiedPoints = factors.reduce(
    (sum, f) => sum + (f.evidenceType === "verified" ? f.earnedPoints : f.evidenceType === "mixed" ? Math.floor(f.earnedPoints / 2) : 0),
    0
  );
  // Compute exact verified vs self-reported totals accurately
  const exactVerified = Math.min(20, f1Verified) + f2.verified + f3.verified + f4.verified + (hasVerifiedSale ? 20 : 0);
  const exactSelf = Math.min(20 - f1Verified, f1Self) + f2.selfReported + f3.selfReported + f4.selfReported;
  const score = Math.min(100, exactVerified + exactSelf);
  const band: SuccessScoreResult["band"] = hasVerifiedSale
    ? "First Sale Verified"
    : score >= 70
    ? "Active Pipeline"
    : score >= 45
    ? "Market-Ready"
    : score >= 20
    ? "Building"
    : "Foundation";

  return {
    rubricVersion: "1.0",
    score,
    maxScore: 100,
    band,
    verifiedPoints: exactVerified,
    selfReportedPoints: exactSelf,
    factors,
    missingInputs: factors.flatMap((f) => f.missingInputs),
    disclaimer:
      "Deterministic milestone rubric (v1.0). Measures verified creator actions and self-reported milestones only — never follower counts, predicted income, or earnings guarantees."
  };
}

export function buildEnhancedFirstSaleState(params: {
  snapshot: FirstSaleSnapshot;
  personal: FirstSalePersonalState;
  recentOutcomes?: EnhancedFirstSaleEngineState["recentOutcomes"];
}): EnhancedFirstSaleEngineState {
  const base = computeFirstSaleEngineState(params.snapshot);
  const overrides = params.personal.overrides || {};

  const milestones: EnrichedFirstSaleMilestone[] = base.milestones.map((m) => {
    const meta = MILESTONE_METADATA[m.id] || {
      stage: "foundation" as FirstSaleStage,
      completionCriteria: m.summary,
      estimatedEffort: "~10 min",
      deepLinkPath: `/${m.appId}`,
      academyPath: "/academy/first-sale",
      academyLabel: "First Sale Academy",
      canSkip: true,
      canSelfReport: true
    };
    const override = overrides[m.id];

    // Hard security invariant: verified_first_sale can NEVER be faked via self-report or skipped
    const isVerifiedSaleStep = m.id === "verified_first_sale";
    const isSelfReported =
      !isVerifiedSaleStep && !m.completed && meta.canSelfReport && override?.status === "self_reported_complete";
    const isSkipped = !isVerifiedSaleStep && !m.completed && meta.canSkip && override?.status === "skipped";

    const evidenceType: MilestoneEvidenceType = m.completed
      ? "verified"
      : isSelfReported
      ? "self_reported"
      : isSkipped
      ? "skipped"
      : "pending";

    return {
      ...m,
      completed: m.completed || isSelfReported,
      stage: meta.stage,
      stageLabel: STAGE_META[meta.stage].label,
      completionCriteria: meta.completionCriteria,
      estimatedEffort: meta.estimatedEffort,
      deepLinkPath: meta.deepLinkPath,
      academyPath: meta.academyPath,
      academyLabel: meta.academyLabel,
      evidenceType,
      skipped: isSkipped,
      skipReason: isSkipped ? override?.note || "Skipped by creator" : undefined,
      manualNote: isSelfReported ? override?.note : undefined,
      canSkip: meta.canSkip,
      canSelfReport: meta.canSelfReport,
      draftHandoff: meta.draftHandoff
    };
  });

  // Next best action skips already completed AND explicitly skipped steps, returning to skipped steps only if all non-skipped steps are done
  const nextActive =
    milestones.find((m) => !m.completed && !m.skipped) ||
    milestones.find((m) => !m.completed && m.skipped) ||
    null;

  const nextBestAction: NextBestActionRecommendation | null = nextActive
    ? {
        milestone: nextActive,
        reason: nextActive.skipped
          ? `All non-skipped steps are complete — revisiting "${nextActive.title}" closes a remaining milestone gap.`
          : params.personal.baseline?.readiness === "ready_to_sell" && nextActive.stage === "convert"
          ? `Your baseline indicates you are ready to sell; completing "${nextActive.title}" moves directly toward your first customer.`
          : `Step ${nextActive.step} (${nextActive.stageLabel}) is the earliest uncompleted milestone based on your verified workspace records.`,
        primaryActionLabel: nextActive.actionLabel,
        deepLinkPath: nextActive.deepLinkPath,
        estimatedEffort: nextActive.estimatedEffort,
        completionCriteria: nextActive.completionCriteria,
        academyPath: nextActive.academyPath,
        academyLabel: nextActive.academyLabel,
        draftHandoff: nextActive.draftHandoff
      }
    : null;

  const stageOrder: FirstSaleStage[] = ["foundation", "build", "attract", "convert", "operate"];
  const stages: FirstSaleStageSummary[] = stageOrder.map((stageId) => {
    const inStage = milestones.filter((m) => m.stage === stageId);
    return {
      id: stageId,
      label: STAGE_META[stageId].label,
      description: STAGE_META[stageId].description,
      completedCount: inStage.filter((m) => m.completed).length,
      totalCount: inStage.length
    };
  });

  const completedCount = milestones.filter((m) => m.completed).length;
  const successScore = computeSuccessScore({
    milestones,
    baseline: params.personal.baseline,
    verifiedCreatorSalesCount: params.snapshot.verifiedCreatorSalesCount
  });

  return {
    milestones,
    completedCount,
    totalMilestones: milestones.length,
    percentComplete: Math.round((completedCount / milestones.length) * 100),
    nextRecommendedMilestone: nextActive,
    nextBestAction,
    stages,
    successScore,
    baseline: params.personal.baseline,
    hasAchievedFirstVerifiedSale: base.hasAchievedFirstVerifiedSale,
    verifiedCreatorSalesCount: base.verifiedCreatorSalesCount,
    excludedSalesCount: base.excludedSalesCount,
    recentOutcomes: params.recentOutcomes || [],
    weeklyReviews: params.personal.weeklyReviews || [],
    celebrationUnlocked: base.hasAchievedFirstVerifiedSale,
    isReturningCreator: completedCount > 0 || Boolean(params.personal.baseline),
    guidedVsExplorerNote:
      "First Sale Engine provides one prioritized guided path based on your real completed milestones. Use App Hub anytime to freely explore all ContentPaysUs applications."
  };
}

export async function loadFirstSalePersonalState(
  db: Firestore,
  userId: string
): Promise<FirstSalePersonalState> {
  const snap = await db.collection(COLLECTION).doc(userId).get().catch(() => null);
  if (!snap || !snap.exists) {
    return {
      userId,
      baseline: null,
      overrides: {},
      weeklyReviews: [],
      updatedAt: ""
    };
  }
  const d = (snap.data() || {}) as Record<string, any>;
  return {
    userId,
    baseline: d.baseline && typeof d.baseline === "object" ? (d.baseline as FirstSaleBaseline) : null,
    overrides: d.overrides && typeof d.overrides === "object" ? (d.overrides as Record<string, FirstSaleStepOverride>) : {},
    weeklyReviews: Array.isArray(d.weeklyReviews) ? (d.weeklyReviews as WeeklyReviewEntry[]).slice(0, 8) : [],
    updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : ""
  };
}

export async function saveFirstSaleBaseline(
  db: Firestore,
  userId: string,
  input: { targetAudience?: string; coreProblem?: string; starterOffer?: string; readiness?: string }
): Promise<FirstSaleBaseline> {
  const targetAudience = sanitizeDomainEventText(input.targetAudience || "", 240);
  const coreProblem = sanitizeDomainEventText(input.coreProblem || "", 320);
  const starterOffer = sanitizeDomainEventText(input.starterOffer || "", 240);
  const validReadiness = new Set<FirstSaleReadiness>(["exploring", "building", "ready_to_sell", "selling"]);
  const readiness: FirstSaleReadiness = validReadiness.has(input.readiness as FirstSaleReadiness)
    ? (input.readiness as FirstSaleReadiness)
    : "building";

  if (!targetAudience && !coreProblem && !starterOffer) {
    throw new Error("Please share at least your target audience, core problem, or starter offer.");
  }

  const now = new Date().toISOString();
  const baseline: FirstSaleBaseline = {
    targetAudience,
    coreProblem,
    starterOffer,
    readiness,
    updatedAt: now
  };

  await db.collection(COLLECTION).doc(userId).set(
    {
      userId,
      baseline,
      updatedAt: now
    },
    { merge: true }
  );

  // Non-destructively sync into Business Profile only for currently empty fields
  try {
    const loaded = await loadBusinessProfile(db, userId, DEFAULT_BUSINESS_ID);
    const bp = loaded.profile;
    const patchNeeded =
      (targetAudience && !bp.targetAudience.idealCustomers) ||
      (coreProblem && !bp.targetAudience.customerProblems) ||
      (starterOffer && bp.productsAndOffers.length === 0);
    if (patchNeeded) {
      await saveBusinessProfile(
        db,
        userId,
        {
          ...bp,
          targetAudience: {
            ...bp.targetAudience,
            idealCustomers: bp.targetAudience.idealCustomers || targetAudience,
            customerProblems: bp.targetAudience.customerProblems || coreProblem
          },
          productsAndOffers:
            bp.productsAndOffers.length > 0
              ? bp.productsAndOffers
              : starterOffer
              ? [
                  {
                    id: "starter_offer_baseline",
                    name: starterOffer,
                    category: "digital_product",
                    availabilityStatus: "planned",
                    description: coreProblem || "Starter creator offer"
                  }
                ]
              : []
        },
        DEFAULT_BUSINESS_ID
      );
    }
  } catch {
    // Non-fatal: baseline itself is persisted in first_sale_profiles
  }

  await emitDomainEvent(
    {
      userId,
      businessId: DEFAULT_BUSINESS_ID,
      sourceAppId: "first_sale_engine",
      eventType: "milestone.completed",
      provenance: "user_provided_fact",
      entityType: "first_sale_baseline",
      entityId: userId,
      summary: `Updated First Sale onboarding baseline (readiness: ${readiness}).`,
      payload: { readiness, hasAudience: Boolean(targetAudience), hasProblem: Boolean(coreProblem), hasOffer: Boolean(starterOffer) }
    },
    db
  ).catch(() => {});

  return baseline;
}

export async function saveFirstSaleStepOverride(
  db: Firestore,
  userId: string,
  input: { stepId: string; action: "skip" | "unskip" | "self_report_complete" | "clear"; note?: string }
): Promise<Record<string, FirstSaleStepOverride>> {
  const stepId = String(input.stepId || "").trim();
  const meta = MILESTONE_METADATA[stepId];
  if (!meta) {
    throw new Error(`Unknown milestone step: ${stepId}`);
  }
  if (stepId === "verified_first_sale") {
    throw new Error("Verified First Sale cannot be skipped or self-reported; it requires an eligible verified customer sale.");
  }
  if (input.action === "skip" && !meta.canSkip) {
    throw new Error(`Milestone "${stepId}" is a core step and cannot be skipped.`);
  }
  if (input.action === "self_report_complete" && !meta.canSelfReport) {
    throw new Error(`Milestone "${stepId}" requires verified platform evidence and cannot be self-reported.`);
  }

  const current = await loadFirstSalePersonalState(db, userId);
  const nextOverrides = { ...(current.overrides || {}) };
  const now = new Date().toISOString();

  if (input.action === "unskip" || input.action === "clear") {
    delete nextOverrides[stepId];
  } else {
    nextOverrides[stepId] = {
      stepId,
      status: input.action === "skip" ? "skipped" : "self_reported_complete",
      note: sanitizeDomainEventText(input.note || "", 200) || undefined,
      updatedAt: now
    };
  }

  await db.collection(COLLECTION).doc(userId).set(
    {
      userId,
      overrides: nextOverrides,
      updatedAt: now
    },
    { merge: true }
  );

  await emitDomainEvent(
    {
      userId,
      businessId: DEFAULT_BUSINESS_ID,
      sourceAppId: "first_sale_engine",
      eventType: "milestone.completed",
      provenance: "user_provided_fact",
      entityType: "first_sale_step",
      entityId: stepId,
      summary: `Milestone ${stepId} marked ${input.action}.`,
      payload: { stepId, action: input.action }
    },
    db
  ).catch(() => {});

  return nextOverrides;
}

export async function saveWeeklyReview(
  db: Firestore,
  userId: string,
  input: {
    shippedSummary?: string;
    conversationsCount?: number;
    offersMadeCount?: number;
    nextWeekFocus?: string;
  }
): Promise<WeeklyReviewEntry> {
  const shippedSummary = sanitizeDomainEventText(input.shippedSummary || "", 400);
  const nextWeekFocus = sanitizeDomainEventText(input.nextWeekFocus || "", 300);
  if (!shippedSummary && !nextWeekFocus) {
    throw new Error("Add what you shipped or your focus for next week to save a weekly review.");
  }
  const conversationsCount = Math.max(0, Math.min(500, Math.round(Number(input.conversationsCount || 0)) || 0));
  const offersMadeCount = Math.max(0, Math.min(500, Math.round(Number(input.offersMadeCount || 0)) || 0));
  const now = new Date().toISOString();
  const weekStart = now.slice(0, 10);
  const entry: WeeklyReviewEntry = {
    id: `review_${Date.now()}`,
    weekStart,
    shippedSummary,
    conversationsCount,
    offersMadeCount,
    nextWeekFocus,
    createdAt: now
  };

  const current = await loadFirstSalePersonalState(db, userId);
  const nextReviews = [entry, ...(current.weeklyReviews || [])].slice(0, 8);
  await db.collection(COLLECTION).doc(userId).set(
    {
      userId,
      weeklyReviews: nextReviews,
      updatedAt: now
    },
    { merge: true }
  );

  await emitDomainEvent(
    {
      userId,
      businessId: DEFAULT_BUSINESS_ID,
      sourceAppId: "first_sale_engine",
      eventType: "milestone.completed",
      provenance: "user_provided_fact",
      entityType: "weekly_review",
      entityId: entry.id,
      summary: `Completed weekly review (${conversationsCount} conversations, ${offersMadeCount} offers made).`,
      payload: { weekStart, conversationsCount, offersMadeCount }
    },
    db
  ).catch(() => {});

  return entry;
}

export async function loadRecentOutcomes(db: Firestore, userId: string) {
  const events = await listDomainEvents(userId, { limit: 8 }, db).catch(() => []);
  return events.map((e) => ({
    id: e.id,
    eventType: e.eventType,
    sourceAppId: e.sourceAppId,
    summary: e.summary,
    provenance: e.provenance,
    occurredAt: e.occurredAt
  }));
}
