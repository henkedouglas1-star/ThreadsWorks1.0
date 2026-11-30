/**
 * ProductWorks — Core Domain Contracts, Format Registry, Brand Themes & Input Validation
 * Phase 1: Create (Digital Guide primary vertical slice + extensible structured format registry)
 */

export type ProductFormatId =
  | "guide"
  | "ebook"
  | "workbook"
  | "playbook"
  | "framework"
  | "prompt_library"
  | "course";

export type RequestedProductFormat = ProductFormatId | "ai_decide";

export type ContentBlockType =
  | "heading"
  | "paragraph"
  | "list"
  | "steps"
  | "table"
  | "example"
  | "case_study"
  | "exercise"
  | "worksheet"
  | "checklist"
  | "quote"
  | "warning"
  | "definition"
  | "prompt"
  | "citation"
  | "page_break";

export type ContentBlockOrigin = "ai_generated" | "user_edited" | "user_created";

export interface ContentBlock {
  id: string;
  type: ContentBlockType;
  label?: string;
  text: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  locked: boolean;
  origin: ContentBlockOrigin;
  sourceIds?: string[];
  updatedAt: string;
}

export type ProductSectionStatus = "pending" | "generating" | "completed" | "failed";

export interface ProductSection {
  id: string;
  index: number;
  title: string;
  summary: string;
  objective: string;
  status: ProductSectionStatus;
  blocks: ContentBlock[];
  wordCount: number;
  errorMessage?: string;
  attempts: number;
  updatedAt: string;
}

export type KnowledgeUnitType =
  | "fact"
  | "concept"
  | "framework"
  | "step"
  | "example"
  | "story"
  | "metric"
  | "warning"
  | "quote"
  | "assumption";

export type KnowledgeProvenance =
  | "user_provided"
  | "shared_intelligence"
  | "inferred"
  | "assumption";

export interface KnowledgeUnit {
  id: string;
  type: KnowledgeUnitType;
  content: string;
  provenance: KnowledgeProvenance;
  confidence: "high" | "medium" | "low";
}

/** Owner-scoped reusable knowledge; sharing requires explicit approval. */
export interface SavedKnowledgeUnit extends KnowledgeUnit {
  ownerId: string;
  businessId: string;
  sourceProjectId: string;
  sourceUnitId: string;
  approvalStatus: "pending" | "approved";
  createdAt: string;
  updatedAt: string;
}

export interface BlueprintSection {
  id: string;
  index: number;
  title: string;
  objective: string;
  keyConcepts: string[];
  requiredBlocks: ContentBlockType[];
  exampleIdea: string;
  exerciseIdea: string;
  completionCriteria: string;
}

export interface ProductBlueprint {
  title: string;
  subtitle: string;
  format: ProductFormatId;
  targetAudience: string;
  promisedOutcome: string;
  tone: string;
  sections: BlueprintSection[];
  estimatedReadTimeMinutes: number;
  createdAt: string;
}

export type BrandThemePresetId =
  | "minimal_editorial"
  | "professional_business"
  | "educational_workbook"
  | "premium_creator";

export interface BrandTheme {
  presetId: BrandThemePresetId;
  name: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: "sans" | "serif" | "mono";
  bodyFont: "sans" | "serif";
  authorName: string;
  subtitle: string;
  coverStyle: "editorial" | "executive" | "workbook" | "bold";
}

export type ValidationDimensionKey =
  | "accuracy_grounding"
  | "usefulness_value"
  | "completeness"
  | "clarity_readability"
  | "structural_consistency"
  | "audience_relevance"
  | "differentiation_depth"
  | "presentation_readiness";

export interface ValidationDimensionScore {
  dimension: ValidationDimensionKey;
  label: string;
  weight: number;
  score: number; // 0-100
  notes: string;
}

export interface ValidationIssue {
  id: string;
  severity: "blocking" | "warning" | "suggestion";
  category: string;
  sectionId?: string;
  blockId?: string;
  message: string;
  recommendedAction: string;
}

export interface ValidationReport {
  overallScore: number; // 0-100 weighted
  status: "passed" | "revision_required";
  dimensions: ValidationDimensionScore[];
  blockingIssues: ValidationIssue[];
  issues: ValidationIssue[];
  summary: string;
  disclaimer: string;
  evaluatedAt: string;
}

