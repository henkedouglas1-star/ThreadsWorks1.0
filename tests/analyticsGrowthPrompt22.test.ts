import test from "node:test";
import assert from "node:assert/strict";
import {
  AnalyticsGrowthError,
  buildHonestAnalyticsSummary,
  createGrowthExperiment,
  evaluateHighPerformerAlert,
  getAlertPreferences,
  normalizePostMetrics,
  recordIdempotent24hSnapshot,
  updateAlertPreferences
} from "../server/analyticsGrowthService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  return {
    store,
    collection(col: string) {
      return {
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 22: missing metrics stay null (never 0) and conversion attribution is never fabricated", () => {
  const missing = normalizePostMetrics({ mediaId: "m1" });
  assert.equal(missing.views, null);
  assert.equal(missing.likes, null);
  assert.equal(missing.engagementRate, null);
  assert.equal(missing.source, "unavailable");
  assert.equal(missing.missingFields.length, 5);

  const partial = normalizePostMetrics({ mediaId: "m2", views: 500, likes: 25, replies: 5, reposts: 2, quotes: 1, source: "threads_api" });
  assert.equal(partial.views, 500);
  assert.equal(partial.engagementRate, 6.6);

  const summary = buildHonestAnalyticsSummary({
    window: "30d",
    timezone: "America/Los_Angeles",
    posts: [missing, partial],
    verifiedSalesCount: 0,
    leadsCapturedCount: 3
  });
  assert.equal(summary.totalViews, 500);
  assert.equal(summary.postsWithVerifiedViews, 1);
  assert.equal(summary.conversionEvidence.attributedRevenuePerPost, null);
  assert.ok(summary.disclaimers.some((d) => /Small sample size/i.test(d)));
  assert.ok(summary.disclaimers.some((d) => /does not establish causation/i.test(d)));
});

test("Prompt 22: 24h snapshots are idempotent, handle revoked tokens & rate limits, and never call publish", async () => {
  const db = createMockDb();
  const revoked = await recordIdempotent24hSnapshot(db, "creator_1", {
    mediaId: "post_1",
    publishedAt: "2026-12-10T12:00:00Z",
    providerState: "token_revoked"
  });
  assert.equal(revoked.snapshot.status, "reauthorization_required");
  assert.equal(revoked.snapshot.metrics.views, null);
  assert.equal(revoked.publishCallsMade, 0);

  const rl = await recordIdempotent24hSnapshot(db, "creator_1", {
    mediaId: "post_1",
    publishedAt: "2026-12-10T12:00:00Z",
    providerState: "rate_limited",
    retryAfterSeconds: 600
  });
  assert.equal(rl.snapshot.status, "rate_limited");
  assert.equal(rl.snapshot.retryAfterSeconds, 600);

  const first = await recordIdempotent24hSnapshot(db, "creator_1", {
    mediaId: "post_1",
    publishedAt: "2026-12-10T12:00:00Z",
    timezone: "America/New_York",
    rawMetrics: { views: 2400, likes: 80, replies: 12, reposts: 5, quotes: 2 }
  });
  assert.equal(first.deduplicated, false);
  assert.equal(first.snapshot.status, "captured");
  assert.equal(first.snapshot.timezone, "America/New_York");
  assert.equal(first.publishCallsMade, 0);

  // Re-running for the same post is idempotent
  const second = await recordIdempotent24hSnapshot(db, "creator_1", {
    mediaId: "post_1",
    publishedAt: "2026-12-10T12:00:00Z",
    rawMetrics: { views: 9999 }
  });
  assert.equal(second.deduplicated, true);
  assert.equal(second.snapshot.metrics.views, 2400);
});

test("Prompt 22: high-performer alerts are opt-in and deduplicated, and growth experiments link to First Sale stages", async () => {
  const db = createMockDb();
  const { snapshot } = await recordIdempotent24hSnapshot(db, "creator_1", {
    mediaId: "post_viral",
    publishedAt: "2026-12-11T10:00:00Z",
    rawMetrics: { views: 2500, likes: 100, replies: 20, reposts: 10, quotes: 3 }
  });

  // Disabled by default (strictly opt-in)
  const defaultPrefs = await getAlertPreferences(db, "creator_1");
  assert.equal(defaultPrefs.alertsEnabled, false);
  const blocked = await evaluateHighPerformerAlert(db, "creator_1", snapshot);
  assert.equal(blocked.triggered, false);
  assert.equal(blocked.reason, "alerts_disabled_opt_in_required");

  // Enable opt-in alerts with threshold 2000 → triggers once, then deduplicates
  await updateAlertPreferences(db, "creator_1", { alertsEnabled: true, viewsThreshold: 2000 });
  const firstAlert = await evaluateHighPerformerAlert(db, "creator_1", snapshot);
  assert.equal(firstAlert.triggered, true);
  assert.equal(firstAlert.deduplicated, false);

  const dupAlert = await evaluateHighPerformerAlert(db, "creator_1", snapshot);
  assert.equal(dupAlert.triggered, false);
  assert.equal(dupAlert.deduplicated, true);

  // User-selected growth experiment
  const exp = await createGrowthExperiment(db, "creator_1", {
    title: "Test 3-step checklist hook",
    hypothesis: "Concrete checklists invite more qualified replies than abstract advice.",
    firstSaleStage: "attract",
    baselineMetric: "Avg 4 replies/post over last 10 posts"
  });
  assert.equal(exp.firstSaleStage, "attract");
  assert.equal(exp.status, "planned");

  await assert.rejects(
    () => createGrowthExperiment(db, "creator_1", { title: "", hypothesis: "" }),
    (e: any) => e instanceof AnalyticsGrowthError && e.status === 400
  );
});
