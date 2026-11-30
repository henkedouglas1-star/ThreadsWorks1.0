import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { getHistoricalContentBackfillStatus, getHistoricalContentCoverageAudit, reconcileDeletedHistoricalPosts, runHistoricalContentBackfill, runHistoricalContentCoverageAudit, syncHistoricalAnalyticsRecord, syncHistoricalPostFromCanonicalStore } from "../server/historicalContentBackfillService";
import { normalizePostInsights } from "../server/analyticsService";

function memoryFirestore(seed: Record<string, Record<string, any>>) {
  const data = new Map<string, Map<string, any>>();
  for (const [collection, docs] of Object.entries(seed)) data.set(collection, new Map(Object.entries(docs)));
  const collectionMap = (name: string) => {
    if (!data.has(name)) data.set(name, new Map());
    return data.get(name)!;
  };
  const db: any = {
    async runTransaction(callback: (tx: any) => Promise<any>) {
      const writes: Array<() => void> = [];
      const tx = {
        async get(ref: any) { return ref.get(); },
        set(ref: any, value: any) { writes.push(() => { const prior = collectionMap(ref.collection).get(ref.id); collectionMap(ref.collection).set(ref.id, { ...(prior || {}), ...value }); }); }
      };
      const result = await callback(tx);
      writes.forEach((write) => write());
      return result;
    },
    batch() {
      const operations: Array<() => void> = [];
      return {
        delete(ref: any) { operations.push(() => collectionMap(ref.collection).delete(ref.id)); },
        set(ref: any, value: any, options?: { merge?: boolean }) {
          operations.push(() => {
            const prior = collectionMap(ref.collection).get(ref.id);
            collectionMap(ref.collection).set(ref.id, options?.merge && prior ? { ...prior, ...value } : { ...value });
          });
        },
        async commit() { operations.forEach((operation) => operation()); }
      };
    },
    collection(name: string) {
      return {
        doc(id: string) {
          return {
            collection: name,
            id,
            async get() {
              const value = collectionMap(name).get(id);
              return { id, exists: value !== undefined, data: () => value ? { ...value } : undefined };
            },
            async set(value: any, options?: { merge?: boolean }) {
              const prior = collectionMap(name).get(id);
              collectionMap(name).set(id, options?.merge && prior ? { ...prior, ...value } : { ...value });
            },
            async delete() { collectionMap(name).delete(id); }
          };
        },
        where(field: string, operator: string, value: unknown) {
          let size = 50;
          let cursor: string | null = null;
          const query: any = {
            orderBy() { return query; },
            startAfter(id: string) { cursor = id; return query; },
            limit(n: number) { size = n; return query; },
            async get() {
              const entries = Array.from(collectionMap(name).entries())
                .filter(([, item]) => operator === "in" && Array.isArray(value)
                  ? value.includes(item[field])
                  : operator === "array-contains-any" && Array.isArray(value) && Array.isArray(item[field])
                    ? item[field].some((entry: unknown) => value.includes(entry))
                    : item[field] === value)
                .sort(([a], [b]) => a.localeCompare(b))
                .filter(([id]) => !cursor || id > cursor)
                .slice(0, size);
              const docs = entries.map(([id, item]) => ({
                id,
                ref: {
                  collection: name,
                  id,
                  async set(value: any, options?: { merge?: boolean }) {
                    const prior = collectionMap(name).get(id);
                    collectionMap(name).set(id, options?.merge && prior ? { ...prior, ...value } : { ...value });
                  },
                  async delete() { collectionMap(name).delete(id); }
                },
                data: () => ({ ...item })
              }));
              return { docs, size: docs.length, empty: docs.length === 0 };
            }
          };
          return query;
        }
      };
    }
  };
  return { db, data };
}

