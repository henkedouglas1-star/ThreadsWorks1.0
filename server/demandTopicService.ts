/**
 * DemandWorks & TopicSniper Opportunity Service (Prompt 21)
 *
 * Uses only authorized sources and explicit user-provided manual input (zero scraping,
 * zero mass harvesting, zero evasion):
 * - Honest empty state when no external source access is configured
 * - Opportunity records strictly separating observed evidence from inferred intent signals
 * - Explainable relevance + freshness ranking (zero fabricated purchase probability)
 * - Automatic stale evidence labeling (> 14 days)
 * - Per-user deduplication (by normalized sourceUrl or normalized observedText), exclusions,
 *   search/filter/save/dismiss, and rate limiting
 * - Draft-only contextual replies (`deliveryMode: "draft_only"`, `sent: false`) and optional
 *   explicit CRM lead promotion into canonical `crm_contacts`
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";
import { createOrDeduplicateCrmContact } from "./offerSalesService";

export const DEMAND_OPPORTUNITIES_COLLECTION = "demand_opportunities";
export const STALE_EVIDENCE_DAYS = 14;
export const DEMAND_RATE_LIMIT_PER_MIN = 30;

const rateBuckets = new Map<string, number[]>();

export function resetDemandRateLimitsForTesting(): void {
  rateBuckets.clear();
}

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(userId) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= DEMAND_RATE_LIMIT_PER_MIN) {
    rateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  return true;
}

export class DemandTopicError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "DemandTopicError";
  }
}

export type OpportunityStatus = "new" | "saved" | "dismissed" | "promoted_to_crm";
export type FreshnessLabel = "fresh" | "aging" | "stale" | "unknown";

export interface DemandOpportunityRecord {
  id: string;
  userId: string;
  projectId: string | null;
  status: OpportunityStatus;
  sourceMode: "manual_input" | "authorized_source";
  /** Strictly observed evidence — never mixed with AI inference. */
  evidence: {
    sourceUrl: string | null;
    observedText: string;
    observedAt: string | null;
    authorLabel: string;
  };
  /** Strictly inferred signals with transparent reasoning (no fabricated purchase probability). */
  inference: {
    topic: string;
    intentSignals: string[];
    relevanceScore: number; // 0-100 explainable keyword/intent match
    freshnessScore: number; // 0-100 decay based on observedAt
    combinedScore: number;
    freshnessLabel: FreshnessLabel;
    isStale: boolean;
    rankingExplanation: string;
  };
  dedupKey: string;
  crmContactId: string | null;
  outcomeNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DemandSourceStatus {
  externalSourceConfigured: boolean;
  mode: "manual_input_only" | "authorized_api";
  scrapingDisabled: true;
  message: string;
}

export function getDemandSourceStatus(env: NodeJS.ProcessEnv = process.env): DemandSourceStatus {
  const authorized = env.DEMANDWORKS_AUTHORIZED_SOURCE_ENABLED === "true";
  if (!authorized) {
    return {
      externalSourceConfigured: false,
      mode: "manual_input_only",
      scrapingDisabled: true,
      message:
        "No external platform search source is connected. Paste or import public questions you observed manually; unauthorized scraping is disabled."
    };
  }
  return {
    externalSourceConfigured: true,
    mode: "authorized_api",
    scrapingDisabled: true,
    message: "Authorized source mode active. All external reads respect platform API permissions and rate limits."
  };
}

function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "").slice(0, 400);
  } catch {
    return null;
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === "string" ? raw.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, maxLen) : "";
}

const INTENT_RULES: Array<{ signal: string; regex: RegExp; weight: number }> = [
  { signal: "direct_question", regex: /\?|\b(how do i|how can i|anyone know|looking for)\b/i, weight: 28 },
  { signal: "recommendation_request", regex: /\b(recommend|recommendation|best tool|what do you use|alternatives?)\b/i, weight: 30 },
  { signal: "workflow_bottleneck", regex: /\b(stuck|takes too long|hard to|struggling|manual|workflow)\b/i, weight: 22 },
  { signal: "switching_intent", regex: /\b(switch|moving away|migrating|replacing)\b/i, weight: 20 }
];

