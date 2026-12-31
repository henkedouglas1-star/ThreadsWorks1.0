import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { Firestore } from "firebase-admin/firestore";
import {
  DEFAULT_GAP_INTERVAL_MINUTES,
  FREE_DAILY_SCHEDULE_LIMIT,
  THREADS_DAILY_API_PUBLISH_LIMIT,
  canFitRollingPlatformPublishLimit,
  canonicalizeTimeZone,
  computeDailySlotGrid,
  computePeakRolling24hUnits,
  countPublishUnitsForPost,
  executeUnifiedSchedule,
  formatDateKeyInTimeZone,
  getCalendarAvailability,
  recordSchedulingTelemetryEvent,
  zonedWallClockToUtcDate,
  type UnifiedScheduleItemInput,
} from "../server/unifiedSchedulingService";
import { createBulkScheduleRouter } from "../server/bulkScheduleRouter";
import { ContentGenerationJobStore } from "../server/contentGenerationJobs";
import { evaluateScheduledEligibility } from "../server/scheduledDispatchGuard";

/**
 * Lightweight transactional in-memory Firestore mock supporting:
 * - nested collections (`users/{uid}/telemetry/{doc}`, `posts/{id}`, `bulk_schedule_guards/{uid}`, etc.)
 * - `where("field", "==", val)` and `where("field", "in", arr)` + `limit(n)`
 * - serialized `runTransaction` (ensuring concurrent scheduling calls serialize just like Firestore contention)
 * - `FieldValue.increment(n)` accumulation for telemetry counters
 */
function createInMemoryFirestore() {
  const store = new Map<string, Record<string, any>>();
  let autoIdSeq = 1;
  let txChain: Promise<any> = Promise.resolve();

  function clone<T>(val: T): T {
    if (val === null || val === undefined) return val;
    if (val instanceof Date) return new Date(val.getTime()) as unknown as T;
    if (typeof (val as any)?.toDate === "function") {
      const d = (val as any).toDate();
      return {
        toDate: () => new Date(d.getTime()),
        toMillis: () => d.getTime(),
        _seconds: Math.floor(d.getTime() / 1000),
      } as unknown as T;
    }
    if (Array.isArray(val)) return val.map((item) => clone(item)) as unknown as T;
    if (typeof val === "object") {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(val as Record<string, any>)) {
        out[k] = clone(v);
      }
      return out as T;
    }
    return val;
  }

  function applyPatch(existing: Record<string, any> | undefined, data: Record<string, any>, merge: boolean) {
    const base = merge && existing ? clone(existing) : {};
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object" && "operand" in v && typeof (v as any).operand === "number") {
        // FieldValue.increment(n)
        const prev = typeof base[k] === "number" ? base[k] : 0;
        base[k] = prev + (v as any).operand;
      } else {
        base[k] = clone(v);
      }
    }
    return base;
  }

  function makeDocRef(path: string): any {
    const parts = path.split("/");
    const id = parts[parts.length - 1];
    return {
      id,
      path,
      collection(sub: string) {
        return makeCollectionRef(`${path}/${sub}`);
      },
      async get() {
        const data = store.get(path);
        return {
          id,
          exists: data !== undefined,
          data: () => (data !== undefined ? clone(data) : undefined),
          ref: makeDocRef(path),
        };
      },
      async set(data: Record<string, any>, opts?: { merge?: boolean }) {
        store.set(path, applyPatch(store.get(path), data, opts?.merge === true));
      },
      async update(data: Record<string, any>) {
        const current = store.get(path);
        if (!current) throw new Error(`Document not found: ${path}`);
        store.set(path, applyPatch(current, data, true));
      },
      async delete() {
        store.delete(path);
      },
    };
  }

  function makeQuery(
    collectionPath: string,
    filters: Array<{ field: string; op: string; value: any }> = [],
    maxCount?: number
  ): any {
    const queryObj = {
      _collectionPath: collectionPath,
      _filters: filters,
      _limit: maxCount,
      where(field: string, op: string, value: any) {
        return makeQuery(collectionPath, [...filters, { field, op, value }], maxCount);
      },
      limit(n: number) {
        return makeQuery(collectionPath, filters, n);
      },
      async get() {
        const prefix = `${collectionPath}/`;
        const docs: any[] = [];
        for (const [docPath, raw] of store.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (rest.includes("/")) continue; // direct children only
          let match = true;
          for (const f of filters) {
            const actual = raw[f.field];
            if (f.op === "==" && actual !== f.value) match = false;
            if (f.op === "in" && (!Array.isArray(f.value) || !f.value.includes(actual))) match = false;
          }
          if (match) {
            docs.push({
              id: rest,
              exists: true,
              data: () => clone(raw),
              ref: makeDocRef(docPath),
            });
          }
        }
        const sliced = typeof maxCount === "number" ? docs.slice(0, maxCount) : docs;
        return {
          empty: sliced.length === 0,
          size: sliced.length,
          docs: sliced,
          forEach(cb: (d: any) => void) {
            sliced.forEach(cb);
          },
        };
      },
    };
    return queryObj;
  }

  function makeCollectionRef(collectionPath: string): any {
    const baseQuery = makeQuery(collectionPath);
    return {
      ...baseQuery,
      doc(id?: string) {
        const docId = id || `auto_${autoIdSeq++}`;
        return makeDocRef(`${collectionPath}/${docId}`);
      },
    };
  }

  const db: any = {
    collection(name: string) {
      return makeCollectionRef(name);
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const execute = async () => {
        const stagedWrites: Array<() => void> = [];
        const tx = {
          async get(target: any) {
            return target.get();
          },
          async getAll(...refs: any[]) {
            return Promise.all(refs.map((ref) => ref.get()));
          },
          set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
            stagedWrites.push(() => {
              store.set(ref.path, applyPatch(store.get(ref.path), data, opts?.merge === true));
            });
          },
          update(ref: any, data: Record<string, any>) {
            stagedWrites.push(() => {
              const cur = store.get(ref.path);
              if (!cur) throw new Error(`Document not found: ${ref.path}`);
              store.set(ref.path, applyPatch(cur, data, true));
            });
          },
          delete(ref: any) {
            stagedWrites.push(() => {
              store.delete(ref.path);
            });
          },
        };
        const result = await fn(tx);
        for (const write of stagedWrites) write();
        return result;
      };
      const next = txChain.then(execute, execute);
      txChain = next.then(() => undefined, () => undefined);
      return next;
    },
  };

  return {
    db: db as Firestore,
    store,
    seedProUser(uid: string) {
      store.set(`stripe_subscriptions/sub_${uid}`, {
        userId: uid,
        status: "active",
        plan: "threadsworks_pro",
      });
    },
    seedScheduledPost(uid: string, id: string, scheduledForIso: string, title = "Existing Scheduled") {
      store.set(`posts/${id}`, {
        userId: uid,
        title,
        singlePost: title,
        threadParts: [title],
        status: "Scheduled",
        stage: "Scheduled",
        scheduledFor: scheduledForIso,
        createdAt: scheduledForIso,
        updatedAt: scheduledForIso,
      });
    },
    seedDraftPost(uid: string, id: string, overrides: Record<string, any> = {}) {
      const nowIso = new Date("2026-06-15T14:00:00.000Z").toISOString();
      store.set(`posts/${id}`, {
        userId: uid,
        title: overrides.title || `Draft ${id}`,
        singlePost: overrides.singlePost || `Valid body for ${id}`,
        threadParts: overrides.threadParts || [`Valid body for ${id}`],
        status: overrides.status || "Draft",
        stage: overrides.stage || "Draft",
        scheduledFor: null,
        isPublished: false,
        isIdea: false,
        plannedDate: overrides.plannedDate ?? null,
        createdAt: nowIso,
        updatedAt: overrides.updatedAt || nowIso,
        ...overrides,
      });
    },
  };
}

