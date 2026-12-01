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
  suggestedRevisionCommand?: RevisionCommand;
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

export type ProductWorksErrorCode =
  | "VALIDATION_ERROR"
  | "ENTITLEMENT_DENIED"
  | "RATE_LIMITED"
  | "CLOUD_TASKS_DISPATCH_FAILED"
  | "WORKER_DELIVERY_EXPIRED"
  | "WORKER_CONFIG_ERROR"
  | "WORKER_AUTH_FAILED"
  | "WORKER_CLAIM_CONFLICT"
  | "WORKER_LEASE_EXPIRED"
  | "AI_AUTH_OR_CONFIG_ERROR"
  | "AI_MODEL_NOT_FOUND"
  | "AI_QUOTA_OR_RATE_LIMIT"
  | "AI_TIMEOUT"
  | "AI_EMPTY_RESPONSE"
  | "AI_MALFORMED_JSON"
  | "AI_SCHEMA_VALIDATION_FAILED"
  | "SECTION_THIN_OR_PLACEHOLDER"
  | "FIRESTORE_PERSISTENCE_ERROR"
  | "SHARED_BRAIN_SYNC_FAILED"
  | "UNKNOWN_ERROR";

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
  latestJobId?: string | null;
  sharedBrainSyncedAt?: string | null;
  sharedBrainContributionId?: string | null;
  sharedBrainSyncError?: string | null;
  totalWordCount: number;
  createdAt: string;
  updatedAt: string;
}

export type GuidedWorkflowStage = "idea" | "strategy" | "blueprint" | "create" | "finish";

export type ProductLengthPreference = "concise" | "standard" | "comprehensive";

export interface ProductStrategy {
  title: string;
  targetAudience: string;
  primaryProblem: string;
  readerStartingPoint: string;
  primaryObstacle: string;
  desiredTransformation: string;
  recommendedFormat: ProductFormatId;
  formatRationale: string;
  keyDeliverable: string;
  recommendedTone: string;
  positioning: string;
  relevantKnowledgeIds: string[];
  relevantKnowledgeHighlights: string[];
  clarificationQuestion?: string | null;
  sourceTag: "ai_recommended" | "user_edited";
  generatedAt: string;
  inputSignature?: string;
}

export interface ProductGuidedPreferences {
  lengthPreference?: ProductLengthPreference;
  sectionCount?: number;
  structureNotes?: string;
}

export interface ProductWorksContextSummary {
  ready: boolean;
  businessId: string;
  businessName?: string;
  creatorName?: string;
  targetAudience?: string;
  voiceStyle?: string;
  positioning?: string;
  approvedKnowledgeCount: number;
  approvedKnowledge: SavedKnowledgeUnit[];
}

export type ProductCreationMode = "quick" | "guided" | "discover" | "improve";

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
  mode: ProductCreationMode;
  sourceProductId?: string | null;
  guidedAnswers?: Record<string, string>;
  useSharedIntelligence: boolean;
  workflowStage?: GuidedWorkflowStage;
  strategy?: ProductStrategy | null;
  approvedStrategy?: ProductStrategy | null;
  approvedBlueprint?: ProductBlueprint | null;
  selectedKnowledgeIds?: string[];
  preferences?: ProductGuidedPreferences;
  themePreset?: BrandThemePresetId;
  draftRevision?: number;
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
  errorCode?: ProductWorksErrorCode;
  durationMs?: number;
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
  dispatchGeneration?: number;
  workerInstanceId?: string | null;
  leaseToken?: string | null;
  lastHeartbeatAt?: string | null;
  leaseExpiresAt: number;
  dispatchMode?: "cloud_tasks" | "inline_fallback" | "manual_recovery" | "inline_test" | null;
  dispatchedAt?: string | null;
  dispatchErrorCode?: ProductWorksErrorCode | null;
  dispatchErrorMessage?: string | null;
  cancelRequested: boolean;
  entitlementCharged: boolean;
  costTelemetry?: ProductJobCostTelemetry;
  sharedBrainSyncStatus?: "pending" | "synced" | "failed" | "skipped" | null;
  sharedBrainSyncError?: string | null;
  warnings: string[];
  errorCode?: ProductWorksErrorCode | null;
  errorMessage?: string | null;
  stageUpdatedAt?: string | null;
  recoverySuggested?: boolean;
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

