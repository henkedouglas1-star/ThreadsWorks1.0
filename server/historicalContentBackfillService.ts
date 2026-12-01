import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";

type SourceKind = "posts" | "analytics_posts";

interface BackfillState {
  schemaVersion: 2;
  userId: string;
  businessId: string;
  status: "running" | "complete";
  nextSource: SourceKind;
  cursors: Record<SourceKind, string | null>;
  counts: { posts: number; analytics: number; matchedMetrics: number; unmatchedMetrics: number; skippedWrongBusiness: number };
  lastRunAt?: string;
}

interface CoverageAuditState {
  schemaVersion: 1;
  userId: string;
  businessId: string;
  status: "running" | "complete";
  nextSource: SourceKind;
  cursors: Record<SourceKind, string | null>;
  counts: {
    postsScanned: number; postsEligible: number; postsIndexed: number; postsMissing: number; favorites: number;
    analyticsScanned: number; analyticsEligible: number; analyticsIndexed: number; analyticsMissing: number;
    metricsAvailable: number; metricsUnavailable: number; matchedMetrics: number; unmatchedMetrics: number; skippedWrongBusiness: number;
  };
  startedAt?: string;
  lastAuditedAt?: string;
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
    schemaVersion: 2,
    userId,
    businessId,
    status: "running",
    nextSource: "posts",
    cursors: { posts: null, analytics_posts: null },
    counts: { posts: 0, analytics: 0, matchedMetrics: 0, unmatchedMetrics: 0, skippedWrongBusiness: 0 }
  };
}

function normalizeState(raw: any, userId: string, businessId: string): BackfillState {
  if (!raw || raw.userId !== userId || raw.businessId !== businessId || raw.schemaVersion !== 2) return makeInitialState(userId, businessId);
  return {
    ...makeInitialState(userId, businessId),
    ...raw,
    cursors: { posts: raw.cursors?.posts || null, analytics_posts: raw.cursors?.analytics_posts || null },
    counts: { ...makeInitialState(userId, businessId).counts, ...(raw.counts || {}) }
  };
}

function initialCoverageAudit(userId: string, businessId: string): CoverageAuditState {
  return {
    schemaVersion: 1, userId, businessId, status: "running", nextSource: "posts",
    cursors: { posts: null, analytics_posts: null },
    counts: { postsScanned: 0, postsEligible: 0, postsIndexed: 0, postsMissing: 0, favorites: 0,
      analyticsScanned: 0, analyticsEligible: 0, analyticsIndexed: 0, analyticsMissing: 0,
      metricsAvailable: 0, metricsUnavailable: 0, matchedMetrics: 0, unmatchedMetrics: 0, skippedWrongBusiness: 0 }
  };
}

