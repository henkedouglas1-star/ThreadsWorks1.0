import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  createBulkScheduleRouter,
  isSingleScheduleEligible,
  isBulkScheduleEligible,
  normalizeScheduleClientRequestId,
} from "../server/bulkScheduleRouter";
import { isLocalOnlyId } from "../src/lib/canonicalContent";
import {
  classifyProviderOrNetworkError,
  computeBatchExecutionProfile,
  executeChunkWithSplitRecovery,
  writeValidatedChunk,
} from "../server/contentBatchContract";
import { callGenerateContentWithRetry } from "../server/geminiClient";
import { ContentGenerationJobStore } from "../server/contentGenerationJobs";
import { runResilientBatchGeneration } from "../src/lib/contentGenerationClient";
import { classifyGenerationError } from "../src/utils/errorClassifier";

function createInMemoryScheduleDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 1;

  const makeDocRef = (col: string, id: string) => {
    const key = `${col}/${id}`;
    return {
      id,
      _key: key,
      get: async () => ({
        id,
        exists: store.has(key),
        data: () => (store.has(key) ? structuredClone(store.get(key)) : undefined),
      }),
    };
  };

  const db: any = {
    _store: store,
    collection: (col: string) => ({
      doc: (id?: string) => makeDocRef(col, id || `autoDoc${seq++}`),
      where: (field: string, op: string, value: any) => {
        const filters: Array<[string, string, any]> = [[field, op, value]];
        let maxCount = Infinity;
        const q: any = {
          where: (f2: string, op2: string, v2: any) => {
            filters.push([f2, op2, v2]);
            return q;
          },
          limit: (n: number) => {
            maxCount = n;
            return q;
          },
          get: async () => {
            const docs: Array<{ id: string; data: () => any }> = [];
            for (const [key, docData] of store.entries()) {
              if (!key.startsWith(`${col}/`)) continue;
              const matches = filters.every(([f, fOp, fVal]) => {
                if (fOp === "==") return docData[f] === fVal;
                if (fOp === "in" && Array.isArray(fVal)) return fVal.includes(docData[f]);
                return false;
              });
              if (matches) {
                docs.push({ id: key.slice(col.length + 1), data: () => structuredClone(docData) });
                if (docs.length >= maxCount) break;
              }
            }
            return { empty: docs.length === 0, docs };
          },
        };
        return q;
      },
    }),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const tx = {
        get: async (target: any) => target.get(),
        getAll: async (...refs: any[]) => Promise.all(refs.map((r) => r.get())),
        create: (ref: any, data: Record<string, any>) => {
          if (store.has(ref._key)) throw new Error("ALREADY_EXISTS");
          store.set(ref._key, structuredClone(data));
        },
        update: (ref: any, data: Record<string, any>) => {
          const prev = store.get(ref._key);
          if (!prev) throw new Error("NOT_FOUND");
          store.set(ref._key, structuredClone({ ...prev, ...data }));
        },
        set: (ref: any, data: Record<string, any>, opts?: { merge?: boolean }) => {
          const prev = opts?.merge && store.has(ref._key) ? store.get(ref._key)! : {};
          store.set(ref._key, structuredClone({ ...prev, ...data }));
        },
      };
      return fn(tx);
    },
  };

  return db;
}

