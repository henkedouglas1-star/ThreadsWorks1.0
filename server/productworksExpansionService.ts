/**
 * ProductWorks Expansion Service (Prompt 18)
 *
 * Strengthens existing ProductWorks without duplicating products, versions, or exports:
 * - Reusable product type templates with structured starter outlines & 16:10 cover defaults
 * - 16:10 Marketplace Safe-Area Cover Spec + cost-capped cover regeneration guard
 * - Expanded quality audit (missing/duplicated sections, placeholders, unsupported claims)
 *   with deterministic non-destructive fix proposals that strictly preserve locked blocks
 * - Honest durable worker readiness report distinguishing client-driven advance vs
 *   autonomous Cloud Tasks dispatch (never enabling strict dispatch without verified proof)
 * - Failed-section-only resume plan ensuring interrupted jobs resume without duplicate charges
 */

import type { Firestore } from "firebase-admin/firestore";
import type { ContentBlock, ProductDocument, ProductJob, ProductSection } from "../src/types/productworks";
import {
  ProductWorksConflictError,
  evaluateProductQualityDeterministic,
  getProduct,
  isDurableDispatchRequired,
  resolveProductWorksDispatchConfig
} from "./productworksService";

export const MAX_COVER_REGENS_PER_PRODUCT = 3;

export interface ProductTypeTemplate {
  id: string;
  label: string;
  format: ProductDocument["format"];
  estimatedReadingMinutes: number;
  summary: string;
  recommendedSections: Array<{
    title: string;
    goal: string;
    suggestedBlockTypes: ContentBlock["type"][];
  }>;
  coverDefaults: {
    aspectRatio: "16:10";
    badge: string;
    safeAreaInsetPercent: number;
  };
}

