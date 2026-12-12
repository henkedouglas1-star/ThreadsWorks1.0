/**
 * Analytics & GrowthWorks Intelligence Service (Prompt 22)
 *
 * Reuses existing `analytics_posts`, `analytics_account`, and domain events:
 * - Normalizes metric definitions, time windows (7d/30d/90d), timezone, source, and freshness.
 *   Missing metrics are strictly `null` (unavailable), NEVER coerced to `0`.
 * - Idempotent 24-hour post performance snapshots with rate-limit/backoff and revoked-token
 *   handling (preserves prior snapshots; never makes publish calls).
 * - Opt-in, deduplicated high-performer alerts (`alertsEnabled: false` by default, configurable
 *   threshold, single alert per post — zero alert storms).
 * - Dashboard trends & conversion evidence with sample-size and attribution-limit disclaimers
 *   (no causal claims from correlations, no fabricated conversions).
 * - User-selected growth experiments linked to First Sale Engine stages (zero automatic AI spend).
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";

export const SNAPSHOTS_24H_COLLECTION = "analytics_24h_snapshots";
export const ALERT_PREFS_COLLECTION = "analytics_alert_preferences";
export const ALERT_LOG_COLLECTION = "analytics_alert_log";
export const GROWTH_EXPERIMENTS_COLLECTION = "growth_experiments";

export type AnalyticsWindow = "7d" | "30d" | "90d";

export class AnalyticsGrowthError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "AnalyticsGrowthError";
  }
}

export interface NormalizedPostMetrics {
  mediaId: string;
  publishedAt: string | null;
  source: "threads_api" | "cached_snapshot" | "unavailable";
  views: number | null;
  likes: number | null;
  replies: number | null;
  reposts: number | null;
  quotes: number | null;
  /** Ratio computed ONLY when views > 0 and all interaction counts are available; otherwise null. */
  engagementRate: number | null;
  missingFields: string[];
}