async function withScheduleServer(
  db: any,
  caller: { uid: string; email?: string; email_verified?: boolean },
  fn: (baseUrl: string) => Promise<void>
) {
  const app = express();
  app.use(express.json());
  const fakeAuth: any = {
    verifyIdToken: async (token: string) => {
      if (token !== "valid-token") throw new Error("Invalid token");
      return caller;
    },
  };
  app.use("/api/posts/bulk-schedule", createBulkScheduleRouter(db, fakeAuth));
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const { port } = server.address() as AddressInfo;
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

// =========================================================================
// TASK #331 / KI-012 — Single-part & Multipart Scheduling Repairs
// =========================================================================

test("Task #331: isLocalOnlyId identifies all ephemeral generated/manual post IDs while keeping cloud & gapdraft IDs", () => {
  for (const localId of [
    "",
    null,
    undefined,
    "local-1764607460483",
    "attention-1764607460483-0",
    "trust-1764607460483-2",
    "sales-1764607460483-3",
    "auto-1764607460483-0",
    "manual-1764607460483",
    "best_post_1764607460483",
    "post_v3_1764607460483_0_abcd",
  ]) {
    assert.equal(isLocalOnlyId(localId), true, `Expected ${String(localId)} to be local-only`);
  }

  for (const cloudId of [
    "abc123XYZ01234567890",
    "gapdraft_9f86d081884c7d659a2feaa0c55ad015",
  ]) {
    assert.equal(isLocalOnlyId(cloudId), false, `Expected ${cloudId} to be a cloud doc ID`);
  }
});

test("Task #331: single-part and 4-part unsaved threads schedule atomically and retries with clientRequestId never create duplicates", async () => {
  const db = createInMemoryScheduleDb();
  const future1 = new Date(Date.now() + 60 * 60 * 1000);
  future1.setSeconds(0, 0);
  const future2 = new Date(Date.now() + 120 * 60 * 1000);
  future2.setSeconds(0, 0);

  await withScheduleServer(db, { uid: "creator_1", email: "creator@example.com", email_verified: true }, async (baseUrl) => {
    // 1. Single-part unsaved post
    const singleRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify({
        timeZone: "America/Los_Angeles",
        single: {
          clientRequestId: "sched_single_attempt_1",
          scheduledFor: future1.toISOString(),
          title: "Single part insight",
          threadParts: ["Focused single post with concrete mechanism."],
          topic: "Strategy",
          topics: ["Strategy"],
        },
      }),
    });
    assert.equal(singleRes.status, 200);
    const singleJson: any = await singleRes.json();
    assert.equal(singleJson.scheduled.length, 1);
    const singleDoc = db._store.get(`posts/${singleJson.scheduled[0].id}`);
    assert.equal(singleDoc.status, "Scheduled");
    assert.equal(singleDoc.threadParts.length, 1);

    // 2. Four-part unsaved thread
    const fourPartPayload = {
      timeZone: "America/Los_Angeles",
      single: {
        clientRequestId: "sched_4part_attempt_1",
        scheduledFor: future2.toISOString(),
        title: "Four part systems thread",
        threadParts: [
          "Part 1: Hook explaining the system clearly.",
          "Part 2: Concrete breakdown of the workflow.",
          "Part 3: Execution cadence that compounds output.",
          "Part 4: Practical takeaway readers can apply today.",
        ],
        topic: "Systems",
        topics: ["Systems"],
      },
    };
    const fourPartRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify(fourPartPayload),
    });
    assert.equal(fourPartRes.status, 200);
    const fourPartJson: any = await fourPartRes.json();
    assert.equal(fourPartJson.scheduled.length, 1);
    const fourDocId = fourPartJson.scheduled[0].id;
    const fourDoc = db._store.get(`posts/${fourDocId}`);
    assert.equal(fourDoc.status, "Scheduled");
    assert.equal(fourDoc.threadParts.length, 4);
    assert.equal(fourDoc.threadParts[3], fourPartPayload.single.threadParts[3]);

    // 3. Exact retry with same clientRequestId must be idempotent (zero duplicate posts!)
    const retryRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify(fourPartPayload),
    });
    assert.equal(retryRes.status, 200);
    const retryJson: any = await retryRes.json();
    assert.equal(retryJson.deduplicated, true);
    assert.equal(retryJson.scheduled[0].id, fourDocId);

    // Confirm only 2 posts exist in Firestore (1 single + 1 four-part)
    const postKeys = Array.from<string>(db._store.keys()).filter((k) => k.startsWith("posts/"));
    assert.equal(postKeys.length, 2);

    // 4. Different request attempting to claim the exact same minute must be rejected (409)
    const conflictRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify({
        timeZone: "America/Los_Angeles",
        single: {
          clientRequestId: "sched_distinct_collision",
          scheduledFor: future2.toISOString(),
          title: "Colliding post",
          threadParts: ["Should not occupy the same minute."],
        },
      }),
    });
    assert.equal(conflictRes.status, 409);
  });
});