test("historical Content Library backfill dry-runs, paginates, resumes, and is idempotent", async () => {
  const posts: Record<string, any> = {};
  for (let i = 1; i <= 5; i++) posts[`post-${i}`] = {
    userId: "owner-a", isPublished: true, publishedPostId: `threads-${i}`,
    singlePost: `A useful historical post ${i}`, threadParts: [`part ${i}`, "next part"], isFavorite: i === 3
  };
  const { db, data } = memoryFirestore({ posts });
  const dry = await runHistoricalContentBackfill(db, "owner-a", undefined, { pageSize: 2, dryRun: true });
  assert.equal(dry.page.scanned, 2);
  assert.equal(data.get("shared_intelligence_historical_content")?.size || 0, 0);
  assert.equal((await getHistoricalContentBackfillStatus(db, "owner-a")).counts.posts, 0);

  for (let i = 0; i < 4; i++) await runHistoricalContentBackfill(db, "owner-a", undefined, { pageSize: 2 });
  const projectionMap = data.get("shared_intelligence_historical_content")!;
  assert.equal(Array.from(projectionMap.values()).filter((item) => item.sourceCollection === "posts").length, 5);
  const starred = Array.from(projectionMap.values()).find((item) => item.sourceId === "post-3");
  assert.equal(starred?.isFavorite, true);
  assert.equal(starred?.threadPartCount, 2);
  assert.equal((await getHistoricalContentBackfillStatus(db, "owner-a")).nextSource, "analytics_posts");

  await runHistoricalContentBackfill(db, "owner-a", undefined, { pageSize: 2 });
  await runHistoricalContentBackfill(db, "owner-a", undefined, { pageSize: 2 });
  assert.equal(Array.from(projectionMap.values()).filter((item) => item.sourceCollection === "posts").length, 5);
  assert.equal((await getHistoricalContentBackfillStatus(db, "owner-a")).status, "complete");
});

test("deleting an owner post reconciles duplicate aliases, linked metrics, and backfill coverage idempotently", async () => {
  const { db, data } = memoryFirestore({
    shared_intelligence_historical_content: {
      post_a: { ownerId: "owner-a", businessId: "default", sourceCollection: "posts", sourceId: "post-a", status: "published" },
      post_b: { ownerId: "owner-a", businessId: "default", sourceCollection: "posts", sourceId: "post-b", status: "published" },
      metric: { ownerId: "owner-a", businessId: "default", sourceCollection: "analytics_posts", sourceId: "metric-a", platformPostId: "platform-a", linkedPostId: "post-a" },
      other_owner: { ownerId: "owner-b", businessId: "default", sourceCollection: "posts", sourceId: "post-a" }
    },
    shared_intelligence_content_aliases: {
      alias: { ownerId: "owner-a", businessId: "default", platformId: "platform-a", postSourceIds: ["post-a", "post-b"], postSourceId: "post-a" },
      other_alias: { ownerId: "owner-b", businessId: "default", platformId: "platform-a", postSourceIds: ["post-a"], postSourceId: "post-a" }
    },
    shared_intelligence_backfill_runs: {
      run: { userId: "owner-a", businessId: "default", schemaVersion: 2, status: "complete", counts: { posts: 2, analytics: 1, matchedMetrics: 1, unmatchedMetrics: 0, skippedWrongBusiness: 0 } }
    }
  });

  assert.deepEqual(await reconcileDeletedHistoricalPosts(db, "owner-a", ["post-a"]), { posts: 1, analytics: 0, aliases: 1 });
  assert.equal(data.get("shared_intelligence_historical_content")?.has("post_a"), false);
  assert.equal(data.get("shared_intelligence_historical_content")?.get("metric")?.linkedPostId, "post-b");
  assert.equal(data.get("shared_intelligence_historical_content")?.has("other_owner"), true);
  assert.deepEqual(data.get("shared_intelligence_content_aliases")?.get("alias")?.postSourceIds, ["post-b"]);
  assert.equal(data.get("shared_intelligence_content_aliases")?.has("other_alias"), true);
  assert.deepEqual(data.get("shared_intelligence_backfill_runs")?.get("run")?.counts, { posts: 1, analytics: 1, matchedMetrics: 1, unmatchedMetrics: 0, skippedWrongBusiness: 0 });
  assert.deepEqual(await reconcileDeletedHistoricalPosts(db, "owner-a", ["post-a"]), { posts: 0, analytics: 0, aliases: 0 });
});

