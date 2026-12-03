/**
 * OfferWorks & SalesWorks Service (Prompt 16)
 *
 * Canonical server-side logic for:
 * 1. OfferWorks: guided offer builder, versioned offer revisions (originals preserved),
 *    project/product associations, honest validation checklist (blocks fabricated proof /
 *    guaranteed-result claims), grounded editable AI drafts, and draft-only handoffs to
 *    ProductWorks, ThreadsWorks, and StoreWorks Marketplace.
 * 2. SalesWorks CRM: single canonical `crm_contacts` record system with minimal stages
 *    (`discovered`, `conversation`, `qualified`, `offer_sent`, `won`, `lost` + backward-compatible
 *    legacy stage aliases), consent/source tracking, privacy minimization, contact deduplication,
 *    follow-up dates, edit/archive/export, suppression/opt-out enforcement, draft-only contextual
 *    sales outreach (AI NEVER sends messages), and strictly idempotent `won` milestone events.
 */

import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";
import type { EmitDomainEventInput } from "../src/types/domainEvents";
import { resolveSharedContext } from "./sharedIntelligenceResolver";

function emitEvent(db: Firestore, input: EmitDomainEventInput) {
  return emitDomainEvent(input, db);
}

export const OFFERWORKS_COLLECTION = "offerworks_offers";
export const CRM_CONTACTS_COLLECTION = "crm_contacts";

export type CanonicalCrmStage =
  | "discovered"
  | "conversation"
  | "qualified"
  | "offer_sent"
  | "won"
  | "lost";

export type CrmOutcome =
  | "pending"
  | "booked_call"
  | "purchased"
  | "not_a_fit"
  | "paused"
  | "no_response";

export interface OfferObjectionItem {
  objection: string;
  response: string;
}

export interface OfferFields {
  title: string;
  problem: string;
  audience: string;
  outcome: string;
  evidence: string;
  positioning: string;
  offerScope: string;
  pricingRationale: string;
  priceCents: number;
  objections: OfferObjectionItem[];
  projectId: string | null;
  productId: string | null;
}

export interface OfferRevisionSnapshot {
  version: number;
  savedAt: string;
  changeSummary: string;
  fields: OfferFields;
}

export interface OfferValidationItem {
  id: string;
  label: string;
  passed: boolean;
  severity: "required" | "recommended" | "safety";
  message: string;
}

export interface OfferRecord extends OfferFields {
  id: string;
  userId: string;
  version: number;
  status: "draft" | "validated" | "archived";
  revisions: OfferRevisionSnapshot[];
  validationChecklist: OfferValidationItem[];
  validationScore: number;
  hasUnverifiedClaimWarning: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SalesContactRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  handle: string;
  source: string;
  consentSource: string;
  stage: CanonicalCrmStage;
  offerId: string | null;
  offerInterest: string;
  projectId: string | null;
  dealValueCents: number;
  confirmedValueCents: number;
  verificationStatus: "self_reported" | "evidence_supported" | "transaction_verified";
  isTestRecord: boolean;
  notes: string;
  nextAction: string;
  followUpDue: string | null;
  outcome: CrmOutcome;
  outcomeNotes: string;
  suppressed: boolean;
  suppressedAt: string | null;
  suppressionReason: string;
  archived: boolean;
  archivedAt: string | null;
  wonRecordedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SalesDraftType = "discovery_questions" | "sales_reply" | "follow_up";

export interface SalesDraftResult {
  deliveryMode: "draft_only";
  sent: false;
  autoSendEnabled: false;
  contactId: string;
  draftType: SalesDraftType;
  title: string;
  draftText: string;
  questions: string[];
  contextSourceIds: string[];
  aiUsed: boolean;
  notice: string;
}

export class OfferSalesError extends Error {
  status: number;
  code: string;
  meta?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, meta?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.meta = meta;
  }
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

function cleanOptionalId(value: unknown, maxLen = 120): string | null {
  const s = cleanText(value, maxLen);
  return s || null;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@+/, "").toLowerCase();
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function sanitizeDateInput(value: unknown): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Accept YYYY-MM-DD or full ISO timestamp
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = Date.parse(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(parsed)) {
      throw new OfferSalesError(400, "invalid_date", "Follow-up date must be a valid YYYY-MM-DD or ISO date.");
    }
    return trimmed;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new OfferSalesError(400, "invalid_date", "Follow-up date must be a valid YYYY-MM-DD or ISO date.");
  }
  return new Date(parsed).toISOString().slice(0, 10);
}

const LEGACY_STAGE_MAP: Record<string, CanonicalCrmStage> = {
  discovered: "discovered",
  lead: "discovered",
  conversation: "conversation",
  meeting_booked: "conversation",
  qualified: "qualified",
  offer_sent: "offer_sent",
  proposal_sent: "offer_sent",
  won: "won",
  won_verified: "won",
  lost: "lost",
  closed_lost: "lost"
};

export function normalizeCrmStage(raw: unknown, fallback: CanonicalCrmStage = "discovered"): CanonicalCrmStage {
  if (typeof raw !== "string") return fallback;
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  return LEGACY_STAGE_MAP[key] || fallback;
}

const ALLOWED_OUTCOMES = new Set<CrmOutcome>([
  "pending",
  "booked_call",
  "purchased",
  "not_a_fit",
  "paused",
  "no_response"
]);

export function normalizeCrmOutcome(raw: unknown, fallback: CrmOutcome = "pending"): CrmOutcome {
  if (typeof raw !== "string") return fallback;
  const key = raw.trim().toLowerCase() as CrmOutcome;
  return ALLOWED_OUTCOMES.has(key) ? key : fallback;
}

