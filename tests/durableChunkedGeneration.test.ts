import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ContentGenerationJobStore,
  type ContentGenerationExecutionState,
} from "../server/contentGenerationJobs.ts";
import {
  runResilientBatchGeneration,
  resumePersistedGenerationJob,
  savePersistedActiveJob,
} from "../src/lib/contentGenerationClient.ts";
import { computeBatchExecutionProfile } from "../server/contentBatchContract.ts";

function createFakeFirestore() {
  const docs = new Map<string, Record<string, any>>();
  const collection = (colName: string) => ({
    doc: (docId: string) => {
      const fullKey = `${colName}/${docId}`;
      return {
        get: async () => ({
          id: docId,
          exists: docs.has(fullKey),
          data: () => (docs.has(fullKey) ? structuredClone(docs.get(fullKey)) : undefined),
        }),
        set: async (data: Record<string, any>, opts?: { merge?: boolean }) => {
          const prev = opts?.merge && docs.has(fullKey) ? docs.get(fullKey)! : {};
          docs.set(fullKey, structuredClone({ ...prev, ...data }));
        },
      };
    },
    where: (field: string, _op: string, value: any) => {
      const filters: Array<[string, any]> = [[field, value]];
      const queryObj: any = {
        where: (f2: string, _op2: string, v2: any) => {
          filters.push([f2, v2]);
          return queryObj;
        },
        limit: (_n: number) => queryObj,
        get: async () => {
          const matched: Array<{ id: string; data: () => any }> = [];
          for (const [key, docData] of docs.entries()) {
            if (!key.startsWith(`${colName}/`)) continue;
            if (filters.every(([f, v]) => docData[f] === v)) {
              matched.push({
                id: key.slice(colName.length + 1),
                data: () => structuredClone(docData),
              });
            }
          }
          return { empty: matched.length === 0, docs: matched };
        },
      };
      return queryObj;
    },
  });

  return {
    docs,
    collection,
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
      };
      return fn(tx);
    },
  };
}

function createMemoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => map.set(k, String(v)),
    removeItem: (k: string) => map.delete(k),
  };
}

function makeExecState(postCount: number, limitHandle = "res_single_1"): ContentGenerationExecutionState {
  const profile = computeBatchExecutionProfile(postCount, Math.min(postCount, 2), postCount >= 4);
  return {
    stepMode: "durable_chunked",
    body: { contentRequest: "Systems for consistent content creation", count: postCount, category: "trust" },
    activeUserId: "user_creator",
    effectiveTabId: "tab_1",
    limitGuardMs: 12,
    limitHandle,
    postCount,
    chunkSize: profile.chunkSize,
    chunkCount: profile.chunkCount,
    nextOffset: 0,
    randomSeed: 424242,
    acceptedDrafts: [],
    failedSlots: [],
    modelCallCount: 0,
    repairAttempts: 0,
    replacementAttempts: 0,
    completedChunks: 0,
    leaseOwner: null,
    leaseExpiresAt: 0,
  };
}

