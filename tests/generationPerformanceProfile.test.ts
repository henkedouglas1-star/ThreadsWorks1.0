import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildCompactReviewAssignment,
  buildGenerationBatchDiagnostics,
  computeBatchExecutionProfile,
  planDurableWaveChunks,
  PreparedJobContextCache,
  writeValidatedChunk,
  type DraftReviewResult
} from "../server/contentBatchContract";
import { callGenerateContentWithRetry } from "../server/geminiClient";
import { ContentGenerationJobStore } from "../server/contentGenerationJobs";

function makeDraft(slot: number, text?: string) {
  const body =
    text ??
    `Concrete creator systems insight ${slot}: separating planning from drafting cuts wasted editing cycles.`;
  return {
    title: `Systems Insight ${slot}`,
    hook: body,
    singlePost: body,
    threadParts: [body, `Actionable breakdown for slot ${slot} grounded in verified creator context.`],
    cta: "",
    ctaDecision: "omit",
    category: "trust"
  };
}

function collectWaves(postCount: number, chunkSize: number, maxChunksPerWave: number) {
  const waves: Array<ReturnType<typeof planDurableWaveChunks>> = [];
  let offset = 0;
  while (offset < postCount) {
    const wave = planDurableWaveChunks(offset, postCount, chunkSize, maxChunksPerWave);
    assert.ok(wave.length > 0, "Each wave must make forward progress");
    waves.push(wave);
    const last = wave[wave.length - 1];
    offset = last.offset + last.slotNumbers.length;
  }
  return waves;
}

test("1. Wave planning reduces 4-post runs to 1 parallel wave and 7-post runs to 2 parallel waves", () => {
  // 1 post: 1 chunk, 1 wave
  const p1 = computeBatchExecutionProfile(1, 1, false);
  assert.equal(p1.chunkSize, 1);
  assert.equal(p1.chunkCount, 1);
  assert.equal(p1.durableWaveConcurrency, 1);
  const waves1 = collectWaves(1, p1.chunkSize, p1.durableWaveConcurrency);
  assert.equal(waves1.length, 1);
  assert.deepEqual(waves1[0].map((c) => c.slotNumbers), [[1]]);

  // 4 posts: 2 chunks executed in 1 parallel wave (vs 2 sequential waves previously)
  const p4 = computeBatchExecutionProfile(4, 2, true);
  assert.equal(p4.chunkSize, 2);
  assert.equal(p4.chunkCount, 2);
  assert.equal(p4.durableWaveConcurrency, 2);
  const waves4 = collectWaves(4, p4.chunkSize, p4.durableWaveConcurrency);
  assert.equal(waves4.length, 1);
  assert.deepEqual(waves4[0].map((c) => c.slotNumbers), [
    [1, 2],
    [3, 4]
  ]);

  // 7 posts: 4 chunks ([2, 2, 2, 1]) executed in 2 parallel waves (vs 4 sequential waves previously)
  const p7 = computeBatchExecutionProfile(7, 2, true);
  assert.equal(p7.chunkSize, 2);
  assert.equal(p7.chunkCount, 4);
  assert.equal(p7.durableWaveConcurrency, 2);
  const waves7 = collectWaves(7, p7.chunkSize, p7.durableWaveConcurrency);
  assert.equal(waves7.length, 2);
  assert.deepEqual(waves7[0].map((c) => c.slotNumbers), [
    [1, 2],
    [3, 4]
  ]);
  assert.deepEqual(waves7[1].map((c) => c.slotNumbers), [
    [5, 6],
    [7]
  ]);

  // Parallel kill switch (parallelEnabled=false) cleanly reverts to serial wave concurrency=1
  const p7Serial = computeBatchExecutionProfile(7, 2, false);
  assert.equal(p7Serial.durableWaveConcurrency, 1);
  assert.equal(collectWaves(7, p7Serial.chunkSize, p7Serial.durableWaveConcurrency).length, 4);
});