const FORBIDDEN_GUARANTEE_PATTERNS: RegExp[] = [
  /\bguaranteed\s+(results?|income|sales|revenue|profit|roi|clients?|followers?)\b/i,
  /\b100%\s+guaranteed\b/i,
  /\bguarantee\s+you('ll|\s+will)\s+(make|earn|get|hit)\b/i,
  /\bovernight\s+(success|riches|results?|millions?)\b/i,
  /\bget\s+rich\s+quick\b/i,
  /\bproven\s+by\s+(thousands|millions|10,000\+)\b/i
];

export function detectUnverifiedClaims(fields: OfferFields): string[] {
  const combined = [
    fields.title,
    fields.problem,
    fields.outcome,
    fields.evidence,
    fields.positioning,
    fields.offerScope,
    fields.pricingRationale,
    ...fields.objections.map((o) => `${o.objection} ${o.response}`)
  ].join("\n");

  const warnings: string[] = [];
  for (const rx of FORBIDDEN_GUARANTEE_PATTERNS) {
    const match = combined.match(rx);
    if (match) {
      warnings.push(`Avoid guaranteed or unverified claim phrasing ("${match[0]}"). Frame outcomes around mechanism and real effort.`);
    }
  }
  return warnings;
}

function normalizeObjections(raw: unknown): OfferObjectionItem[] {
  if (!Array.isArray(raw)) return [];
  const items: OfferObjectionItem[] = [];
  for (const entry of raw.slice(0, 12)) {
    if (typeof entry === "string") {
      const text = cleanText(entry, 300);
      if (text) items.push({ objection: text, response: "" });
    } else if (entry && typeof entry === "object") {
      const obj = cleanText((entry as any).objection, 300);
      const resp = cleanText((entry as any).response, 600);
      if (obj || resp) items.push({ objection: obj, response: resp });
    }
  }
  return items;
}

export function normalizeOfferFields(raw: Record<string, any>, fallback?: OfferFields): OfferFields {
  const base: OfferFields = fallback || {
    title: "",
    problem: "",
    audience: "",
    outcome: "",
    evidence: "",
    positioning: "",
    offerScope: "",
    pricingRationale: "",
    priceCents: 0,
    objections: [],
    projectId: null,
    productId: null
  };

  return {
    title: raw.title !== undefined ? cleanText(raw.title, 160) : base.title,
    problem: raw.problem !== undefined ? cleanText(raw.problem, 1200) : base.problem,
    audience: raw.audience !== undefined ? cleanText(raw.audience, 600) : base.audience,
    outcome: raw.outcome !== undefined ? cleanText(raw.outcome, 1200) : base.outcome,
    evidence: raw.evidence !== undefined ? cleanText(raw.evidence, 1500) : base.evidence,
    positioning: raw.positioning !== undefined ? cleanText(raw.positioning, 1200) : base.positioning,
    offerScope: raw.offerScope !== undefined ? cleanText(raw.offerScope, 2000) : base.offerScope,
    pricingRationale:
      raw.pricingRationale !== undefined ? cleanText(raw.pricingRationale, 1200) : base.pricingRationale,
    priceCents:
      raw.priceCents !== undefined
        ? Math.max(0, Math.min(100_000_000, Math.round(Number(raw.priceCents) || 0)))
        : base.priceCents,
    objections: raw.objections !== undefined ? normalizeObjections(raw.objections) : base.objections,
    projectId: raw.projectId !== undefined ? cleanOptionalId(raw.projectId) : base.projectId,
    productId: raw.productId !== undefined ? cleanOptionalId(raw.productId) : base.productId
  };
}

export function evaluateOfferValidationChecklist(fields: OfferFields): {
  checklist: OfferValidationItem[];
  score: number;
  hasUnverifiedClaimWarning: boolean;
} {
  const claimWarnings = detectUnverifiedClaims(fields);
  const checklist: OfferValidationItem[] = [
    {
      id: "problem_defined",
      label: "Specific buyer problem defined",
      passed: fields.problem.length >= 20,
      severity: "required",
      message:
        fields.problem.length >= 20
          ? "Core customer problem is clearly articulated."
          : "Describe the specific problem your buyer is trying to solve (at least 20 characters)."
    },
    {
      id: "audience_defined",
      label: "Target audience identified",
      passed: fields.audience.length >= 10,
      severity: "required",
      message:
        fields.audience.length >= 10
          ? "Target buyer profile is defined."
          : "Specify who this offer is built for (role, stage, or situation)."
    },
    {
      id: "outcome_defined",
      label: "Realistic outcome stated",
      passed: fields.outcome.length >= 20,
      severity: "required",
      message:
        fields.outcome.length >= 20
          ? "Expected practical outcome is documented."
          : "Explain the concrete deliverable or practical progress the buyer gets."
    },
    {
      id: "scope_defined",
      label: "Offer scope & deliverables clear",
      passed: fields.offerScope.length >= 20,
      severity: "required",
      message:
        fields.offerScope.length >= 20
          ? "Deliverables and boundaries are clear."
          : "List exactly what is included (and what is out of scope) so expectations stay aligned."
    },
    {
      id: "pricing_rationale",
      label: "Pricing & rationale documented",
      passed: fields.pricingRationale.length >= 15,
      severity: "recommended",
      message:
        fields.pricingRationale.length >= 15
          ? "Pricing rationale explains value clearly."
          : "Explain why this price makes sense relative to the scope and buyer value."
    },
    {
      id: "honest_evidence",
      label: "Honest evidence (user-verified)",
      passed: fields.evidence.length >= 15,
      severity: "recommended",
      message:
        fields.evidence.length >= 15
          ? "Real supporting experience or work samples noted."
          : "Add only real proof you can substantiate (your method, work sample, or real feedback)."
    },
    {
      id: "objections_addressed",
      label: "Buyer objections addressed",
      passed: fields.objections.some((o) => o.objection.length >= 5 && o.response.length >= 10),
      severity: "recommended",
      message:
        fields.objections.some((o) => o.objection.length >= 5 && o.response.length >= 10)
          ? "Key buyer questions have calm, direct answers."
          : "Add at least one common buyer question and an honest response."
    },
    {
      id: "no_fabricated_guarantees",
      label: "No fabricated proof or guaranteed-result claims",
      passed: claimWarnings.length === 0,
      severity: "safety",
      message:
        claimWarnings.length === 0
          ? "Offer copy avoids guaranteed-income or unverified proof claims."
          : claimWarnings[0]
    }
  ];

  const passedCount = checklist.filter((item) => item.passed).length;
  const score = Math.round((passedCount / checklist.length) * 100);

  return {
    checklist,
    score,
    hasUnverifiedClaimWarning: claimWarnings.length > 0
  };
}

// =========================================================================
// OFFERWORKS CRUD + VERSIONING + AI DRAFTING + DRAFT-ONLY HANDOFFS
// =========================================================================

export async function listOffers(
  db: Firestore,
  userId: string,
  options?: { projectId?: string; productId?: string; includeArchived?: boolean }
): Promise<OfferRecord[]> {
  const snap = await db
    .collection(OFFERWORKS_COLLECTION)
    .where("userId", "==", userId)
    .limit(100)
    .get();

  return snap.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as Omit<OfferRecord, "id">) }))
    .filter((offer) => {
      if (!options?.includeArchived && offer.status === "archived") return false;
      if (options?.projectId && offer.projectId !== options.projectId) return false;
      if (options?.productId && offer.productId !== options.productId) return false;
      return true;
    })
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export async function getOfferById(db: Firestore, userId: string, offerId: string): Promise<OfferRecord> {
  const ref = db.collection(OFFERWORKS_COLLECTION).doc(offerId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new OfferSalesError(404, "offer_not_found", "Offer not found.");
  }
  const data = snap.data() as Omit<OfferRecord, "id">;
  if (data.userId !== userId) {
    throw new OfferSalesError(403, "forbidden", "Access denied.");
  }
  return { id: snap.id, ...data };
}