test("Task #331: unscheduled 4-part draft can be rescheduled while ownership, published, publishing, and canceled guards stay enforced", async () => {
  const db = createInMemoryScheduleDb();
  // Unscheduled draft returned to Draft by cancelScheduledPostTransaction (carries isCanceled: true)
  db._store.set("posts/unschedDraft1", {
    userId: "creator_1",
    status: "Draft",
    stage: "Draft",
    isCanceled: true,
    canceledAt: "2026-12-01T10:00:00.000Z",
    cancelRequested: false,
    publishingClaimToken: null,
    isPublished: false,
    threadParts: ["P1", "P2", "P3", "P4"],
  });
  // Another user's draft
  db._store.set("posts/otherUserDraft", {
    userId: "victim_user",
    status: "Draft",
    stage: "Draft",
    isPublished: false,
    threadParts: ["Secret"],
  });

  // Eligibility unit assertions
  assert.equal(isSingleScheduleEligible(db._store.get("posts/unschedDraft1"), "creator_1"), true);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "draft" }, "creator_1"), true);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Failed" }, "creator_1"), true);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Canceled", isCanceled: true }, "creator_1"), false);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Scheduled", isCanceled: true }, "creator_1"), false);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Draft", isPublished: true }, "creator_1"), false);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Draft", publishingClaimToken: "tok" }, "creator_1"), false);
  assert.equal(isSingleScheduleEligible({ userId: "creator_1", status: "Draft", cancelRequested: true }, "creator_1"), false);
  assert.equal(isSingleScheduleEligible(db._store.get("posts/otherUserDraft"), "creator_1"), false);
  assert.equal(normalizeScheduleClientRequestId("sched_valid-123.abc"), "sched_valid-123.abc");
  assert.equal(normalizeScheduleClientRequestId("bad key!"), null);

  // Bulk eligibility still rejects isCanceled drafts
  const ts = "2030-01-01T00:00:00.000Z";
  assert.equal(isBulkScheduleEligible({ userId: "creator_1", status: "Draft", stage: "Draft", updatedAt: ts, isCanceled: true }, "creator_1", ts, "2030-01-01", false), false);

  const future = new Date(Date.now() + 90 * 60 * 1000);
  future.setSeconds(0, 0);

  await withScheduleServer(db, { uid: "creator_1", email: "creator@example.com", email_verified: true }, async (baseUrl) => {
    // Rescheduling own unscheduled 4-part draft succeeds & resets isCanceled
    const okRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify({
        timeZone: "America/Los_Angeles",
        single: {
          id: "unschedDraft1",
          scheduledFor: future.toISOString(),
          title: "Rescheduled 4-part thread",
          threadParts: ["Part 1", "Part 2", "Part 3", "Part 4"],
        },
      }),
    });
    assert.equal(okRes.status, 200);
    const updated = db._store.get("posts/unschedDraft1");
    assert.equal(updated.status, "Scheduled");
    assert.equal(updated.isCanceled, false);
    assert.equal(updated.threadParts.length, 4);

    // Attempting to schedule another user's draft is strictly rejected
    const forbiddenRes = await fetch(`${baseUrl}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-token" },
      body: JSON.stringify({
        timeZone: "America/Los_Angeles",
        single: {
          id: "otherUserDraft",
          scheduledFor: new Date(future.getTime() + 60 * 60 * 1000).toISOString(),
          title: "Hijack attempt",
          threadParts: ["Hijacked"],
        },
      }),
    });
    assert.equal(forbiddenRes.status, 409);
    assert.equal(db._store.get("posts/otherUserDraft").status, "Draft");
  });
});

// =========================================================================
// TASK #332 / KI-013 — Reliable 1, 4, and 7-Post Generation & Diagnostics
// =========================================================================

test("Task #332: computeBatchExecutionProfile sizes 1, 4, and 7 post batches safely (max 2 posts/chunk, concurrency <= 2)", () => {
  const p1 = computeBatchExecutionProfile(1, 1, false);
  assert.equal(p1.chunkSize, 1);
  assert.equal(p1.chunkCount, 1);
  assert.equal(p1.writerConcurrency, 1);
  assert.equal(p1.batchDeadlineMs, 90_000);

  const p4 = computeBatchExecutionProfile(4, 4, true);
  assert.equal(p4.chunkSize, 2);
  assert.equal(p4.chunkCount, 2);
  assert.equal(p4.writerConcurrency, 2);
  assert.equal(p4.batchDeadlineMs, 150_000);

  const p7 = computeBatchExecutionProfile(7, 4, true);
  assert.equal(p7.chunkSize, 2, "7-post batches must cap chunks at 2 posts to avoid Gemini 504 DEADLINE_EXCEEDED");
  assert.equal(p7.chunkCount, 4, "7 posts should split into 4 fast chunks [2, 2, 2, 1]");
  assert.equal(p7.writerConcurrency, 2, "Concurrency must stay bounded at 2 waves");
  assert.equal(p7.batchDeadlineMs, 210_000);
  assert.equal(p7.writerCallTimeoutMs, 55_000);
});

test("Task #332: DEADLINE_EXCEEDED is classified as HTTP 504 NETWORK_ERROR and geminiClient clamps deadlineAtMs", async () => {
  const grpcDeadlineErr = Object.assign(new Error("Deadline expired before operation could complete."), {
    code: "DEADLINE_EXCEEDED",
  });
  const classified = classifyProviderOrNetworkError(grpcDeadlineErr);
  assert.ok(classified);
  assert.equal(classified.code, "NETWORK_ERROR");
  assert.equal(classified.httpStatus, 504);
  assert.equal(classified.retryable, true);

  // geminiClient must strip deadlineAtMs and clamp httpOptions.timeout dynamically
  let capturedParams: any = null;
  const fakeAi = {
    models: {
      generateContent: async (params: any) => {
        capturedParams = params;
        return { text: "[]" };
      },
    },
  };
  await callGenerateContentWithRetry(fakeAi, {
    strictContentGeneration: true,
    optimizationTaskId: "GENERATE_POSTS_BATCH",
    timeoutMs: 55_000,
    deadlineAtMs: Date.now() + 12_000,
    contents: "deadline clamp test",
    config: { maxOutputTokens: 6000 },
  });
  assert.equal("deadlineAtMs" in capturedParams, false);
  assert.ok(capturedParams.config.httpOptions.timeout <= 12_000);
  assert.ok(capturedParams.config.httpOptions.timeout >= 9_000);

  // Already-expired deadlineAtMs fails fast without calling SDK
  let calledAfterDeadline = 0;
  await assert.rejects(
    callGenerateContentWithRetry(
      {
        models: {
          generateContent: async () => {
            calledAfterDeadline++;
            return { text: "[]" };
          },
        },
      },
      {
        strictContentGeneration: true,
        optimizationTaskId: "GENERATE_POSTS_BATCH",
        timeoutMs: 55_000,
        deadlineAtMs: Date.now() + 500,
        contents: "expired deadline test",
      }
    ),
    /batch deadline exceeded/i
  );
  assert.equal(calledAfterDeadline, 0);
});

test("Task #332: executeChunkWithSplitRecovery splits a 504 DEADLINE_EXCEEDED multi-post chunk into single-post calls and preserves completed work", async () => {
  const makeDraft = (slot: number) => ({
    title: `Systems Insight ${slot}`,
    hook: `Distinct operational insight number ${slot} for creator workflows.`,
    threadParts: [
      `Distinct operational insight number ${slot} for creator workflows. Separating research from drafting reduces friction.`,
      `Documenting repeatable steps in slot ${slot} lets creators publish consistently without burning extra hours.`,
    ],
    cta: "",
    ctaDecision: "omit",
  });

  const recoveredSlots: number[] = [];
  let splitTriggered = false;

  const fullRecovery = await executeChunkWithSplitRecovery({
    slotNumbers: [1, 2],
    priorAcceptedDrafts: [],
    allowPartialChunk: true,
    validation: {
      characterLimit: 500,
      minParts: 1,
      maxParts: 5,
      ctaOff: true,
      enforceGroundedness: false,
      enforceNovelty: false,
    },
    generateChunk: async () => {
      const err: any = new Error("504 DEADLINE_EXCEEDED");
      err.status = 504;
      throw err;
    },
    generateSingleSlot: async (slotNumber) => [makeDraft(slotNumber)],
    canAttemptSplitRecovery: () => true,
    onSplitRecovery: () => {
      splitTriggered = true;
    },
    onSlotRecovered: (slotNumber) => {
      recoveredSlots.push(slotNumber);
    },
    reviewDrafts: async (drafts) => drafts.map((d) => ({ slotNumber: d.slotNumber, passed: true, defects: [] })),
    repairDraft: async () => {
      throw new Error("should not repair valid drafts");
    },
    replaceDraft: async () => {
      throw new Error("should not replace valid drafts");
    },
  });

  assert.equal(splitTriggered, true);
  assert.equal(fullRecovery.splitRecovered, true);
  assert.deepEqual(recoveredSlots, [1, 2]);
  assert.equal(fullRecovery.acceptedDrafts.length, 2);
  assert.equal(fullRecovery.failedSlots.length, 0);

  // Partial preservation when slot 2 also times out after split
  const partialRecovery = await executeChunkWithSplitRecovery({
    slotNumbers: [3, 4],
    priorAcceptedDrafts: fullRecovery.acceptedDrafts,
    allowPartialChunk: true,
    validation: {
      characterLimit: 500,
      minParts: 1,
      maxParts: 5,
      ctaOff: true,
      enforceGroundedness: false,
      enforceNovelty: false,
    },
    generateChunk: async () => {
      const err: any = new Error("DEADLINE_EXCEEDED");
      err.status = 504;
      throw err;
    },
    generateSingleSlot: async (slotNumber) => {
      if (slotNumber === 4) {
        const err: any = new Error("DEADLINE_EXCEEDED");
        err.status = 504;
        throw err;
      }
      return [makeDraft(slotNumber)];
    },
    canAttemptSplitRecovery: () => true,
    reviewDrafts: async (drafts) => drafts.map((d) => ({ slotNumber: d.slotNumber, passed: true, defects: [] })),
    repairDraft: async () => {
      throw new Error("unused");
    },
    replaceDraft: async () => {
      throw new Error("unused");
    },
  });

  assert.equal(partialRecovery.acceptedDrafts.length, 1);
  assert.equal(partialRecovery.failedSlots.length, 1);
  assert.equal(partialRecovery.failedSlots[0].slotNumber, 4);
  assert.equal(partialRecovery.failedSlots[0].errorCode, "NETWORK_ERROR");
});

test("Task #332: writeValidatedChunk preserves already-accepted sibling drafts if a repair call hits DEADLINE_EXCEEDED", async () => {
  const result = await writeValidatedChunk({
    slotNumbers: [1, 2],
    priorAcceptedDrafts: [],
    allowPartialChunk: true,
    validation: {
      characterLimit: 500,
      minParts: 1,
      maxParts: 5,
      ctaOff: true,
      enforceGroundedness: false,
      enforceNovelty: false,
    },
    generateChunk: async () => [
      {
        title: "Valid Sibling",
        hook: "A clean opening hook that passes all quality gates.",
        threadParts: ["A clean opening hook that passes all quality gates. Concrete and clear."],
        cta: "",
        ctaDecision: "omit",
      },
      {
        title: "Needs Repair",
        hook: "Draft two needs a targeted repair.",
        threadParts: ["Draft two needs a targeted repair."],
        cta: "",
        ctaDecision: "omit",
      },
    ],
    reviewDrafts: async (drafts) =>
      drafts.map((d) => ({
        slotNumber: d.slotNumber,
        passed: d.slotNumber === 1,
        defects: d.slotNumber === 1 ? [] : ["Needs sharper mechanism."],
      })),
    repairDraft: async () => {
      const err: any = new Error("504 DEADLINE_EXCEEDED");
      err.status = 504;
      throw err;
    },
    replaceDraft: async () => {
      const err: any = new Error("504 DEADLINE_EXCEEDED");
      err.status = 504;
      throw err;
    },
  });

  assert.equal(result.acceptedDrafts.length, 1);
  assert.equal(result.acceptedDrafts[0].title, "Valid Sibling");
  assert.equal(result.failedSlots.length, 1);
  assert.equal(result.failedSlots[0].slotNumber, 2);
  assert.equal(result.failedSlots[0].errorCode, "NETWORK_ERROR");
});

test("Task #332: expired jobs release quota handle and failed 504 jobs expose actionable diagnostics end-to-end", async () => {
  const releasedHandles: Array<{ uid: string; handle: string | null }> = [];
  const store = new ContentGenerationJobStore({
    enableCleanupTimer: false,
    runningJobMaxAgeMs: 1000,
    onJobExpired: (job, limitHandle) => {
      releasedHandles.push({ uid: job.ownerUserId, handle: limitHandle });
    },
  });

  const created = store.createJob({
    requestId: "req_expire_1",
    ownerUserId: "free_user_1",
    category: "trust",
    requestedCount: 7,
    limitHandle: "res_free_7post_1",
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  store.pruneExpired(created.job.createdAt + 2000);
  assert.deepEqual(releasedHandles, [{ uid: "free_user_1", handle: "res_free_7post_1" }]);
  const pub = store.toPublicResponse(created.job);
  assert.equal(pub.status, "failed");
  assert.equal(pub.httpStatus, 504);
  assert.equal(pub.errorCode, "NETWORK_ERROR");
  assert.equal(pub.diagnostics?.timeoutSource, "job_max_lifetime");
  assert.equal(pub.diagnostics?.requestId, "req_expire_1");
  store.dispose();

  // Client propagates diagnostics from failed 504 job into classifyGenerationError
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "/api/generate-posts-jobs" && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          jobId: "job_diag1234_abcdef",
          jobToken: "tok_diag_123456",
          requestId: "req_diag_7post",
          status: "running",
          category: "attention",
          requestedCount: 7,
          progress: { stage: "generating", completedCount: 0, requestedCount: 7, currentChunk: 1, totalChunks: 4 },
          pollIntervalMs: 250,
        }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({
        jobId: "job_diag1234_abcdef",
        requestId: "req_diag_7post",
        status: "failed",
        httpStatus: 504,
        errorCode: "NETWORK_ERROR",
        retryable: true,
        message: "DEADLINE_EXCEEDED",
        diagnostics: {
          stage: "writer_chunk",
          timeoutSource: "gemini_upstream_deadline",
          completedChunks: 2,
          totalChunks: 4,
          elapsedMs: 62_000,
          requestId: "req_diag_7post",
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  let caughtErr: any = null;
  try {
    await runResilientBatchGeneration({
      payloadString: JSON.stringify({ contentRequest: "7 posts", count: 7 }),
      clientRequestId: "req_client_diag",
      idempotencyKey: "idem_diag_key_1",
      userId: "free_user_1",
      targetCategory: "attention",
      requestedCount: 7,
      signal: new AbortController().signal,
      storage: null,
      fetchImpl: mockFetch,
      sleepImpl: async () => {},
    });
  } catch (err) {
    caughtErr = err;
  }

  assert.ok(caughtErr);
  assert.equal(caughtErr.status, 504);
  assert.equal(caughtErr.errorCode, "NETWORK_ERROR");
  assert.equal(caughtErr.diagnostics?.timeoutSource, "gemini_upstream_deadline");

  const classified = classifyGenerationError(caughtErr, {
    httpStatus: caughtErr.status,
    errorCode: caughtErr.errorCode,
    responseBodyText: caughtErr.responseBodyText,
    stage: "network_request",
  });
  assert.equal(classified.category, "Timeout");
  assert.match(classified.userMessage, /No generation allowance was consumed/i);
  assert.match(classified.technicalDetails || "", /source=gemini_upstream_deadline/);
  assert.match(classified.technicalDetails || "", /stage=writer_chunk/);
  assert.match(classified.technicalDetails || "", /chunks=2\/4/);
  assert.match(classified.technicalDetails || "", /requestId=req_diag_7post/);
});