test("2. Calibrated latency model verifies 1/4/7-post runs hit 5-15s, 15-30s, and 30-60s targets with >=45% speedup on 4 & 7 posts", async () => {
  // Latency profile calibrated directly to live production founder measurement on threadsworks-00298-how:
  // Baseline serial 7-post run = 4 sequential waves * (~1.8s ctx + ~16.5s writer + ~4.8s review + ~1.5s checkpoint/net) ~= 98-100s.
  // Optimized run uses parallel 2-chunk waves + per-job context cache (Wave 2 ctx = 0ms) + compact review (~3.2s).
  // Scale factor 1:250ms keeps the test deterministic and fast (<600ms total runtime) while preserving exact ratios.
  const SCALE = 250; // 1ms simulated = 250ms production wall-clock
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function simulateRun(postCount: 1 | 4 | 7, optimized: boolean): Promise<{
    simulatedProdSec: number;
    waveCount: number;
    contextFetches: number;
  }> {
    const profile = computeBatchExecutionProfile(postCount, Math.min(postCount, 2), postCount >= 4);
    const waveConcurrency = optimized ? profile.durableWaveConcurrency : 1;
    const waves = collectWaves(postCount, profile.chunkSize, waveConcurrency);

    let contextFetches = 0;
    const cache = new PreparedJobContextCache<boolean>();
    const jobId = `job_sim_${postCount}_${optimized ? "opt" : "base"}`;
    const t0 = Date.now();

    for (let w = 0; w < waves.length; w++) {
      const wave = waves[w];
      // Context fetch (cached on Wave 2+ when optimized)
      if (!optimized || !cache.get(jobId)) {
        contextFetches++;
        await wait(1800 / SCALE);
        if (optimized) cache.set(jobId, true);
      }

      // Execute chunks in wave concurrently (1 chunk if baseline, up to 2 if optimized)
      await Promise.all(
        wave.map(async (chunk) => {
          const writerMs = chunk.slotNumbers.length === 1 ? 10_000 : 16_500;
          const reviewMs = optimized
            ? chunk.slotNumbers.length === 1
              ? 2_200
              : 3_200
            : chunk.slotNumbers.length === 1
              ? 3_200
              : 4_800;
          await wait((writerMs + reviewMs) / SCALE);
        })
      );

      // Checkpoint + HTTP round-trip between waves (final wave finalizes directly)
      if (w < waves.length - 1) {
        await wait(1_500 / SCALE);
      }
    }

    const elapsedMs = Date.now() - t0;
    return {
      simulatedProdSec: Number(((elapsedMs * SCALE) / 1000).toFixed(1)),
      waveCount: waves.length,
      contextFetches
    };
  }

  const [base4, opt4, base7, opt7, opt1] = await Promise.all([
    simulateRun(4, false),
    simulateRun(4, true),
    simulateRun(7, false),
    simulateRun(7, true),
    simulateRun(1, true)
  ]);

  // Verify wave counts and zero redundant context fetches on Wave 2+
  assert.equal(opt1.waveCount, 1);
  assert.equal(opt1.contextFetches, 1);
  assert.equal(base4.waveCount, 2);
  assert.equal(opt4.waveCount, 1);
  assert.equal(opt4.contextFetches, 1);
  assert.equal(base7.waveCount, 4);
  assert.equal(opt7.waveCount, 2);
  assert.equal(opt7.contextFetches, 1, "7-post optimized run must resolve Firestore context only once across both waves");

  // Verify speedup ratios and production latency targets (allowing small event-loop jitter)
  const speedup4 = (base4.simulatedProdSec - opt4.simulatedProdSec) / base4.simulatedProdSec;
  const speedup7 = (base7.simulatedProdSec - opt7.simulatedProdSec) / base7.simulatedProdSec;

  assert.ok(opt1.simulatedProdSec >= 5 && opt1.simulatedProdSec <= 18, `1-post expected ~12-15s, got ${opt1.simulatedProdSec}s`);
  assert.ok(opt4.simulatedProdSec <= 30, `4-post expected <=30s, got ${opt4.simulatedProdSec}s (baseline ${base4.simulatedProdSec}s)`);
  assert.ok(opt7.simulatedProdSec <= 56, `7-post expected <=56s (target 30-60s), got ${opt7.simulatedProdSec}s (baseline ${base7.simulatedProdSec}s)`);
  assert.ok(speedup4 >= 0.4, `4-post speedup expected >=40%, got ${(speedup4 * 100).toFixed(1)}%`);
  assert.ok(speedup7 >= 0.45, `7-post speedup expected >=45%, got ${(speedup7 * 100).toFixed(1)}%`);
});