export type ProductStatus =
  | "generating"
  | "ready_for_review"
  | "partially_completed"
  | "revision_required"
  | "approved"
  | "failed";

export interface ProductSharedContextSummary {
  usedSharedIntelligence: boolean;
  businessName?: string;
  creatorName?: string;
  targetAudience?: string;
  voiceStyle?: string;
  brandColorsUsed?: string[];
  retrievedAt: string;
}

export interface ProductDocument {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  subtitle: string;
  format: ProductFormatId;
  targetAudience: string;
  promisedOutcome: string;
  tone: string;
  status: ProductStatus;
  currentVersion: number;
  blueprint: ProductBlueprint;
  knowledgeUnits: KnowledgeUnit[];
  sections: ProductSection[];
  theme: BrandTheme;
  validationReport?: ValidationReport | null;
  sharedContextSummary?: ProductSharedContextSummary;
  totalWordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductProject {
  id: string;
  ownerId: string;
  businessId: string;
  title: string;
  idea: string;
  sourceNotes: string;
  targetAudience: string;
  desiredOutcome: string;
  tone: string;
  format: ProductFormatId;
  requestedFormat: RequestedProductFormat;
  mode: "quick" | "guided";
  guidedAnswers?: Record<string, string>;
  useSharedIntelligence: boolean;
  activeProductId?: string | null;
  latestJobId?: string | null;
  status: "draft" | "generating" | "ready" | "archived";
  createdAt: string;
  updatedAt: string;
}

export interface ProductVersionSnapshot {
  title: string;
  subtitle: string;
  theme: BrandTheme;
  sections: ProductSection[];
}

export interface ProductVersion {
  id: string;
  productId: string;
  ownerId: string;
  versionNumber: number;
  label: string;
  reason: string;
  contentHash: string;
  snapshot: ProductVersionSnapshot;
  createdAt: string;
}

export type ProductJobStage =
  | "queued"
  | "extracting"
  | "planning"
  | "generating"
  | "validating"
  | "ready_for_review"
  | "partially_completed"
  | "failed"
  | "cancelled";

export interface ProductJobSectionState {
  sectionId: string;
  title: string;
  status: "pending" | "running" | "completed" | "failed";
  attempts: number;
  error?: string;
}

export interface ProductJobCostTelemetry {
  totalCalls: number;
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  cachedTokens: number;
  estimatedCostUsd: number;
  modelUsed: string;
  totalLatencyMs: number;
}

export interface ProductJob {
  id: string;
  ownerId: string;
  projectId: string;
  productId: string;
  idempotencyKey: string;
  status: ProductJobStage;
  currentStageLabel: string;
  progressPercent: number;
  totalSections: number;
  completedSections: number;
  failedSections: number;
  sectionStates: ProductJobSectionState[];
  attempts: number;
  maxAttempts: number;
  workerInstanceId?: string | null;
  lastHeartbeatAt?: string | null;
  leaseExpiresAt: number;
  cancelRequested: boolean;
  entitlementCharged: boolean;
  costTelemetry?: ProductJobCostTelemetry;
  warnings: string[];
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export type ExportFormat = "pdf" | "docx" | "markdown" | "json";

export interface ProductExportRecord {
  id: string;
  productId: string;
  projectId: string;
  ownerId: string;
  versionId: string;
  versionNumber: number;
  contentHash: string;
  format: ExportFormat;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  verified: boolean;
  pageCount?: number;
  warnings: string[];
  createdAt: string;
}

export type RevisionCommand =
  | "improve"
  | "rewrite"
  | "expand"
  | "condense"
  | "simplify"
  | "add_example"
  | "add_exercise"
  | "make_actionable"
  | "check_accuracy"
  | "change_tone"
  | "custom";

export type HandoffTargetApp =
  | "threadsworks"
  | "offerworks"
  | "storeworks"
  | "funnelworks"
  | "deliveryworks";

export interface ProductWorksEntitlementStatus {
  tier: "free" | "pro" | "bundle";
  isPro: boolean;
  isBundle: boolean;
  freeGenerationsLimit: number;
  freeGenerationsUsed: number;
  canGenerate: boolean;
  remainingFreeGenerations: number | null;
  dailyGenerationsUsed?: number;
  dailyGenerationsLimit?: number;
  dailyRevisionsUsed?: number;
  dailyRevisionsLimit?: number;
  activeJobId?: string | null;
  reason?: string;
}

export interface ProductFormatDefinition {
  id: ProductFormatId;
  label: string;
  tagline: string;
  recommendedFor: string;
  defaultSectionCount: number;
  minSections: number;
  requiredBlockTypes: ContentBlockType[];
  structureSummary: string;
  phase1Primary: boolean;
}

export const PRODUCT_FORMATS: ReadonlyArray<ProductFormatDefinition> = [
  {
    id: "guide",
    label: "Digital Guide",
    tagline: "Complete step-by-step instructional guide with examples, checklists, and action plans.",
    recommendedFor: "Lead magnets, flagship entry products ($9–$49), and practical how-to handbooks.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["paragraph", "steps", "example", "checklist"],
    structureSummary: "Orientation -> Core Principles -> Step-by-Step Execution -> Real-World Examples & Pitfalls -> Action Checklist & Next Steps",
    phase1Primary: true
  },
  {
    id: "ebook",
    label: "Ebook",
    tagline: "Structured multi-chapter book with deep teaching prose, stories, and chapter takeaways.",
    recommendedFor: "Authority-building books and deep-dive topic monographs.",
    defaultSectionCount: 6,
    minSections: 4,
    requiredBlockTypes: ["paragraph", "example", "quote", "list"],
    structureSummary: "Introduction -> Foundation Chapters -> Applied Method -> Case Examples -> Synthesis & Action Plan",
    phase1Primary: false
  },
  {
    id: "workbook",
    label: "Interactive Workbook",
    tagline: "Guided exercises, reflection prompts, worksheets, and completion checklists.",
    recommendedFor: "Coaching companions, workshops, and self-paced implementation.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["paragraph", "exercise", "worksheet", "checklist"],
    structureSummary: "How to Use -> Self-Audit -> Guided Exercises -> Implementation Worksheets -> Review Checklist",
    phase1Primary: false
  },
  {
    id: "playbook",
    label: "Action Playbook",
    tagline: "Tactical execution manual with SOPs, decision rules, and pitfall warnings.",
    recommendedFor: "Operators, freelancers, and B2B/creator systems.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["steps", "warning", "checklist", "example"],
    structureSummary: "Mission & Prerequisites -> Core Plays -> Tactical Steps -> Failure Modes & Warnings -> Execution Scorecard",
    phase1Primary: false
  },
  {
    id: "framework",
    label: "Framework & Method",
    tagline: "Signature methodology with named pillars, definitions, tables, and application maps.",
    recommendedFor: "Consultants, educators, and signature IP products.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["definition", "table", "steps", "example"],
    structureSummary: "The Core Model -> Pillar Breakdown -> Comparison Matrix -> Applied Walkthrough -> Diagnostic Rubric",
    phase1Primary: false
  },
  {
    id: "prompt_library",
    label: "Prompt & Template Library",
    tagline: "Curated copy-ready prompts, usage instructions, variables, and worked examples.",
    recommendedFor: "AI workflows, creator kits, and productivity packs.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["prompt", "steps", "example", "warning"],
    structureSummary: "Setup & Variables -> Core Prompt Pack -> Advanced Prompts -> Quality Checks -> Workflow Combinations",
    phase1Primary: false
  },
  {
    id: "course",
    label: "Mini-Course Curriculum",
    tagline: "Structured modules, lesson teaching scripts, applied assignments, and review checks.",
    recommendedFor: "Digital courses, cohorts, and DeliveryWorks hosted programs.",
    defaultSectionCount: 5,
    minSections: 4,
    requiredBlockTypes: ["paragraph", "steps", "exercise", "checklist"],
    structureSummary: "Course Roadmap -> Module Lessons -> Applied Assignments -> Common Obstacles -> Graduation Action Plan",
    phase1Primary: false
  }
];

export const BRAND_THEME_PRESETS: Record<BrandThemePresetId, Omit<BrandTheme, "authorName" | "subtitle">> = {
  minimal_editorial: {
    presetId: "minimal_editorial",
    name: "Minimal Editorial",
    primaryColor: "#0f172a",
    accentColor: "#4f46e5",
    backgroundColor: "#ffffff",
    textColor: "#1e293b",
    headingFont: "serif",
    bodyFont: "sans",
    coverStyle: "editorial"
  },
  professional_business: {
    presetId: "professional_business",
    name: "Professional Business",
    primaryColor: "#1e3a5f",
    accentColor: "#0284c7",
    backgroundColor: "#ffffff",
    textColor: "#0f172a",
    headingFont: "sans",
    bodyFont: "sans",
    coverStyle: "executive"
  },
  educational_workbook: {
    presetId: "educational_workbook",
    name: "Educational Workbook",
    primaryColor: "#14532d",
    accentColor: "#059669",
    backgroundColor: "#fcfdfa",
    textColor: "#1f2937",
    headingFont: "sans",
    bodyFont: "sans",
    coverStyle: "workbook"
  },
  premium_creator: {
    presetId: "premium_creator",
    name: "Premium Creator",
    primaryColor: "#312e81",
    accentColor: "#7c3aed",
    backgroundColor: "#fdfcff",
    textColor: "#18181b",
    headingFont: "serif",
    bodyFont: "sans",
    coverStyle: "bold"
  }
};

export function getFormatDefinition(format: string): ProductFormatDefinition {
  return PRODUCT_FORMATS.find((f) => f.id === format) || PRODUCT_FORMATS[0];
}

export function createBrandTheme(
  presetId: BrandThemePresetId = "minimal_editorial",
  overrides?: Partial<BrandTheme>
): BrandTheme {
  const base = BRAND_THEME_PRESETS[presetId] || BRAND_THEME_PRESETS.minimal_editorial;
  return {
    ...base,
    authorName: overrides?.authorName?.trim() || "",
    subtitle: overrides?.subtitle?.trim() || "",
    ...(overrides?.primaryColor && /^#[0-9a-fA-F]{6}$/.test(overrides.primaryColor)
      ? { primaryColor: overrides.primaryColor }
      : {}),
    ...(overrides?.accentColor && /^#[0-9a-fA-F]{6}$/.test(overrides.accentColor)
      ? { accentColor: overrides.accentColor }
      : {}),
    ...(overrides?.headingFont ? { headingFont: overrides.headingFont } : {}),
    ...(overrides?.bodyFont ? { bodyFont: overrides.bodyFont } : {})
  };
}

export function sanitizeProductFilename(title: string, extension: string): string {
  const cleanBase = String(title || "digital-product")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "digital-product";
  const cleanExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "txt";
  return `${cleanBase}.${cleanExt}`;
}

export function countBlockWords(block: ContentBlock): number {
  const parts: string[] = [];
  if (block.label) parts.push(block.label);
  if (block.text) parts.push(block.text);
  if (Array.isArray(block.items)) parts.push(block.items.join(" "));
  if (Array.isArray(block.headers)) parts.push(block.headers.join(" "));
  if (Array.isArray(block.rows)) {
    for (const row of block.rows) {
      if (Array.isArray(row)) parts.push(row.join(" "));
    }
  }
  const combined = parts.join(" ").trim();
  if (!combined) return 0;
  return combined.split(/\s+/).filter(Boolean).length;
}

export function countSectionWords(section: Pick<ProductSection, "blocks">): number {
  if (!Array.isArray(section.blocks)) return 0;
  return section.blocks.reduce((sum, b) => sum + countBlockWords(b), 0);
}

export function countProductWords(sections: Array<Pick<ProductSection, "blocks">>): number {
  if (!Array.isArray(sections)) return 0;
  return sections.reduce((sum, s) => sum + countSectionWords(s), 0);
}

export const PRODUCTWORKS_LIMITS = {
  MAX_IDEA_CHARS: 6000,
  MAX_SOURCE_NOTES_CHARS: 24000,
  MAX_TITLE_CHARS: 140,
  MAX_AUDIENCE_CHARS: 400,
  MAX_OUTCOME_CHARS: 500,
  MAX_TONE_CHARS: 160,
  MAX_SECTIONS: 12,
  MAX_BLOCKS_PER_SECTION: 40
} as const;

export interface CreateProductInput {
  idea: string;
  title?: string;
  sourceNotes?: string;
  targetAudience?: string;
  desiredOutcome?: string;
  tone?: string;
  format?: RequestedProductFormat;
  mode?: "quick" | "guided";
  guidedAnswers?: Record<string, string>;
  useSharedIntelligence?: boolean;
  themePreset?: BrandThemePresetId;
  businessId?: string;
  idempotencyKey?: string;
}

export function validateCreateProductInput(raw: unknown): {
  valid: boolean;
  error?: string;
  normalized?: Required<
    Pick<
      CreateProductInput,
      | "idea"
      | "title"
      | "sourceNotes"
      | "targetAudience"
      | "desiredOutcome"
      | "tone"
      | "format"
      | "mode"
      | "useSharedIntelligence"
      | "themePreset"
      | "businessId"
    >
  > & { guidedAnswers: Record<string, string>; idempotencyKey?: string };
} {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "Request body must be a JSON object." };
  }
  const input = raw as Record<string, unknown>;
  const idea = typeof input.idea === "string" ? input.idea.trim() : "";
  if (idea.length < 10) {
    return {
      valid: false,
      error: "Please describe your product idea in at least 10 characters so ProductWorks can build a substantive guide."
    };
  }
  if (idea.length > PRODUCTWORKS_LIMITS.MAX_IDEA_CHARS) {
    return {
      valid: false,
      error: `Product idea exceeds maximum length of ${PRODUCTWORKS_LIMITS.MAX_IDEA_CHARS} characters.`
    };
  }