export const PRODUCTWORKS_TYPE_TEMPLATES: readonly ProductTypeTemplate[] = [
  {
    id: "lead_magnet_checklist",
    label: "Quick-Win Action Checklist",
    format: "guide",
    estimatedReadingMinutes: 10,
    summary: "Fast, scannable step-by-step checklist designed for immediate buyer wins and free-marketplace discovery.",
    recommendedSections: [
      { title: "How to Use This Checklist", goal: "Clarify exact prerequisites and realistic scope", suggestedBlockTypes: ["paragraph", "definition"] },
      { title: "Phase 1: Foundation Setup", goal: "Eliminate common starting mistakes", suggestedBlockTypes: ["checklist", "warning"] },
      { title: "Phase 2: Core Execution Steps", goal: "Walk through repeatable actions", suggestedBlockTypes: ["steps", "checklist"] },
      { title: "Verification & Next Milestone", goal: "Confirm completion and suggest practical next step", suggestedBlockTypes: ["checklist", "worksheet"] }
    ],
    coverDefaults: { aspectRatio: "16:10", badge: "ACTION CHECKLIST", safeAreaInsetPercent: 10 }
  },
  {
    id: "practical_guide",
    label: "Practical Playbook / Guide",
    format: "ebook",
    estimatedReadingMinutes: 25,
    summary: "Structured educational guide combining real frameworks, step-by-step examples, and action prompts.",
    recommendedSections: [
      { title: "Core Problem & Realistic Outcome", goal: "Frame the real bottleneck honestly", suggestedBlockTypes: ["paragraph", "definition"] },
      { title: "The Step-by-Step Framework", goal: "Break down the repeatable mechanism", suggestedBlockTypes: ["heading", "steps", "table"] },
      { title: "Worked Examples & Patterns", goal: "Show concrete application without fabricated claims", suggestedBlockTypes: ["example", "list"] },
      { title: "Common Pitfalls & Fixes", goal: "Help buyers avoid wasted effort", suggestedBlockTypes: ["table", "warning"] },
      { title: "7-Day Implementation Plan", goal: "Turn reading into daily action", suggestedBlockTypes: ["checklist", "worksheet"] }
    ],
    coverDefaults: { aspectRatio: "16:10", badge: "PRACTICAL PLAYBOOK", safeAreaInsetPercent: 10 }
  },
  {
    id: "template_toolkit",
    label: "Editable Template Toolkit",
    format: "framework",
    estimatedReadingMinutes: 15,
    summary: "Copy-ready scripts, SOPs, and structured fill-in-the-blank templates.",
    recommendedSections: [
      { title: "Quick-Start Guide", goal: "Explain how to customize templates cleanly", suggestedBlockTypes: ["paragraph", "list"] },
      { title: "Core Templates", goal: "Provide ready-to-use copy-paste structures", suggestedBlockTypes: ["prompt", "example"] },
      { title: "Customization Worksheet", goal: "Adapt templates to buyer's real context", suggestedBlockTypes: ["worksheet", "table"] },
      { title: "Quality Review Checklist", goal: "Verify finished assets before publishing", suggestedBlockTypes: ["checklist"] }
    ],
    coverDefaults: { aspectRatio: "16:10", badge: "TEMPLATE TOOLKIT", safeAreaInsetPercent: 10 }
  },
  {
    id: "mini_course_workbook",
    label: "Mini-Course & Implementation Workbook",
    format: "course",
    estimatedReadingMinutes: 35,
    summary: "Lesson-by-lesson curriculum paired with reflection exercises and completion checks.",
    recommendedSections: [
      { title: "Module 1: Clarity & Setup", goal: "Define starting baseline", suggestedBlockTypes: ["paragraph", "worksheet"] },
      { title: "Module 2: Building Your Core Asset", goal: "Hands-on creation lesson", suggestedBlockTypes: ["steps", "example"] },
      { title: "Module 3: Distribution & Feedback", goal: "Share with real people and collect honest notes", suggestedBlockTypes: ["list", "definition"] },
      { title: "Module 4: Review & Iteration", goal: "Measure real progress and refine", suggestedBlockTypes: ["checklist", "worksheet"] }
    ],
    coverDefaults: { aspectRatio: "16:10", badge: "MINI-COURSE WORKBOOK", safeAreaInsetPercent: 10 }
  },
  {
    id: "swipe_file_pack",
    label: "Curated Prompt & Swipe File Pack",
    format: "prompt_library",
    estimatedReadingMinutes: 15,
    summary: "Structured AI prompt library and messaging frameworks with usage notes.",
    recommendedSections: [
      { title: "Prompt Engineering Rules", goal: "Teach how to ground prompts in real facts", suggestedBlockTypes: ["paragraph", "definition"] },
      { title: "Discovery & Research Prompts", goal: "Clarify audience bottlenecks", suggestedBlockTypes: ["prompt", "warning"] },
      { title: "Drafting & Revision Prompts", goal: "Create and refine original assets", suggestedBlockTypes: ["prompt", "example"] },
      { title: "Quality Verification Prompts", goal: "Check accuracy and remove fluff", suggestedBlockTypes: ["prompt", "checklist"] }
    ],
    coverDefaults: { aspectRatio: "16:10", badge: "PROMPT PACK", safeAreaInsetPercent: 10 }
  }
];

export interface MarketplaceCoverSafeAreaSpec {
  aspectRatio: "16:10";
  widthPx: 1600;
  heightPx: 1000;
  safeArea: {
    topPercent: 10;
    rightPercent: 10;
    bottomPercent: 10;
    leftPercent: 10;
    innerWidthPx: 1280;
    innerHeightPx: 800;
  };
  headline: string;
  subtitle: string;
  badge: string;
  authorName: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  regenerationCount: number;
  maxRegenerations: number;
  canRegenerateImage: boolean;
  warnings: string[];
}