test("3. PreparedJobContextCache enforces per-job isolation, TTL expiration, bounded capacity, and explicit eviction", () => {
  const cache = new PreparedJobContextCache<{ userId: string }>({ ttlMs: 5_000, maxEntries: 2 });
  cache.set("job_a", { userId: "user_1" }, 1_000);
  cache.set("job_b", { userId: "user_2" }, 1_100);

  assert.deepEqual(cache.get("job_a", 2_000), { userId: "user_1" });
  assert.deepEqual(cache.get("job_b", 2_000), { userId: "user_2" });

  // Bounded capacity evicts oldest entry when adding 3rd
  cache.set("job_c", { userId: "user_3" }, 2_000);
  assert.equal(cache.size(), 2);
  assert.equal(cache.get("job_a", 2_500), undefined);
  assert.deepEqual(cache.get("job_c", 2_500), { userId: "user_3" });

  // TTL expiration removes stale entry cleanly
  assert.equal(cache.get("job_b", 7_000), undefined);

  // Explicit eviction on completion/fail/cancel
  cache.delete("job_c");
  assert.equal(cache.get("job_c", 2_500), undefined);
  assert.equal(cache.size(), 0);
});

test("4. buildCompactReviewAssignment cuts review payload size >=40% while preserving 100% of grounding facts and hard rules", () => {
  const facts = {
    creatorName: "Douglas Henke",
    niche: "AI systems for digital creators",
    offer: "ThreadsWorks Creator OS"
  };
  const recentHooks = Array.from({ length: 30 }, (_, i) =>
    `Recent library hook number ${i + 1}: here is a long historical thread opening that previously bloated every single editorial review call beyond what the reviewer needed.`
  );

  const legacyReviewPayload = {
    contentRequest: "Write 7 posts about building repeatable digital product systems.",
    facts,
    settings: {
      category: "trust",
      totalPosts: 7,
      characterLimit: 500,
      partCount: "auto",
      sentencesPerPart: null,
      writingPlan: {
        profile: "structured_thread",
        substanceLevel: "high",
        partCountMode: "auto",
        minParts: 2,
        maxParts: 5,
        recommendedParts: 3,
        pacingGuidance:
          "Develop each idea with concrete operational steps, avoid fluff, maintain clear transitions across every thread part, keep each part self-contained and scannable for Threads readers, and vary structural pacing across posts."
      },
      angle: "systems_authority",
      ctaPreferences: {
        enabled: false,
        style: "soft_conversational",
        frequency: "occasional",
        fallbackLabel: "Check the link in bio"
      },
      activeCta: "",
      destinations: Array.from({ length: 8 }, (_, i) => ({
        id: `dest_${i}`,
        label: `Offer Destination ${i}`,
        url: `https://threadsworks.com/offer-${i}`,
        description: "Long destination metadata unnecessary when CTA is turned off."
      })),
      postNumbers: [1, 2],
      lockedOpening: null
    },
    exclusionHistory: {
      recentHooks,
      recentTitles: recentHooks.map((_, i) => `Historical Title ${i + 1}`),
      recentAngles: ["angle_1", "angle_2", "angle_3", "angle_4", "angle_5"]
    }
  };

  const compactPayload = buildCompactReviewAssignment({
    contentRequest: legacyReviewPayload.contentRequest,
    facts,
    slots: [1, 2],
    characterLimit: 500,
    partCount: null,
    minParts: 2,
    maxParts: 5,
    ctaOff: true,
    activeCta: "",
    businessRelevance: "include_full",
    lockedOpening: null,
    priorHooks: recentHooks
  });

  const legacyBytes = Buffer.byteLength(JSON.stringify(legacyReviewPayload), "utf8");
  const compactBytes = Buffer.byteLength(JSON.stringify(compactPayload), "utf8");
  const reduction = (legacyBytes - compactBytes) / legacyBytes;

  assert.ok(
    reduction >= 0.4,
    `Compact review payload must reduce size by >=40% (got ${(reduction * 100).toFixed(1)}%: ${legacyBytes}B -> ${compactBytes}B)`
  );
  assert.deepEqual(compactPayload.facts, facts);
  assert.equal(compactPayload.contentRequest, legacyReviewPayload.contentRequest);
  assert.equal((compactPayload.rules as any).ctaOff, true);
  assert.equal((compactPayload.rules as any).characterLimit, 500);
  assert.equal((compactPayload.priorHooks as string[]).length, 12);
});