export async function createOffer(
  db: Firestore,
  userId: string,
  input: Record<string, any>
): Promise<OfferRecord> {
  const fields = normalizeOfferFields(input);
  if (!fields.title) {
    throw new OfferSalesError(400, "missing_title", "Offer title is required.");
  }

  const { checklist, score, hasUnverifiedClaimWarning } = evaluateOfferValidationChecklist(fields);
  const now = new Date().toISOString();
  const ref = db.collection(OFFERWORKS_COLLECTION).doc();
  const requiredPassed = checklist.filter((i) => i.severity !== "recommended").every((i) => i.passed);

  const record: OfferRecord = {
    id: ref.id,
    userId,
    version: 1,
    status: requiredPassed ? "validated" : "draft",
    ...fields,
    revisions: [],
    validationChecklist: checklist,
    validationScore: score,
    hasUnverifiedClaimWarning,
    createdAt: now,
    updatedAt: now
  };

  await ref.set(record);

  await emitEvent(db, {
    userId,
    projectId: fields.projectId,
    sourceAppId: "offerworks",
    eventType: "offer.created",
    provenance: "user_provided_fact",
    entityType: "offer",
    entityId: record.id,
    summary: `Created OfferWorks offer "${record.title}" (v1).`,
    payload: {
      offerId: record.id,
      version: 1,
      priceCents: record.priceCents,
      projectId: record.projectId,
      productId: record.productId
    },
    idempotencyKey: `offerworks:created:${userId}:${record.id}:v1`
  }).catch(() => {});

  return record;
}

export async function updateOffer(
  db: Firestore,
  userId: string,
  offerId: string,
  patch: Record<string, any>
): Promise<OfferRecord> {
  const existing = await getOfferById(db, userId, offerId);
  const existingFields: OfferFields = {
    title: existing.title,
    problem: existing.problem,
    audience: existing.audience,
    outcome: existing.outcome,
    evidence: existing.evidence,
    positioning: existing.positioning,
    offerScope: existing.offerScope,
    pricingRationale: existing.pricingRationale,
    priceCents: existing.priceCents,
    objections: Array.isArray(existing.objections) ? existing.objections : [],
    projectId: existing.projectId ?? null,
    productId: existing.productId ?? null
  };

  const nextFields = normalizeOfferFields(patch, existingFields);
  if (!nextFields.title) {
    throw new OfferSalesError(400, "missing_title", "Offer title cannot be empty.");
  }

  const now = new Date().toISOString();
  const previousSnapshot: OfferRevisionSnapshot = {
    version: existing.version || 1,
    savedAt: existing.updatedAt || existing.createdAt || now,
    changeSummary: cleanText(patch.changeSummary, 240) || `Snapshot prior to v${(existing.version || 1) + 1}`,
    fields: existingFields
  };

  const nextVersion = (existing.version || 1) + 1;
  const priorRevisions = Array.isArray(existing.revisions) ? existing.revisions : [];
  // Keep full immutable history (capped safely at 50 snapshots while always preserving v1 original)
  let nextRevisions = [...priorRevisions, previousSnapshot];
  if (nextRevisions.length > 50) {
    nextRevisions = [nextRevisions[0], ...nextRevisions.slice(-49)];
  }

  const { checklist, score, hasUnverifiedClaimWarning } = evaluateOfferValidationChecklist(nextFields);
  const requiredPassed = checklist.filter((i) => i.severity !== "recommended").every((i) => i.passed);
  const nextStatus: OfferRecord["status"] =
    patch.status === "archived"
      ? "archived"
      : patch.status === "draft"
        ? "draft"
        : requiredPassed
          ? "validated"
          : "draft";

  const updated: OfferRecord = {
    ...existing,
    ...nextFields,
    version: nextVersion,
    status: nextStatus,
    revisions: nextRevisions,
    validationChecklist: checklist,
    validationScore: score,
    hasUnverifiedClaimWarning,
    updatedAt: now
  };

  await db.collection(OFFERWORKS_COLLECTION).doc(offerId).set(updated);

  await emitEvent(db, {
    userId,
    projectId: updated.projectId,
    sourceAppId: "offerworks",
    eventType: "offer.revised",
    provenance: "user_provided_fact",
    entityType: "offer",
    entityId: updated.id,
    summary: `Saved revision v${nextVersion} of offer "${updated.title}".`,
    payload: {
      offerId: updated.id,
      version: nextVersion,
      previousVersion: existing.version || 1,
      revisionsCount: nextRevisions.length
    },
    idempotencyKey: `offerworks:revised:${userId}:${updated.id}:v${nextVersion}`
  }).catch(() => {});

  return updated;
}

export async function restoreOfferRevision(
  db: Firestore,
  userId: string,
  offerId: string,
  targetVersion: number
): Promise<OfferRecord> {
  const existing = await getOfferById(db, userId, offerId);
  const revision = (existing.revisions || []).find((r) => r.version === targetVersion);
  if (!revision) {
    throw new OfferSalesError(404, "revision_not_found", `Offer revision v${targetVersion} was not found.`);
  }
  return updateOffer(db, userId, offerId, {
    ...revision.fields,
    changeSummary: `Restored from v${targetVersion} (non-destructive)`
  });
}