  const sourceNotes = typeof input.sourceNotes === "string" ? input.sourceNotes.trim() : "";
  if (sourceNotes.length > PRODUCTWORKS_LIMITS.MAX_SOURCE_NOTES_CHARS) {
    return {
      valid: false,
      error: `Source notes exceed maximum length of ${PRODUCTWORKS_LIMITS.MAX_SOURCE_NOTES_CHARS} characters.`
    };
  }

  const validFormats = new Set<string>([
    "guide",
    "ebook",
    "workbook",
    "playbook",
    "framework",
    "prompt_library",
    "course",
    "ai_decide"
  ]);
  const rawFormat = typeof input.format === "string" ? input.format.trim().toLowerCase() : "guide";
  const format = (validFormats.has(rawFormat) ? rawFormat : "guide") as RequestedProductFormat;

  const validThemes = new Set<string>(Object.keys(BRAND_THEME_PRESETS));
  const rawTheme = typeof input.themePreset === "string" ? input.themePreset.trim() : "minimal_editorial";
  const themePreset = (validThemes.has(rawTheme) ? rawTheme : "minimal_editorial") as BrandThemePresetId;

  const guidedAnswers: Record<string, string> = {};
  if (input.guidedAnswers && typeof input.guidedAnswers === "object" && !Array.isArray(input.guidedAnswers)) {
    for (const [k, v] of Object.entries(input.guidedAnswers as Record<string, unknown>).slice(0, 8)) {
      if (typeof v === "string" && v.trim()) {
        guidedAnswers[String(k).slice(0, 60)] = v.trim().slice(0, 800);
      }
    }
  }