function normalizeCoverageAudit(raw: any, userId: string, businessId: string): CoverageAuditState {
  if (!raw || raw.userId !== userId || raw.businessId !== businessId || raw.schemaVersion !== 1) return initialCoverageAudit(userId, businessId);
  return { ...initialCoverageAudit(userId, businessId), ...raw, cursors: { posts: raw.cursors?.posts || null, analytics_posts: raw.cursors?.analytics_posts || null }, counts: { ...initialCoverageAudit(userId, businessId).counts, ...(raw.counts || {}) } };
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
        schemaVersion: 2,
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
          const aliasRef = db.collection("shared_intelligence_content_aliases").doc(aliasId);
          const prior = await aliasRef.get();
          const priorSources = Array.isArray(prior.data()?.postSourceIds)
            ? prior.data()!.postSourceIds.filter((id: unknown): id is string => typeof id === "string")
            : typeof prior.data()?.postSourceId === "string" ? [prior.data()!.postSourceId] : [];
          const postSourceIds = Array.from(new Set([...priorSources, doc.id])).sort();
          await aliasRef.set({ ownerId: userId, businessId, platformId, postSourceIds, postSourceId: postSourceIds[0], updatedAt: now }, { merge: true });
        }
      }
      page.indexed++;
    } else {
      // Analytics with unavailable insights remain explicitly unavailable, not fabricated zeros.
      const metricFieldAvailability = raw.metricFieldAvailability && typeof raw.metricFieldAvailability === "object"
        ? raw.metricFieldAvailability as Record<string, boolean>
        : {};
      const metricsAvailable = raw.metricsAvailable === true;
      const rawMetrics = metricsAvailable && raw.metrics && typeof raw.metrics === "object" ? raw.metrics : {};
      const metrics: Record<string, number> = {};
      for (const key of ["views", "likes", "replies", "reposts", "quotes"]) {
        if (metricFieldAvailability[key] === true && typeof rawMetrics[key] === "number" && Number.isFinite(rawMetrics[key]) && rawMetrics[key] >= 0) metrics[key] = rawMetrics[key];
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
        schemaVersion: 2,
        ownerId: userId,
        businessId,
        sourceCollection: "analytics_posts",
        sourceId: doc.id,
        platformPostId: typeof raw.mediaId === "string" ? raw.mediaId : null,
        linkedPostId,
        status: linkedStatus || "unknown",
        metricsAvailable: metricsAvailable && linkedStatus === "published" && Object.keys(metrics).length > 0,
        metrics: metricsAvailable && linkedStatus === "published" && Object.keys(metrics).length > 0 ? metrics : null,
        metricFieldAvailability: linkedStatus === "published" ? Object.fromEntries(Object.keys(metrics).map((key) => [key, true])) : {},
        metricsSource: Object.keys(metrics).length ? "meta_threads_api" : metricsAvailable ? "legacy_field_availability_unknown" : "unavailable",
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
  await Promise.all(projectionWrites);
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

export async function getHistoricalContentCoverageAudit(db: Firestore, userId: string, businessId: string = DEFAULT_BUSINESS_ID): Promise<CoverageAuditState> {
  const snap = await db.collection("shared_intelligence_backfill_audits").doc(stableId(userId, businessId)).get();
  return normalizeCoverageAudit(snap.exists ? snap.data() : null, userId, businessId);
}

/** Read-only, resumable coverage scan. It writes only its private audit checkpoint, never source or projection records. */
export async function runHistoricalContentCoverageAudit(
  db: Firestore,
  userId: string,
  businessId: string = DEFAULT_BUSINESS_ID,
  options: { pageSize?: number; restart?: boolean } = {}
): Promise<{ state: CoverageAuditState; page: { source: SourceKind | null; scanned: number; eligible: number; indexed: number; missing: number; skippedWrongBusiness: number }; coveragePercent: number }> {
  const pageSize = Math.max(1, Math.min(PAGE_SIZE_MAX, Math.floor(options.pageSize || 50)));
  const stateRef = db.collection("shared_intelligence_backfill_audits").doc(stableId(userId, businessId));
  const stateSnap = await stateRef.get();
  let state = normalizeCoverageAudit(stateSnap.exists ? stateSnap.data() : null, userId, businessId);
  if (options.restart === true) {
    state = { ...initialCoverageAudit(userId, businessId), startedAt: new Date().toISOString() };
    await db.runTransaction(async (tx: any) => { await tx.get(stateRef); tx.set(stateRef, state); });
  }
  const expectedCursor = state.cursors[state.nextSource];
  const persistCheckpoint = async (next: CoverageAuditState): Promise<CoverageAuditState> => {
    let committed = next;
    await db.runTransaction(async (tx: any) => {
      const latestSnap = await tx.get(stateRef);
      const latest = normalizeCoverageAudit(latestSnap.exists ? latestSnap.data() : null, userId, businessId);
      if (latest.status === "complete" || latest.nextSource !== state.nextSource || latest.cursors[state.nextSource] !== expectedCursor) {
        committed = latest;
        return;
      }
      tx.set(stateRef, next);
    });
    return committed;
  };
  if (!stateSnap.exists && options.restart !== true) {
    state = { ...initialCoverageAudit(userId, businessId), startedAt: new Date().toISOString() };
  }
  if (state.status === "complete") {
    const eligible = state.counts.postsEligible + state.counts.analyticsEligible;
    const indexed = state.counts.postsIndexed + state.counts.analyticsIndexed;
    return { state, page: { source: null, scanned: 0, eligible: 0, indexed: 0, missing: 0, skippedWrongBusiness: 0 }, coveragePercent: eligible ? Math.round(indexed * 100 / eligible) : 100 };
  }

  const source = state.nextSource;
  const sourceCollection = db.collection(source).where("userId", "==", userId).orderBy("__name__");
  const cursor = state.cursors[source];
  const query = (cursor ? sourceCollection.startAfter(cursor) : sourceCollection).limit(pageSize);
  const snapshot = await query.get();
  const page = { source, scanned: snapshot.size, eligible: 0, indexed: 0, missing: 0, skippedWrongBusiness: 0 };
  const nextCounts = { ...state.counts };
  let lastDocId = cursor;
  if (snapshot.empty) {
    const complete = source === "analytics_posts";
    const updated: CoverageAuditState = {
      ...state,
      status: complete ? "complete" : "running",
      nextSource: source === "posts" ? "analytics_posts" : "posts",
      cursors: { ...state.cursors, [source]: null },
      lastAuditedAt: new Date().toISOString()
    };
    const committed = await persistCheckpoint(updated);
    const eligible = committed.counts.postsEligible + committed.counts.analyticsEligible;
    const indexed = committed.counts.postsIndexed + committed.counts.analyticsIndexed;
    return { state: committed, page: { ...page, source: null }, coveragePercent: eligible ? Math.round(indexed * 100 / eligible) : committed.status === "complete" ? 100 : 0 };
  }

  for (const doc of snapshot.docs) {
    const raw = (doc.data() || {}) as Record<string, any>;
    lastDocId = doc.id;
    const scannedKey = source === "posts" ? "postsScanned" : "analyticsScanned";
    nextCounts[scannedKey]++;
    if (!allowedBusiness(raw, businessId)) {
      nextCounts.skippedWrongBusiness++;
      page.skippedWrongBusiness++;
      continue;
    }
    page.eligible++;
    const eligibleKey = source === "posts" ? "postsEligible" : "analyticsEligible";
    nextCounts[eligibleKey]++;
    const projectionId = stableId(userId, businessId, source === "posts" ? "post" : "analytics", doc.id);
    const projection = await db.collection("shared_intelligence_historical_content").doc(projectionId).get();
    const projectionData = projection.data() || {};
    const isIndexed = projection.exists && projectionData.ownerId === userId && projectionData.businessId === businessId && projectionData.sourceCollection === source && projectionData.sourceId === doc.id;
    if (isIndexed) {
      page.indexed++;
      nextCounts[source === "posts" ? "postsIndexed" : "analyticsIndexed"]++;
    } else {
      page.missing++;
      nextCounts[source === "posts" ? "postsMissing" : "analyticsMissing"]++;
    }
    if (source === "posts" && raw.isFavorite === true) nextCounts.favorites++;
    if (source === "analytics_posts") {
      const availability = raw.metricFieldAvailability && typeof raw.metricFieldAvailability === "object" ? raw.metricFieldAvailability : {};
      const metricKeys = ["views", "likes", "replies", "reposts", "quotes"];
      const hasVerifiedValue = raw.metricsAvailable === true && metricKeys.some((key) => availability[key] === true && typeof raw.metrics?.[key] === "number" && Number.isFinite(raw.metrics[key]) && raw.metrics[key] >= 0);
      if (hasVerifiedValue) nextCounts.metricsAvailable++;
      else nextCounts.metricsUnavailable++;
      let matched = false;
      const linkedPostId = isIndexed ? projectionData.linkedPostId : null;
      if (typeof linkedPostId === "string" && linkedPostId && projectionData.status === "published") {
        const linkedProjection = await db.collection("shared_intelligence_historical_content").doc(stableId(userId, businessId, "post", linkedPostId)).get();
        const linkedData = linkedProjection.data() || {};
        matched = linkedProjection.exists && linkedData.ownerId === userId && linkedData.businessId === businessId && linkedData.sourceCollection === "posts" && linkedData.sourceId === linkedPostId && linkedData.status === "published";
      }
      if (matched && hasVerifiedValue) nextCounts.matchedMetrics++;
      else if (hasVerifiedValue) nextCounts.unmatchedMetrics++;
    }
  }

  const updated: CoverageAuditState = {
    ...state,
    cursors: { ...state.cursors, [source]: lastDocId || null },
    counts: nextCounts,
    lastAuditedAt: new Date().toISOString()
  };
  const committed = await persistCheckpoint(updated);
  const eligible = committed.counts.postsEligible + committed.counts.analyticsEligible;
  const indexed = committed.counts.postsIndexed + committed.counts.analyticsIndexed;
  return { state: committed, page, coveragePercent: eligible ? Math.round(indexed * 100 / eligible) : 0 };
}

/**
 * Removes deleted canonical posts and their linked intelligence projections. Alias
 * records retain surviving duplicate source records, so deleting one imported copy
 * cannot break the surviving canonical post's metrics. Safe to retry after the source
 * document has already been removed.
 */
export async function reconcileDeletedHistoricalPosts(db: Firestore, userId: string, postIds: string[]): Promise<{ posts: number; analytics: number; aliases: number }> {
  const sourceIds = Array.from(new Set(postIds.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim())));
  if (!userId || sourceIds.length === 0) return { posts: 0, analytics: 0, aliases: 0 };
  const historical = db.collection("shared_intelligence_historical_content");
  const aliases = db.collection("shared_intelligence_content_aliases");
  const sourceSet = new Set(sourceIds);
  const queryByChunks = async (collection: any, field: string, operator: "in" | "array-contains-any", values: string[]) => {
    const found = new Map<string, any>();
    for (let i = 0; i < values.length; i += 30) {
      const snapshot = await collection.where(field, operator, values.slice(i, i + 30)).get();
      for (const doc of snapshot.docs) found.set(doc.id, doc);
    }
    return Array.from(found.values());
  };
  const [aliasArrayDocs, aliasLegacyDocs] = await Promise.all([
    queryByChunks(aliases, "postSourceIds", "array-contains-any", sourceIds),
    queryByChunks(aliases, "postSourceId", "in", sourceIds)
  ]);
  const affectedAliasMap = new Map<string, any>();
  for (const doc of [...aliasArrayDocs, ...aliasLegacyDocs]) {
    if (doc.data()?.ownerId === userId) affectedAliasMap.set(doc.id, doc);
  }
  const affectedAliases = Array.from(affectedAliasMap.values());
  const aliasRecords = affectedAliases.map((doc) => ({ doc, record: doc.data() || {} }));
  const candidateIds = Array.from(new Set([...sourceIds, ...aliasRecords.flatMap(({ record }) => Array.isArray(record.postSourceIds) ? record.postSourceIds.filter((id: unknown): id is string => typeof id === "string") : typeof record.postSourceId === "string" ? [record.postSourceId] : [])]));
  const [postCandidateDocs, analyticsCandidateDocs] = await Promise.all([
    queryByChunks(historical, "sourceId", "in", candidateIds),
    queryByChunks(historical, "linkedPostId", "in", sourceIds)
  ]);
  const postCandidateMap = new Map<string, any>();
  for (const doc of postCandidateDocs) {
    const record = doc.data() || {};
    if (record.ownerId === userId && record.sourceCollection === "posts") postCandidateMap.set(`${record.businessId || DEFAULT_BUSINESS_ID}\u0000${record.sourceId}`, doc);
  }
  const postProjections = Array.from(postCandidateMap.values()).filter((doc) => sourceSet.has(doc.data()?.sourceId));
  const analyticsProjections = analyticsCandidateDocs.filter((doc) => {
    const record = doc.data() || {};
    return record.ownerId === userId && record.sourceCollection === "analytics_posts" && sourceSet.has(record.linkedPostId);
  });

  const writes: Array<{ kind: "set" | "delete"; ref: any; value?: Record<string, unknown> }> = [];
  let aliasCount = 0;
  const aliasByPlatformId = new Map<string, { survivors: string[]; businessId: string }>();
  for (const aliasDoc of affectedAliases) {
    const record = aliasDoc.data() || {};
    const oldIds: string[] = Array.isArray(record.postSourceIds) ? record.postSourceIds : typeof record.postSourceId === "string" ? [record.postSourceId] : [];
    const survivors = Array.from(new Set(oldIds.filter((id) => !sourceSet.has(id)))).sort();
    if (typeof record.platformId === "string") aliasByPlatformId.set(record.platformId, { survivors, businessId: String(record.businessId || DEFAULT_BUSINESS_ID) });
    if (survivors.length) {
      writes.push({ kind: "set", ref: aliasDoc.ref, value: { postSourceIds: survivors, postSourceId: survivors[0], updatedAt: new Date().toISOString() } });
    } else {
      writes.push({ kind: "delete", ref: aliasDoc.ref });
    }
    aliasCount++;
  }
  for (const doc of postProjections) writes.push({ kind: "delete", ref: doc.ref });
  let deletedAnalytics = 0;
  const analyticsRepointed: any[] = [];
  for (const doc of analyticsProjections) {
    const record = doc.data() || {};
    const alias = typeof record.platformPostId === "string" ? aliasByPlatformId.get(record.platformPostId) : null;
    const replacementId = alias?.survivors.find((id) => {
      const replacement = postCandidateMap.get(`${alias.businessId}\u0000${id}`)?.data() || {};
      return replacement.ownerId === userId && replacement.businessId === alias.businessId && replacement.status === "published";
    });
    if (replacementId) {
      const replacement = postCandidateMap.get(`${alias!.businessId}\u0000${replacementId}`)?.data() || {};
      writes.push({ kind: "set", ref: doc.ref, value: { linkedPostId: replacementId, status: replacement.status, indexedAt: new Date().toISOString() } });
      analyticsRepointed.push(doc);
    } else {
      writes.push({ kind: "delete", ref: doc.ref });
      deletedAnalytics++;
    }
  }
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + 400)) {
      if (write.kind === "set") batch.set(write.ref, write.value, { merge: true });
      else batch.delete(write.ref);
    }
    await batch.commit();
  }

  // Keep resumable-run reporting aligned with the index after deletions. The operation
  // is idempotent because only extant projections are counted and removed.
  const runsSnapshot = await db.collection("shared_intelligence_backfill_runs").where("userId", "==", userId).get();
  const analyticsByBusiness = new Map<string, number>();
  for (const doc of analyticsProjections.filter((candidate) => !analyticsRepointed.includes(candidate))) {
    const businessId = String(doc.data()?.businessId || DEFAULT_BUSINESS_ID);
    analyticsByBusiness.set(businessId, (analyticsByBusiness.get(businessId) || 0) + 1);
  }
  for (const runDoc of runsSnapshot.docs) {
    const state = runDoc.data() || {};
    const businessId = String(state.businessId || DEFAULT_BUSINESS_ID);
    const deletedPosts = postProjections.filter((doc) => String(doc.data()?.businessId || DEFAULT_BUSINESS_ID) === businessId).length;
    const removedAnalytics = analyticsByBusiness.get(businessId) || 0;
    if (!deletedPosts && !removedAnalytics) continue;
    const updatedCounts = { ...(state.counts || {}) };
    updatedCounts.posts = Math.max(0, Number(updatedCounts.posts || 0) - deletedPosts);
    updatedCounts.analytics = Math.max(0, Number(updatedCounts.analytics || 0) - removedAnalytics);
    const deletedMatched = analyticsProjections.filter((doc) => !analyticsRepointed.includes(doc)).filter((doc) => {
      const record = doc.data() || {};
      return String(record.businessId || DEFAULT_BUSINESS_ID) === businessId && sourceSet.has(record.linkedPostId);
    }).length;
    updatedCounts.matchedMetrics = Math.max(0, Number(updatedCounts.matchedMetrics || 0) - deletedMatched);
    await runDoc.ref.set({ counts: updatedCounts, lastRunAt: new Date().toISOString() }, { merge: true });
  }
  return { posts: postProjections.length, analytics: deletedAnalytics, aliases: aliasCount };
}