function asNullableCount(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/**
 * Normalizes a raw post analytics record so missing provider metrics remain `null`
 * (unavailable) rather than misleadingly turning into `0`.
 */
export function normalizePostMetrics(raw: Record<string, any>): NormalizedPostMetrics {
  const views = asNullableCount(raw?.views);
  const likes = asNullableCount(raw?.likes);
  const replies = asNullableCount(raw?.replies);
  const reposts = asNullableCount(raw?.reposts);
  const quotes = asNullableCount(raw?.quotes);

  const missingFields: string[] = [];
  if (views === null) missingFields.push("views");
  if (likes === null) missingFields.push("likes");
  if (replies === null) missingFields.push("replies");
  if (reposts === null) missingFields.push("reposts");
  if (quotes === null) missingFields.push("quotes");

  let engagementRate: number | null = null;
  if (views !== null && views > 0 && likes !== null && replies !== null && reposts !== null && quotes !== null) {
    engagementRate = Number((((likes + replies + reposts + quotes) / views) * 100).toFixed(2));
  }

  return {
    mediaId: String(raw?.mediaId || raw?.id || "").trim(),
    publishedAt: typeof raw?.publishedAt === "string" ? raw.publishedAt : typeof raw?.timestamp === "string" ? raw.timestamp : null,
    source: raw?.source === "threads_api" || raw?.source === "cached_snapshot" ? raw.source : missingFields.length === 5 ? "unavailable" : "cached_snapshot",
    views,
    likes,
    replies,
    reposts,
    quotes,
    engagementRate,
    missingFields
  };
}

// =========================================================================
// IDEMPOTENT 24-HOUR POST PERFORMANCE SNAPSHOTS + REVOKED/RATE-LIMIT HANDLING
// =========================================================================

export interface Snapshot24hRecord {
  id: string;
  userId: string;
  mediaId: string;
  window: "24h";
  timezone: string;
  publishedAt: string;
  capturedAt: string;
  metrics: NormalizedPostMetrics;
  status: "captured" | "reauthorization_required" | "rate_limited";
  retryAfterSeconds: number | null;
}

export async function recordIdempotent24hSnapshot(
  db: Firestore,
  userId: string,
  input: {
    mediaId: string;
    publishedAt: string;
    timezone?: string;
    providerState?: "ok" | "token_revoked" | "rate_limited";
    retryAfterSeconds?: number;
    rawMetrics?: Record<string, any>;
    nowIso?: string;
  }
): Promise<{ snapshot: Snapshot24hRecord; deduplicated: boolean; publishCallsMade: 0 }> {
  const mediaId = String(input.mediaId || "").trim();
  if (!mediaId) throw new AnalyticsGrowthError(400, "missing_media_id", "mediaId is required.");
  const publishedMs = Date.parse(input.publishedAt);
  if (Number.isNaN(publishedMs)) throw new AnalyticsGrowthError(400, "invalid_timestamp", "Valid publishedAt timestamp is required.");

  const docId = createHash("sha256").update(`${userId}|${mediaId}|24h`).digest("hex").slice(0, 40);
  const ref = db.collection(SNAPSHOTS_24H_COLLECTION).doc(docId);
  const existing = await ref.get();
  if (existing.exists) {
    const prev = existing.data() as Snapshot24hRecord;
    if (prev.userId !== userId) throw new AnalyticsGrowthError(403, "forbidden", "Access denied.");
    if (prev.status === "captured") {
      return { snapshot: prev, deduplicated: true, publishCallsMade: 0 };
    }
  }

  const nowIso = input.nowIso || new Date().toISOString();
  const timezone = String(input.timezone || "UTC").trim().slice(0, 64) || "UTC";

  // Revoked token or rate-limited provider: never fabricate zeros, never overwrite prior captured data
  if (input.providerState === "token_revoked") {
    const revokedRecord: Snapshot24hRecord = {
      id: docId,
      userId,
      mediaId,
      window: "24h",
      timezone,
      publishedAt: new Date(publishedMs).toISOString(),
      capturedAt: nowIso,
      metrics: normalizePostMetrics({ mediaId, publishedAt: input.publishedAt, source: "unavailable" }),
      status: "reauthorization_required",
      retryAfterSeconds: null
    };
    return { snapshot: revokedRecord, deduplicated: false, publishCallsMade: 0 };
  }

  if (input.providerState === "rate_limited") {
    const retryAfter = Math.max(60, Math.min(3600, Math.round(Number(input.retryAfterSeconds) || 300)));
    const rlRecord: Snapshot24hRecord = {
      id: docId,
      userId,
      mediaId,
      window: "24h",
      timezone,
      publishedAt: new Date(publishedMs).toISOString(),
      capturedAt: nowIso,
      metrics: normalizePostMetrics({ mediaId, publishedAt: input.publishedAt, source: "unavailable" }),
      status: "rate_limited",
      retryAfterSeconds: retryAfter
    };
    return { snapshot: rlRecord, deduplicated: false, publishCallsMade: 0 };
  }

  const normalized = normalizePostMetrics({
    ...(input.rawMetrics || {}),
    mediaId,
    publishedAt: new Date(publishedMs).toISOString(),
    source: "threads_api"
  });

  const record: Snapshot24hRecord = {
    id: docId,
    userId,
    mediaId,
    window: "24h",
    timezone,
    publishedAt: new Date(publishedMs).toISOString(),
    capturedAt: nowIso,
    metrics: normalized,
    status: "captured",
    retryAfterSeconds: null
  };

  await ref.set(record);
  return { snapshot: record, deduplicated: false, publishCallsMade: 0 };
}

// =========================================================================
// OPT-IN, DEDUPLICATED HIGH-PERFORMER ALERTS (ZERO ALERT STORMS)
// =========================================================================

export interface AlertPreferences {
  userId: string;
  alertsEnabled: boolean; // default false (strictly opt-in)
  viewsThreshold: number;
  updatedAt: string;
}

export async function getAlertPreferences(db: Firestore, userId: string): Promise<AlertPreferences> {
  const snap = await db.collection(ALERT_PREFS_COLLECTION).doc(userId).get();
  if (!snap.exists) {
    return { userId, alertsEnabled: false, viewsThreshold: 1000, updatedAt: "" };
  }
  const d = snap.data() || {};
  return {
    userId,
    alertsEnabled: d.alertsEnabled === true,
    viewsThreshold: Math.max(100, Math.min(1_000_000, Math.round(Number(d.viewsThreshold) || 1000))),
    updatedAt: String(d.updatedAt || "")
  };
}

export async function updateAlertPreferences(
  db: Firestore,
  userId: string,
  patch: { alertsEnabled?: boolean; viewsThreshold?: number }
): Promise<AlertPreferences> {
  const current = await getAlertPreferences(db, userId);
  const next: AlertPreferences = {
    userId,
    alertsEnabled: typeof patch.alertsEnabled === "boolean" ? patch.alertsEnabled : current.alertsEnabled,
    viewsThreshold:
      typeof patch.viewsThreshold === "number"
        ? Math.max(100, Math.min(1_000_000, Math.round(patch.viewsThreshold)))
        : current.viewsThreshold,
    updatedAt: new Date().toISOString()
  };
  await db.collection(ALERT_PREFS_COLLECTION).doc(userId).set(next, { merge: true });
  return next;
}

export async function evaluateHighPerformerAlert(
  db: Firestore,
  userId: string,
  snapshot: Snapshot24hRecord
): Promise<{ triggered: boolean; deduplicated: boolean; reason: string; alertId: string | null }> {
  const prefs = await getAlertPreferences(db, userId);
  if (!prefs.alertsEnabled) {
    return { triggered: false, deduplicated: false, reason: "alerts_disabled_opt_in_required", alertId: null };
  }
  if (snapshot.status !== "captured" || snapshot.metrics.views === null) {
    return { triggered: false, deduplicated: false, reason: "metrics_unavailable", alertId: null };
  }
  if (snapshot.metrics.views < prefs.viewsThreshold) {
    return { triggered: false, deduplicated: false, reason: "below_threshold", alertId: null };
  }

  const alertId = createHash("sha256").update(`${userId}|high_performer|${snapshot.mediaId}`).digest("hex").slice(0, 40);
  const ref = db.collection(ALERT_LOG_COLLECTION).doc(alertId);
  const existing = await ref.get();
  if (existing.exists) {
    return { triggered: false, deduplicated: true, reason: "already_notified", alertId };
  }

  await ref.set({
    id: alertId,
    userId,
    mediaId: snapshot.mediaId,
    views: snapshot.metrics.views,
    threshold: prefs.viewsThreshold,
    createdAt: new Date().toISOString()
  });

  return { triggered: true, deduplicated: false, reason: "threshold_exceeded", alertId };
}

// =========================================================================
// HONEST DASHBOARD TRENDS & GROWTH EXPERIMENTS
// =========================================================================

export function buildHonestAnalyticsSummary(input: {
  window: AnalyticsWindow;
  timezone: string;
  posts: NormalizedPostMetrics[];
  verifiedSalesCount: number;
  leadsCapturedCount: number;
}) {
  const withViews = input.posts.filter((p) => p.views !== null);
  const totalViews = withViews.length > 0 ? withViews.reduce((s, p) => s + (p.views || 0), 0) : null;
  const averageViews = withViews.length > 0 && totalViews !== null ? Math.round(totalViews / withViews.length) : null;
  const bestPosts = [...withViews].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);

  return {
    window: input.window,
    timezone: input.timezone || "UTC",
    sampleSize: input.posts.length,
    postsWithVerifiedViews: withViews.length,
    totalViews,
    averageViews,
    bestPosts,
    conversionEvidence: {
      leadsCaptured: input.leadsCapturedCount,
      verifiedSales: input.verifiedSalesCount,
      attributedRevenuePerPost: null
    },
    disclaimers: [
      input.posts.length < 10
        ? `Small sample size (${input.posts.length} posts): treat trends as directional observations, not statistical proof.`
        : `Based on ${input.posts.length} posts in the ${input.window} window.`,
      "Correlation between post engagement and sales does not establish causation; missing provider metrics remain unavailable rather than zero."
    ]
  };
}