function makeGeneratedItems(count: number, prefix = "Post"): UnifiedScheduleItemInput[] {
  return Array.from({ length: count }, (_, idx) => ({
    deterministicDocId: `genpost_test_${prefix}_${idx}`,
    title: `${prefix} #${idx + 1}`,
    singlePost: `High-authority Threads insight #${idx + 1} with actionable mechanism.`,
    threadParts: [`High-authority Threads insight #${idx + 1} with actionable mechanism.`],
    category: "trust",
    postMode: "single",
    platform: "threads",
  }));
}

// 10:05 AM Los Angeles (PDT = UTC-7) on 2026-06-15 -> 17:05:00Z
const FIXED_NOW_LA_MORNING = Date.parse("2026-06-15T17:05:00.000Z");

test("1-post auto-schedule places post into earliest open 20-minute slot", async () => {
  const env = createInMemoryFirestore();
  const res = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_free_1",
    mode: "auto_fill",
    items: makeGeneratedItems(1, "OnePost"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(res.createdCount, 1);
  assert.equal(res.scheduledCount, 1);
  assert.equal(res.draftCount, 0);
  assert.equal(res.summaryText, "1 post created. 1 scheduled.");
  assert.equal(res.scheduled[0].localDateKey, "2026-06-15");
  // Next 20-minute slot after 10:05 AM PDT is 10:20 AM PDT (17:20:00Z)
  assert.equal(res.scheduled[0].scheduledFor, "2026-06-15T17:20:00.000Z");

  const stored = env.store.get("posts/genpost_test_OnePost_0");
  assert.equal(stored?.status, "Scheduled");
  assert.equal(stored?.stage, "Scheduled");
});

test("4-post auto-schedule skips existing occupied 20-minute slots cleanly", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_pro_4");
  // Occupy 10:20 AM PDT and 11:00 AM PDT
  env.seedScheduledPost("user_pro_4", "existing_1", "2026-06-15T17:20:00.000Z");
  env.seedScheduledPost("user_pro_4", "existing_2", "2026-06-15T18:00:00.000Z");

  const res = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_pro_4",
    mode: "auto_fill",
    items: makeGeneratedItems(4, "FourPost"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(res.scheduledCount, 4);
  assert.equal(res.draftCount, 0);
  assert.deepEqual(
    res.scheduled.map((s) => s.scheduledFor),
    [
      "2026-06-15T17:40:00.000Z", // 10:40 AM
      "2026-06-15T18:20:00.000Z", // 11:20 AM (skipped 11:00)
      "2026-06-15T18:40:00.000Z", // 11:40 AM
      "2026-06-15T19:00:00.000Z", // 12:00 PM
    ]
  );
});

test("7-post auto-schedule enforces Free 5/day limit with 2 overflow drafts and Pro schedules all 7", async () => {
  const freeEnv = createInMemoryFirestore();
  const freeRes = await executeUnifiedSchedule({
    db: freeEnv.db,
    uid: "user_free_7",
    mode: "auto_fill",
    items: makeGeneratedItems(7, "FreeSeven"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(freeRes.planTier, "free");
  assert.equal(freeRes.dailyLimit, FREE_DAILY_SCHEDULE_LIMIT);
  assert.equal(freeRes.createdCount, 7);
  assert.equal(freeRes.scheduledCount, 5);
  assert.equal(freeRes.draftCount, 2);
  assert.equal(freeRes.summaryText, "7 posts created. 5 scheduled. 2 saved as drafts.");
  assert.equal(freeRes.overflowDrafts.length, 2);
  assert.equal(freeRes.overflowDrafts[0].reasonCode, "FREE_DAILY_LIMIT_REACHED");
  assert.equal(freeEnv.store.get("posts/genpost_test_FreeSeven_5")?.status, "Draft");
  assert.equal(freeEnv.store.get("posts/genpost_test_FreeSeven_6")?.status, "Draft");

  const proEnv = createInMemoryFirestore();
  proEnv.seedProUser("user_pro_7");
  const proRes = await executeUnifiedSchedule({
    db: proEnv.db,
    uid: "user_pro_7",
    mode: "auto_fill",
    items: makeGeneratedItems(7, "ProSeven"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(proRes.planTier, "pro");
  assert.equal(proRes.dailyLimit, THREADS_DAILY_API_PUBLISH_LIMIT);
  assert.equal(proRes.scheduledCount, 7);
  assert.equal(proRes.draftCount, 0);
  assert.equal(proRes.summaryText, "7 posts created. 7 scheduled.");
});

test("auto-schedule disabled leaves job executionState without autoSchedule preference", () => {
  const store = new ContentGenerationJobStore();
  const created = store.createJob({
    requestId: "req_disabled",
    ownerUserId: "user_disabled",
    category: "trust",
    requestedCount: 4,
    stepMode: "durable_chunked",
    totalChunks: 2,
    executionState: {
      stepMode: "durable_chunked",
      body: { topic: "Threads growth" },
      activeUserId: "user_disabled",
      effectiveTabId: null,
      limitGuardMs: 5,
      limitHandle: null,
      postCount: 4,
      chunkSize: 2,
      chunkCount: 2,
      nextOffset: 0,
      randomSeed: 42,
      acceptedDrafts: [],
      failedSlots: [],
      modelCallCount: 0,
      repairAttempts: 0,
      replacementAttempts: 0,
      completedChunks: 0,
      leaseOwner: null,
      leaseExpiresAt: 0,
    },
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.equal(created.job.executionState?.autoSchedule, undefined);
  }
});

test("full calendar day (late night / 0 open slots) saves all generated posts as drafts unless future days allowed", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_late");
  // 11:45 PM PDT -> no remaining 20-minute slots on 2026-06-15
  const lateNight = Date.parse("2026-06-16T06:45:00.000Z");

  const sameDayRes = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_late",
    mode: "auto_fill",
    items: makeGeneratedItems(4, "LateDay"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    allowAdditionalDays: false,
    isGenerationAutoSchedule: true,
    nowMs: lateNight,
  });

  assert.equal(sameDayRes.scheduledCount, 0);
  assert.equal(sameDayRes.draftCount, 4);
  assert.equal(sameDayRes.summaryText, "4 posts created. 0 scheduled. 4 saved as drafts.");
  assert.equal(sameDayRes.overflowDrafts.every((o) => o.reasonCode === "NO_REMAINING_SLOTS_TODAY"), true);

  // Now allow rolling onto tomorrow (2026-06-16 starting 6:00 AM PDT = 13:00:00Z)
  const nextDayRes = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_late",
    mode: "auto_fill",
    items: sameDayRes.overflowDrafts.map((o) => ({ id: o.id })),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    allowAdditionalDays: true,
    nowMs: lateNight,
  });

  assert.equal(nextDayRes.scheduledCount, 4);
  assert.equal(nextDayRes.scheduled[0].localDateKey, "2026-06-16");
  assert.equal(nextDayRes.scheduled[0].scheduledFor, "2026-06-16T13:00:00.000Z");
});

test("partial calendar day (2 open slots left before midnight) schedules 2 and saves 5 as overflow drafts", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_partial");
  // 11:05 PM PDT -> only 11:20 PM and 11:40 PM remain today
  const twoSlotsLeft = Date.parse("2026-06-16T06:05:00.000Z");

  const res = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_partial",
    mode: "auto_fill",
    items: makeGeneratedItems(7, "PartialDay"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    allowAdditionalDays: false,
    isGenerationAutoSchedule: true,
    nowMs: twoSlotsLeft,
  });

  assert.equal(res.scheduledCount, 2);
  assert.equal(res.draftCount, 5);
  assert.equal(res.summaryText, "7 posts created. 2 scheduled. 5 saved as drafts.");
  assert.deepEqual(
    res.scheduled.map((s) => s.scheduledFor),
    ["2026-06-16T06:20:00.000Z", "2026-06-16T06:40:00.000Z"]
  );
});

test("bulk scheduling resolves local-only IDs, handles stale/invalid drafts gracefully without aborting valid drafts", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_bulk");
  env.seedDraftPost("user_bulk", "cloud_draft_1", { title: "Cloud Draft 1", singlePost: "Cloud ready post" });
  env.seedScheduledPost("user_bulk", "already_sched_1", "2026-06-15T19:00:00.000Z", "Already Scheduled");

  const res = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_bulk",
    mode: "auto_fill",
    items: [
      { id: "cloud_draft_1" },
      { id: "local_unsynced_99", title: "Local Draft", singlePost: "Created locally before sync", threadParts: ["Created locally before sync"] },
      { id: "already_sched_1" },
      { id: "local_empty_bad", title: "Empty Bad", singlePost: "   ", threadParts: ["   "] },
    ],
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(res.scheduledCount, 2);
  assert.equal(res.skippedCount + res.draftCount, 2);
  assert.equal(res.scheduled.some((s) => s.id === "cloud_draft_1"), true);
  assert.equal(res.scheduled.some((s) => s.title === "Local Draft" && s.id !== "local_unsynced_99"), true);
  assert.equal(res.unavailableReasons.length >= 1, true);
});

test("concurrent scheduling reservations never double-book the same 20-minute slot", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_concurrent");

  const [resA, resB] = await Promise.all([
    executeUnifiedSchedule({
      db: env.db,
      uid: "user_concurrent",
      mode: "auto_fill",
      items: makeGeneratedItems(3, "BatchA"),
      timeZone: "America/Los_Angeles",
      dateKey: "2026-06-15",
      idempotencyKey: "concurrent_batch_a",
      nowMs: FIXED_NOW_LA_MORNING,
    }),
    executeUnifiedSchedule({
      db: env.db,
      uid: "user_concurrent",
      mode: "auto_fill",
      items: makeGeneratedItems(3, "BatchB"),
      timeZone: "America/Los_Angeles",
      dateKey: "2026-06-15",
      idempotencyKey: "concurrent_batch_b",
      nowMs: FIXED_NOW_LA_MORNING,
    }),
  ]);

  const allTimes = [...resA.scheduled, ...resB.scheduled].map((s) => s.scheduledFor);
  assert.equal(allTimes.length, 6);
  assert.equal(new Set(allTimes).size, 6, "Concurrent reservations must assign 6 distinct timestamps");
});