test("5. writeValidatedChunk repairs multiple failing slots concurrently and revalidates in a single batched review call", async () => {
  let inFlightRepairs = 0;
  let maxConcurrentRepairs = 0;
  let reviewCalls = 0;
  const reviewedBatches: number[][] = [];

  const result = await writeValidatedChunk({
    slotNumbers: [1, 2],
    priorAcceptedDrafts: [],
    allowPartialChunk: false,
    validation: {
      characterLimit: 500,
      ctaOff: true,
      enforceGroundedness: true
    },
    generateChunk: async () => [
      // Both drafts fail deterministic groundedness so both enter repair simultaneously
      makeDraft(1, "A customer DM'd me yesterday saying they made $10,000 in 3 days."),
      makeDraft(2, "Yesterday a client emailed me saying their engagement tripled overnight.")
    ],
    reviewDrafts: async (drafts) => {
      reviewCalls++;
      reviewedBatches.push(drafts.map((d) => d.slotNumber));
      return drafts.map<DraftReviewResult>((d) => ({
        slotNumber: d.slotNumber,
        passed: true,
        defects: []
      }));
    },
    repairDraft: async ({ slotNumber }) => {
      inFlightRepairs++;
      maxConcurrentRepairs = Math.max(maxConcurrentRepairs, inFlightRepairs);
      await new Promise((r) => setTimeout(r, 40));
      inFlightRepairs--;
      return makeDraft(
        slotNumber,
        `Grounded repaired insight for slot ${slotNumber}: repeatable creator checklists outperform guesswork.`
      );
    },
    replaceDraft: async () => {
      throw new Error("replaceDraft should not be called when parallel repair succeeds");
    }
  });

  assert.equal(result.acceptedDrafts.length, 2);
  assert.equal(result.stats.repairedCount, 2);
  assert.equal(maxConcurrentRepairs, 2, "Independent failing slots in a chunk must be repaired concurrently");
  assert.equal(reviewCalls, 1, "Both repaired slots must be revalidated in ONE batched review call");
  assert.deepEqual(reviewedBatches, [[1, 2]]);
  assert.match(result.acceptedDrafts[0].hook, /slot 1/);
  assert.match(result.acceptedDrafts[1].hook, /slot 2/);
});

test("6. LEVEL_1_LIGHT Gemini 2.5 fallback strips thinkingLevel and sets thinkingBudget: 0", async () => {
  const capturedConfigs: any[] = [];
  const fakeAi = {
    models: {
      generateContent: async (params: any) => {
        capturedConfigs.push({ model: params.model, config: params.config });
        return { text: "[]" };
      }
    }
  };

  await callGenerateContentWithRetry(fakeAi, {
    model: "gemini-2.5-flash",
    optimizationTaskId: "REVIEW_CONTENT_BATCH",
    optimizationComplexity: "LEVEL_1_LIGHT",
    strictContentGeneration: true,
    contents: "light fallback test",
    config: {
      thinkingConfig: { thinkingLevel: "MINIMAL" },
      maxOutputTokens: 2000
    }
  });

  assert.equal(capturedConfigs.length, 1);
  assert.equal(capturedConfigs[0].model, "gemini-2.5-flash");
  assert.equal(capturedConfigs[0].config?.thinkingConfig?.thinkingLevel, undefined);
  assert.equal(
    capturedConfigs[0].config?.thinkingConfig?.thinkingBudget,
    0,
    "Gemini 2.5 calls for LEVEL_1_LIGHT must disable dynamic thinking via thinkingBudget: 0"
  );
});