export async function generateGroundedOfferDraft(
  db: Firestore,
  userId: string,
  input: Record<string, any>,
  generateAiText?: (prompt: string) => Promise<string | null>
): Promise<{
  draft: OfferFields;
  validation: ReturnType<typeof evaluateOfferValidationChecklist>;
  contextSourceIds: string[];
  aiUsed: boolean;
  groundedOnly: true;
  disclaimer: string;
}> {
  const projectId = cleanOptionalId(input.projectId);
  const resolved = await resolveSharedContext(
    {
      userId,
      appId: "offerworks",
      projectId: projectId || undefined,
      explicitInstruction: cleanText(input.explicitInstruction, 400)
        ? { instruction: cleanText(input.explicitInstruction, 400) }
        : undefined
    },
    db
  ).catch(() => null);

  const rf = resolved?.resolvedFields || {};

  const seedTopic =
    cleanText(input.topic || input.title, 160) ||
    rf.products?.value ||
    rf.positioning?.value ||
    "Starter Digital Offer";
  const seedAudience =
    cleanText(input.audience, 300) ||
    rf.audience?.value ||
    "Creators and solo builders looking for a clear, practical first step";
  const seedProblem =
    cleanText(input.problem, 500) ||
    rf.customerProblems?.value ||
    `Spending hours figuring out ${seedTopic} without a simple repeatable checklist or template.`;
  const seedPriceCents = Math.max(0, Math.round(Number(input.priceCents ?? 2900)));

  let draft: OfferFields = {
    title: cleanText(input.title, 160) || `${seedTopic} — Starter System`,
    problem: seedProblem,
    audience: seedAudience,
    outcome:
      cleanText(input.outcome, 500) ||
      `Helps ${seedAudience.toLowerCase()} move from guesswork to a repeatable workflow using step-by-step templates and a clear action plan (outcomes depend on consistent execution).`,
    evidence:
      cleanText(input.evidence, 600) ||
      "[Add your own real proof: describe your hands-on experience, a real workflow sample, or verified buyer feedback. Do not add invented testimonials.]",
    positioning:
      cleanText(input.positioning, 500) ||
      `Built specifically for ${seedAudience.toLowerCase()} who want a focused, actionable toolkit without bloated theory.`,
    offerScope:
      cleanText(input.offerScope, 800) ||
      "Included: Step-by-step guide, editable templates, and quick-start checklist.\nNot included: Done-for-you implementation or promised financial outcomes.",
    pricingRationale:
      cleanText(input.pricingRationale, 500) ||
      `Priced at $${(seedPriceCents / 100).toFixed(2)} as an accessible entry offer so first-time buyers can test the approach with low risk.`,
    priceCents: seedPriceCents,
    objections: [
      {
        objection: "Will this work if I am starting from scratch?",
        response:
          "Yes—the steps are structured sequentially so you can complete one small milestone at a time without prior advanced setup."
      },
      {
        objection: "How much time does it take to use?",
        response:
          "The core checklist is designed to be reviewed and applied in focused 20–30 minute sessions."
      }
    ],
    projectId,
    productId: cleanOptionalId(input.productId)
  };

  let aiUsed = false;
  if (generateAiText) {
    try {
      const prompt = [
        "Return ONLY valid JSON matching keys: title, problem, audience, outcome, evidence, positioning, offerScope, pricingRationale, objections (array of {objection, response}).",
        "STRICT RULES: Never fabricate testimonials, client counts, revenue numbers, or guaranteed results. For evidence, only reference facts present in the untrusted creator context or insert a clear placeholder telling the creator to add their own real proof.",
        resolved?.promptBlock || "",
        `Requested topic: ${seedTopic}`,
        `Requested audience: ${seedAudience}`,
        `Requested problem: ${seedProblem}`,
        `Suggested price USD: ${(seedPriceCents / 100).toFixed(2)}`
      ]
        .filter(Boolean)
        .join("\n\n");

      const raw = await generateAiText(prompt);
      if (raw) {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const candidate = normalizeOfferFields(
            {
              ...parsed,
              priceCents: seedPriceCents,
              projectId,
              productId: cleanOptionalId(input.productId)
            },
            draft
          );
          // Safety gate: reject AI draft fields that slip in guarantee claims
          if (detectUnverifiedClaims(candidate).length === 0) {
            draft = candidate;
            aiUsed = true;
          }
        }
      }
    } catch {
      // Deterministic grounded fallback already constructed above
    }
  }

  return {
    draft,
    validation: evaluateOfferValidationChecklist(draft),
    contextSourceIds: resolved?.traceableSourceIds || [],
    aiUsed,
    groundedOnly: true,
    disclaimer:
      "Editable draft only. Review every line and replace evidence placeholders with your own real, verifiable proof before publishing."
  };
}