test("ongoing canonical saves refresh historical content and analytics projections with verified linkage", async () => {
  const { db, data } = memoryFirestore({ posts: {
    "post-live": { userId: "owner-a", businessId: "default", status: "Published", isPublished: true, publishedPostId: "threads-live", singlePost: "Original copy", threadParts: ["one", "two"], isFavorite: true }
  } });
  const synced = await syncHistoricalPostFromCanonicalStore(db, "owner-a", "post-live");
  assert.deepEqual(synced, { indexed: true, businessId: "default" });
  let projections = data.get("shared_intelligence_historical_content")!;
  const postProjection = Array.from(projections.values()).find((record) => record.sourceCollection === "posts");
  assert.equal(postProjection?.textSummary, "Original copy");
  assert.equal(postProjection?.isFavorite, true);
  assert.equal(postProjection?.threadPartCount, 2);

  data.get("posts")!.set("post-live", { ...data.get("posts")!.get("post-live"), singlePost: "Edited copy", isFavorite: false });
  await syncHistoricalPostFromCanonicalStore(db, "owner-a", "post-live");
  projections = data.get("shared_intelligence_historical_content")!;
  const updatedPost = Array.from(projections.values()).find((record) => record.sourceCollection === "posts");
  assert.equal(updatedPost?.textSummary, "Edited copy");
  assert.equal(updatedPost?.isFavorite, false);

  const analyticsSynced = await syncHistoricalAnalyticsRecord(db, "owner-a", {
    id: "owner-a_threads-live", userId: "owner-a", mediaId: "threads-live", matchedContentPostId: "post-live",
    metricsAvailable: true, metricFieldAvailability: { views: true, replies: true }, metrics: { views: 81, replies: 4 }, lastSyncedAt: "2026-11-30T00:00:00.000Z"
  }, "default");
  assert.equal(analyticsSynced, true);
  const metricProjection = Array.from(projections.values()).find((record) => record.sourceCollection === "analytics_posts");
  assert.equal(metricProjection?.linkedPostId, "post-live");
  assert.equal(metricProjection?.metricsAvailable, true);
  assert.deepEqual(metricProjection?.metrics, { views: 81, replies: 4 });
});

test("resumable coverage audit reports missing and verified indexes without writing projections", async () => {
  const stableId = (...parts: string[]) => createHash("sha256").update(parts.join("\u0000")).digest("hex");
  const { db, data } = memoryFirestore({
    posts: {
      "post-a": { userId: "owner-a", businessId: "default", isPublished: true },
      "post-b": { userId: "owner-a", businessId: "default", isPublished: false },
      "post-c": { userId: "owner-a", businessId: "other", isPublished: true },
      "post-d": { userId: "owner-a", businessId: "default", isPublished: true }
    },
    analytics_posts: {
      "metric-a": { userId: "owner-a", businessId: "default", mediaId: "threads-a", metricsAvailable: true, metricFieldAvailability: { views: true }, metrics: { views: 0 } },
      "metric-b": { userId: "owner-a", businessId: "default", mediaId: "threads-b", metricsAvailable: false }
    },
    shared_intelligence_historical_content: {
      [stableId("owner-a", "default", "post", "post-a")]: { ownerId: "owner-a", businessId: "default", sourceCollection: "posts", sourceId: "post-a", status: "published" },
      [stableId("owner-a", "default", "analytics", "metric-a")]: { ownerId: "owner-a", businessId: "default", sourceCollection: "analytics_posts", sourceId: "metric-a", linkedPostId: "post-a", status: "published", metricsAvailable: true }
    }
  });
  const initialProjectionCount = data.get("shared_intelligence_historical_content")!.size;
  let result = await runHistoricalContentCoverageAudit(db, "owner-a", "default", { pageSize: 2 });
  assert.equal(result.page.scanned, 2);
  assert.equal(result.page.indexed, 1);
  assert.equal(result.page.missing, 1);
  assert.equal(result.coveragePercent, 50);
  result = await runHistoricalContentCoverageAudit(db, "owner-a", "default", { pageSize: 2 });
  assert.equal(result.page.scanned, 2);
  assert.equal(result.page.skippedWrongBusiness, 1);
  await runHistoricalContentCoverageAudit(db, "owner-a", "default", { pageSize: 2 });
  result = await runHistoricalContentCoverageAudit(db, "owner-a", "default", { pageSize: 2 });
  assert.equal(result.page.indexed, 1);
  assert.equal(result.page.missing, 1);
  await runHistoricalContentCoverageAudit(db, "owner-a", "default", { pageSize: 2 });

  const audit = await getHistoricalContentCoverageAudit(db, "owner-a", "default");
  assert.equal(audit.status, "complete");
  assert.equal(audit.counts.postsScanned, 4);
  assert.equal(audit.counts.postsEligible, 3);
  assert.equal(audit.counts.postsIndexed, 1);
  assert.equal(audit.counts.postsMissing, 2);
  assert.equal(audit.counts.skippedWrongBusiness, 1);
  assert.equal(audit.counts.metricsAvailable, 1);
  assert.equal(audit.counts.metricsUnavailable, 1);
  assert.equal(audit.counts.matchedMetrics, 1);
  assert.equal(audit.counts.unmatchedMetrics, 0);
  assert.equal(data.get("shared_intelligence_historical_content")!.size, initialProjectionCount);
  assert.equal(data.get("shared_intelligence_backfill_runs")?.size || 0, 0);
});