export function buildMarketplaceCoverSafeAreaSpec(
  product: Pick<ProductDocument, "title" | "subtitle" | "format" | "theme"> & {
    coverRegenerationCount?: number;
    coverBadge?: string;
  }
): MarketplaceCoverSafeAreaSpec {
  const headline = String(product.title || "Untitled Digital Product").trim();
  const subtitle = String(product.subtitle || "").trim();
  const regens = Math.max(0, Math.round(Number(product.coverRegenerationCount || 0)));
  const warnings: string[] = [];

  if (headline.length > 64) {
    warnings.push("Title exceeds 64 characters and may wrap tightly inside the 16:10 marketplace safe area.");
  }
  if (subtitle.length > 110) {
    warnings.push("Subtitle exceeds 110 characters; keep subtitles concise for mobile card readability.");
  }
  if (regens >= MAX_COVER_REGENS_PER_PRODUCT) {
    warnings.push(`Cover regeneration cost limit reached (${regens}/${MAX_COVER_REGENS_PER_PRODUCT}). Edit text/theme directly without extra AI spend.`);
  }

  return {
    aspectRatio: "16:10",
    widthPx: 1600,
    heightPx: 1000,
    safeArea: {
      topPercent: 10,
      rightPercent: 10,
      bottomPercent: 10,
      leftPercent: 10,
      innerWidthPx: 1280,
      innerHeightPx: 800
    },
    headline,
    subtitle,
    badge: String(product.coverBadge || product.format || "DIGITAL PRODUCT").replace(/_/g, " ").toUpperCase(),
    authorName: String(product.theme?.authorName || "").trim(),
    primaryColor: product.theme?.primaryColor || "#312e81",
    accentColor: product.theme?.accentColor || "#6366f1",
    backgroundColor: product.theme?.backgroundColor || "#ffffff",
    regenerationCount: regens,
    maxRegenerations: MAX_COVER_REGENS_PER_PRODUCT,
    canRegenerateImage: regens < MAX_COVER_REGENS_PER_PRODUCT,
    warnings
  };
}

export async function recordCoverRegenerationRequest(
  db: Firestore,
  ownerId: string,
  productId: string,
  patch: { headline?: string; subtitle?: string; badge?: string; requestImageRegen?: boolean }
): Promise<{ coverSpec: MarketplaceCoverSafeAreaSpec; imageRegenerated: boolean }> {
  const product = await getProduct(db, ownerId, productId);
  const currentCount = Math.max(0, Math.round(Number((product as any).coverRegenerationCount || 0)));

  if (patch.requestImageRegen && currentCount >= MAX_COVER_REGENS_PER_PRODUCT) {
    throw new ProductWorksConflictError(
      `Cover image regeneration limit reached (${currentCount}/${MAX_COVER_REGENS_PER_PRODUCT}) to control AI costs.`
    );
  }

  const nextTitle = typeof patch.headline === "string" && patch.headline.trim() ? patch.headline.trim().slice(0, 140) : product.title;
  const nextSubtitle = typeof patch.subtitle === "string" ? patch.subtitle.trim().slice(0, 220) : product.subtitle;
  const nextBadge = typeof patch.badge === "string" ? patch.badge.trim().slice(0, 48) : (product as any).coverBadge;
  const nextCount = patch.requestImageRegen ? currentCount + 1 : currentCount;
  const now = new Date().toISOString();

  await db
    .collection("productworks_products")
    .doc(productId)
    .set(
      {
        title: nextTitle,
        subtitle: nextSubtitle,
        coverBadge: nextBadge || null,
        coverRegenerationCount: nextCount,
        updatedAt: now
      },
      { merge: true }
    );

  const coverSpec = buildMarketplaceCoverSafeAreaSpec({
    ...product,
    title: nextTitle,
    subtitle: nextSubtitle,
    coverBadge: nextBadge,
    coverRegenerationCount: nextCount
  });

  return { coverSpec, imageRegenerated: Boolean(patch.requestImageRegen) };
}

// =========================================================================
// EXPANDED QUALITY AUDIT + NON-DESTRUCTIVE FIX PROPOSALS (LOCK-SAFE)
// =========================================================================

const PLACEHOLDER_RE = /\b(TODO|TBD|FIXME|lorem\s+ipsum)\b|\[(?:insert|add|your|placeholder)[^\]]*\]/gi;
const UNSUPPORTED_GUARANTEE_RE =
  /\b(100%\s+guaranteed|guaranteed\s+(?:income|sales|results|revenue|roi)|overnight\s+riches|proven\s+by\s+thousands)\b/gi;

export interface ExpandedQualityIssue {
  code: "missing_section" | "duplicate_section" | "placeholder_text" | "unsupported_claim";
  severity: "blocking" | "warning";
  sectionId: string;
  sectionTitle: string;
  blockId?: string;
  blockLocked?: boolean;
  message: string;
  suggestedFix: string;
}

export interface NonDestructiveFixProposal {
  sectionId: string;
  blockId: string;
  originalText: string;
  proposedText: string;
  reason: string;
  skippedBecauseLocked: boolean;
}