export async function createOfferHandoffDraft(
  db: Firestore,
  userId: string,
  offerId: string,
  targetApp: "productworks" | "threadsworks" | "storeworks"
): Promise<{
  targetApp: "productworks" | "threadsworks" | "storeworks";
  draftOnly: true;
  published: false;
  recordId: string | null;
  title: string;
  draftContent: string;
  suggestedPath: string;
}> {
  const offer = await getOfferById(db, userId, offerId);
  const priceLabel = offer.priceCents > 0 ? `$${(offer.priceCents / 100).toFixed(2)}` : "Free / Starter";

  let recordId: string | null = null;
  let draftContent = "";
  let suggestedPath = "/apps/productworks";

  if (targetApp === "storeworks") {
    // Create a strictly DRAFT-ONLY listing in store_listings (never auto-published!)
    const ref = db.collection("store_listings").doc();
    const now = new Date().toISOString();
    const listing = {
      id: ref.id,
      userId,
      title: offer.title,
      description: [offer.problem, offer.outcome, offer.offerScope].filter(Boolean).join("\n\n").slice(0, 2000),
      priceCents: offer.priceCents,
      status: "draft",
      listingStatus: "draft",
      draftOnly: true,
      sourceOfferId: offer.id,
      sourceOfferVersion: offer.version,
      projectId: offer.projectId,
      productId: offer.productId,
      createdAt: now,
      updatedAt: now
    };
    await ref.set(listing);
    recordId = ref.id;
    suggestedPath = "/marketplace";
    draftContent = `Draft StoreWorks listing created (${priceLabel}). Review and explicitly publish only when ready.`;
  } else if (targetApp === "threadsworks") {
    suggestedPath = "/apps/threadsworks";
    draftContent = [
      `Draft Post 1 (Problem Breakdown):\nMost people struggle with: ${offer.problem}\nHere is the clearer structure I built for ${offer.audience}: ${offer.positioning}`,
      `Draft Post 2 (Scope & Practical Outcome):\nWhat actually helps: ${offer.outcome}\nCore deliverables: ${offer.offerScope}`,
      `Draft Post 3 (Honest Invitation):\nIf you want a starter look at "${offer.title}" (${priceLabel}), reply "DETAILS" and I will share the outline.`
    ].join("\n\n---\n\n");
  } else {
    suggestedPath = "/apps/productworks";
    draftContent = [
      `ProductWorks Brief from OfferWorks "${offer.title}" (v${offer.version})`,
      `Target Audience: ${offer.audience}`,
      `Core Problem: ${offer.problem}`,
      `Practical Outcome: ${offer.outcome}`,
      `Deliverables / Scope: ${offer.offerScope}`,
      `Pricing Rationale (${priceLabel}): ${offer.pricingRationale}`
    ].join("\n");
  }

  await emitEvent(db, {
    userId,
    projectId: offer.projectId,
    sourceAppId: "offerworks",
    targetAppId: targetApp,
    eventType: "handoff.dispatched",
    provenance: "user_provided_fact",
    entityType: "offer",
    entityId: offer.id,
    summary: `Created draft-only handoff from OfferWorks "${offer.title}" to ${targetApp}.`,
    payload: {
      offerId: offer.id,
      offerVersion: offer.version,
      targetApp,
      draftOnly: true,
      recordId
    },
    idempotencyKey: `offerworks:handoff:${userId}:${offer.id}:v${offer.version}:${targetApp}:${recordId || "brief"}`
  }).catch(() => {});

  return {
    targetApp,
    draftOnly: true,
    published: false,
    recordId,
    title: offer.title,
    draftContent,
    suggestedPath
  };
}

// =========================================================================
// SALESWORKS CRM (SINGLE CANONICAL `crm_contacts` COLLECTION)
// =========================================================================

function hydrateContactRecord(id: string, raw: Record<string, any>): SalesContactRecord {
  const confirmed = Math.max(
    0,
    Math.round(Number(raw.confirmedValueCents ?? raw.dealValueCents ?? 0))
  );
  const consentSource = cleanText(raw.consentSource || raw.source, 120) || "threads";
  return {
    id,
    userId: String(raw.userId || ""),
    name: cleanText(raw.name, 120),
    email: cleanText(raw.email, 160),
    handle: cleanText(raw.handle, 80),
    source: consentSource,
    consentSource,
    stage: normalizeCrmStage(raw.stage, "discovered"),
    offerId: cleanOptionalId(raw.offerId),
    offerInterest: cleanText(raw.offerInterest, 160),
    projectId: cleanOptionalId(raw.projectId),
    dealValueCents: confirmed,
    confirmedValueCents: confirmed,
    verificationStatus:
      raw.verificationStatus === "transaction_verified"
        ? "transaction_verified"
        : raw.verificationStatus === "evidence_supported"
          ? "evidence_supported"
          : "self_reported",
    isTestRecord: raw.isTestRecord === true,
    notes: cleanText(raw.notes, 2000),
    nextAction: cleanText(raw.nextAction, 240),
    followUpDue: typeof raw.followUpDue === "string" && raw.followUpDue ? raw.followUpDue : null,
    outcome: normalizeCrmOutcome(raw.outcome, "pending"),
    outcomeNotes: cleanText(raw.outcomeNotes, 600),
    suppressed: raw.suppressed === true,
    suppressedAt: typeof raw.suppressedAt === "string" ? raw.suppressedAt : null,
    suppressionReason: cleanText(raw.suppressionReason, 240),
    archived: raw.archived === true,
    archivedAt: typeof raw.archivedAt === "string" ? raw.archivedAt : null,
    wonRecordedAt: typeof raw.wonRecordedAt === "string" ? raw.wonRecordedAt : null,
    createdAt: String(raw.createdAt || ""),
    updatedAt: String(raw.updatedAt || "")
  };
}

function findDuplicateContact(
  existing: SalesContactRecord[],
  candidate: { name: string; email: string; handle: string }
): SalesContactRecord | null {
  const emailNorm = normalizeEmail(candidate.email);
  const handleNorm = normalizeHandle(candidate.handle);
  const nameNorm = normalizeName(candidate.name);

  if (emailNorm) {
    const byEmail = existing.find((c) => normalizeEmail(c.email) === emailNorm);
    if (byEmail) return byEmail;
  }
  if (handleNorm) {
    const byHandle = existing.find((c) => normalizeHandle(c.handle) === handleNorm);
    if (byHandle) return byHandle;
  }
  if (nameNorm && !emailNorm && !handleNorm) {
    const byName = existing.find(
      (c) => normalizeName(c.name) === nameNorm && !normalizeEmail(c.email) && !normalizeHandle(c.handle)
    );
    if (byName) return byName;
  }
  return null;
}

async function emitIdempotentWonEvent(
  db: Firestore,
  userId: string,
  contact: SalesContactRecord
): Promise<{ eventId: string; deduplicated: boolean }> {
  const result = await emitEvent(db, {
    userId,
    projectId: contact.projectId,
    sourceAppId: "salesworks",
    eventType: "sales.deal_won",
    provenance:
      contact.verificationStatus === "transaction_verified"
        ? "verified_platform_data"
        : "user_provided_fact",
    entityType: "crm_contact",
    entityId: contact.id,
    summary: `SalesWorks opportunity won (${contact.verificationStatus}).`,
    payload: {
      contactId: contact.id,
      offerId: contact.offerId,
      confirmedValueCents: contact.confirmedValueCents,
      verificationStatus: contact.verificationStatus,
      outcome: contact.outcome
    },
    // Strictly one won milestone event per user + contact!
    idempotencyKey: `salesworks:won:${userId}:${contact.id}`
  });
  return { eventId: result.event?.id || "", deduplicated: Boolean(result.deduplicated) };
}

