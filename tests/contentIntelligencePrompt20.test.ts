import test from "node:test";
import assert from "node:assert/strict";
import {
  BRAND_ART_PROMPT_TEMPLATES,
  CHANNEL_LIMITS,
  CONTENT_CAMPAIGN_TEMPLATES,
  ContentIntelligenceError,
  MAX_IMAGES_PER_CAMPAIGN,
  MAX_IMAGE_RETRIES_PER_CAMPAIGN,
  checkChannelConstraints,
  createOrGetCampaignPlan,
  evaluateContentQualityFeedback,
  recordCampaignImageAttempt
} from "../server/contentIntelligenceService";

function createMockDb(seed: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]));
  let seq = 0;
  const makeQuery = (col: string, filters: Array<{ f: string; v: any }> = [], max = 100) => ({
    where(f: string, _op: string, v: any) {
      return makeQuery(col, [...filters, { f, v }], max);
    },
    orderBy() {
      return makeQuery(col, filters, max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`))
        .map(([k, d]) => ({ id: k.slice(col.length + 1), exists: true, data: () => structuredClone(d) }))
        .filter((d) => filters.every(({ f, v }) => d.data()[f] === v))
        .slice(0, max);
      return { empty: docs.length === 0, docs };
    }
  });
  return {
    store,
    collection(col: string) {
      return {
        ...makeQuery(col),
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

test("Prompt 20: campaign drafts are reproducible via idempotencyKey and never auto-scheduled", async () => {
  const db = createMockDb();
  const first = await createOrGetCampaignPlan(db, "creator_1", {
    templateId: "weekly_first_sale_sprint",
    channel: "threads",
    audience: "solo educators",
    offerTitle: "First Sale Checklist",
    topics: ["audience discovery", "first product"],
    idempotencyKey: "sprint-2026-w49"
  });
  assert.equal(first.deduplicated, false);
  assert.equal(first.campaign.slots.length, 7);
  assert.ok(first.campaign.slots.every((s) => s.autoScheduled === false && s.deliveryMode === "draft_only"));

  // Re-invoking with the same idempotencyKey returns the exact saved plan with zero duplicate creation
  const second = await createOrGetCampaignPlan(db, "creator_1", {
    templateId: "weekly_first_sale_sprint",
    channel: "threads",
    audience: "solo educators",
    offerTitle: "First Sale Checklist",
    topics: ["audience discovery", "first product"],
    idempotencyKey: "sprint-2026-w49"
  });
  assert.equal(second.deduplicated, true);
  assert.equal(second.campaign.id, first.campaign.id);
  assert.deepEqual(second.campaign.slots, first.campaign.slots);
});

test("Prompt 20: context respects exclusions and user opt-out", async () => {
  const { getConsentDocId } = await import("../server/sharedIntelligenceResolver");
  const db = createMockDb({
    [`intelligence_consent/${getConsentDocId("creator_optout")}`]: {
      userId: "creator_optout",
      optedOutAll: true
    }
  });
  const res = await createOrGetCampaignPlan(db, "creator_optout", {
    topics: ["crypto hype", "practical writing", "daily habits"],
    excludedTopics: ["crypto"]
  });
  assert.equal(res.campaign.contextOptedOut, true);
  assert.deepEqual(res.campaign.contextSourceIds, []);
  assert.ok(!res.campaign.topics.some((t) => t.toLowerCase().includes("crypto")));
  assert.ok(res.campaign.topics.includes("practical writing"));
});

test("Prompt 20: per-channel limits checked and Instagram never implies external publishing", () => {
  const okThreads = checkChannelConstraints("threads", ["Short practical post.", "Second part of thread."]);
  assert.equal(okThreads.valid, true);
  assert.equal(okThreads.externalPublishingSupported, true);

  const tooLongThreads = checkChannelConstraints("threads", ["x".repeat(501)]);
  assert.equal(tooLongThreads.valid, false);
  assert.ok(tooLongThreads.violations[0].includes("500-character"));

  const ig = checkChannelConstraints("instagram", ["Copy-ready Instagram caption."]);
  assert.equal(ig.valid, true);
  assert.equal(ig.externalPublishingSupported, false);
  assert.equal(CHANNEL_LIMITS.instagram.externalPublishingSupported, false);
});

test("Prompt 20: subjective quality feedback is separated from measured analytics and flags generic/repetitive drafts", () => {
  const weak = evaluateContentQualityFeedback({
    parts: ["In today's fast-paced world, this game-changer will unlock your full potential."],
    recentDrafts: ["In today's fast-paced world, this game-changer is amazing"],
    requireCta: true
  });
  assert.equal(weak.assessmentType, "subjective_heuristic");
  assert.equal(weak.measuredPerformance, null);
  assert.match(weak.disclaimer, /not a virality prediction/i);
  assert.equal(weak.dimensions.specificity.rating, "needs_work");
  assert.equal(weak.dimensions.variety.rating, "needs_work");
  assert.equal(weak.dimensions.cta.rating, "needs_work");

  const strong = evaluateContentQualityFeedback({
    parts: ["3 steps to validate a digital product in 15 minutes: pick one recurring question, write a 1-page checklist, and share it. What question comes up most for you?"],
    recentDrafts: ["Completely different opening line about workflow design."],
    requireCta: true
  });
  assert.equal(strong.dimensions.specificity.rating, "strong");
  assert.equal(strong.dimensions.usefulness.rating, "strong");
  assert.equal(strong.dimensions.voice.rating, "strong");
  assert.equal(strong.dimensions.variety.rating, "strong");
  assert.equal(strong.dimensions.cta.rating, "strong");
});

test("Prompt 20: brand art prompt library, album reuse, and bounded image/retry cost caps", async () => {
  assert.ok(CONTENT_CAMPAIGN_TEMPLATES.length >= 3);
  assert.ok(BRAND_ART_PROMPT_TEMPLATES.length >= 3);

  const db = createMockDb();
  const { campaign } = await createOrGetCampaignPlan(db, "creator_1", { idempotencyKey: "img-cap-test" });

  // Album reuse is free and never consumes generation quota
  const reused = await recordCampaignImageAttempt(db, "creator_1", campaign.id, { reuseAlbumAssetId: "album_asset_1" });
  assert.equal(reused.billedImageCall, false);
  assert.equal(reused.campaign.imageGenCount, 0);
  assert.deepEqual(reused.campaign.reusedAlbumAssetIds, ["album_asset_1"]);

  // Owner isolation
  await assert.rejects(
    () => recordCampaignImageAttempt(db, "other_user", campaign.id, { isRetry: false }),
    (e: any) => e instanceof ContentIntelligenceError && e.status === 403
  );

  for (let i = 0; i < MAX_IMAGES_PER_CAMPAIGN; i++) {
    await recordCampaignImageAttempt(db, "creator_1", campaign.id, { isRetry: false });
  }
  await assert.rejects(
    () => recordCampaignImageAttempt(db, "creator_1", campaign.id, { isRetry: false }),
    (e: any) => e instanceof ContentIntelligenceError && e.status === 429
  );

  for (let i = 0; i < MAX_IMAGE_RETRIES_PER_CAMPAIGN; i++) {
    await recordCampaignImageAttempt(db, "creator_1", campaign.id, { isRetry: true });
  }
  await assert.rejects(
    () => recordCampaignImageAttempt(db, "creator_1", campaign.id, { isRetry: true }),
    (e: any) => e instanceof ContentIntelligenceError && e.status === 429
  );
});