export function evaluateOpportunitySignals(input: {
  observedText: string;
  observedAt: string | null;
  topic: string;
  targetKeywords?: string[];
  nowMs?: number;
}) {
  const text = input.observedText;
  const nowMs = input.nowMs ?? Date.now();
  const intentSignals: string[] = [];
  let relevance = 20;

  for (const rule of INTENT_RULES) {
    if (rule.regex.test(text)) {
      intentSignals.push(rule.signal);
      relevance += rule.weight;
    }
  }

  const keywords = (input.targetKeywords || [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  const lower = text.toLowerCase();
  const matchedKeywords = keywords.filter((k) => lower.includes(k));
  if (matchedKeywords.length > 0) {
    relevance += Math.min(25, matchedKeywords.length * 10);
    intentSignals.push(`topic_match:${matchedKeywords.slice(0, 3).join(",")}`);
  }
  const relevanceScore = Math.min(100, relevance);

  let freshnessLabel: FreshnessLabel = "unknown";
  let freshnessScore = 40;
  let isStale = false;
  let ageNote = "Observation timestamp unavailable";

  if (input.observedAt) {
    const ts = Date.parse(input.observedAt);
    if (!Number.isNaN(ts)) {
      const ageDays = Math.max(0, (nowMs - ts) / (24 * 60 * 60 * 1000));
      if (ageDays <= 3) {
        freshnessLabel = "fresh";
        freshnessScore = 100;
        ageNote = `Observed ${Math.round(ageDays)}d ago (fresh)`;
      } else if (ageDays <= STALE_EVIDENCE_DAYS) {
        freshnessLabel = "aging";
        freshnessScore = 70;
        ageNote = `Observed ${Math.round(ageDays)}d ago (aging)`;
      } else {
        freshnessLabel = "stale";
        freshnessScore = 25;
        isStale = true;
        ageNote = `Observed ${Math.round(ageDays)}d ago (stale evidence > ${STALE_EVIDENCE_DAYS}d)`;
      }
    }
  }

  const combinedScore = Math.round(relevanceScore * 0.65 + freshnessScore * 0.35);
  const rankingExplanation = [
    `Relevance ${relevanceScore}/100 (${intentSignals.length ? intentSignals.join(", ") : "general topic mention"})`,
    `Freshness ${freshnessScore}/100 (${ageNote})`,
    "Note: Heuristic relevance/freshness ranking only — not a purchase probability."
  ].join(" · ");

  return {
    topic: input.topic,
    intentSignals,
    relevanceScore,
    freshnessScore,
    combinedScore,
    freshnessLabel,
    isStale,
    rankingExplanation
  };
}

function buildDedupKey(userId: string, sourceUrl: string | null, observedText: string): string {
  const basis = sourceUrl ? `url:${sourceUrl.toLowerCase()}` : `txt:${observedText.toLowerCase().replace(/\s+/g, " ").trim()}`;
  return createHash("sha256").update(`${userId}|${basis}`).digest("hex").slice(0, 40);
}

export async function recordDemandOpportunity(
  db: Firestore,
  userId: string,
  input: {
    observedText: string;
    sourceUrl?: string | null;
    observedAt?: string | null;
    authorLabel?: string;
    topic?: string;
    targetKeywords?: string[];
    excludedKeywords?: string[];
    sourceMode?: "manual_input" | "authorized_source";
    projectId?: string | null;
    nowMs?: number;
  }
): Promise<{ opportunity: DemandOpportunityRecord; deduplicated: boolean }> {
  if (!checkRateLimit(userId)) {
    throw new DemandTopicError(429, "rate_limited", "Rate limit reached for DemandWorks. Please wait a minute.");
  }
  const observedText = cleanText(input.observedText, 1200);
  if (observedText.length < 10) {
    throw new DemandTopicError(400, "invalid_text", "Observed text must be at least 10 characters.");
  }

  const excluded = (input.excludedKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const lower = observedText.toLowerCase();
  const hitExcluded = excluded.find((ex) => lower.includes(ex));
  if (hitExcluded) {
    throw new DemandTopicError(422, "excluded_keyword", `Skipped because text matches excluded keyword "${hitExcluded}".`);
  }

  const sourceUrl = sanitizeUrl(input.sourceUrl);
  const observedAt =
    typeof input.observedAt === "string" && !Number.isNaN(Date.parse(input.observedAt))
      ? new Date(input.observedAt).toISOString()
      : null;
  const topic = cleanText(input.topic || "general", 80) || "general";
  const dedupKey = buildDedupKey(userId, sourceUrl, observedText);
  const ref = db.collection(DEMAND_OPPORTUNITIES_COLLECTION).doc(dedupKey);
  const existing = await ref.get();

  if (existing.exists) {
    const prev = existing.data() as DemandOpportunityRecord;
    if (prev.userId !== userId) throw new DemandTopicError(403, "forbidden", "Access denied.");
    return { opportunity: prev, deduplicated: true };
  }

  const now = new Date(input.nowMs ?? Date.now()).toISOString();
  const inference = evaluateOpportunitySignals({
    observedText,
    observedAt,
    topic,
    targetKeywords: input.targetKeywords,
    nowMs: input.nowMs
  });

  const record: DemandOpportunityRecord = {
    id: dedupKey,
    userId,
    projectId: input.projectId || null,
    status: "new",
    sourceMode: input.sourceMode === "authorized_source" ? "authorized_source" : "manual_input",
    evidence: {
      sourceUrl,
      observedText,
      observedAt,
      authorLabel: cleanText(input.authorLabel || "Public contributor", 80) || "Public contributor"
    },
    inference,
    dedupKey,
    crmContactId: null,
    outcomeNotes: "",
    createdAt: now,
    updatedAt: now
  };

  await ref.set(record);
  return { opportunity: record, deduplicated: false };
}

export async function listDemandOpportunities(
  db: Firestore,
  userId: string,
  filters?: { status?: OpportunityStatus; topic?: string; query?: string; includeStale?: boolean }
): Promise<{ sourceStatus: DemandSourceStatus; opportunities: DemandOpportunityRecord[] }> {
  const snap = await db.collection(DEMAND_OPPORTUNITIES_COLLECTION).where("userId", "==", userId).limit(200).get();
  const q = cleanText(filters?.query || "", 120).toLowerCase();
  const topicFilter = cleanText(filters?.topic || "", 80).toLowerCase();

  const items = snap.docs
    .map((d: any) => d.data() as DemandOpportunityRecord)
    .filter((item) => {
      if (filters?.status && item.status !== filters.status) return false;
      if (topicFilter && item.inference.topic.toLowerCase() !== topicFilter) return false;
      if (filters?.includeStale === false && item.inference.isStale) return false;
      if (q && !`${item.evidence.observedText} ${item.inference.topic}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.inference.combinedScore - a.inference.combinedScore);

  return { sourceStatus: getDemandSourceStatus(), opportunities: items };
}

export async function updateDemandOpportunityStatus(
  db: Firestore,
  userId: string,
  opportunityId: string,
  patch: { status?: OpportunityStatus; outcomeNotes?: string }
): Promise<DemandOpportunityRecord> {
  const ref = db.collection(DEMAND_OPPORTUNITIES_COLLECTION).doc(opportunityId);
  const snap = await ref.get();
  if (!snap.exists) throw new DemandTopicError(404, "not_found", "Opportunity not found.");
  const existing = snap.data() as DemandOpportunityRecord;
  if (existing.userId !== userId) throw new DemandTopicError(403, "forbidden", "Access denied.");

  const nextStatus: OpportunityStatus =
    patch.status && ["new", "saved", "dismissed", "promoted_to_crm"].includes(patch.status)
      ? patch.status
      : existing.status;
  const updated: DemandOpportunityRecord = {
    ...existing,
    status: nextStatus,
    outcomeNotes: typeof patch.outcomeNotes === "string" ? cleanText(patch.outcomeNotes, 400) : existing.outcomeNotes,
    updatedAt: new Date().toISOString()
  };
  await ref.set(updated, { merge: true });
  return updated;
}

/**
 * Generates a contextual draft reply/outreach message for human review.
 * Strictly draft-only (`sent: false`) — never sends external messages automatically.
 */
export async function generateContextualOutreachDraft(
  db: Firestore,
  userId: string,
  opportunityId: string,
  options?: { offerTitle?: string; promoteToCrm?: boolean; contactName?: string; contactHandle?: string }
): Promise<{
  opportunity: DemandOpportunityRecord;
  draft: {
    deliveryMode: "draft_only";
    sent: false;
    text: string;
    staleWarning: string | null;
  };
  crmContactId: string | null;
}> {
  const ref = db.collection(DEMAND_OPPORTUNITIES_COLLECTION).doc(opportunityId);
  const snap = await ref.get();
  if (!snap.exists) throw new DemandTopicError(404, "not_found", "Opportunity not found.");
  const opp = snap.data() as DemandOpportunityRecord;
  if (opp.userId !== userId) throw new DemandTopicError(403, "forbidden", "Access denied.");

  const offerHint = cleanText(options?.offerTitle || "", 100);
  const text = [
    `Saw your note on ${opp.inference.topic}.`,
    `One practical approach that keeps this simple is breaking the workflow into a short checklist first.`,
    offerHint ? `Happy to share notes from ${offerHint} if useful—no pressure either way.` : `Happy to compare notes if helpful.`
  ].join(" ");

  let crmContactId = opp.crmContactId;
  let updatedOpp = opp;
  if (options?.promoteToCrm === true) {
    const crm = await createOrDeduplicateCrmContact(db, userId, {
      name: cleanText(options.contactName || opp.evidence.authorLabel, 100) || "Public contributor",
      handle: cleanText(options.contactHandle || "", 80),
      consentSource: `demandworks:${opp.sourceMode}`,
      stage: "discovered",
      projectId: opp.projectId || undefined,
      notes: `Promoted after creator review from DemandWorks (${opp.evidence.sourceUrl || "manual note"}).`
    });
    crmContactId = crm.contact.id;
    updatedOpp = { ...opp, status: "promoted_to_crm", crmContactId, updatedAt: new Date().toISOString() };
    await ref.set({ status: "promoted_to_crm", crmContactId, updatedAt: updatedOpp.updatedAt }, { merge: true });
    await emitDomainEvent(
      {
        userId,
        projectId: opp.projectId,
        sourceAppId: "demandworks",
        targetAppId: "salesworks",
        eventType: "handoff.dispatched",
        provenance: "user_provided_fact",
        entityType: "demand_opportunity",
        entityId: opp.id,
        summary: "Promoted reviewed DemandWorks opportunity to SalesWorks CRM draft.",
        payload: { crmContactId, deliveryMode: "draft_only" },
        idempotencyKey: `demandworks:crm:${opp.id}`
      },
      db
    ).catch(() => {});
  }

  return {
    opportunity: updatedOpp,
    draft: {
      deliveryMode: "draft_only",
      sent: false,
      text,
      staleWarning: opp.inference.isStale
        ? `Evidence is older than ${STALE_EVIDENCE_DAYS} days — verify the conversation is still active before replying.`
        : null
    },
    crmContactId
  };
}