export interface ProductOpportunityRecommendation {
  id: string;
  title: string;
  audienceProblem: string;
  usefulKnowledgeSummary: string;
  desiredOutcome: string;
  recommendedFormat: ProductFormatId;
  formatRationale: string;
  positioning: string;
  differentiation: string;
  knowledgeGaps: string[];
  suggestedOutline: string[];
  sourceTag: "ai_recommended";
}

export interface ProductDiscoveryResult {
  businessId: string;
  recommendations: ProductOpportunityRecommendation[];
  usedSharedIntelligence: boolean;
  approvedKnowledgeUsed: number;
  generatedAt: string;
}

export type ProductCampaignObjective =
  | "launch_announcement"
  | "education_value"
  | "problem_solution"
  | "behind_the_scenes"
  | "soft_invitation";

export interface ProductCampaignDraftSummary {
  id: string;
  index: number;
  angle: string;
  title: string;
  body: string;
  charCount: number;
  stage: "Draft";
  status: "draft";
  isPublished: false;
  scheduledFor: null;
  sourceProductId: string;
  sourceVersionId: string;
  businessId: string;
  projectId: string;
  reusedExisting: boolean;
}

export interface ProductCampaignContext {
  productId: string;
  productTitle: string;
  format: ProductFormatId;
  versionId: string;
  versionNumber: number;
  businessId: string;
  projectId: string;
  targetAudience: string;
  promisedOutcome: string;
  tone: string;
  completedSectionsCount: number;
  sectionHighlights: Array<{ id: string; title: string; summary: string }>;
  approvedKnowledgeCount: number;
  usedSharedIntelligence: boolean;
  creatorName?: string;
  voiceStyle?: string;
  existingCampaignDraftCount: number;
}

export interface ProductCampaignResult {
  success: boolean;
  campaignId: string;
  productId: string;
  versionId: string;
  versionNumber: number;
  businessId: string;
  projectId: string;
  count: 1 | 4 | 7;
  objective: ProductCampaignObjective;
  drafts: ProductCampaignDraftSummary[];
  createdCount: number;
  reusedCount: number;
  preservedEditedCount: number;
  summary: string;
}

export interface ProductHandoffResult {
  success: boolean;
  targetApp: HandoffTargetApp;
  createdId: string;
  collectionName: string;
  versionId: string;
  versionNumber: number;
  businessId: string;
  projectId: string;
  reusedExisting: boolean;
  preservedUserEdits: boolean;
  summary: string;
}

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
  mode?: ProductCreationMode;
  sourceProductId?: string;
  guidedAnswers?: Record<string, string>;
  useSharedIntelligence?: boolean;
  themePreset?: BrandThemePresetId;
  businessId?: string;
  idempotencyKey?: string;
  approvedStrategy?: ProductStrategy | null;
  approvedBlueprint?: ProductBlueprint | null;
  selectedKnowledgeIds?: string[];
  preferences?: ProductGuidedPreferences;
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
      mode:
        input.mode === "guided" || input.mode === "discover" || input.mode === "improve"
          ? input.mode
          : "quick",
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

const VALID_CONTENT_BLOCK_TYPE_SET = new Set<ContentBlockType>([
  "heading",
  "paragraph",
  "list",
  "steps",
  "table",
  "example",
  "case_study",
  "exercise",
  "worksheet",
  "checklist",
  "quote",
  "warning",
  "definition",
  "prompt",
  "citation",
  "page_break"
]);

const VALID_PRODUCT_FORMAT_SET = new Set<ProductFormatId>([
  "guide",
  "ebook",
  "workbook",
  "playbook",
  "framework",
  "prompt_library",
  "course"
]);