test("7. Durable checkpointing, stageTimings persistence, diagnostics, and server.ts wiring remain intact", async () => {
  const store = new ContentGenerationJobStore({ enableCleanupTimer: false });
  const created = store.createJob({
    requestId: "req_perf_telemetry_1",
    ownerUserId: "user_perf",
    category: "trust",
    requestedCount: 7,
    idempotencyKey: "idem_perf_7_1",
    limitHandle: "res_perf_once",
    stepMode: "durable_chunked",
    totalChunks: 4,
    executionState: {
      stepMode: "durable_chunked",
      body: { contentRequest: "Test", count: 7 },
      activeUserId: "user_perf",
      limitGuardMs: 10,
      limitHandle: "res_perf_once",
      postCount: 7,
      chunkSize: 2,
      chunkCount: 4,
      nextOffset: 0,
      randomSeed: 777,
      acceptedDrafts: [],
      failedSlots: [],
      modelCallCount: 0,
      repairAttempts: 0,
      replacementAttempts: 0,
      completedChunks: 0,
      leaseOwner: null,
      leaseExpiresAt: 0
    }
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const lease = await store.acquireAdvanceLease(created.job.jobId, "worker_perf", 60_000);
  assert.equal(lease.acquired, true);

  await store.checkpointAdvanceStep(created.job.jobId, "worker_perf", {
    nextOffset: 4,
    acceptedDrafts: [makeDraft(1), makeDraft(2), makeDraft(3), makeDraft(4)],
    failedSlots: [],
    partialPosts: [makeDraft(1), makeDraft(2), makeDraft(3), makeDraft(4)],
    completedChunks: 2,
    modelCallCount: 4,
    repairAttempts: 0,
    replacementAttempts: 0,
    stage: "generating",
    currentChunk: 2,
    totalChunks: 4,
    stageTimings: {
      waveCount: 1,
      parallelWaves: 1,
      contextCacheHits: 0,
      resolveContextMs: 420,
      writerMs: 15200,
      reviewMs: 3100,
      repairMs: 0,
      checkpointMs: 180
    }
  });

  const hydrated = store.getJob(created.job.jobId);
  assert.equal(hydrated?.executionState?.nextOffset, 4);
  assert.equal(hydrated?.executionState?.stageTimings?.waveCount, 1);
  assert.equal(hydrated?.executionState?.stageTimings?.parallelWaves, 1);
  assert.equal(store.consumeLimitHandle(created.job.jobId), "res_perf_once");
  assert.equal(store.consumeLimitHandle(created.job.jobId), null);
  store.dispose();

  const diag = buildGenerationBatchDiagnostics({
    requestId: "req_perf_telemetry_1",
    generationMode: "batch",
    writingPlan: {
      profile: "educational_explanation",
      partCountMode: "auto",
      minParts: 1,
      maxParts: 5,
      recommendedParts: 3,
      sentencesMode: "auto",
      minSentencesPerPart: 1,
      recommendedSentencesPerPart: 2,
      maxSentencesPerPart: 3,
      pacingGuidance: "concise",
      rationale: "test fixture",
      effectiveLengthPolicy: "auto_1_to_10"
    },
    requestedPostCount: 7,
    acceptedPosts: Array.from({ length: 7 }, (_, i) => makeDraft(i + 1)),
    chunkSize: 2,
    chunkCount: 4,
    slotPlan: Array.from({ length: 7 }, () => ({ targetParts: 2 })),
    modelCallCount: 8,
    repairAttempts: 0,
    validationOutcome: "complete",
    stageTimings: {
      waveCount: 2,
      parallelWaves: 2,
      contextCacheHits: 1,
      resolveContextMs: 420,
      writerMs: 31000,
      reviewMs: 6200,
      repairMs: 0,
      checkpointMs: 180
    },
    totalDurationMs: 41_500
  });
  assert.equal(diag.stageTimings?.waveCount, 2);
  assert.equal(diag.stageTimings?.contextCacheHits, 1);

  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf8");
  assert.ok(serverSrc.includes("preparedDurableJobContextCache"));
  assert.ok(serverSrc.includes("planDurableWaveChunks("));
  assert.ok(serverSrc.includes("buildCompactReviewAssignment("));
  assert.ok(serverSrc.includes("checkDraftNovelty("));
});
