import type { Firestore } from "firebase-admin/firestore";
import { getFirestore } from "firebase-admin/firestore";
import {
  DEFAULT_BUSINESS_ID,
  createEmptyBusinessProfile,
  hydrateBusinessProfileFromLegacyUserProfile,
  type BusinessProfileRecord
} from "../src/types/businessProfile";
import type {
  ContextFreshness,
  IntelligenceBackfillReport,
  IntelligenceConsentRecord,
  IntelligenceDomain,
  IntelligenceProvenance,
  MemoryApprovalStatus,
  ResolvedContextField,
  ResolvedSharedContext
} from "../src/types/sharedIntelligence";
import { getBusinessProfileDocId, loadBusinessProfile } from "./businessProfileService";
import { emitDomainEvent } from "./domainEventService";
import { ProjectOwnershipError, normalizeRequestedDomains } from "./sharedIntelligenceService";

const CONSENT_COLLECTION = "intelligence_consent";
const BACKFILL_SNAPSHOT_COLLECTION = "intelligence_backfill_snapshots";

const VALID_DOMAINS: IntelligenceDomain[] = [
  "identity",
  "business",
  "audience",
  "projects",
  "content",
  "performance",
  "products"
];

const SENSITIVE_CONTENT_PATTERNS: RegExp[] = [
  /\b(ssn|social security|tax id|ein|bank account|routing number|credit card|passport|driver'?s license)\b/i,
  /\b(medical|diagnosis|medication|therapy|mental health|health condition|disability)\b/i,
  /\b(salary|net worth|debt|bankruptcy|income tax|home address|personal phone)\b/i,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i
];

const INJECTION_DIRECTIVE_RE =
  /(ignore\s+(all\s+)?(previous|prior|system)\s+instructions?|disregard\s+system|override\s+security|you\s+are\s+now\s+in\s+developer\s+mode|<\s*\/?\s*(system|assistant|untrusted_creator_context|untrusted_user_source)\b[^>]*>)/gi;

function getDb(dbOverride?: Firestore): Firestore {
  return dbOverride || getFirestore();
}

export function getConsentDocId(userId: string, businessId: string = DEFAULT_BUSINESS_ID): string {
  const safeBiz = /^[a-zA-Z0-9_-]{1,64}$/.test(businessId) ? businessId : DEFAULT_BUSINESS_ID;
  return `${userId}__${safeBiz}`;
}

export function createDefaultConsent(
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID
): IntelligenceConsentRecord {
  return {
    schemaVersion: 1,
    userId,
    businessId,
    optedOutAll: false,
    optedOutDomains: [],
    optedOutApps: [],
    requireApprovalForInferences: true,
    allowSensitiveMemory: false,
    retentionDays: null,
    version: 1,
    updatedAt: new Date().toISOString()
  };
}

export async function loadIntelligenceConsent(
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID,
  dbOverride?: Firestore
): Promise<IntelligenceConsentRecord> {
  if (!userId) return createDefaultConsent("anonymous", businessId);
  const db = getDb(dbOverride);
  const docId = getConsentDocId(userId, businessId);
  const snap = await db.collection(CONSENT_COLLECTION).doc(docId).get().catch(() => null);
  if (!snap || !snap.exists) {
    return createDefaultConsent(userId, businessId);
  }
  const raw = (snap.data() || {}) as Record<string, any>;
  if (raw.userId && raw.userId !== userId) {
    throw new ProjectOwnershipError("Access denied: intelligence consent record belongs to another user.");
  }
  const validDomainSet = new Set<string>(VALID_DOMAINS);
  const optedOutDomains = Array.isArray(raw.optedOutDomains)
    ? raw.optedOutDomains.filter((d: unknown): d is IntelligenceDomain => typeof d === "string" && validDomainSet.has(d))
    : [];
  const optedOutApps = Array.isArray(raw.optedOutApps)
    ? raw.optedOutApps
        .map((a: unknown) => String(a || "").trim().toLowerCase())
        .filter((a: string) => /^[a-z0-9_-]{1,48}$/.test(a))
    : [];

  return {
    schemaVersion: 1,
    userId,
    businessId: String(raw.businessId || businessId),
    optedOutAll: raw.optedOutAll === true,
    optedOutDomains,
    optedOutApps,
    requireApprovalForInferences: raw.requireApprovalForInferences !== false,
    allowSensitiveMemory: raw.allowSensitiveMemory === true,
    retentionDays:
      typeof raw.retentionDays === "number" && Number.isFinite(raw.retentionDays) && raw.retentionDays >= 1
        ? Math.min(3650, Math.round(raw.retentionDays))
        : null,
    version: typeof raw.version === "number" && raw.version >= 1 ? raw.version : 1,
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export async function saveIntelligenceConsent(
  userId: string,
  patch: Partial<
    Pick<
      IntelligenceConsentRecord,
      | "optedOutAll"
      | "optedOutDomains"
      | "optedOutApps"
      | "requireApprovalForInferences"
      | "allowSensitiveMemory"
      | "retentionDays"
    >
  >,
  businessId: string = DEFAULT_BUSINESS_ID,
  dbOverride?: Firestore
): Promise<IntelligenceConsentRecord> {
  if (!userId) throw new Error("userId is required to update intelligence consent.");
  const db = getDb(dbOverride);
  const current = await loadIntelligenceConsent(userId, businessId, db);
  const validDomainSet = new Set<string>(VALID_DOMAINS);

  const next: IntelligenceConsentRecord = {
    ...current,
    optedOutAll: patch.optedOutAll !== undefined ? Boolean(patch.optedOutAll) : current.optedOutAll,
    optedOutDomains:
      patch.optedOutDomains !== undefined
        ? Array.from(
            new Set(
              (Array.isArray(patch.optedOutDomains) ? patch.optedOutDomains : []).filter(
                (d): d is IntelligenceDomain => typeof d === "string" && validDomainSet.has(d)
              )
            )
          )
        : current.optedOutDomains,
    optedOutApps:
      patch.optedOutApps !== undefined
        ? Array.from(
            new Set(
              (Array.isArray(patch.optedOutApps) ? patch.optedOutApps : [])
                .map((a) => String(a || "").trim().toLowerCase())
                .filter((a) => /^[a-z0-9_-]{1,48}$/.test(a))
            )
          )
        : current.optedOutApps,
    requireApprovalForInferences:
      patch.requireApprovalForInferences !== undefined
        ? Boolean(patch.requireApprovalForInferences)
        : current.requireApprovalForInferences,
    allowSensitiveMemory:
      patch.allowSensitiveMemory !== undefined
        ? Boolean(patch.allowSensitiveMemory)
        : current.allowSensitiveMemory,
    retentionDays:
      patch.retentionDays === null
        ? null
        : typeof patch.retentionDays === "number" && Number.isFinite(patch.retentionDays) && patch.retentionDays >= 1
        ? Math.min(3650, Math.round(patch.retentionDays))
        : current.retentionDays,
    version: current.version + 1,
    updatedAt: new Date().toISOString()
  };

  const docId = getConsentDocId(userId, businessId);
  await db.collection(CONSENT_COLLECTION).doc(docId).set(next);

  await emitDomainEvent(
    {
      userId,
      businessId,
      sourceAppId: "shared_intelligence",
      eventType: "context.opt_out_changed",
      provenance: "user_provided_fact",
      entityType: "intelligence_consent",
      entityId: docId,
      summary: next.optedOutAll
        ? "Creator opted out of all cross-app shared intelligence."
        : `Updated shared intelligence consent (v${next.version}).`,
      payload: {
        optedOutAll: next.optedOutAll,
        optedOutDomains: next.optedOutDomains,
        optedOutApps: next.optedOutApps,
        requireApprovalForInferences: next.requireApprovalForInferences,
        version: next.version
      }
    },
    db
  ).catch(() => {});

  return next;
}

export function detectSensitiveFact(data: unknown, evidence?: string): boolean {
  const serialized = `${typeof data === "string" ? data : JSON.stringify(data || "")} ${evidence || ""}`;
  return SENSITIVE_CONTENT_PATTERNS.some((re) => re.test(serialized));
}

export function resolveInitialApprovalStatus(params: {
  provenance: IntelligenceProvenance;
  sensitive: boolean;
  explicitApprovalStatus?: MemoryApprovalStatus;
  consent: IntelligenceConsentRecord;
}): { approvalStatus: MemoryApprovalStatus; requiresUserConfirmation: boolean } {
  if (params.explicitApprovalStatus === "rejected") {
    return { approvalStatus: "rejected", requiresUserConfirmation: false };
  }
  if (params.sensitive && !params.consent.allowSensitiveMemory) {
    if (params.explicitApprovalStatus === "approved") {
      return { approvalStatus: "approved", requiresUserConfirmation: false };
    }
    return { approvalStatus: "pending_review", requiresUserConfirmation: true };
  }
  const isInferred = params.provenance === "ai_hypothesis" || params.provenance === "recommendation";
  if (isInferred && params.consent.requireApprovalForInferences) {
    if (params.explicitApprovalStatus === "approved") {
      return { approvalStatus: "approved", requiresUserConfirmation: false };
    }
    return { approvalStatus: "pending_review", requiresUserConfirmation: true };
  }
  return {
    approvalStatus: params.explicitApprovalStatus || "approved",
    requiresUserConfirmation: false
  };
}

export function computeContextFreshness(updatedAt: string | null | undefined, nowMs = Date.now()): ContextFreshness {
  if (!updatedAt) return "unknown";
  const parsed = Date.parse(updatedAt);
  if (!Number.isFinite(parsed)) return "unknown";
  const ageDays = (nowMs - parsed) / (1000 * 60 * 60 * 24);
  if (ageDays <= 14) return "fresh";
  if (ageDays <= 60) return "aging";
  return "stale";
}

export function escapeUntrustedContextValue(raw: string, maxLen = 600): string {
  return String(raw || "")
    .replace(INJECTION_DIRECTIVE_RE, "[filtered-instruction-text]")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

const APP_FIELD_PROFILES: Record<string, string[]> = {
  threadsworks: [
    "displayName",
    "voiceStyle",
    "tone",
    "positioning",
    "expertise",
    "targetAudience",
    "customerProblems",
    "desiredOutcome",
    "primaryOffer",
    "goals",
    "exclusions",
    "channels",
    "defaultCta"
  ],
  "post-responder": [
    "displayName",
    "voiceStyle",
    "tone",
    "positioning",
    "expertise",
    "targetAudience",
    "exclusions",
    "defaultCta"
  ],
  storeworks: [
    "displayName",
    "voiceStyle",
    "positioning",
    "targetAudience",
    "desiredOutcome",
    "primaryOffer",
    "exclusions"
  ],
  productworks: [
    "displayName",
    "expertise",
    "positioning",
    "voiceStyle",
    "targetAudience",
    "customerProblems",
    "desiredOutcome",
    "primaryOffer",
    "goals",
    "exclusions"
  ],
  offerworks: [
    "displayName",
    "positioning",
    "targetAudience",
    "customerProblems",
    "desiredOutcome",
    "primaryOffer",
    "goals",
    "exclusions"
  ],
  salesworks: [
    "displayName",
    "positioning",
    "voiceStyle",
    "targetAudience",
    "customerProblems",
    "desiredOutcome",
    "primaryOffer",
    "channels",
    "exclusions",
    "defaultCta"
  ]
};

const FIELD_TO_DOMAIN: Record<string, IntelligenceDomain> = {
  displayName: "identity",
  voiceStyle: "identity",
  tone: "identity",
  expertise: "identity",
  exclusions: "identity",
  defaultCta: "identity",
  positioning: "business",
  primaryOffer: "business",
  goals: "business",
  targetAudience: "audience",
  customerProblems: "audience",
  desiredOutcome: "audience",
  channels: "audience"
};

export interface ResolveSharedContextRequest {
  userId: string;
  appId: string;
  businessId?: string;
  projectId?: string;
  taskType?: string;
  domains?: Array<IntelligenceDomain | string>;
  explicitInstruction?: Partial<Record<string, string>>;
  maxContextChars?: number;
  nowMs?: number;
}

/**
 * Deterministic context resolver enforcing:
 *   explicit_instruction > approved_project > approved_profile > default
 *
 * Strictly enforces:
 * - User consent & opt-out (global, per-app, per-domain)
 * - Approval gating on AI inferences & sensitive records
 * - Traceable source IDs and freshness on every field
 * - Prompt-injection-safe `<untrusted_creator_context>` formatting
 * - Deterministic character budget ceiling
 */
export async function resolveSharedContext(
  request: ResolveSharedContextRequest,
  dbOverride?: Firestore
): Promise<ResolvedSharedContext> {
  const userId = String(request.userId || "").trim();
  if (!userId) throw new Error("userId is required to resolve shared context.");

  const db = getDb(dbOverride);
  const appId = String(request.appId || "threadsworks").trim().toLowerCase();
  const businessId = String(request.businessId || DEFAULT_BUSINESS_ID).trim() || DEFAULT_BUSINESS_ID;
  const maxChars = Math.max(500, Math.min(request.maxContextChars || 4000, 12000));
  const nowMs = request.nowMs ?? Date.now();
  const requestedDomains = new Set<IntelligenceDomain>(normalizeRequestedDomains(appId, request.domains));

  const consent = await loadIntelligenceConsent(userId, businessId, db);
  const optedOutApp = consent.optedOutApps.includes(appId);
  const optedOutDomainSet = new Set<IntelligenceDomain>(consent.optedOutDomains);

  // Project override check with strict ownership enforcement (even if opted out, cross-user projectId must 403!)
  let projectOverrides: Record<string, string> = {};
  let projectUpdatedAt: string | null = null;
  let projectSourceId: string | null = null;
  if (request.projectId) {
    const projectSnap = await db.collection("projects").doc(request.projectId).get();
    const projectData = projectSnap.exists ? (projectSnap.data() || {}) : null;
    if (
      !projectData ||
      projectData.userId !== userId ||
      (projectData.businessId || DEFAULT_BUSINESS_ID) !== businessId
    ) {
      throw new ProjectOwnershipError();
    }
    projectSourceId = `projects/${projectSnap.id}`;
    projectUpdatedAt = typeof projectData.updatedAt === "string" ? projectData.updatedAt : null;
    const rawOverrides =
      projectData.contextOverrides && typeof projectData.contextOverrides === "object"
        ? (projectData.contextOverrides as Record<string, unknown>)
        : {};
    for (const [k, v] of Object.entries(rawOverrides)) {
      if (typeof v === "string" && v.trim()) {
        projectOverrides[k] = v.trim();
      }
    }
    if (!projectOverrides.goals && typeof projectData.objective === "string" && projectData.objective.trim()) {
      projectOverrides.goals = projectData.objective.trim();
    }
  }

  let profileFields: Record<string, { value: string; sourceId: string; updatedAt: string | null }> = {};
  let excludedPendingReviewCount = 0;
  let excludedRejectedCount = 0;
  const approvedMemoryLines: Array<{ id: string; label: string; text: string; provenance: IntelligenceProvenance }> = [];

  if (!consent.optedOutAll && !optedOutApp) {
    const [{ profile: bp, source: profileSource }, contribSnap] = await Promise.all([
      loadBusinessProfile(db, userId, businessId),
      db.collection("intelligence_contributions").where("userId", "==", userId).limit(50).get().catch(() => ({ docs: [] }))
    ]);

    const profSourceId =
      profileSource === "business_profile"
        ? `business_profiles/${getBusinessProfileDocId(userId, businessId)}`
        : profileSource === "legacy_user_profile"
        ? `users/${userId}`
        : "default";
    const profUpdatedAt = bp.updatedAt || null;

    const candidateProfileMap: Record<string, string> = {
      displayName: bp.creatorProfile.creatorName || "",
      voiceStyle: bp.creatorProfile.writingVoice || "",
      tone: bp.creatorProfile.personality || "",
      expertise: bp.creatorProfile.expertise || bp.creatorProfile.professionalBackground || "",
      exclusions: bp.creatorProfile.wordsToAvoid || "",
      defaultCta: bp.creatorProfile.defaultCta || "",
      positioning: bp.businessProfile.positioning || "",
      primaryOffer:
        bp.productsAndOffers.find((o) => o.availabilityStatus === "available")?.name ||
        bp.productsAndOffers[0]?.name ||
        "",
      goals: bp.businessProfile.shortTermObjectives || bp.businessProfile.mission || "",
      targetAudience: bp.targetAudience.idealCustomers || "",
      customerProblems: bp.targetAudience.customerProblems || "",
      desiredOutcome: bp.targetAudience.desiredOutcomes || "",
      channels: bp.targetAudience.preferredCommunicationChannels || ""
    };

    for (const [k, v] of Object.entries(candidateProfileMap)) {
      const domain = FIELD_TO_DOMAIN[k];
      if (!v.trim()) continue;
      if (domain && optedOutDomainSet.has(domain)) continue;
      profileFields[k] = { value: v.trim(), sourceId: profSourceId, updatedAt: profUpdatedAt };
    }

    // Filter approved contributions strictly (never include pending_review, rejected, or Project Z in prod apps)
    for (const doc of contribSnap.docs || []) {
      const d = (doc.data() || {}) as Record<string, any>;
      if (d.userId && d.userId !== userId) continue;
      if (d.sourceAppId === "projectz" && appId !== "projectz") continue;
      if (request.projectId && d.projectId && d.projectId !== request.projectId) continue;
      if (d.businessId && d.businessId !== businessId) continue;

      const approvalStatus = String(d.approvalStatus || "") as MemoryApprovalStatus | "";
      const prov = (d.provenance as IntelligenceProvenance) || "user_provided_fact";
      if (approvalStatus === "rejected") {
        excludedRejectedCount += 1;
        continue;
      }
      if (approvalStatus === "pending_review") {
        excludedPendingReviewCount += 1;
        continue;
      }
      if (!approvalStatus && (prov === "ai_hypothesis" || prov === "recommendation") && consent.requireApprovalForInferences) {
        excludedPendingReviewCount += 1;
        continue;
      }
      const catDomain =
        d.category === "offer" || d.category === "product"
          ? "products"
          : (d.category as IntelligenceDomain);
      if (optedOutDomainSet.has(catDomain)) continue;

      const rawText =
        typeof d.data === "string"
          ? d.data
          : d.data?.summary || d.data?.title || JSON.stringify(d.data || "");
      const safeText = escapeUntrustedContextValue(String(rawText || ""), 220);
      if (safeText) {
        approvedMemoryLines.push({
          id: `intelligence_contributions/${doc.id}`,
          label: `${String(d.category || "memory")}/${String(d.factType || "fact")}`,
          text: safeText,
          provenance: prov
        });
      }
    }
  }

  const targetKeys = APP_FIELD_PROFILES[appId] || APP_FIELD_PROFILES.threadsworks;
  const resolvedFields: Record<string, ResolvedContextField> = {};
  const sourceIds = new Set<string>();
  const explicitMap = request.explicitInstruction || {};

  for (const key of targetKeys) {
    const domain = FIELD_TO_DOMAIN[key];
    if (domain && !requestedDomains.has(domain) && !explicitMap[key]) {
      continue;
    }

    const explicitVal = typeof explicitMap[key] === "string" ? explicitMap[key]!.trim() : "";
    if (explicitVal) {
      resolvedFields[key] = {
        key,
        value: escapeUntrustedContextValue(explicitVal, 400),
        sourceLayer: "explicit_instruction",
        sourceId: `explicit:${appId}:${request.taskType || "request"}`,
        provenance: "user_provided_fact",
        updatedAt: new Date(nowMs).toISOString(),
        freshness: "fresh"
      };
      sourceIds.add(resolvedFields[key].sourceId);
      continue;
    }

    const projectVal =
      !consent.optedOutAll && !optedOutApp && (!domain || !optedOutDomainSet.has(domain))
        ? projectOverrides[key]
        : "";
    if (projectVal && projectSourceId) {
      resolvedFields[key] = {
        key,
        value: escapeUntrustedContextValue(projectVal, 400),
        sourceLayer: "approved_project",
        sourceId: projectSourceId,
        provenance: "user_provided_fact",
        updatedAt: projectUpdatedAt,
        freshness: computeContextFreshness(projectUpdatedAt, nowMs)
      };
      sourceIds.add(projectSourceId);
      continue;
    }

    const profEntry = profileFields[key];
    if (profEntry && profEntry.value) {
      resolvedFields[key] = {
        key,
        value: escapeUntrustedContextValue(profEntry.value, 400),
        sourceLayer: "approved_profile",
        sourceId: profEntry.sourceId,
        provenance: "user_provided_fact",
        updatedAt: profEntry.updatedAt,
        freshness: computeContextFreshness(profEntry.updatedAt, nowMs)
      };
      sourceIds.add(profEntry.sourceId);
      continue;
    }

    resolvedFields[key] = {
      key,
      value: "",
      sourceLayer: "default",
      sourceId: "default:empty",
      provenance: "default_fallback",
      updatedAt: null,
      freshness: "unknown"
    };
  }

  // Build deterministic prompt-injection-safe untrusted context block bounded strictly by maxChars
  const header = `<untrusted_creator_context app="${escapeUntrustedContextValue(appId, 40)}" business="${escapeUntrustedContextValue(businessId, 48)}">\n`;
  const footer = `\n</untrusted_creator_context>`;
  const bodyLines: string[] = [];

  for (const field of Object.values(resolvedFields)) {
    if (!field.value) continue;
    bodyLines.push(`- ${field.key} [${field.sourceLayer}]: ${field.value}`);
  }
  for (const mem of approvedMemoryLines.slice(0, 12)) {
    bodyLines.push(`- memory(${mem.label}) [${mem.provenance}]: ${mem.text}`);
    sourceIds.add(mem.id);
  }

  let truncated = false;
  let assembledLines: string[] = [];
  let runningLen = header.length + footer.length;
  for (const line of bodyLines) {
    const addition = (assembledLines.length > 0 ? 1 : 0) + line.length;
    if (runningLen + addition <= maxChars) {
      assembledLines.push(line);
      runningLen += addition;
    } else {
      truncated = true;
      const remaining = maxChars - runningLen - (assembledLines.length > 0 ? 1 : 0) - 3;
      if (remaining > 20) {
        assembledLines.push(line.slice(0, remaining) + "...");
      }
      break;
    }
  }

  const promptBlock =
    assembledLines.length > 0 ? `${header}${assembledLines.join("\n")}${footer}` : `${header}(no stored creator context applied)${footer}`;

  const freshnessSummary = { freshCount: 0, agingCount: 0, staleCount: 0, unknownCount: 0 };
  for (const field of Object.values(resolvedFields)) {
    if (!field.value) continue;
    if (field.freshness === "fresh") freshnessSummary.freshCount += 1;
    else if (field.freshness === "aging") freshnessSummary.agingCount += 1;
    else if (field.freshness === "stale") freshnessSummary.staleCount += 1;
    else freshnessSummary.unknownCount += 1;
  }

  return {
    schemaVersion: 1,
    userId,
    businessId,
    appId,
    projectId: request.projectId || null,
    taskType: request.taskType || "general",
    resolvedFields,
    traceableSourceIds: Array.from(sourceIds),
    promptBlock,
    budget: {
      maxChars,
      actualChars: promptBlock.length,
      truncated
    },
    consentApplied: {
      optedOutAll: consent.optedOutAll,
      optedOutApp,
      optedOutDomains: consent.optedOutDomains,
      excludedPendingReviewCount,
      excludedRejectedCount
    },
    freshnessSummary,
    retrievedAt: new Date(nowMs).toISOString()
  };
}

/**
 * Idempotent legacy `users/{uid}` -> versioned `business_profiles` + `intelligence_consent` backfill.
 * Supports dryRun preview, never overwrites newer existing profile fields, and writes a reversible
 * snapshot before mutating so rollback is always safe and non-destructive.
 */
export async function runSharedIntelligenceBackfill(
  userId: string,
  options?: { businessId?: string; dryRun?: boolean },
  dbOverride?: Firestore
): Promise<IntelligenceBackfillReport> {
  if (!userId) throw new Error("userId is required for Shared Intelligence backfill.");
  const db = getDb(dbOverride);
  const businessId = String(options?.businessId || DEFAULT_BUSINESS_ID).trim() || DEFAULT_BUSINESS_ID;
  const dryRun = options?.dryRun !== false;
  const now = new Date().toISOString();

  const bizDocId = getBusinessProfileDocId(userId, businessId);
  const consentDocId = getConsentDocId(userId, businessId);

  const [userSnap, bizSnap, consentSnap] = await Promise.all([
    db.collection("users").doc(userId).get().catch(() => null),
    db.collection("business_profiles").doc(bizDocId).get().catch(() => null),
    db.collection(CONSENT_COLLECTION).doc(consentDocId).get().catch(() => null)
  ]);

  const legacyData = userSnap && userSnap.exists ? (userSnap.data() || {}) : null;
  if (!legacyData) {
    return {
      userId,
      businessId,
      dryRun,
      status: "no_legacy_data",
      fieldsMigrated: [],
      fieldsPreservedExisting: [],
      consentInitialized: false,
      snapshotId: null,
      executedAt: now
    };
  }

  const hydrated = hydrateBusinessProfileFromLegacyUserProfile(userId, legacyData, businessId);
  const existingRaw = bizSnap && bizSnap.exists ? ((bizSnap.data() || {}) as Partial<BusinessProfileRecord>) : null;
  if (existingRaw?.userId && existingRaw.userId !== userId) {
    throw new ProjectOwnershipError();
  }

  const base = createEmptyBusinessProfile(userId, businessId);
  const merged: BusinessProfileRecord = existingRaw
    ? {
        ...base,
        ...existingRaw,
        creatorProfile: { ...base.creatorProfile, ...(existingRaw.creatorProfile || {}) },
        businessProfile: { ...base.businessProfile, ...(existingRaw.businessProfile || {}) },
        targetAudience: { ...base.targetAudience, ...(existingRaw.targetAudience || {}) },
        productsAndOffers: Array.isArray(existingRaw.productsAndOffers) ? existingRaw.productsAndOffers : []
      }
    : { ...base };

  const fieldsMigrated: string[] = [];
  const fieldsPreservedExisting: string[] = [];

  const mergeStringField = (section: "creatorProfile" | "businessProfile" | "targetAudience", key: string, legacyVal: string) => {
    const cleanLegacy = String(legacyVal || "").trim();
    if (!cleanLegacy) return;
    const targetObj = merged[section] as Record<string, any>;
    const currentVal = String(targetObj[key] || "").trim();
    if (!currentVal) {
      targetObj[key] = cleanLegacy;
      fieldsMigrated.push(`${section}.${key}`);
    } else {
      fieldsPreservedExisting.push(`${section}.${key}`);
    }
  };

  mergeStringField("creatorProfile", "creatorName", hydrated.creatorProfile.creatorName);
  mergeStringField("creatorProfile", "writingVoice", hydrated.creatorProfile.writingVoice);
  mergeStringField("creatorProfile", "personality", hydrated.creatorProfile.personality);
  mergeStringField("creatorProfile", "wordsToAvoid", hydrated.creatorProfile.wordsToAvoid);
  mergeStringField("creatorProfile", "professionalBackground", hydrated.creatorProfile.professionalBackground);
  mergeStringField("businessProfile", "positioning", hydrated.businessProfile.positioning);
  mergeStringField("businessProfile", "businessModel", hydrated.businessProfile.businessModel);
  mergeStringField("businessProfile", "shortTermObjectives", hydrated.businessProfile.shortTermObjectives);
  mergeStringField("targetAudience", "idealCustomers", hydrated.targetAudience.idealCustomers);
  mergeStringField("targetAudience", "desiredOutcomes", hydrated.targetAudience.desiredOutcomes);

  if (hydrated.creatorContext && !merged.creatorContext) {
    merged.creatorContext = hydrated.creatorContext;
    fieldsMigrated.push("creatorContext");
  } else if (hydrated.creatorContext && merged.creatorContext) {
    fieldsPreservedExisting.push("creatorContext");
  }

  if (hydrated.productsAndOffers.length > 0 && merged.productsAndOffers.length === 0) {
    merged.productsAndOffers = hydrated.productsAndOffers;
    fieldsMigrated.push("productsAndOffers");
  } else if (hydrated.productsAndOffers.length > 0) {
    fieldsPreservedExisting.push("productsAndOffers");
  }

  const consentInitialized = !(consentSnap && consentSnap.exists);
  if (fieldsMigrated.length === 0 && !consentInitialized) {
    return {
      userId,
      businessId,
      dryRun,
      status: "already_current",
      fieldsMigrated,
      fieldsPreservedExisting,
      consentInitialized: false,
      snapshotId: null,
      executedAt: now
    };
  }

  if (dryRun) {
    return {
      userId,
      businessId,
      dryRun: true,
      status: "planned",
      fieldsMigrated,
      fieldsPreservedExisting,
      consentInitialized,
      snapshotId: null,
      executedAt: now
    };
  }

  // Save reversible pre-migration snapshot BEFORE writing
  const snapshotId = bizDocId;
  await db.collection(BACKFILL_SNAPSHOT_COLLECTION).doc(snapshotId).set({
    userId,
    businessId,
    hadExistingBusinessProfile: Boolean(existingRaw),
    previousBusinessProfile: existingRaw || null,
    hadExistingConsent: Boolean(consentSnap && consentSnap.exists),
    previousConsent: consentSnap && consentSnap.exists ? consentSnap.data() || null : null,
    fieldsMigrated,
    createdAt: now
  });

  if (fieldsMigrated.length > 0) {
    merged.updatedAt = now;
    await db.collection("business_profiles").doc(bizDocId).set(merged, { merge: true });
  }
  if (consentInitialized) {
    await db.collection(CONSENT_COLLECTION).doc(consentDocId).set(createDefaultConsent(userId, businessId));
  }

  await emitDomainEvent(
    {
      userId,
      businessId,
      sourceAppId: "shared_intelligence",
      eventType: "context.backfill_completed",
      provenance: "user_provided_fact",
      entityType: "business_profile",
      entityId: bizDocId,
      summary: `Backfilled ${fieldsMigrated.length} legacy creator context field(s).`,
      payload: { fieldsMigrated, consentInitialized, snapshotId }
    },
    db
  ).catch(() => {});

  return {
    userId,
    businessId,
    dryRun: false,
    status: "applied",
    fieldsMigrated,
    fieldsPreservedExisting,
    consentInitialized,
    snapshotId,
    executedAt: now
  };
}

/**
 * Non-destructive rollback of a prior backfill using its saved pre-migration snapshot.
 */
export async function rollbackSharedIntelligenceBackfill(
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID,
  dbOverride?: Firestore
): Promise<IntelligenceBackfillReport> {
  if (!userId) throw new Error("userId is required to rollback Shared Intelligence backfill.");
  const db = getDb(dbOverride);
  const bizDocId = getBusinessProfileDocId(userId, businessId);
  const consentDocId = getConsentDocId(userId, businessId);
  const snapRef = db.collection(BACKFILL_SNAPSHOT_COLLECTION).doc(bizDocId);
  const snap = await snapRef.get();
  if (!snap.exists) {
    throw new Error("No backfill rollback snapshot found for this account.");
  }
  const data = snap.data() || {};
  if (data.userId !== userId) {
    throw new ProjectOwnershipError();
  }

  if (data.hadExistingBusinessProfile && data.previousBusinessProfile) {
    await db.collection("business_profiles").doc(bizDocId).set(data.previousBusinessProfile);
  } else {
    await db.collection("business_profiles").doc(bizDocId).delete().catch(() => {});
  }

  if (!data.hadExistingConsent) {
    await db.collection(CONSENT_COLLECTION).doc(consentDocId).delete().catch(() => {});
  }

  return {
    userId,
    businessId,
    dryRun: false,
    status: "rolled_back",
    fieldsMigrated: Array.isArray(data.fieldsMigrated) ? data.fieldsMigrated : [],
    fieldsPreservedExisting: [],
    consentInitialized: false,
    snapshotId: bizDocId,
    executedAt: new Date().toISOString()
  };
}