export interface GrowthExperimentRecord {
  id: string;
  userId: string;
  title: string;
  hypothesis: string;
  firstSaleStage: "foundation" | "build" | "attract" | "convert" | "operate";
  baselineMetric: string;
  status: "planned" | "running" | "completed" | "archived";
  observedOutcome: string;
  createdAt: string;
  updatedAt: string;
}

export async function createGrowthExperiment(
  db: Firestore,
  userId: string,
  input: { title: string; hypothesis: string; firstSaleStage?: GrowthExperimentRecord["firstSaleStage"]; baselineMetric?: string }
): Promise<GrowthExperimentRecord> {
  const title = String(input.title || "").trim().slice(0, 140);
  const hypothesis = String(input.hypothesis || "").trim().slice(0, 400);
  if (!title || !hypothesis) {
    throw new AnalyticsGrowthError(400, "invalid_experiment", "Title and hypothesis are required.");
  }
  const ref = db.collection(GROWTH_EXPERIMENTS_COLLECTION).doc();
  const now = new Date().toISOString();
  const record: GrowthExperimentRecord = {
    id: ref.id,
    userId,
    title,
    hypothesis,
    firstSaleStage: input.firstSaleStage || "attract",
    baselineMetric: String(input.baselineMetric || "No baseline recorded yet").trim().slice(0, 160),
    status: "planned",
    observedOutcome: "",
    createdAt: now,
    updatedAt: now
  };
  await ref.set(record);
  await emitDomainEvent(
    {
      userId,
      sourceAppId: "growthworks",
      eventType: "milestone.completed",
      provenance: "user_provided_fact",
      entityType: "growth_experiment",
      entityId: record.id,
      summary: `Created GrowthWorks experiment: ${title}`,
      payload: { firstSaleStage: record.firstSaleStage },
      idempotencyKey: `growthworks:exp:${record.id}`
    },
    db
  ).catch(() => {});
  return record;
}