test("duplicate/retried scheduling requests replay idempotently without creating duplicate posts", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_idemp");
  const items = makeGeneratedItems(3, "RetrySafe");

  const first = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_idemp",
    mode: "auto_fill",
    items,
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    idempotencyKey: "autosched_job_abc123",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  const replay = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_idemp",
    mode: "auto_fill",
    items,
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    idempotencyKey: "autosched_job_abc123",
    isGenerationAutoSchedule: true,
    nowMs: FIXED_NOW_LA_MORNING + 5000,
  });

  assert.equal(first.deduplicated, false);
  assert.equal(replay.deduplicated, true);
  assert.deepEqual(replay.scheduled, first.scheduled);
  const postDocs = [...env.store.keys()].filter((k) => k.startsWith("posts/"));
  assert.equal(postDocs.length, 3);
});

test("multipart threads are scheduled and preserved intact as a single calendar unit", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_thread");
  const fiveParts = [
    "1/5 Hook part explaining the core mechanism.",
    "2/5 Supporting evidence and real workflow detail.",
    "3/5 Practical step creators can execute today.",
    "4/5 Common bottleneck removed by this system.",
    "5/5 Clear call to action for readers.",
  ];

  const res = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_thread",
    mode: "auto_fill",
    items: [
      {
        deterministicDocId: "genpost_thread_0",
        title: "Five-Part Authority Thread",
        singlePost: fiveParts[0],
        threadParts: fiveParts,
      },
    ],
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(res.scheduledCount, 1);
  assert.equal(res.scheduled[0].threadPartsCount, 5);
  const saved = env.store.get("posts/genpost_thread_0");
  assert.deepEqual(saved?.threadParts, fiveParts);
  assert.equal(saved?.format, "thread");
});

