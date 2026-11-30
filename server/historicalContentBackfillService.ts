import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";

type SourceKind = "posts" | "analytics_posts";

interface BackfillState {
  userId: string;
  businessId: string;
  status: "running" | "complete";
  nextSource: SourceKind;
  cursors: Record<SourceKind, string | null>;
  counts: { posts: number; analytics: number; matchedMetrics: number; unmatchedMetrics: number; skippedWrongBusiness: number };
  lastRunAt?: string;
}

const PAGE_SIZE_MAX = 100;

function stableId(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex");
}

function allowedBusiness(record: Record<string, any>, businessId: string): boolean {
  const sourceBusiness = record.businessId || record.businessProfileId;
  return sourceBusiness ? sourceBusiness === businessId : businessId === DEFAULT_BUSINESS_ID;
}

function publishedState(record: Record<string, any>): "published" | "draft" | "unknown" {
  const status = String(record.status || "").toLowerCase();
  if (record.isPublished === true || status === "published" || status === "posted") return "published";
  if (record.isPublished === false || status === "draft" || status === "idea") return "draft";
  return "unknown";
}

function platformIds(record: Record<string, any>, sourceId: string): string[] {
  const values = [record.publishedPostId, record.threadsPostId, record.threadsMediaId, record.postId,
    ...(Array.isArray(record.publishedIds) ? record.publishedIds : [])];
  return Array.from(new Set([sourceId, ...values].filter((value): value is string => typeof value === "string" && value.trim().length > 0)));
}

function makeInitialState(userId: string, businessId: string): BackfillState {
  return {
    userId,
    businessId,
    status: "running",
    nextSource: "posts",
    cursors: { posts: null, analytics_posts: null },
    counts: { posts: 0, analytics: 0, matchedMetrics: 0, unmatchedMetrics: 0, skippedWrongBusiness: 0 }
  };
}

function normalizeState(raw: any, userId: string, businessId: string): BackfillState {
  if (!raw || raw.userId !== userId || raw.businessId !== businessId) return makeInitialState(userId, businessId);
  return {
    ...makeInitialState(userId, businessId),
    ...raw,
    cursors: { posts: raw.cursors?.posts || null, analytics_posts: raw.cursors?.analytics_posts || null },
    counts: { ...makeInitialState(userId, businessId).counts, ...(raw.counts || {}) }
  };
}

/**
 * Copies one resumable page of canonical library and verified analytics records into
 * a bounded, owner/business-scoped intelligence index. Original records remain canonical.
 * Dry-run reads exactly the next page and does not write projections or advance cursors.
 */