/** Refresh one canonical post projection after an authenticated native-record save. */
export async function syncHistoricalPostFromCanonicalStore(db: Firestore, userId: string, postId: string): Promise<{ indexed: boolean; businessId: string }> {
  const snap = await db.collection("posts").doc(postId).get();
  if (!snap.exists) {
    await reconcileDeletedHistoricalPosts(db, userId, [postId]);
    return { indexed: false, businessId: DEFAULT_BUSINESS_ID };
  }
  const raw = (snap.data() || {}) as Record<string, any>;
  if (raw.userId !== userId) throw new Error("CONTENT_OWNER_MISMATCH");
  const businessId = String(raw.businessId || raw.businessProfileId || DEFAULT_BUSINESS_ID);
  if (!allowedBusiness(raw, businessId)) return { indexed: false, businessId };
  const now = new Date().toISOString();
  const projectionId = stableId(userId, businessId, "post", postId);
  const projection = {
    id: projectionId,
    schemaVersion: 2,
    ownerId: userId,
    businessId,
    sourceCollection: "posts",
    sourceId: postId,
    title: typeof raw.title === "string" ? raw.title.slice(0, 300) : null,
    textSummary: String(raw.singlePost || raw.hook || raw.title || "").slice(0, 1200),
    topic: typeof raw.topic === "string" ? raw.topic.slice(0, 200) : null,
    status: publishedState(raw),
    publishedAt: raw.publishedAt || raw.published_at || null,
    createdAt: raw.createdAt || raw.created_at || null,
    threadPartCount: Array.isArray(raw.threadParts) ? raw.threadParts.length : 1,
    isFavorite: raw.isFavorite === true,
    sourceAppId: raw.sourceAppId || (raw.sourceProductId ? "productworks" : null),
    sourceProductId: typeof raw.sourceProductId === "string" ? raw.sourceProductId : null,
    sourceVersionId: typeof raw.sourceVersionId === "string" ? raw.sourceVersionId : null,
    sourceCampaignId: typeof raw.sourceCampaignId === "string" ? raw.sourceCampaignId : null,
    platformIds: platformIds(raw, postId),
    indexedAt: now
  };
  await db.collection("shared_intelligence_historical_content").doc(projectionId).set(projection, { merge: true });
  for (const platformId of projection.platformIds) {
    const aliasRef = db.collection("shared_intelligence_content_aliases").doc(stableId(userId, businessId, platformId));
    const alias = await aliasRef.get();
    if (alias.exists && (alias.data()?.ownerId !== userId || alias.data()?.businessId !== businessId)) throw new Error("CONTENT_ALIAS_SCOPE_MISMATCH");
    const priorIds = Array.isArray(alias.data()?.postSourceIds)
      ? alias.data()!.postSourceIds.filter((id: unknown): id is string => typeof id === "string")
      : typeof alias.data()?.postSourceId === "string" ? [alias.data()!.postSourceId] : [];
    const postSourceIds = Array.from(new Set([...priorIds, postId])).sort();
    await aliasRef.set({ ownerId: userId, businessId, platformId, postSourceIds, postSourceId: postSourceIds[0], updatedAt: now }, { merge: true });
  }
  return { indexed: true, businessId };
}