test("timezone & DST Spring Forward and Fall Back boundaries compute exact valid slots", () => {
  assert.equal(canonicalizeTimeZone("Invalid/Zone"), "UTC");
  assert.equal(canonicalizeTimeZone("America/Los_Angeles"), "America/Los_Angeles");

  // 2026-03-08: US Spring Forward (02:00 -> 03:00 skipped in America/Los_Angeles)
  const skipped = zonedWallClockToUtcDate("2026-03-08", 2, 20, "America/Los_Angeles");
  assert.equal(skipped, null, "Non-existent Spring Forward wall-clock slot 02:20 must be skipped");

  const validPostSpring = zonedWallClockToUtcDate("2026-03-08", 6, 0, "America/Los_Angeles");
  assert.ok(validPostSpring);
  assert.equal(validPostSpring.toISOString(), "2026-03-08T13:00:00.000Z"); // 06:00 PDT = 13:00 UTC

  const springGrid = computeDailySlotGrid({
    dateKey: "2026-03-08",
    timeZone: "America/Los_Angeles",
    scheduledPosts: [],
    dailyLimit: THREADS_DAILY_API_PUBLISH_LIMIT,
    startHour: 1,
    endHour: 4,
    intervalMinutes: DEFAULT_GAP_INTERVAL_MINUTES,
    nowMs: Date.parse("2026-03-08T08:00:00.000Z"),
  });
  // 01:00, 01:20, 01:40 (3) + skipped 02:xx (0) + 03:00, 03:20, 03:40 (3) = 6 slots
  assert.equal(springGrid.slots.length, 6);

  // 2026-11-01: US Fall Back (06:00 PST = 14:00 UTC)
  const validFall = zonedWallClockToUtcDate("2026-11-01", 6, 0, "America/Los_Angeles");
  assert.ok(validFall);
  assert.equal(validFall.toISOString(), "2026-11-01T14:00:00.000Z");
  assert.equal(formatDateKeyInTimeZone(validFall, "America/Los_Angeles"), "2026-11-01");
});