test("Durable chunked store: cross-instance Cloud Run lease, checkpointing, fresh reads, and single-consume quota", async () => {
  const fakeDb = createFakeFirestore();
  const instanceA = new ContentGenerationJobStore({ enableCleanupTimer: false, firestoreDb: fakeDb as any });
  const instanceB = new ContentGenerationJobStore({ enableCleanupTimer: false, firestoreDb: fakeDb as any });
  const instanceC = new ContentGenerationJobStore({ enableCleanupTimer: false, firestoreDb: fakeDb as any });

  // Instance A creates a 7-post durable job and persists before returning 202
  const created = instanceA.createJob({
    requestId: "req_7post_1",
    ownerUserId: "user_creator",
    category: "trust",
    requestedCount: 7,
    idempotencyKey: "idem_durable_7_1",
    limitHandle: "res_quota_once",
    stepMode: "durable_chunked",
    totalChunks: 4,
    executionState: makeExecState(7, "res_quota_once"),
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const { job } = created;
  await instanceA.persistJobNow(job.jobId);

  // Public response must expose stepMode but NEVER expose executionState, limitHandle, or accessToken
  const pub = instanceA.toPublicResponse(job) as unknown as Record<string, unknown>;
  assert.equal(pub.stepMode, "durable_chunked");
  assert.equal("executionState" in pub, false);
  assert.equal("limitHandle" in pub, false);
  assert.equal("accessToken" in pub, false);

  // Instance C polls before Chunk 1 completes (caches "running" locally)
  const beforePoll = await instanceC.getJobAsync(job.jobId);
  assert.equal(beforePoll?.status, "running");
  assert.equal(beforePoll?.progress.completedCount, 0);

  // Instance B acquires transactional lease for Chunk 1
  const leaseB = await instanceB.acquireAdvanceLease(job.jobId, "worker_B", 60_000);
  assert.equal(leaseB.acquired, true);

  // Concurrent duplicate advance attempt on Instance C is safely rejected as already_leased
  const dupLeaseC = await instanceC.acquireAdvanceLease(job.jobId, "worker_C", 60_000);
  assert.equal(dupLeaseC.acquired, false);
  if (!dupLeaseC.acquired) {
    assert.equal(dupLeaseC.reason, "already_leased");
  }

  // Instance B checkpoints Chunk 1 (Posts 1-2) to Firestore
  const chunk1Posts = [
    { id: "p1", title: "Post 1", hook: "Hook 1", threadParts: ["Hook 1 body"] },
    { id: "p2", title: "Post 2", hook: "Hook 2", threadParts: ["Hook 2 body"] },
  ];
  await instanceB.checkpointAdvanceStep(job.jobId, "worker_B", {
    nextOffset: 2,
    acceptedDrafts: chunk1Posts,
    failedSlots: [],
    partialPosts: chunk1Posts,
    completedChunks: 1,
    modelCallCount: 2,
    repairAttempts: 0,
    replacementAttempts: 0,
    stage: "generating",
    currentChunk: 1,
    totalChunks: 4,
  });

  // Instance C MUST refresh fresh state from Firestore (no stale frozen in-memory cache!)
  const freshOnC = await instanceC.getJobAsync(job.jobId);
  assert.equal(freshOnC?.progress.completedCount, 2);
  assert.equal(freshOnC?.partialPosts.length, 2);
  assert.equal(freshOnC?.executionState?.nextOffset, 2);

  // Instance C acquires lease, consumes limitHandle ONCE, and completes
  const leaseC = await instanceC.acquireAdvanceLease(job.jobId, "worker_C", 60_000);
  assert.equal(leaseC.acquired, true);
  const handle1 = instanceC.consumeLimitHandle(job.jobId);
  const handle2 = instanceC.consumeLimitHandle(job.jobId);
  assert.equal(handle1, "res_quota_once");
  assert.equal(handle2, null, "Quota handle must be consumed at most once");

  await instanceC.completeJob(job.jobId, {
    posts: Array.from({ length: 7 }, (_, i) => ({ id: `p${i + 1}`, title: `Post ${i + 1}`, threadParts: [`Body ${i + 1}`] })),
    count: 7,
    requestedCount: 7,
  });

  // Instance A refreshes and immediately sees completed status (never stuck at running)
  const completedOnA = await instanceA.getJobAsync(job.jobId);
  assert.equal(completedOnA?.status, "completed");
  assert.equal((completedOnA?.result as any)?.posts?.length, 7);

  instanceA.dispose();
  instanceB.dispose();
  instanceC.dispose();
});

test("Durable chunked client: 1, 4, and 7-post runs stream incremental partialPosts and recover from transient 504 without losing progress", async () => {
  for (const count of [1, 4, 7]) {
    const profile = computeBatchExecutionProfile(count, Math.min(count, 2), count >= 4);
    const chunkSizes: number[] = [];
    for (let off = 0; off < count; off += profile.chunkSize) {
      chunkSizes.push(Math.min(profile.chunkSize, count - off));
    }

    const storage = createMemoryStorage();
    let chunkIndex = 0;
    let injectedTransient504 = false;
    const accumulated: any[] = [];
    const partialCountsSeen: number[] = [];
    let sawReconnecting = false;
    let advanceCalls = 0;
    let startCalls = 0;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "/api/generate-posts-jobs" && init?.method === "POST") {
        startCalls++;
        return new Response(
          JSON.stringify({
            jobId: `job_durable_${count}posts`,
            jobToken: `tok_${count}`,
            requestId: `req_${count}`,
            status: "running",
            stepMode: "durable_chunked",
            category: "trust",
            requestedCount: count,
            progress: { stage: "queued", completedCount: 0, requestedCount: count, currentChunk: 0, totalChunks: chunkSizes.length },
            partialPosts: [],
            pollIntervalMs: 50,
          }),
          { status: 202, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === `/api/generate-posts-jobs/job_durable_${count}posts/advance` && init?.method === "POST") {
        advanceCalls++;
        // Inject a transient HTTP 504 on chunk 2 of the 7-post run to prove recovery without re-starting or losing Chunk 1
        if (count === 7 && chunkIndex === 1 && !injectedTransient504) {
          injectedTransient504 = true;
          return new Response(JSON.stringify({ error: "Gateway Timeout" }), {
            status: 504,
            headers: { "Content-Type": "application/json" },
          });
        }

        const size = chunkSizes[chunkIndex];
        for (let i = 0; i < size; i++) {
          const n = accumulated.length + 1;
          accumulated.push({
            id: `post_${n}`,
            title: `Post ${n}`,
            hook: `Hook ${n}`,
            singlePost: `Hook ${n}`,
            threadParts: [`Hook ${n}`, `Body ${n}`],
          });
        }
        chunkIndex++;
        const done = chunkIndex >= chunkSizes.length;
        if (!done) {
          return new Response(
            JSON.stringify({
              jobId: `job_durable_${count}posts`,
              requestId: `req_${count}`,
              status: "running",
              stepMode: "durable_chunked",
              category: "trust",
              requestedCount: count,
              progress: {
                stage: "generating",
                completedCount: accumulated.length,
                requestedCount: count,
                currentChunk: chunkIndex,
                totalChunks: chunkSizes.length,
              },
              partialPosts: [...accumulated],
              elapsedMs: chunkIndex * 12000,
            }),
            { status: 202, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(
          JSON.stringify({
            jobId: `job_durable_${count}posts`,
            requestId: `req_${count}`,
            status: "completed",
            stepMode: "durable_chunked",
            category: "trust",
            requestedCount: count,
            progress: {
              stage: "completed",
              completedCount: accumulated.length,
              requestedCount: count,
              currentChunk: chunkSizes.length,
              totalChunks: chunkSizes.length,
            },
            result: {
              posts: [...accumulated],
              count: accumulated.length,
              requestedCount: count,
              partial: false,
              category: "trust",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === `/api/generate-posts-jobs/job_durable_${count}posts` && init?.method === "GET") {
        return new Response(
          JSON.stringify({
            jobId: `job_durable_${count}posts`,
            requestId: `req_${count}`,
            status: "running",
            stepMode: "durable_chunked",
            category: "trust",
            requestedCount: count,
            progress: {
              stage: "generating",
              completedCount: accumulated.length,
              requestedCount: count,
              currentChunk: chunkIndex,
              totalChunks: chunkSizes.length,
            },
            partialPosts: [...accumulated],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      throw new Error(`Unexpected fetch: ${init?.method} ${url}`);
    };

    const controller = new AbortController();
    const res = await runResilientBatchGeneration({
      payloadString: JSON.stringify({ contentRequest: "Test durable batch", count }),
      clientRequestId: `req_cli_${count}`,
      idempotencyKey: `idem_cli_${count}`,
      userId: "user_creator",
      targetCategory: "trust",
      requestedCount: count,
      signal: controller.signal,
      fetchImpl: fakeFetch,
      sleepImpl: async () => {},
      storage,
      onProgress: (_progress, meta) => {
        if (meta?.reconnecting) sawReconnecting = true;
        if (Array.isArray(meta?.partialPosts) && meta.partialPosts.length > 0) {
          partialCountsSeen.push(meta.partialPosts.length);
        }
      },
    });

    assert.equal(startCalls, 1, `Job start must be called once for ${count}-post run (never double-charged)`);
    assert.equal(res.data.posts.length, count);
    assert.equal(res.httpStatus, 200);
    if (count === 7) {
      assert.equal(sawReconnecting, true, "7-post run must recover transparently from transient 504");
      assert.equal(advanceCalls, 5, "4 chunks + 1 transient 504 retry = 5 advance calls");
      assert.deepEqual(partialCountsSeen, [2, 2, 4, 6, 7], "Incremental partialPosts must stream 2 -> 4 -> 6 -> 7 during 7-post run");
    } else if (count === 4) {
      assert.deepEqual(partialCountsSeen, [2, 4], "4-post run must stream 2 incremental posts after Chunk 1 then 4 on completion");
    }
  }
});

test("Durable chunked resume & partial failure: browser refresh resumes via /advance and surfaces partial results cleanly", async () => {
  const storage = createMemoryStorage();
  savePersistedActiveJob(
    {
      jobId: "job_resume_7_partial",
      jobToken: "tok_resume",
      clientRequestId: "req_resume_1",
      idempotencyKey: "idem_resume_1",
      userId: "user_creator",
      targetCategory: "sales",
      requestedCount: 7,
      startedAt: Date.now(),
      stepMode: "durable_chunked",
    },
    storage
  );

  let advanceCalled = false;
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "/api/generate-posts-jobs/job_resume_7_partial" && init?.method === "GET") {
      return new Response(
        JSON.stringify({
          jobId: "job_resume_7_partial",
          requestId: "req_resume_1",
          status: "running",
          stepMode: "durable_chunked",
          category: "sales",
          requestedCount: 7,
          progress: { stage: "generating", completedCount: 4, requestedCount: 7, currentChunk: 2, totalChunks: 4 },
          partialPosts: [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url === "/api/generate-posts-jobs/job_resume_7_partial/advance" && init?.method === "POST") {
      advanceCalled = true;
      return new Response(
        JSON.stringify({
          jobId: "job_resume_7_partial",
          requestId: "req_resume_1",
          status: "completed",
          stepMode: "durable_chunked",
          category: "sales",
          requestedCount: 7,
          progress: { stage: "completed", completedCount: 5, requestedCount: 7, currentChunk: 4, totalChunks: 4 },
          result: {
            posts: Array.from({ length: 5 }, (_, i) => ({ id: `p${i + 1}`, title: `Post ${i + 1}`, threadParts: [`Body ${i + 1}`] })),
            count: 5,
            requestedCount: 7,
            partial: true,
            failedSlots: [
              { slotNumber: 5, reasons: ["Upstream deadline"], errorCode: "NETWORK_ERROR" },
              { slotNumber: 6, reasons: ["Upstream deadline"], errorCode: "NETWORK_ERROR" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch: ${init?.method} ${url}`);
  };

  const controller = new AbortController();
  const resumed = await resumePersistedGenerationJob({
    userId: "user_creator",
    signal: controller.signal,
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
    storage,
  });

  assert.equal(advanceCalled, true, "Recovered durable_chunked job must hand off to /advance");
  assert.ok(resumed);
  assert.equal(resumed.mode, "recovered_job");
  assert.equal(resumed.data.partial, true);
  assert.equal(resumed.data.posts.length, 5);
  assert.equal(resumed.data.failedSlots.length, 2);
});

test("Durable chunked client: stall guard fails fast with structured diagnostics instead of hanging indefinitely", async () => {
  const storage = createMemoryStorage();
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === "/api/generate-posts-jobs" && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          jobId: "job_stall_test",
          jobToken: "tok_stall",
          requestId: "req_stall",
          status: "running",
          stepMode: "durable_chunked",
          category: "trust",
          requestedCount: 7,
          progress: { stage: "queued", completedCount: 0, requestedCount: 7, currentChunk: 0, totalChunks: 4 },
        }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url === "/api/generate-posts-jobs/job_stall_test/advance" && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          jobId: "job_stall_test",
          requestId: "req_stall",
          status: "running",
          stepMode: "durable_chunked",
          inProgress: true,
          category: "trust",
          requestedCount: 7,
          progress: { stage: "generating", completedCount: 2, requestedCount: 7, currentChunk: 1, totalChunks: 4 },
        }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch: ${init?.method} ${url}`);
  };

  const controller = new AbortController();
  await assert.rejects(
    runResilientBatchGeneration({
      payloadString: JSON.stringify({ contentRequest: "Stall test", count: 7 }),
      clientRequestId: "req_stall_cli",
      userId: "user_creator",
      requestedCount: 7,
      maxStallMs: 1,
      signal: controller.signal,
      fetchImpl: fakeFetch,
      sleepImpl: async () => {
        await new Promise((r) => setTimeout(r, 5));
      },
      storage,
    }),
    (err: any) => {
      assert.equal(err.name, "TimeoutError");
      assert.equal(err.status, 504);
      assert.equal(err.diagnostics?.timeoutSource, "durable_step_stall");
      assert.equal(err.diagnostics?.jobId, "job_stall_test");
      return true;
    }
  );
});

test("Server architecture invariant: POST /api/generate-posts-jobs persists synchronously and delegates chunks to /advance without post-202 fire-and-forget work", () => {
  const serverSrc = readFileSync("server.ts", "utf8");
  const startIdx = serverSrc.indexOf('app.post("/api/generate-posts-jobs", async');
  const advanceIdx = serverSrc.indexOf('app.post("/api/generate-posts-jobs/:jobId/advance", async');
  assert.ok(startIdx > 0, "POST /api/generate-posts-jobs must exist");
  assert.ok(advanceIdx > startIdx, "POST /api/generate-posts-jobs/:jobId/advance must exist");
  const startBlock = serverSrc.slice(startIdx, advanceIdx);
  assert.match(startBlock, /persistJobNow\(job\.jobId\)/, "Job creation must await durable persistence before returning 202");
  assert.match(startBlock, /stepMode:\s*"durable_chunked"/, "Job creation must advertise durable_chunked stepMode");
  assert.doesNotMatch(startBlock, /void\s*\(async\s*\(\)\s*=>/, "Job creation must NOT run fire-and-forget post-202 background work that starves under Cloud Run CPU throttling");
});
