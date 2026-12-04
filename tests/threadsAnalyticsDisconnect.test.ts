import assert from "node:assert/strict";
import test from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import { createAnalyticsService } from "../server/analyticsService";
import { deleteThreadsConnection } from "../server/threadsDisconnect";

const clientDeps = {
  clientDb: null, clientDoc: () => {}, clientGetDoc: () => {}, clientSetDoc: () => {},
  clientUpdateDoc: () => {}, clientCollection: () => {}, clientGetDocs: () => {},
  clientQuery: () => {}, clientWhere: () => {}
};

test("disconnect commits both credential deletions for the verified user together", async () => {
  const deleted: string[] = [];
  let committed = false;
  const db = {
    collection: (collection: string) => ({ doc: (uid: string) => `${collection}/${uid}` }),
    batch: () => ({
      delete: (path: string) => deleted.push(path),
      commit: async () => {
        assert.deepEqual(deleted, ["connections/owner-a", "connections_secure/owner-a"]);
        committed = true;
      }
    })
  } as unknown as Firestore;
  await deleteThreadsConnection(db, "owner-a");
  assert.equal(committed, true);
});

test("analytics network errors are retryable and a disconnected account cannot reuse old credentials", async (t) => {
  let connected = true;
  let fetches = 0;
  const serverDb = {
    collection: (name: string) => ({
      doc: () => ({
        get: async () => ({
          exists: connected,
          data: () => name === "connections" ? { threadsUserId: "123" } : { threadsAccessToken: "fixture" }
        })
      })
    })
  };
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.ok(options?.signal instanceof AbortSignal);
    fetches++;
    throw new TypeError("Load failed");
  });
  const analytics = createAnalyticsService({ ...clientDeps, serverDb });
  const interrupted = await analytics.syncUserAnalytics("owner-a", { forceRefresh: true });
  assert.equal(interrupted.success, false);
  assert.equal(interrupted.retryable, true);
  assert.match(interrupted.error || "", /try syncing again/i);

  connected = false;
  const disconnected = await analytics.syncUserAnalytics("owner-a", { forceRefresh: true });
  assert.equal(disconnected.success, false);
  assert.match(disconnected.error || "", /no connected threads account/i);
  assert.equal(fetches, 1);
});

test("analytics honors the requested post cap before following a provider cursor", async (t) => {
  const media = ["1", "2", "3"].map(id => ({ id, timestamp: new Date().toISOString() }));
  const insightRequests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(String(input));
    assert.ok(options?.signal instanceof AbortSignal);
    if (url.pathname.endsWith("/me/threads")) {
      assert.equal(url.searchParams.get("limit"), "2");
      return Response.json({
        data: media,
        paging: { next: "https://graph.threads.net/v1.0/me/threads?after=cursor" }
      });
    }
    if (url.pathname.endsWith("/insights")) insightRequests.push(url.pathname);
    return Response.json({ data: [] });
  });
  const analytics = createAnalyticsService({
    ...clientDeps,
    serverDb: null,
    clientDb: {},
    clientDoc: (_db: unknown, collection: string) => collection,
    clientGetDoc: async (collection: string) => ({
      exists: () => ["connections", "connections_secure"].includes(collection),
      data: () => collection === "connections" ? { threadsUserId: "123" } : { threadsAccessToken: "fixture" }
    }),
    clientGetDocs: async () => ({ docs: [] })
  });
  const result = await analytics.syncUserAnalytics("owner-a", { maxPosts: 2 });
  assert.equal(result.success, true);
  assert.equal(result.summary.postsDiscoveredCount, 2);
  assert.deepEqual(insightRequests, ["/v1.0/1/insights", "/v1.0/2/insights"]);
});