test("canceling or rescheduling frees the slot immediately in availability and allows refilling", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("user_cancel");
  env.seedScheduledPost("user_cancel", "post_to_cancel", "2026-06-15T17:20:00.000Z", "Will Cancel");

  const before = await getCalendarAvailability({
    db: env.db,
    uid: "user_cancel",
    timeZone: "America/Los_Angeles",
    startDateKey: "2026-06-15",
    days: 1,
    nowMs: FIXED_NOW_LA_MORNING,
  });
  const slotBefore = before.days[0].slots.find((s) => s.scheduledFor === "2026-06-15T17:20:00.000Z");
  assert.equal(slotBefore?.status, "scheduled");

  // Cancel the scheduled post
  const rec = env.store.get("posts/post_to_cancel")!;
  env.store.set("posts/post_to_cancel", { ...rec, status: "Draft", stage: "Draft", scheduledFor: null });

  const after = await getCalendarAvailability({
    db: env.db,
    uid: "user_cancel",
    timeZone: "America/Los_Angeles",
    startDateKey: "2026-06-15",
    days: 1,
    nowMs: FIXED_NOW_LA_MORNING,
  });
  const slotAfter = after.days[0].slots.find((s) => s.scheduledFor === "2026-06-15T17:20:00.000Z");
  assert.equal(slotAfter?.status, "available");

  // Auto-schedule now fills the freed 10:20 AM slot
  const refill = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_cancel",
    mode: "auto_fill",
    items: makeGeneratedItems(1, "Refill"),
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    nowMs: FIXED_NOW_LA_MORNING,
  });
  assert.equal(refill.scheduled[0].scheduledFor, "2026-06-15T17:20:00.000Z");
});

test("existing scheduled publishing dispatch guards remain intact and privacy-safe telemetry accumulates counters", async () => {
  // Dispatch guard check
  const guard = evaluateScheduledEligibility(
    { status: "Scheduled", scheduledFor: new Date(FIXED_NOW_LA_MORNING - 60_000).toISOString(), isCanceled: true },
    FIXED_NOW_LA_MORNING
  );
  assert.equal(guard.eligible, false);
  assert.equal(guard.reason, "POST_CANCELED");

  // Privacy-safe telemetry counters
  const env = createInMemoryFirestore();
  await recordSchedulingTelemetryEvent(env.db, {
    event: "auto_schedule_completed",
    userId: "user_metrics",
    mode: "auto_fill",
    requestedCount: 7,
    scheduledCount: 5,
    overflowDraftCount: 2,
    durationMs: 140,
  });
  const metrics = env.store.get("users/user_metrics/telemetry/scheduling_metrics");
  assert.equal(metrics?.autoScheduleCompletedCount, 1);
  assert.equal(metrics?.postsAutoScheduledTotal, 5);
  assert.equal(metrics?.overflowDraftsCreatedTotal, 2);
  assert.equal(metrics?.measuredSchedulingDurationMsTotal, 140);
  assert.equal(metrics?.estimatedWorkflowSecondsSavedTotal, 225);
  assert.equal(metrics?.timeSavingsBasis, "estimate");
  assert.equal(metrics?.workflowTimeSavingsIsEstimate, true);
  assert.equal(metrics?.workflowSecondsSavedTotal, undefined);
});