export function auditProductQualityExpanded(product: ProductDocument) {
  const baseReport = evaluateProductQualityDeterministic(product);
  const findings: ExpandedQualityIssue[] = [];
  const fixProposals: NonDestructiveFixProposal[] = [];

  // 1. Missing or incomplete sections
  for (const sec of product.sections) {
    if (sec.status !== "completed" || !sec.blocks || sec.blocks.length === 0) {
      findings.push({
        code: "missing_section",
        severity: "blocking",
        sectionId: sec.id,
        sectionTitle: sec.title,
        message: `Section "${sec.title}" is incomplete or empty (${sec.status}).`,
        suggestedFix: "Resume failed-section generation or add structured blocks directly in the editor."
      });
    }
  }

  // 2. Duplicate section titles or duplicate normalized body signatures
  const seenTitles = new Map<string, string>();
  const seenBodies = new Map<string, string>();
  for (const sec of product.sections) {
    const titleKey = sec.title.trim().toLowerCase();
    if (seenTitles.has(titleKey)) {
      findings.push({
        code: "duplicate_section",
        severity: "blocking",
        sectionId: sec.id,
        sectionTitle: sec.title,
        message: `Section title "${sec.title}" duplicates "${seenTitles.get(titleKey)}".`,
        suggestedFix: "Rename or merge the duplicate section so each chapter delivers distinct value."
      });
    } else {
      seenTitles.set(titleKey, sec.title);
    }

    const bodySig = (sec.blocks || [])
      .map((b) => String(b.text || "").trim().toLowerCase())
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (bodySig.length >= 60) {
      if (seenBodies.has(bodySig)) {
        findings.push({
          code: "duplicate_section",
          severity: "warning",
          sectionId: sec.id,
          sectionTitle: sec.title,
          message: `Section "${sec.title}" repeats body content already used in "${seenBodies.get(bodySig)}".`,
          suggestedFix: "Differentiate this section's examples and action steps."
        });
      } else {
        seenBodies.set(bodySig, sec.title);
      }
    }

    // 3. Placeholders & unsupported claims per block (respecting block locks!)
    for (const block of sec.blocks || []) {
      const text = String(block.text || "");
      const placeholderMatches = text.match(PLACEHOLDER_RE);
      if (placeholderMatches) {
        findings.push({
          code: "placeholder_text",
          severity: "blocking",
          sectionId: sec.id,
          sectionTitle: sec.title,
          blockId: block.id,
          blockLocked: Boolean(block.locked),
          message: `Placeholder marker detected (${placeholderMatches[0]}) in "${sec.title}".`,
          suggestedFix: block.locked
            ? "Block is locked — unlock manually to replace placeholder with real content."
            : "Replace placeholder marker with concrete creator guidance."
        });
        fixProposals.push({
          sectionId: sec.id,
          blockId: block.id,
          originalText: text,
          proposedText: text.replace(PLACEHOLDER_RE, "[Creator note: add your specific example here]").trim(),
          reason: `Flagged placeholder marker (${placeholderMatches[0]})`,
          skippedBecauseLocked: Boolean(block.locked)
        });
      }

      const claimMatches = text.match(UNSUPPORTED_GUARANTEE_RE);
      if (claimMatches) {
        findings.push({
          code: "unsupported_claim",
          severity: "blocking",
          sectionId: sec.id,
          sectionTitle: sec.title,
          blockId: block.id,
          blockLocked: Boolean(block.locked),
          message: `Unsupported guarantee or fabricated proof phrasing ("${claimMatches[0]}") detected.`,
          suggestedFix: block.locked
            ? "Block is locked — unlock manually to remove unverified guarantee language."
            : "Replace guarantee claim with honest mechanism-based outcome wording."
        });
        fixProposals.push({
          sectionId: sec.id,
          blockId: block.id,
          originalText: text,
          proposedText: text.replace(UNSUPPORTED_GUARANTEE_RE, "practical progress based on consistent execution").trim(),
          reason: `Removed unsupported guarantee claim ("${claimMatches[0]}")`,
          skippedBecauseLocked: Boolean(block.locked)
        });
      }
    }
  }

  return {
    baseReport,
    findings,
    fixProposals,
    hasBlockingFindings: findings.some((f) => f.severity === "blocking") || baseReport.blockingIssues.length > 0
  };
}