test("analytics linkage is owner-scoped, published-only, and omits unavailable or draft metrics", async () => {
  const { db, data } = memoryFirestore({
    posts: {
      "published-a": { userId: "owner-a", isPublished: true, publishedPostId: "platform-a", singlePost: "Published" },
      "draft-a": { userId: "owner-a", isPublished: false, publishedPostId: "platform-draft", singlePost: "Draft" },
      "published-b": { userId: "owner-b", isPublished: true, publishedPostId: "platform-b" },
      "other-business": { userId: "owner-a", businessId: "other", isPublished: true, publishedPostId: "platform-other" }
    },
    analytics_posts: {
      "metric-a": { userId: "owner-a", matchedContentPostId: "published-a", mediaId: "platform-a", metricsAvailable: true, metricFieldAvailability: { views: true, likes: true }, metrics: { views: 42, likes: 3 }, lastSyncedAt: "2026-11-29T00:00:00Z" },
      "metric-draft": { userId: "owner-a", matchedContentPostId: "draft-a", mediaId: "platform-draft", metricsAvailable: true, metricFieldAvailability: { views: true }, metrics: { views: 200 }, lastSyncedAt: "2026-11-29T00:00:00Z" },
      "metric-unknown": { userId: "owner-a", matchedContentPostId: "published-a", mediaId: "platform-a", metricsAvailable: false, metrics: { views: 0 }, lastSyncedAt: "2026-11-29T00:00:00Z" },
      "metric-unmatched": { userId: "owner-a", mediaId: "unmatched", metricsAvailable: true, metrics: { views: 80 } },
      "metric-other-owner": { userId: "owner-b", matchedContentPostId: "published-b", mediaId: "platform-b", metricsAvailable: true, metrics: { views: 500 } }
    }
  });
  for (let i = 0; i < 7; i++) await runHistoricalContentBackfill(db, "owner-a", undefined, { pageSize: 2 });
  const indexed = Array.from(data.get("shared_intelligence_historical_content")!.values());
  const publishedMetric = indexed.find((item) => item.sourceId === "metric-a");
  const draftMetric = indexed.find((item) => item.sourceId === "metric-draft");
  const unavailableMetric = indexed.find((item) => item.sourceId === "metric-unknown");
  assert.deepEqual(publishedMetric?.metrics, { views: 42, likes: 3 });
  assert.equal(publishedMetric?.metricsAvailable, true);
  assert.equal(draftMetric?.metricsAvailable, false);
  assert.equal(draftMetric?.metrics, null);
  assert.equal(unavailableMetric?.metricsAvailable, false);
  assert.equal(unavailableMetric?.metrics, null);
  assert.equal(indexed.some((item) => item.sourceId === "metric-other-owner"), false);
  assert.equal(indexed.some((item) => item.sourceId === "other-business"), false);
  assert.equal((await getHistoricalContentBackfillStatus(db, "owner-a")).counts.unmatchedMetrics, 1);
});

test("analytics normalization records per-field availability without converting missing values to known zeroes", () => {
  const record = normalizePostInsights({ data: [
    { name: "views", values: [{ value: 0 }] },
    { name: "likes", values: [] },
    { name: "replies", total_value: { value: 4 } }
  ] }, { id: "platform-1", text: "A post", timestamp: "2026-11-29T00:00:00Z" }, "owner-a", "thread-user");
  assert.equal(record.metrics.views, 0);
  assert.deepEqual(record.metricFieldAvailability, { views: true, replies: true });
  assert.equal(record.metricsAvailable, true);
});