test("Express bulkScheduleRouter exposes GET availability and unified POST scheduling over HTTP", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("router_uid");
  env.seedDraftPost("router_uid", "draft_http_1", { title: "HTTP Draft 1", singlePost: "Ready to schedule via HTTP" });

  const fakeAuth = {
    async verifyIdToken() {
      return { uid: "router_uid", email: "pro@example.com", email_verified: true };
    },
  } as any;

  const app = express();
  app.use(express.json());
  app.use("/api/posts/bulk-schedule", createBulkScheduleRouter(env.db, fakeAuth));

  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    const availResp = await fetch(
      `http://127.0.0.1:${port}/api/posts/bulk-schedule/availability?timeZone=America/Los_Angeles&dateKey=2026-06-15&days=1`,
      { headers: { Authorization: "Bearer test-token" } }
    );
    assert.equal(availResp.status, 200);
    const availJson: any = await availResp.json();
    assert.equal(availJson.isPro, true);
    assert.equal(availJson.eligibleDraftsCount, 1);

    const schedResp = await fetch(`http://127.0.0.1:${port}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
      },
      body: JSON.stringify({
        mode: "auto_fill",
        timeZone: "America/Los_Angeles",
        dateKey: "2030-06-15",
        idempotencyKey: "http_test_key_001",
        items: [{ id: "draft_http_1" }],
      }),
    });
    assert.equal(schedResp.status, 200);
    const schedJson: any = await schedResp.json();
    assert.equal(schedJson.scheduledCount, 1);
    assert.equal(schedJson.scheduled[0].id, "draft_http_1");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("rolling 24-hour platform limit accounts for multipart thread publish units across published and scheduled posts", async () => {
  assert.equal(countPublishUnitsForPost({ threadParts: ["a", "b", "c", "d", "e"] }), 5);
  assert.equal(
    computePeakRolling24hUnits(
      [
        { ms: FIXED_NOW_LA_MORNING - 2 * 3600_000, publishUnits: 120 },
        { ms: FIXED_NOW_LA_MORNING + 3 * 3600_000, publishUnits: 125 },
      ],
      FIXED_NOW_LA_MORNING + 15 * 60_000
    ),
    245
  );
  assert.equal(
    canFitRollingPlatformPublishLimit(
      [
        { ms: FIXED_NOW_LA_MORNING - 2 * 3600_000, publishUnits: 120 },
        { ms: FIXED_NOW_LA_MORNING + 3 * 3600_000, publishUnits: 125 },
      ],
      FIXED_NOW_LA_MORNING + 15 * 60_000,
      5
    ),
    true
  );
  assert.equal(
    canFitRollingPlatformPublishLimit(
      [
        { ms: FIXED_NOW_LA_MORNING - 2 * 3600_000, publishUnits: 120 },
        { ms: FIXED_NOW_LA_MORNING + 3 * 3600_000, publishUnits: 125 },
      ],
      FIXED_NOW_LA_MORNING + 15 * 60_000,
      6
    ),
    false
  );

  // Seed 248 published/scheduled publish units within rolling 24h (24 x 10-part published + 1 x 8-part scheduled)
  const env = createInMemoryFirestore();
  env.seedProUser("user_rolling_24h");
  const tenParts = Array.from({ length: 10 }, (_, idx) => `Published part ${idx + 1}`);
  for (let i = 0; i < 24; i++) {
    const pubIso = new Date(FIXED_NOW_LA_MORNING - (i + 1) * 20 * 60_000).toISOString();
    env.store.set(`posts/pub_thread_${i}`, {
      userId: "user_rolling_24h",
      title: `Published 10-part #${i}`,
      singlePost: tenParts[0],
      threadParts: tenParts,
      status: "Published",
      stage: "Published",
      isPublished: true,
      publishedAt: pubIso,
      updatedAt: pubIso,
    });
  }
  const eightParts = Array.from({ length: 8 }, (_, idx) => `Scheduled part ${idx + 1}`);
  env.store.set("posts/sched_8part", {
    userId: "user_rolling_24h",
    title: "Scheduled 8-part",
    singlePost: eightParts[0],
    threadParts: eightParts,
    status: "Scheduled",
    stage: "Scheduled",
    scheduledFor: "2026-06-15T19:00:00.000Z",
    updatedAt: "2026-06-15T17:00:00.000Z",
  });

  // 5-part thread would hit 248 + 5 = 253 > 250 on 2026-06-15 -> must overflow cleanly as Draft!
  const blockedRes = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_rolling_24h",
    mode: "auto_fill",
    items: [
      {
        deterministicDocId: "genpost_rolling_5part",
        title: "Five-Part Blocked Thread",
        singlePost: "Part 1",
        threadParts: ["Part 1", "Part 2", "Part 3", "Part 4", "Part 5"],
      },
    ],
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    allowAdditionalDays: false,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(blockedRes.scheduledCount, 0);
  assert.equal(blockedRes.draftCount, 1);
  assert.equal(blockedRes.overflowDrafts[0].reasonCode, "PLATFORM_ROLLING_24H_LIMIT_REACHED");

  // 2-part thread fits (248 + 2 = 250 <= 250) -> schedules cleanly!
  const fitsRes = await executeUnifiedSchedule({
    db: env.db,
    uid: "user_rolling_24h",
    mode: "auto_fill",
    items: [
      {
        deterministicDocId: "genpost_rolling_2part",
        title: "Two-Part Fitting Thread",
        singlePost: "Part 1",
        threadParts: ["Part 1", "Part 2"],
      },
    ],
    timeZone: "America/Los_Angeles",
    dateKey: "2026-06-15",
    allowAdditionalDays: false,
    nowMs: FIXED_NOW_LA_MORNING,
  });

  assert.equal(fitsRes.scheduledCount, 1);
});