// =========================================================================
// HONEST DURABLE WORKER READINESS & FAILED-SECTION RESUME PLAN
// =========================================================================

export interface ProductWorksWorkerReadinessReport {
  executionMode: "autonomous_cloud_tasks_worker" | "client_driven_advance_fallback";
  strictDurableDispatchRequired: boolean;
  strictDurableDispatchVerified: boolean;
  configured: boolean;
  missingEnvVars: string[];
  hasOidcIdentity: boolean;
  hasWorkerSecret: boolean;
  honestStatusNote: string;
  workerGaps: string[];
}

export function getProductWorksWorkerReadinessReport(
  env: NodeJS.ProcessEnv = process.env
): ProductWorksWorkerReadinessReport {
  const cfg = resolveProductWorksDispatchConfig(env);
  const strictRequired = isDurableDispatchRequired(env);
  const workerGaps: string[] = [];

  if (!cfg.configured) {
    workerGaps.push(
      `Cloud Tasks autonomous dispatch is incomplete. Missing env vars: ${cfg.missingVars.join(", ") || "valid worker base URL"}.`
    );
  }
  if (!cfg.hasOidcIdentity) {
    workerGaps.push("Worker OIDC service account email/audience not verified in runtime env.");
  }
  if (!cfg.hasWorkerSecret && !cfg.hasOidcIdentity) {
    workerGaps.push("Neither OIDC identity nor fallback worker secret is present.");
  }
  workerGaps.push(
    "Live Cloud Tasks queue IAM/OIDC execution must be verified in GCP before enabling strict durable-only dispatch in production."
  );

  const autonomousReady = cfg.configured && cfg.hasOidcIdentity;
  return {
    executionMode: autonomousReady ? "autonomous_cloud_tasks_worker" : "client_driven_advance_fallback",
    strictDurableDispatchRequired: strictRequired,
    strictDurableDispatchVerified: false, // Never claim live GCP proof from local env alone!
    configured: cfg.configured,
    missingEnvVars: cfg.missingVars,
    hasOidcIdentity: cfg.hasOidcIdentity,
    hasWorkerSecret: cfg.hasWorkerSecret,
    honestStatusNote: autonomousReady
      ? "Cloud Tasks configuration variables are populated; live Cloud Tasks delivery still requires GCP runtime verification."
      : "Currently running in client-driven advance mode (/jobs/:id/advance) with lease/heartbeat recovery; autonomous Cloud Tasks worker dispatch is not yet provisioned in this runtime.",
    workerGaps
  };
}

export interface FailedSectionResumePlan {
  jobId: string;
  productId: string;
  completedSectionIds: string[];
  sectionsToGenerateIds: string[];
  willRebillGenerationQuota: false;
  skipReasonBySectionId: Record<string, string>;
}

/**
 * Computes a deterministic resume plan for an interrupted/partial generation job:
 * strictly skips already-completed sections and NEVER bills a duplicate generation charge.
 */
export function buildFailedSectionsResumePlan(
  job: Pick<ProductJob, "id" | "productId" | "status" | "sectionStates">,
  sections: Pick<ProductSection, "id" | "title" | "status" | "blocks">[]
): FailedSectionResumePlan {
  const jobCompletedSet = new Set(
    (job.sectionStates || []).filter((s) => s.status === "completed").map((s) => s.sectionId)
  );
  const completedSectionIds: string[] = [];
  const sectionsToGenerateIds: string[] = [];
  const skipReasonBySectionId: Record<string, string> = {};

  for (const sec of sections) {
    const hasContent = Array.isArray(sec.blocks) && sec.blocks.length > 0;
    if ((sec.status === "completed" && hasContent) || (jobCompletedSet.has(sec.id) && hasContent)) {
      completedSectionIds.push(sec.id);
      skipReasonBySectionId[sec.id] = "Already completed in prior checkpoint — preserved without regenerating.";
    } else {
      sectionsToGenerateIds.push(sec.id);
    }
  }

  return {
    jobId: job.id,
    productId: job.productId,
    completedSectionIds,
    sectionsToGenerateIds,
    willRebillGenerationQuota: false,
    skipReasonBySectionId
  };
}