export function sanitizeProductStrategy(
  raw: unknown,
  fallbackIdea: string
): ProductStrategy | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const rawFormat = typeof s.recommendedFormat === "string" ? s.recommendedFormat.trim().toLowerCase() : "";
  const recommendedFormat: ProductFormatId = VALID_PRODUCT_FORMAT_SET.has(rawFormat as ProductFormatId)
    ? (rawFormat as ProductFormatId)
    : resolveRecommendedFormat("ai_decide", fallbackIdea);
  const formatDef = getFormatDefinition(recommendedFormat);

  const title =
    typeof s.title === "string" && s.title.trim()
      ? s.title.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_TITLE_CHARS)
      : fallbackIdea.trim().slice(0, 72) || "Untitled Digital Product";

  const cleanStr = (val: unknown, fallback: string, maxLen: number) =>
    typeof val === "string" && val.trim() ? val.trim().slice(0, maxLen) : fallback;

  const relevantKnowledgeIds = Array.isArray(s.relevantKnowledgeIds)
    ? Array.from(
        new Set(
          s.relevantKnowledgeIds
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        )
      ).slice(0, 14)
    : [];

  const relevantKnowledgeHighlights = Array.isArray(s.relevantKnowledgeHighlights)
    ? s.relevantKnowledgeHighlights
        .map((h) => String(h || "").trim().slice(0, 240))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    title,
    targetAudience: cleanStr(s.targetAudience, "Creators and independent builders", PRODUCTWORKS_LIMITS.MAX_AUDIENCE_CHARS),
    primaryProblem: cleanStr(s.primaryProblem, "Uncertainty about the clearest path from idea to execution.", 400),
    readerStartingPoint: cleanStr(s.readerStartingPoint, "Motivated to make progress with a clear, structured system.", 320),
    primaryObstacle: cleanStr(s.primaryObstacle, "Inconsistent execution and lack of a step-by-step roadmap.", 320),
    desiredTransformation: cleanStr(s.desiredTransformation, "Follow a practical, repeatable system with clarity.", PRODUCTWORKS_LIMITS.MAX_OUTCOME_CHARS),
    recommendedFormat,
    formatRationale: cleanStr(
      s.formatRationale,
      `${formatDef.label} fits this topic best because it gives readers clear, structured action steps.`,
      260
    ),
    keyDeliverable: cleanStr(s.keyDeliverable, `A complete, actionable ${formatDef.label.toLowerCase()} with practical steps and checklists.`, 320),
    recommendedTone: cleanStr(s.recommendedTone, "Practical, clear, and encouraging", PRODUCTWORKS_LIMITS.MAX_TONE_CHARS),
    positioning: cleanStr(s.positioning, "A focused, actionable resource designed for immediate application.", 400),
    relevantKnowledgeIds,
    relevantKnowledgeHighlights,
    clarificationQuestion:
      typeof s.clarificationQuestion === "string" && s.clarificationQuestion.trim()
        ? s.clarificationQuestion.trim().slice(0, 240)
        : null,
    sourceTag: s.sourceTag === "user_edited" ? "user_edited" : "ai_recommended",
    generatedAt: typeof s.generatedAt === "string" && s.generatedAt ? s.generatedAt : new Date().toISOString(),
    ...(typeof s.inputSignature === "string" && s.inputSignature ? { inputSignature: s.inputSignature.slice(0, 80) } : {})
  };
}