test("individual single scheduling shares bulk_schedule_guards transaction and rolling 24h multipart ceiling", async () => {
  const env = createInMemoryFirestore();
  env.seedProUser("single_rolling_uid");
  const tenParts = Array.from({ length: 10 }, (_, idx) => `Part ${idx + 1}`);
  const futureBase = Date.parse("2030-06-15T18:00:00.000Z");
  // 24 x 10-part + 1 x 8-part = 248 scheduled publish units around futureBase
  for (let i = 0; i < 24; i++) {
    const isoTime = new Date(futureBase + (i + 1) * 20 * 60_000).toISOString();
    env.store.set(`posts/sched_10_${i}`, {
      userId: "single_rolling_uid",
      title: `Sched 10 #${i}`,
      singlePost: tenParts[0],
      threadParts: tenParts,
      status: "Scheduled",
      stage: "Scheduled",
      scheduledFor: isoTime,
      updatedAt: isoTime,
    });
  }
  env.store.set("posts/sched_8", {
    userId: "single_rolling_uid",
    title: "Sched 8",
    singlePost: "P1",
    threadParts: ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"],
    status: "Scheduled",
    stage: "Scheduled",
    scheduledFor: new Date(futureBase + 30 * 20 * 60_000).toISOString(),
    updatedAt: new Date(futureBase).toISOString(),
  });

  const fakeAuth = {
    async verifyIdToken() {
      return { uid: "single_rolling_uid", email: "pro@example.com", email_verified: true };
    },
  } as any;

  const app = express();
  app.use(express.json());
  app.use("/api/posts/bulk-schedule", createBulkScheduleRouter(env.db, fakeAuth));

  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    // 5-part single thread at futureBase would make 253 > 250 -> HTTP 409
    const resp = await fetch(`http://127.0.0.1:${port}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
      },
      body: JSON.stringify({
        timeZone: "America/Los_Angeles",
        single: {
          title: "Five-part single",
          threadParts: ["1", "2", "3", "4", "5"],
          scheduledFor: new Date(futureBase).toISOString(),
          clientRequestId: "single_rolling_test_1",
        },
      }),
    });
    assert.equal(resp.status, 409);
    const json: any = await resp.json();
    assert.match(json.error, /rolling 24-hour publishing limit/i);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("durable generation finalization checkpoint preserves quotaCommitted and resumes interrupted scheduling cleanly", async () => {
  const store = new ContentGenerationJobStore();
  const created = store.createJob({
    requestId: "req_resume_sched",
    ownerUserId: "user_resume",
    category: "trust",
    requestedCount: 4,
    stepMode: "durable_chunked",
    totalChunks: 2,
    executionState: {
      stepMode: "durable_chunked",
      body: { topic: "Durable scheduling resume" },
      activeUserId: "user_resume",
      effectiveTabId: null,
      limitGuardMs: 5,
      limitHandle: "res_123",
      postCount: 4,
      chunkSize: 2,
      chunkCount: 2,
      nextOffset: 2,
      randomSeed: 77,
      acceptedDrafts: [{ title: "Draft 1" }, { title: "Draft 2" }],
      failedSlots: [],
      modelCallCount: 2,
      repairAttempts: 0,
      replacementAttempts: 0,
      completedChunks: 1,
      leaseOwner: null,
      leaseExpiresAt: 0,
      autoSchedule: {
        enabled: true,
        timeZone: "America/Los_Angeles",
        dateKey: "2026-06-15",
      },
    },
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const jobId = created.job.jobId;
  const lease = await store.acquireAdvanceLease(jobId, "owner_a");
  assert.equal(lease.acquired, true);

  // Checkpoint after final AI wave + quota commit, simulating transient scheduling interruption
  const checkpointed = await store.checkpointFinalizationProgress(jobId, "owner_a", {
    nextOffset: 4,
    acceptedDrafts: [{ title: "Draft 1" }, { title: "Draft 2" }, { title: "Draft 3" }, { title: "Draft 4" }],
    completedChunks: 2,
    stage: "scheduling",
    quotaCommitted: true,
    autoScheduleAttempts: 1,
    releaseLease: true,
  });

  assert.equal(checkpointed?.status, "running");
  assert.equal(checkpointed?.progress.stage, "scheduling");
  assert.equal(checkpointed?.executionState?.nextOffset, 4);
  assert.equal(checkpointed?.executionState?.quotaCommitted, true);
  assert.equal(checkpointed?.executionState?.autoScheduleAttempts, 1);
  assert.equal(checkpointed?.executionState?.leaseOwner, null);

  // Next /advance acquires lease cleanly and sees nextOffset === postCount (0 AI calls) & quotaCommitted === true (0 double-charge)
  const resumedLease = await store.acquireAdvanceLease(jobId, "owner_b");
  assert.equal(resumedLease.acquired, true);
  assert.equal(resumedLease.job?.executionState?.nextOffset, 4);
  assert.equal(resumedLease.job?.executionState?.quotaCommitted, true);
});

test("docs/SUCCESS_ROADMAP.md identifies Prompt 15 as First Sale Engine & Success Score", () => {
  const roadmapPath = path.resolve(process.cwd(), "docs/SUCCESS_ROADMAP.md");
  const content = fs.readFileSync(roadmapPath, "utf8");
  assert.match(content, /\|\s*\*\*Prompt 15\*\*\s*\|\s*\*\*First Sale Engine & Success Score\*\*/);
});


test("MCP exact scheduling commits distinct approved instants without shifting and rejects partial conflicts", async () => {
  const env = createInMemoryFirestore();
  const uid = "exact_user";
  env.seedProUser(uid);
  const items = makeGeneratedItems(2, "Exact").map((item, i) => ({
    ...item, exactScheduledFor: i === 0 ? "2026-06-15T18:13:00.000Z" : "2026-06-16T00:47:00.000Z",
  }));
  const input = { db: env.db, uid, mode: "bulk" as const, exactSchedule: true, allowPartial: false,
    timeZone: "America/Los_Angeles", nowMs: FIXED_NOW_LA_MORNING, items, idempotencyKey: "mcp_exact_test" };
  const receipt = await executeUnifiedSchedule(input);
  assert.deepEqual(receipt.scheduled.map(x => x.scheduledFor), items.map(x => x.exactScheduledFor));
  const retry = await executeUnifiedSchedule(input);
  assert.equal(retry.deduplicated, true);
  assert.deepEqual(retry.scheduled.map(x => x.id), receipt.scheduled.map(x => x.id));
  const conflicting = makeGeneratedItems(2, "Conflict").map((item, i) => ({
    ...item, threadParts: ["Distinct collision " + i], exactScheduledFor: i === 0 ? "2026-06-15T19:00:00.000Z" : items[1].exactScheduledFor,
  }));
  await assert.rejects(executeUnifiedSchedule({ ...input, items: conflicting, idempotencyKey: "mcp_conflict_test" }), /occupied/i);
  assert.ok(!env.store.has("posts/" + conflicting[0].deterministicDocId));
  const stale = "existing_exact_draft";
  env.seedDraftPost(uid, stale, { threadParts: ["Current text"] });
  await assert.rejects(executeUnifiedSchedule({ ...input, idempotencyKey: "mcp_stale_test",
    items: [{ id: stale, threadParts: ["Old text"], exactScheduledFor: "2026-06-15T20:00:00.000Z" }] }), /changed/i);
  assert.equal(env.store.get("posts/" + stale)?.status, "Draft");
});

test("Exact 50-post transaction checks destination, plan, rolling units, duplicates and concurrent retries", async () => {
  const env = createInMemoryFirestore();
  const uid = "bulk_creator";
  const expectedConnection = { threadsUsername: "creator", threadsUserId: "42" };
  const items = makeGeneratedItems(50, "Batch").map((item, i) => ({
    ...item, exactScheduledFor: new Date(FIXED_NOW_LA_MORNING + (i + 1) * 1200000).toISOString(),
  }));
  const input = { db: env.db, uid, mode: "bulk" as const, exactSchedule: true, items,
    expectedConnection, idempotencyKey: "batch_fifty", timeZone: "UTC", nowMs: FIXED_NOW_LA_MORNING };
  env.store.set("connections/" + uid, { ...expectedConnection, connectionStatus: "connected", threadsUserId: "43" });
  await assert.rejects(executeUnifiedSchedule(input), /account changed/i);
  env.store.set("connections/" + uid, { ...expectedConnection, connectionStatus: "connected" });
  await assert.rejects(executeUnifiedSchedule(input), /daily scheduling allowance/i);
  env.seedProUser(uid);
  await assert.rejects(executeUnifiedSchedule({ ...input, items: items.map((item, i) => ({
    ...item, threadParts: Array.from({ length: 6 }, (_, j) => `Thread ${i} part ${j}`),
  })) }), /rolling/i);
  assert.equal([...env.store.keys()].filter(k => k.startsWith("posts/")).length, 0);
  const results = await Promise.all([executeUnifiedSchedule(input), executeUnifiedSchedule(input)]);
  assert.equal(results.filter(r => r.deduplicated).length, 1);
  assert.equal([...env.store.keys()].filter(k => k.startsWith("posts/")).length, 50);
  for (const item of items) {
    const row = env.store.get("posts/" + item.deterministicDocId);
    assert.equal(row?.status, "Scheduled");
    assert.equal(row?.scheduledFor.toDate().toISOString(), item.exactScheduledFor);
  }
  await assert.rejects(executeUnifiedSchedule({ ...input, idempotencyKey: "duplicate_batch", items: [{
    ...items[0], deterministicDocId: "another_post", exactScheduledFor: "2026-06-19T01:00:00Z",
  }] }), /already scheduled/i);
});