export async function runHistoricalContentBackfill(
  db: Firestore,
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID,
  options: { pageSize?: number; dryRun?: boolean } = {}
): Promise<{ state: BackfillState; page: { source: SourceKind | null; scanned: number; indexed: number; matched: number; unmatched: number; skippedWrongBusiness: number }; dryRun: boolean }> {
  const pageSize = Math.max(1, Math.min(PAGE_SIZE_MAX, Math.floor(options.pageSize || 50)));
  const dryRun = options.dryRun === true;
  const stateRef = db.collection("shared_intelligence_backfill_runs").doc(stableId(userId, businessId));
  const stateSnap = await stateRef.get();
  const state = normalizeState(stateSnap.exists ? stateSnap.data() : null, userId, businessId);
  if (state.status === "complete") {
    return { state, page: { source: null, scanned: 0, indexed: 0, matched: 0, unmatched: 0, skippedWrongBusiness: 0 }, dryRun };
  }

  const source: SourceKind = state.nextSource;
  const sourceCollection = db.collection(source).where("userId", "==", userId).orderBy("__name__");
  const cursor = state.cursors[source];
  const query = (cursor ? sourceCollection.startAfter(cursor) : sourceCollection).limit(pageSize);
  const snapshot = await query.get();
  const page = { source, scanned: snapshot.size, indexed: 0, matched: 0, unmatched: 0, skippedWrongBusiness: 0 };

  if (snapshot.empty) {
    if (dryRun) return { state, page, dryRun };
    const nextSource: SourceKind = source === "posts" ? "analytics_posts" : "posts";
    const completed = source === "analytics_posts";
    const updated: BackfillState = {
      ...state,
      status: completed ? "complete" : "running",
      nextSource: nextSource,
      cursors: { ...state.cursors, [source]: null },
      lastRunAt: new Date().toISOString()
    };
    await stateRef.set(updated);
    return { state: updated, page, dryRun };
  }

  const now = new Date().toISOString();
  const projectionWrites: Array<Promise<unknown>> = [];
  const aliasWrites: Array<Promise<unknown>> = [];
  let lastDocId = cursor;

  for (const doc of snapshot.docs) {
    const raw = (doc.data() || {}) as Record<string, any>;
    lastDocId = doc.id;
    if (raw.userId !== userId || !allowedBusiness(raw, businessId)) {
      if (raw.userId === userId) page.skippedWrongBusiness++;
      continue;
    }

    if (source === "posts") {
      const status = publishedState(raw);
      const ids = platformIds(raw, doc.id);
      const projectionId = stableId(userId, businessId, "post", doc.id);
      const projection = {
        id: projectionId,
        ownerId: userId,
        businessId,
        sourceCollection: "posts",
        sourceId: doc.id,
        title: typeof raw.title === "string" ? raw.title.slice(0, 300) : null,
        textSummary: String(raw.singlePost || raw.hook || raw.title || "").slice(0, 1200),
        topic: typeof raw.topic === "string" ? raw.topic.slice(0, 200) : null,
        status,
        publishedAt: raw.publishedAt || raw.published_at || null,
        createdAt: raw.createdAt || raw.created_at || null,
        threadPartCount: Array.isArray(raw.threadParts) ? raw.threadParts.length : 1,
        isFavorite: raw.isFavorite === true,
        platformIds: ids,
        indexedAt: now
      };
      if (!dryRun) {
        projectionWrites.push(db.collection("shared_intelligence_historical_content").doc(projectionId).set(projection, { merge: true }));
        for (const platformId of ids) {
          const aliasId = stableId(userId, businessId, platformId);
          aliasWrites.push(db.collection("shared_intelligence_content_aliases").doc(aliasId).set({ ownerId: userId, businessId, platformId, postSourceId: doc.id, updatedAt: now }, { merge: true }));
        }
      }
      page.indexed++;
    } else {
      // Analytics with unavailable insights remain explicitly unavailable, not fabricated zeros.
      const metricsAvailable = raw.metricsAvailable === true;
      const rawMetrics = metricsAvailable && raw.metrics && typeof raw.metrics === "object" ? raw.metrics : {};
      const metrics: Record<string, number> = {};
      for (const key of ["views", "likes", "replies", "reposts", "quotes"]) {
        if (typeof rawMetrics[key] === "number" && Number.isFinite(rawMetrics[key]) && rawMetrics[key] >= 0) metrics[key] = rawMetrics[key];
      }
      const matchedSourceId = typeof raw.matchedContentPostId === "string" && raw.matchedContentPostId ? raw.matchedContentPostId : null;
      const explicitMatch = matchedSourceId
        ? await db.collection("shared_intelligence_content_aliases").doc(stableId(userId, businessId, matchedSourceId)).get()
        : null;
      const mediaMatch = !explicitMatch?.exists && typeof raw.mediaId === "string"
        ? await db.collection("shared_intelligence_content_aliases").doc(stableId(userId, businessId, raw.mediaId)).get()
        : null;
      const matchedAlias = explicitMatch?.exists ? explicitMatch : mediaMatch;
      const aliasData = matchedAlias?.exists ? matchedAlias.data() : null;
      const linkedPostId = aliasData?.ownerId === userId && aliasData?.businessId === businessId ? aliasData.postSourceId : null;
      const postState = linkedPostId ? await db.collection("shared_intelligence_historical_content").doc(stableId(userId, businessId, "post", linkedPostId)).get() : null;
      const linkedStatus = postState?.exists ? postState.data()?.status : null;
      const projectionId = stableId(userId, businessId, "analytics", doc.id);
      const observedAt = raw.lastSyncedAt || raw.syncedAt || null;
      const observedTime = typeof observedAt === "string" ? Date.parse(observedAt) : NaN;
      const projection = {
        id: projectionId,
        ownerId: userId,
        businessId,
        sourceCollection: "analytics_posts",
        sourceId: doc.id,
        platformPostId: typeof raw.mediaId === "string" ? raw.mediaId : null,
        linkedPostId,
        status: linkedStatus || "unknown",
        metricsAvailable: metricsAvailable && linkedStatus === "published" && Object.keys(metrics).length > 0,
        ...(metricsAvailable && linkedStatus === "published" && Object.keys(metrics).length > 0 ? { metrics } : {}),
        metricsSource: metricsAvailable ? "meta_threads_api" : "unavailable",
        metricFreshness: Number.isFinite(observedTime) && Date.now() - observedTime > 7 * 24 * 60 * 60 * 1000 ? "stale" : Number.isFinite(observedTime) ? "current" : "unknown",
        observedAt,
        publishedAt: raw.publishedAt || null,
        indexedAt: now
      };
      if (!dryRun) projectionWrites.push(db.collection("shared_intelligence_historical_content").doc(projectionId).set(projection, { merge: true }));
      if (linkedPostId) page.matched++;
      else page.unmatched++;
      page.indexed++;
    }
  }

  if (dryRun) return { state, page, dryRun };
  await Promise.all([...projectionWrites, ...aliasWrites]);
  const nextSource: SourceKind = source === "posts" ? "analytics_posts" : "posts";
  const counts = {
    ...state.counts,
    [source === "posts" ? "posts" : "analytics"]: state.counts[source === "posts" ? "posts" : "analytics"] + page.indexed,
    matchedMetrics: state.counts.matchedMetrics + page.matched,
    unmatchedMetrics: state.counts.unmatchedMetrics + page.unmatched,
    skippedWrongBusiness: state.counts.skippedWrongBusiness + page.skippedWrongBusiness
  };
  const updated: BackfillState = {
    ...state,
    nextSource: source,
    cursors: { ...state.cursors, [source]: lastDocId || null },
    counts,
    lastRunAt: now
  };
  await stateRef.set(updated);
  return { state: updated, page, dryRun };
}

export async function getHistoricalContentBackfillStatus(db: Firestore, userId: string, businessId: string = DEFAULT_BUSINESS_ID): Promise<BackfillState> {
  const snap = await db.collection("shared_intelligence_backfill_runs").doc(stableId(userId, businessId)).get();
  return normalizeState(snap.exists ? snap.data() : null, userId, businessId);
}