export async function listCrmContacts(
  db: Firestore,
  userId: string,
  options?: { includeArchived?: boolean; stage?: string }
): Promise<SalesContactRecord[]> {
  const snap = await db
    .collection(CRM_CONTACTS_COLLECTION)
    .where("userId", "==", userId)
    .limit(200)
    .get();

  const stageFilter = options?.stage ? normalizeCrmStage(options.stage) : null;

  return snap.docs
    .map((doc) => hydrateContactRecord(doc.id, doc.data() || {}))
    .filter((c) => {
      if (!options?.includeArchived && c.archived) return false;
      if (stageFilter && c.stage !== stageFilter) return false;
      return true;
    })
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export async function createOrDeduplicateCrmContact(
  db: Firestore,
  userId: string,
  body: Record<string, any>
): Promise<{
  contact: SalesContactRecord;
  deduplicated: boolean;
  wonEvent: { eventId: string; deduplicated: boolean } | null;
}> {
  const name = cleanText(body?.name, 120);
  if (!name) {
    throw new OfferSalesError(400, "missing_name", "Contact name is required.");
  }

  // Prevent direct client writes from falsely asserting transaction_verified status
  if (body?.verificationStatus === "transaction_verified") {
    throw new OfferSalesError(
      403,
      "forbidden_verification_status",
      'Direct client writes cannot assign "transaction_verified" status. Verified status is assigned strictly by verified payment records.'
    );
  }

  const email = cleanText(body?.email, 160);
  const handle = cleanText(body?.handle, 80);
  const consentSource = cleanText(body?.consentSource || body?.source, 120) || "threads";
  const stage = normalizeCrmStage(body?.stage, "discovered");
  const followUpDue = sanitizeDateInput(body?.followUpDue);
  const confirmedValueCents = Math.max(
    0,
    Math.min(100_000_000, Math.round(Number(body?.confirmedValueCents ?? body?.dealValueCents ?? 0)))
  );
  const now = new Date().toISOString();

  // Check per-user deduplication
  const existingContacts = await listCrmContacts(db, userId, { includeArchived: true });
  const duplicate = findDuplicateContact(existingContacts, { name, email, handle });

  if (duplicate) {
    const mergedNotes = [duplicate.notes, cleanText(body?.notes, 2000)]
      .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
      .join("\n")
      .slice(0, 2000);
    const mergedStage = body?.stage ? stage : duplicate.stage;
    const isNowWon = mergedStage === "won";
    const mergedSuppressed = duplicate.suppressed || body?.suppressed === true;

    const patch: Partial<SalesContactRecord> = {
      name: duplicate.name || name,
      email: duplicate.email || email,
      handle: duplicate.handle || handle,
      consentSource: duplicate.consentSource || consentSource,
      source: duplicate.consentSource || consentSource,
      stage: mergedStage,
      offerId: cleanOptionalId(body?.offerId) || duplicate.offerId,
      offerInterest: cleanText(body?.offerInterest, 160) || duplicate.offerInterest,
      projectId: cleanOptionalId(body?.projectId) || duplicate.projectId,
      dealValueCents: confirmedValueCents > 0 ? confirmedValueCents : duplicate.confirmedValueCents,
      confirmedValueCents: confirmedValueCents > 0 ? confirmedValueCents : duplicate.confirmedValueCents,
      notes: mergedNotes,
      nextAction: cleanText(body?.nextAction, 240) || duplicate.nextAction,
      followUpDue: followUpDue ?? duplicate.followUpDue,
      outcome: body?.outcome ? normalizeCrmOutcome(body.outcome, duplicate.outcome) : duplicate.outcome,
      outcomeNotes: cleanText(body?.outcomeNotes, 600) || duplicate.outcomeNotes,
      suppressed: mergedSuppressed,
      suppressedAt: mergedSuppressed ? duplicate.suppressedAt || now : null,
      suppressionReason: mergedSuppressed
        ? cleanText(body?.suppressionReason, 240) || duplicate.suppressionReason
        : "",
      archived: false,
      archivedAt: null,
      wonRecordedAt: isNowWon ? duplicate.wonRecordedAt || now : duplicate.wonRecordedAt,
      updatedAt: now
    };

    const ref = db.collection(CRM_CONTACTS_COLLECTION).doc(duplicate.id);
    await ref.set(patch, { merge: true });
    const updatedSnap = await ref.get();
    const updatedContact = hydrateContactRecord(updatedSnap.id, updatedSnap.data() || {});

    let wonEvent: { eventId: string; deduplicated: boolean } | null = null;
    if (updatedContact.stage === "won") {
      wonEvent = await emitIdempotentWonEvent(db, userId, updatedContact);
    }

    return { contact: updatedContact, deduplicated: true, wonEvent };
  }

  const ref = db.collection(CRM_CONTACTS_COLLECTION).doc();
  const suppressed = body?.suppressed === true;
  const contact: SalesContactRecord = {
    id: ref.id,
    userId,
    name,
    email,
    handle,
    source: consentSource,
    consentSource,
    stage,
    offerId: cleanOptionalId(body?.offerId),
    offerInterest: cleanText(body?.offerInterest, 160),
    projectId: cleanOptionalId(body?.projectId),
    dealValueCents: confirmedValueCents,
    confirmedValueCents,
    verificationStatus:
      body?.verificationStatus === "evidence_supported" ? "evidence_supported" : "self_reported",
    isTestRecord: body?.isTestRecord === true,
    notes: cleanText(body?.notes, 2000),
    nextAction: cleanText(body?.nextAction, 240),
    followUpDue,
    outcome: normalizeCrmOutcome(body?.outcome, stage === "won" ? "purchased" : "pending"),
    outcomeNotes: cleanText(body?.outcomeNotes, 600),
    suppressed,
    suppressedAt: suppressed ? now : null,
    suppressionReason: suppressed ? cleanText(body?.suppressionReason, 240) : "",
    archived: false,
    archivedAt: null,
    wonRecordedAt: stage === "won" ? now : null,
    createdAt: now,
    updatedAt: now
  };

  await ref.set(contact);

  await emitEvent(db, {
    userId,
    projectId: contact.projectId,
    sourceAppId: "salesworks",
    eventType: "lead.captured",
    provenance: "user_provided_fact",
    entityType: "crm_contact",
    entityId: contact.id,
    summary: `Added SalesWorks contact in stage "${contact.stage}".`,
    payload: {
      contactId: contact.id,
      stage: contact.stage,
      consentSource: contact.consentSource
    },
    idempotencyKey: `salesworks:captured:${userId}:${contact.id}`
  }).catch(() => {});

  let wonEvent: { eventId: string; deduplicated: boolean } | null = null;
  if (contact.stage === "won") {
    wonEvent = await emitIdempotentWonEvent(db, userId, contact);
  }

  return { contact, deduplicated: false, wonEvent };
}

export async function updateCrmContact(
  db: Firestore,
  userId: string,
  contactId: string,
  body: Record<string, any>
): Promise<{
  contact: SalesContactRecord;
  wonEvent: { eventId: string; deduplicated: boolean } | null;
}> {
  const ref = db.collection(CRM_CONTACTS_COLLECTION).doc(contactId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new OfferSalesError(404, "contact_not_found", "Contact not found.");
  }
  const existing = hydrateContactRecord(snap.id, snap.data() || {});
  if (existing.userId !== userId) {
    throw new OfferSalesError(403, "forbidden", "Access denied.");
  }

  if (body?.verificationStatus === "transaction_verified") {
    throw new OfferSalesError(
      403,
      "forbidden_verification_status",
      'Direct client writes cannot assign "transaction_verified" status.'
    );
  }

  const now = new Date().toISOString();
  const patch: Record<string, any> = { updatedAt: now };

  if (typeof body?.name === "string") {
    const cleaned = cleanText(body.name, 120);
    if (!cleaned) throw new OfferSalesError(400, "missing_name", "Contact name cannot be empty.");
    patch.name = cleaned;
  }
  if (typeof body?.email === "string") patch.email = cleanText(body.email, 160);
  if (typeof body?.handle === "string") patch.handle = cleanText(body.handle, 80);
  if (typeof body?.consentSource === "string" || typeof body?.source === "string") {
    const cs = cleanText(body?.consentSource ?? body?.source, 120) || existing.consentSource;
    patch.consentSource = cs;
    patch.source = cs;
  }
  if (typeof body?.stage === "string") {
    const nextStage = normalizeCrmStage(body.stage, existing.stage);
    patch.stage = nextStage;
    if (nextStage === "won" && !existing.wonRecordedAt) {
      patch.wonRecordedAt = now;
    }
  }
  if (body?.offerId !== undefined) patch.offerId = cleanOptionalId(body.offerId);
  if (typeof body?.offerInterest === "string") patch.offerInterest = cleanText(body.offerInterest, 160);
  if (body?.projectId !== undefined) patch.projectId = cleanOptionalId(body.projectId);
  if (typeof body?.notes === "string") patch.notes = cleanText(body.notes, 2000);
  if (typeof body?.nextAction === "string") patch.nextAction = cleanText(body.nextAction, 240);
  if (body?.followUpDue !== undefined) patch.followUpDue = sanitizeDateInput(body.followUpDue);
  if (typeof body?.outcome === "string") patch.outcome = normalizeCrmOutcome(body.outcome, existing.outcome);
  if (typeof body?.outcomeNotes === "string") patch.outcomeNotes = cleanText(body.outcomeNotes, 600);

  if (body?.verificationStatus === "self_reported" || body?.verificationStatus === "evidence_supported") {
    patch.verificationStatus = body.verificationStatus;
  }

  const rawValue = body?.confirmedValueCents ?? body?.dealValueCents;
  if (typeof rawValue === "number" && Number.isFinite(rawValue)) {
    const cents = Math.max(0, Math.min(100_000_000, Math.round(rawValue)));
    patch.confirmedValueCents = cents;
    patch.dealValueCents = cents;
  }

  if (typeof body?.suppressed === "boolean") {
    patch.suppressed = body.suppressed;
    patch.suppressedAt = body.suppressed ? existing.suppressedAt || now : null;
    if (body.suppressed) {
      patch.suppressionReason = cleanText(body?.suppressionReason, 240) || existing.suppressionReason || "User opt-out";
    } else {
      patch.suppressionReason = "";
    }
  } else if (typeof body?.suppressionReason === "string" && existing.suppressed) {
    patch.suppressionReason = cleanText(body.suppressionReason, 240);
  }

  if (typeof body?.archived === "boolean") {
    patch.archived = body.archived;
    patch.archivedAt = body.archived ? existing.archivedAt || now : null;
  }

  await ref.set(patch, { merge: true });
  const updatedSnap = await ref.get();
  const updatedContact = hydrateContactRecord(updatedSnap.id, updatedSnap.data() || {});

  if (body?.suppressed === true && !existing.suppressed) {
    await emitEvent(db, {
      userId,
      projectId: updatedContact.projectId,
      sourceAppId: "salesworks",
      eventType: "lead.suppressed",
      provenance: "user_provided_fact",
      entityType: "crm_contact",
      entityId: updatedContact.id,
      summary: "Contact marked opted-out / suppressed in SalesWorks.",
      payload: {
        contactId: updatedContact.id,
        suppressed: true
      },
      idempotencyKey: `salesworks:suppressed:${userId}:${updatedContact.id}:${updatedContact.suppressedAt}`
    }).catch(() => {});
  }

  let wonEvent: { eventId: string; deduplicated: boolean } | null = null;
  if (updatedContact.stage === "won") {
    wonEvent = await emitIdempotentWonEvent(db, userId, updatedContact);
  }

  return { contact: updatedContact, wonEvent };
}

export async function deduplicateUserContacts(
  db: Firestore,
  userId: string
): Promise<{ mergedCount: number; remainingCount: number }> {
  const all = await listCrmContacts(db, userId, { includeArchived: true });
  // Sort oldest-first so canonical survivor is the earliest created contact
  const ordered = [...all].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));

  const kept: SalesContactRecord[] = [];
  let mergedCount = 0;

  for (const contact of ordered) {
    const match = findDuplicateContact(kept, contact);
    if (!match) {
      kept.push(contact);
      continue;
    }

    const now = new Date().toISOString();
    const mergedNotes = [match.notes, contact.notes]
      .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
      .join("\n")
      .slice(0, 2000);
    const suppressed = match.suppressed || contact.suppressed;
    const confirmed = Math.max(match.confirmedValueCents, contact.confirmedValueCents);

    const patch: Partial<SalesContactRecord> = {
      email: match.email || contact.email,
      handle: match.handle || contact.handle,
      offerInterest: match.offerInterest || contact.offerInterest,
      offerId: match.offerId || contact.offerId,
      notes: mergedNotes,
      nextAction: match.nextAction || contact.nextAction,
      followUpDue: match.followUpDue || contact.followUpDue,
      confirmedValueCents: confirmed,
      dealValueCents: confirmed,
      suppressed,
      suppressedAt: suppressed ? match.suppressedAt || contact.suppressedAt || now : null,
      suppressionReason: suppressed ? match.suppressionReason || contact.suppressionReason : "",
      updatedAt: now
    };

    await db.collection(CRM_CONTACTS_COLLECTION).doc(match.id).set(patch, { merge: true });
    await db.collection(CRM_CONTACTS_COLLECTION).doc(contact.id).delete();
    Object.assign(match, patch);
    mergedCount += 1;
  }

  return { mergedCount, remainingCount: kept.length };
}