export function validateApprovedBlueprint(
  raw: unknown,
  format: ProductFormatId
): { valid: boolean; error?: string; blueprint?: ProductBlueprint } {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "Approved blueprint must be an object." };
  }
  const b = raw as Record<string, unknown>;
  const formatDef = getFormatDefinition(format);
  const rawSections = Array.isArray(b.sections) ? b.sections : [];

  if (rawSections.length < formatDef.minSections) {
    return {
      valid: false,
      error: `${formatDef.label} requires at least ${formatDef.minSections} sections.`
    };
  }
  if (rawSections.length > PRODUCTWORKS_LIMITS.MAX_SECTIONS) {
    return {
      valid: false,
      error: `Blueprint cannot exceed ${PRODUCTWORKS_LIMITS.MAX_SECTIONS} sections.`
    };
  }

  const seenIds = new Set<string>();
  const sections: BlueprintSection[] = [];
  for (let idx = 0; idx < rawSections.length; idx++) {
    const item = rawSections[idx] as Record<string, unknown> | null;
    const title = typeof item?.title === "string" ? item.title.trim() : "";
    if (title.length < 3) {
      return { valid: false, error: `Section ${idx + 1} needs a descriptive title.` };
    }
    const baseId =
      typeof item?.id === "string" && item.id.trim()
        ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48)
        : `sec_${idx + 1}`;
    let uniqueId = baseId || `sec_${idx + 1}`;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}_${idx + 1}`;
    }
    seenIds.add(uniqueId);

    const reqBlocks: ContentBlockType[] = Array.isArray(item?.requiredBlocks)
      ? item.requiredBlocks
          .map((bt) => String(bt || "").trim().toLowerCase() as ContentBlockType)
          .filter((bt) => VALID_CONTENT_BLOCK_TYPE_SET.has(bt))
      : [...formatDef.requiredBlockTypes];

    sections.push({
      id: uniqueId,
      index: idx,
      title: title.slice(0, 120),
      objective:
        typeof item?.objective === "string" && item.objective.trim()
          ? item.objective.trim().slice(0, 400)
          : `Deliver practical guidance and clear next steps for ${title.slice(0, 80)}.`,
      keyConcepts: Array.isArray(item?.keyConcepts)
        ? item.keyConcepts.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 8)
        : [],
      requiredBlocks: reqBlocks.length > 0 ? reqBlocks : [...formatDef.requiredBlockTypes],
      exampleIdea:
        typeof item?.exampleIdea === "string" && item.exampleIdea.trim()
          ? item.exampleIdea.trim().slice(0, 300)
          : "Walk through a realistic everyday application.",
      exerciseIdea:
        typeof item?.exerciseIdea === "string" && item.exerciseIdea.trim()
          ? item.exerciseIdea.trim().slice(0, 300)
          : "Provide a concrete self-audit or action checklist.",
      completionCriteria:
        typeof item?.completionCriteria === "string" && item.completionCriteria.trim()
          ? item.completionCriteria.trim().slice(0, 300)
          : "Complete prose, actionable steps, and practical example."
    });
  }

  const title =
    typeof b.title === "string" && b.title.trim()
      ? b.title.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_TITLE_CHARS)
      : "Untitled Digital Product";

  return {
    valid: true,
    blueprint: {
      title,
      subtitle:
        typeof b.subtitle === "string" && b.subtitle.trim()
          ? b.subtitle.trim().slice(0, 240)
          : formatDef.tagline,
      format,
      targetAudience:
        typeof b.targetAudience === "string" && b.targetAudience.trim()
          ? b.targetAudience.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_AUDIENCE_CHARS)
          : "Creators and independent builders",
      promisedOutcome:
        typeof b.promisedOutcome === "string" && b.promisedOutcome.trim()
          ? b.promisedOutcome.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_OUTCOME_CHARS)
          : "Execute the system step by step with clarity.",
      tone:
        typeof b.tone === "string" && b.tone.trim()
          ? b.tone.trim().slice(0, PRODUCTWORKS_LIMITS.MAX_TONE_CHARS)
          : "Practical, clear, and encouraging",
      sections,
      estimatedReadTimeMinutes:
        typeof b.estimatedReadTimeMinutes === "number" && b.estimatedReadTimeMinutes > 0
          ? Math.min(240, Math.round(b.estimatedReadTimeMinutes))
          : sections.length * 5,
      createdAt: typeof b.createdAt === "string" && b.createdAt ? b.createdAt : new Date().toISOString()
    }
  };
}