  const idempotencyKey =
    typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)
      : undefined;

  return {
    valid: true,
    normalized: {
      idea,
      title: typeof input.title === "string" ? input.title.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_TITLE_CHARS) : "",
      sourceNotes,
      targetAudience:
        typeof input.targetAudience === "string"
          ? input.targetAudience.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_AUDIENCE_CHARS)
          : "",
      desiredOutcome:
        typeof input.desiredOutcome === "string"
          ? input.desiredOutcome.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_OUTCOME_CHARS)
          : "",
      tone:
        typeof input.tone === "string"
          ? input.tone.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_TONE_CHARS)
          : "",
      format,
      mode: input.mode === "guided" ? "guided" : "quick",
      guidedAnswers,
      useSharedIntelligence: input.useSharedIntelligence !== false,
      themePreset,
      businessId:
        typeof input.businessId === "string" && input.businessId.trim()
          ? input.businessId.trim().slice(0, 80)
          : "default",
      idempotencyKey
    }
  };
}

export function resolveRecommendedFormat(
  requested: RequestedProductFormat,
  idea: string
): ProductFormatId {
  if (requested !== "ai_decide") return requested;
  const lower = idea.toLowerCase();
  if (/\b(prompt|prompts|chatgpt|ai template|claude)\b/.test(lower)) return "prompt_library";
  if (/\b(workbook|journal|worksheet|exercises|self-audit)\b/.test(lower)) return "workbook";
  if (/\b(course|curriculum|module|lesson|bootcamp)\b/.test(lower)) return "course";
  if (/\b(playbook|sop|operating procedure|sprint)\b/.test(lower)) return "playbook";
  if (/\b(framework|methodology|model|matrix)\b/.test(lower)) return "framework";
  if (/\b(ebook|book|chapters|manifesto)\b/.test(lower)) return "ebook";
  return "guide";
}