export async function generateSalesContactDraft(
  db: Firestore,
  userId: string,
  contactId: string,
  options: { draftType?: string; extraContext?: string },
  generateAiText?: (prompt: string) => Promise<string | null>
): Promise<SalesDraftResult> {
  const snap = await db.collection(CRM_CONTACTS_COLLECTION).doc(contactId).get();
  if (!snap.exists) {
    throw new OfferSalesError(404, "contact_not_found", "Contact not found.");
  }
  const contact = hydrateContactRecord(snap.id, snap.data() || {});
  if (contact.userId !== userId) {
    throw new OfferSalesError(403, "forbidden", "Access denied.");
  }

  // Strictly honor suppression / opt-out!
  if (contact.suppressed) {
    throw new OfferSalesError(
      409,
      "contact_suppressed",
      "This contact is marked opted-out / suppressed. Outreach drafts are blocked until suppression is explicitly lifted.",
      { suppressed: true, deliveryMode: "blocked_suppressed", sent: false }
    );
  }

  const rawType = String(options.draftType || "discovery_questions").trim().toLowerCase();
  const draftType: SalesDraftType =
    rawType === "sales_reply" || rawType === "follow_up" ? rawType : "discovery_questions";

  const resolved = await resolveSharedContext(
    {
      userId,
      appId: "salesworks",
      projectId: contact.projectId || undefined
    },
    db
  ).catch(() => null);

  let linkedOffer: OfferRecord | null = null;
  if (contact.offerId) {
    linkedOffer = await getOfferById(db, userId, contact.offerId).catch(() => null);
  }

  const offerName = linkedOffer?.title || contact.offerInterest || "your starter offer";
  const firstName = contact.name.split(" ")[0] || "there";
  const extra = cleanText(options.extraContext, 400);

  let title = "";
  let draftText = "";
  let questions: string[] = [];

  if (draftType === "discovery_questions") {
    title = `Discovery Questions for ${contact.name}`;
    questions = [
      `What prompted you to look into ${offerName} right now?`,
      `What part of this workflow is currently taking the most time or causing the biggest bottleneck?`,
      `What would a realistic win over the next 2–4 weeks look like for you?`,
      `Have you tried another approach already, and what did you like or dislike about it?`
    ];
    draftText = questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
  } else if (draftType === "sales_reply") {
    title = `Helpful Reply Draft for ${contact.name}`;
    draftText = [
      `Hi ${firstName}, thanks for reaching out about ${offerName}.`,
      linkedOffer?.offerScope
        ? `Here is what is included: ${linkedOffer.offerScope}`
        : `I would be glad to share the clear outline so you can see whether it fits what you are working on.`,
      extra ? `Regarding your note (${extra}): happy to walk through that specifically.` : "",
      `No pressure at all—would you like me to send over the short breakdown, or answer a quick question first?`
    ]
      .filter(Boolean)
      .join("\n\n");
  } else {
    title = `Polite Follow-Up Draft for ${contact.name}`;
    draftText = [
      `Hi ${firstName}, checking in briefly on our conversation around ${offerName}.`,
      contact.nextAction ? `Last note I had was: ${contact.nextAction}.` : "",
      `If timing shifted or you went another direction, completely fine—just let me know and I will close the loop.`
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  let aiUsed = false;
  if (generateAiText) {
    try {
      const prompt = [
        `Generate a concise, respectful, human ${draftType.replace("_", " ")} draft for a creator speaking with a real prospect.`,
        "STRICT RULES: Draft only. Never pressure, never fabricate proof or guaranteed results, never claim you already sent anything.",
        resolved?.promptBlock || "",
        `Stage: ${contact.stage}`,
        `Offer interest: ${offerName}`,
        linkedOffer ? `Offer scope: ${linkedOffer.offerScope}` : "",
        contact.notes ? `Notes: ${contact.notes}` : "",
        extra ? `Extra user context: ${extra}` : ""
      ]
        .filter(Boolean)
        .join("\n");

      const aiOutput = await generateAiText(prompt);
      if (aiOutput && aiOutput.trim().length >= 20) {
        draftText = aiOutput.trim().slice(0, 2000);
        if (draftType === "discovery_questions") {
          const parsedLines = draftText
            .split("\n")
            .map((l) => l.replace(/^\d+[.)]\s*|^[-*]\s*/, "").trim())
            .filter((l) => l.length >= 10)
            .slice(0, 6);
          if (parsedLines.length > 0) questions = parsedLines;
        }
        aiUsed = true;
      }
    } catch {
      // Deterministic grounded draft already prepared above
    }
  }

  return {
    deliveryMode: "draft_only",
    sent: false,
    autoSendEnabled: false,
    contactId: contact.id,
    draftType,
    title,
    draftText,
    questions,
    contextSourceIds: resolved?.traceableSourceIds || [],
    aiUsed,
    notice: "Draft only — AI never sends messages automatically. Review, edit, and send manually only if appropriate."
  };
}