/** Refresh one verified Meta analytics record after a successful Threads analytics sync. */
export async function syncHistoricalAnalyticsRecord(db: Firestore, userId: string, raw: Record<string, any>, businessId: string = DEFAULT_BUSINESS_ID): Promise<boolean> {
  if (!userId || raw.userId !== userId || typeof raw.id !== "string" || !raw.id) return false;
  const candidateIds = Array.from(new Set([raw.matchedContentPostId, raw.mediaId].filter((id): id is string => typeof id === "string" && id.length > 0)));
  let linkedPostId: string | null = null;
  let linkedStatus: string | null = null;
  for (const candidateId of candidateIds) {
    const alias = await db.collection("shared_intelligence_content_aliases").doc(stableId(userId, businessId, candidateId)).get();
    const aliasData = alias.data();
    if (!alias.exists || aliasData?.ownerId !== userId || aliasData?.businessId !== businessId || typeof aliasData?.postSourceId !== "string") continue;
    const postProjection = await db.collection("shared_intelligence_historical_content").doc(stableId(userId, businessId, "post", aliasData.postSourceId)).get();
    const postData = postProjection.data();
    if (postProjection.exists && postData?.ownerId === userId && postData?.businessId === businessId && postData?.sourceCollection === "posts") {
      linkedPostId = aliasData.postSourceId;
      linkedStatus = String(postData.status || "unknown");
      break;
    }
  }
  const metricFieldAvailability = raw.metricFieldAvailability && typeof raw.metricFieldAvailability === "object" ? raw.metricFieldAvailability : {};
  const sourceMetrics = raw.metrics && typeof raw.metrics === "object" ? raw.metrics : {};
  const metrics: Record<string, number> = {};
  for (const key of ["views", "likes", "replies", "reposts", "quotes"]) {
    if (metricFieldAvailability[key] === true && typeof sourceMetrics[key] === "number" && Number.isFinite(sourceMetrics[key]) && sourceMetrics[key] >= 0) metrics[key] = sourceMetrics[key];
  }
  const metricsAvailable = raw.metricsAvailable === true && linkedStatus === "published" && Object.keys(metrics).length > 0;
  const observedAt = raw.lastSyncedAt || raw.syncedAt || null;
  const observedTime = typeof observedAt === "string" ? Date.parse(observedAt) : NaN;
  const projectionId = stableId(userId, businessId, "analytics", raw.id);
  await db.collection("shared_intelligence_historical_content").doc(projectionId).set({
    id: projectionId,
    schemaVersion: 2,
    ownerId: userId,
    businessId,
    sourceCollection: "analytics_posts",
    sourceId: raw.id,
    platformPostId: typeof raw.mediaId === "string" ? raw.mediaId : null,
    linkedPostId,
    status: linkedStatus || "unknown",
    metricsAvailable,
    metrics: metricsAvailable ? metrics : null,
    metricFieldAvailability: metricsAvailable ? Object.fromEntries(Object.keys(metrics).map((key) => [key, true])) : {},
    metricsSource: Object.keys(metrics).length ? "meta_threads_api" : raw.metricsAvailable ? "legacy_field_availability_unknown" : "unavailable",
    metricFreshness: Number.isFinite(observedTime) && Date.now() - observedTime > 7 * 24 * 60 * 60 * 1000 ? "stale" : Number.isFinite(observedTime) ? "current" : "unknown",
    observedAt,
    publishedAt: raw.publishedAt || null,
    indexedAt: new Date().toISOString()
  }, { merge: true });
  return true;
}
