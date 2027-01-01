import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import http from "node:http";
import { createThreadsWorksMcpRouter } from "../server/mcp/mcpHttpRouter";
import {
  FirestoreMcpDataAdapter,
  InMemoryMcpDataAdapter,
} from "../server/mcp/mcpDataAdapter";
import {
  FirestoreMcpOAuthPersistence,
  InMemoryMcpOAuthPersistence,
  McpOAuthService,
} from "../server/mcp/mcpAuthService";
import {
  FirestoreMcpApprovalStore,
  InMemoryMcpApprovalStore,
} from "../server/mcp/mcpApprovalService";
import {
  FirestoreMcpActivityLogger,
  FirestoreMcpRateLimiter,
  InMemoryMcpActivityLogger,
  InMemoryMcpRateLimiter,
} from "../server/mcp/mcpRateLimitAndAudit";
import { ALL_MCP_SCOPES } from "../shared/mcpTypes";
import { hasPreviewMcpTestPro, readMembershipAccess } from "../server/membershipAccessService";

/**
 * Shared transactional fake Firestore to test real FirestoreMcp* classes
 * across simulated server restarts and multiple Cloud Run instances.
 */
function createFakeFirestore() {
  const collections = new Map<string, Map<string, Record<string, any>>>();

  function getCol(name: string) {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name)!;
  }

  function makeDocRef(colName: string, id: string) {
    return {
      id,
      _colName: colName,
      async get() {
        const data = getCol(colName).get(id);
        return { id, exists: data !== undefined, data: () => (data ? structuredClone(data) : undefined) };
      },
      async set(payload: Record<string, any>, opts?: { merge?: boolean }) {
        const prev = opts?.merge ? getCol(colName).get(id) || {} : {};
        getCol(colName).set(id, structuredClone({ ...prev, ...payload }));
      },
      async update(patch: Record<string, any>) {
        const prev = getCol(colName).get(id);
        if (!prev) throw new Error(`Document ${colName}/${id} not found`);
        getCol(colName).set(id, structuredClone({ ...prev, ...patch }));
      },
      async delete() {
        getCol(colName).delete(id);
      },
    };
  }

  function makeQuery(colName: string, filters: Array<{ field: string; op: string; val: any }> = [], max = 500, sortField = "") {
    return {
      where(field: string, op: string, val: any) {
        return makeQuery(colName, [...filters, { field, op, val }], max);
      },
      limit(n: number) {
        return makeQuery(colName, filters, n, sortField);
      },
      orderBy(field: string, direction: string) {
        assert.equal(direction, "desc");
        return makeQuery(colName, filters, max, field);
      },
      async get() {
        const docs: any[] = [];
        const rows = Array.from(getCol(colName).entries());
        if (sortField) rows.sort((a, b) => String(b[1][sortField]).localeCompare(String(a[1][sortField])));
        for (const [id, data] of rows) {
          const match = filters.every((f) => (f.op === "==" ? data[f.field] === f.val : true));
          if (match) {
            docs.push({ id, exists: true, data: () => structuredClone(data) });
            if (docs.length >= max) break;
          }
        }
        return { empty: docs.length === 0, docs };
      },
    };
  }

  const db: any = {
    collection(colName: string) {
      return {
        doc(id?: string) {
          return makeDocRef(colName, id || `doc_${crypto.randomBytes(6).toString("hex")}`);
        },
        where(field: string, op: string, val: any) {
          return makeQuery(colName, [{ field, op, val }]);
        },
        limit(n: number) {
          return makeQuery(colName, [], n);
        },
        async get() {
          return makeQuery(colName).get();
        },
      };
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        async get(refOrQuery: any) {
          return refOrQuery.get();
        },
        set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
          const prev = opts?.merge ? getCol(ref._colName).get(ref.id) || {} : {};
          getCol(ref._colName).set(ref.id, structuredClone({ ...prev, ...data }));
        },
        update(ref: any, patch: Record<string, any>) {
          const prev = getCol(ref._colName).get(ref.id) || {};
          getCol(ref._colName).set(ref.id, structuredClone({ ...prev, ...patch }));
        },
        delete(ref: any) {
          getCol(ref._colName).delete(ref.id);
        },
      };
      return fn(tx);
    },
  };

  return { db, collections };
}

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function mcpRpc(baseUrl: string, token: string, method: string, params: Record<string, any> = {}, id = 1) {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

test("Fail-closed production guard: returns 503 when MCP_SERVER_ENABLED is unset OR Firestore is unavailable", async () => {
  const prev = process.env.MCP_SERVER_ENABLED;
  delete process.env.MCP_SERVER_ENABLED;
  try {
    const appDisabled = express();
    appDisabled.use(express.json());
    appDisabled.use(createThreadsWorksMcpRouter(null, null));
    await withServer(appDisabled, async (base) => {
      assert.equal((await fetch(`${base}/.well-known/oauth-protected-resource`)).status, 503);
      assert.equal((await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 503);
    });

    // Even when forceEnabled=true, missing Firestore without explicit test doubles MUST fail closed (503)
    const appNoDb = express();
    appNoDb.use(express.json());
    appNoDb.use(createThreadsWorksMcpRouter(null, null, { forceEnabled: true }));
    await withServer(appNoDb, async (base) => {
      assert.equal((await fetch(`${base}/.well-known/oauth-protected-resource`)).status, 503);
    });
  } finally {
    if (prev !== undefined) process.env.MCP_SERVER_ENABLED = prev;
  }
});

test("Phase 2 Firestore Persistence: multi-instance consistency, website Content Library sync, real analytics, and independent user approval", async () => {
  const { db, collections } = createFakeFirestore();

  // Seed realistic production Firestore documents
  await db.collection("users").doc("u_pro").set({
    displayName: "Douglas Henke",
    niche: "Meta Threads Growth",
    audience: "Creators",
    offer: "ThreadsWorks",
    writingStyle: "Direct, practical",
    isPro: true,
    subscriptionActive: true,
  });
  await db.collection("connections").doc("u_pro").set({
    connectionStatus: "connected",
    threadsUsername: "contentpaysyou",
  });
  await db.collection("analytics_account").doc("u_pro").set({
    followersCount: 1240,
    views: 48200,
    likes: 1930,
    replies: 412,
    reposts: 185,
  });
  await db.collection("analytics_sync_state").doc("u_pro").set({
    lastSyncedAt: "2026-12-29T04:00:00.000Z",
  });

  const makeInstance = () => {
    const app = express();
    app.use(express.json());
    app.use(
      createThreadsWorksMcpRouter(db, null, {
        forceEnabled: true,
        baseUrl: "https://threadsworks.com",
        verifyFirebaseToken: async (tok) => {
          if (tok === "fb_pro") return { uid: "u_pro", email: "pro@example.com" };
          if (tok === "fb_other") return { uid: "u_other", email: "other@example.com" };
          return null;
        },
      })
    );
    return app;
  };

  // Simulate TWO separate Cloud Run instances sharing the same Firestore DB
  await withServer(makeInstance(), async (instanceA) => {
    await withServer(makeInstance(), async (instanceB) => {
      // 1. Register OAuth client on Instance A
      const reg = await (
        await fetch(`${instanceA}/oauth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client_name: "ChatGPT",
            redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
          }),
        })
      ).json();

      // 2. Authorize on Instance A, approve on Instance B, exchange PKCE code on Instance B!
      const verifier = crypto.randomBytes(32).toString("base64url");
      const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
      // A permitted host is not a substitute for the client's registered redirect URI.
      for (const redirectUri of [
        "https://chatgpt.com/unregistered_callback",
        "https://chat.openai.com/connector_platform_oauth_redirect",
        "https://chatgpt.com/connector_platform_oauth_redirect?extra=1",
      ]) {
        const rejected = await fetch(
          `${instanceA}/oauth/authorize?client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${challenge}&code_challenge_method=S256`,
          { redirect: "manual" }
        );
        if (rejected.status !== 400 || rejected.headers.has("location")) {
          throw new Error("Unregistered OAuth redirect URI was not rejected");
        }
      }
      const authRes = await fetch(
        `${instanceA}/oauth/authorize?client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(
          "https://chatgpt.com/connector_platform_oauth_redirect"
        )}&scope=${encodeURIComponent(ALL_MCP_SCOPES.join(" "))}&state=s1&code_challenge=${challenge}&code_challenge_method=S256`,
        { redirect: "manual" }
      );
      const reqId = new URL(authRes.headers.get("location") || "", "https://threadsworks.com").searchParams.get("oauth_request") || "";

      const approve = await (
        await fetch(`${instanceB}/api/mcp/oauth/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer fb_pro" },
          body: JSON.stringify({ requestId: reqId, approvedScopes: ALL_MCP_SCOPES }),
        })
      ).json();

      const tokRes = await (
        await fetch(`${instanceB}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: approve.code,
            client_id: reg.client_id,
            redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
            code_verifier: verifier,
          }),
        })
      ).json();
      const refresh = (base: string, token: string, clientId = reg.client_id) =>
        fetch(`${base}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token, client_id: clientId }),
        });
      assert.equal((await refresh(instanceA, tokRes.refresh_token, "wrong-client")).status, 400);
      const rotatedResponse = await refresh(instanceA, tokRes.refresh_token);
      assert.equal(rotatedResponse.status, 200);
      const rotated = await rotatedResponse.json();
      assert.notEqual(rotated.access_token, tokRes.access_token);
      assert.notEqual(rotated.refresh_token, tokRes.refresh_token);
      assert.equal(rotated.scope, tokRes.scope);
      assert.equal((await refresh(instanceB, tokRes.refresh_token)).status, 400);
      const accessToken = rotated.access_token as string;
      assert.ok(accessToken.startsWith("tw_mcp_"));

      // 3. Save draft on Instance A -> verify canonical website Content Library doc exists in Firestore `posts`
      const saveRes = await mcpRpc(instanceA, accessToken, "tools/call", {
        name: "save_draft",
        arguments: {
          title: "Consistent Threads System",
          text: "Write 4 posts from 1 customer question.",
          idempotencyKey: "fs-draft-1",
        },
      });
      const saved = JSON.parse(saveRes.body.result.content[0].text).draft;
      assert.equal(saved.userId, undefined);
      assert.equal(saved.idempotencyKey, undefined);
      const rawFirestorePost = collections.get("posts")?.get(saved.id);
      assert.ok(rawFirestorePost, "Draft must persist in production Firestore `posts` collection");
      assert.equal(rawFirestorePost.status, "Draft");
      assert.equal(rawFirestorePost.stage, "draft");
      assert.equal(rawFirestorePost.singlePost, "Write 4 posts from 1 customer question.");

      // Idempotent duplicate on Instance B returns same draft without duplicating
      const dupRes = await mcpRpc(instanceB, accessToken, "tools/call", {
        name: "save_draft",
        arguments: {
          title: "Consistent Threads System",
          text: "Write 4 posts from 1 customer question.",
          idempotencyKey: "fs-draft-1",
        },
      });
      assert.equal(JSON.parse(dupRes.body.result.content[0].text).deduplicated, true);

      // 4. Real verified analytics on Instance B (actual followers, views, dataFreshness)
      const analyticsRes = await mcpRpc(instanceB, accessToken, "tools/call", {
        name: "get_analytics",
        arguments: {},
      });
      const analytics = JSON.parse(analyticsRes.body.result.content[0].text);
      assert.equal(analytics.verifiedMetaSyncAvailable, true);
      assert.equal(analytics.accountMetrics.followersCount, 1240);
      assert.equal(analytics.dataFreshness, "2026-12-29T04:00:00.000Z");

      // 5. Independent user confirmation enforcement across Instance A -> Instance B
      const previewRes = await mcpRpc(instanceA, accessToken, "tools/call", {
        name: "preview_schedule",
        arguments: {
          action: "schedule_posts",
          posts: [{ postId: saved.id, text: saved.text, scheduledFor: "2027-02-01T15:00:00.000Z" }],
        },
      });
      const previewData = JSON.parse(previewRes.body.result.content[0].text);
      assert.ok(previewData.confirmationUrl.includes("/connect?approve_action="));

      // Calling schedule_posts with ONLY preview token MUST FAIL (APPROVAL_NOT_CONFIRMED_BY_USER)
      const unconfirmedAttempt = await mcpRpc(instanceB, accessToken, "tools/call", {
        name: "schedule_posts",
        arguments: {
          approvalToken: previewData.approvalToken,
          posts: [{ postId: saved.id, text: saved.text, scheduledFor: "2027-02-01T15:00:00.000Z" }],
        },
      });
      assert.equal(unconfirmedAttempt.body.result.isError, true);
      assert.ok(unconfirmedAttempt.body.result.content[0].text.includes("APPROVAL_NOT_CONFIRMED_BY_USER"));

      // Another user cannot confirm u_pro's approval (403)
      const wrongUserConfirm = await fetch(`${instanceB}/api/mcp/approvals/${previewData.approvalToken}/confirm`, {
        method: "POST",
        headers: { Authorization: "Bearer fb_other" },
      });
      assert.equal(wrongUserConfirm.status, 403);

      // Owner independently confirms on Instance B
      const ownerConfirm = await fetch(`${instanceB}/api/mcp/approvals/${previewData.approvalToken}/confirm`, {
        method: "POST",
        headers: { Authorization: "Bearer fb_pro" },
      });
      assert.equal(ownerConfirm.status, 200);

      // Revoking on Instance B immediately blocks Instance A (401)
      await fetch(`${instanceB}/oauth/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: accessToken }),
      });
      const blockedOnA = await mcpRpc(instanceA, accessToken, "tools/list", {}, 5);
      assert.equal(blockedOnA.status, 401);
    });
  });

  // Verify FirestoreMcpDataAdapter does NOT inherit from InMemoryMcpDataAdapter
  const fsAdapter = new FirestoreMcpDataAdapter(db);
  assert.equal(fsAdapter instanceof InMemoryMcpDataAdapter, false);
});

test("Isolated unit tests: legacy tools and consent prompt, Free 15/mo limit, independent confirmation, single-use replay & cross-account isolation", async () => {
  const adapter = new InMemoryMcpDataAdapter();
  adapter.seedUser("u_free", { isPro: false, generatedThisMonth: 14 });
  adapter.seedUser("u_pro", { isPro: true, profile: { threadsConnected: true, threadsUsername: "creator" }, generatedThisMonth: 0 });

  const oauthService = new McpOAuthService(new InMemoryMcpOAuthPersistence());
  const approvals = new InMemoryMcpApprovalStore();
  const rateLimiter = new InMemoryMcpRateLimiter(60, 60_000);
  const activityLogger = new InMemoryMcpActivityLogger();

  const app = express();
  app.use(express.json());
  app.use(
    createThreadsWorksMcpRouter(null, null, {
      forceEnabled: true,
      adapter,
      oauthService,
      approvals,
      rateLimiter,
      activityLogger,
      verifyFirebaseToken: async (tok) =>
        tok === "fb_free" ? { uid: "u_free", email: "free@example.com" } : { uid: "u_pro", email: "pro@example.com" },
    })
  );

  await withServer(app, async (base) => {
    const reg = await (
      await fetch(`${base}/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "ChatGPT",
          redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
        }),
      })
    ).json();

    async function getToken(fb: string, requested: string[] = [...ALL_MCP_SCOPES], approved = requested) {
      const verifier = crypto.randomBytes(32).toString("base64url");
      const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
      const r = await fetch(
        `${base}/oauth/authorize?client_id=${reg.client_id}&redirect_uri=${encodeURIComponent(
          "https://chatgpt.com/connector_platform_oauth_redirect"
        )}&scope=${encodeURIComponent(requested.join(" "))}&code_challenge=${challenge}&code_challenge_method=S256`,
        { redirect: "manual" }
      );
      const reqId = new URL(r.headers.get("location") || "", "https://threadsworks.com").searchParams.get("oauth_request") || "";
      const appr = await (
        await fetch(`${base}/api/mcp/oauth/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${fb}` },
          body: JSON.stringify({ requestId: reqId, approvedScopes: approved }),
        })
      ).json();
      if (appr.error) return "";
      const t = await (
        await fetch(`${base}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: appr.code,
            client_id: reg.client_id,
            redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
            code_verifier: verifier,
          }),
        })
      ).json();
      return t.access_token as string;
    }

    const freeTok = await getToken("fb_free");
    const proTok = await getToken("fb_pro");

    assert.equal(await getToken("fb_free", ["drafts:read"], ["drafts:write"]), "");
    assert.equal(await getToken("fb_free", ["drafts:read"], []), "");
    const reader = await getToken("fb_free", ["drafts:read", "drafts:write"], ["drafts:read"]);
    const visible = (await mcpRpc(base, reader, "tools/list")).body.result.tools;
    assert.deepEqual(visible.map((t: any) => t.name), ["list_drafts"]);
    const denied = await mcpRpc(base, reader, "tools/call", {
      name: "save_draft", arguments: { title: "No", text: "No write grant" },
    });
    assert.ok(denied.body.error || denied.body.result?.isError);

    // Legacy tools plus a challenge-only native preview
    const tools = (await mcpRpc(base, proTok, "tools/list")).body.result.tools.map((t: any) => t.name).sort();
    assert.equal(tools.length, 13);
    assert.ok(tools.includes("preview_native_schedule"));
    assert.ok(!tools.includes("schedule_posts_native"));

    // Creator accounts receive identical native capabilities when authorized; entitlements remain separate.
    const nativeScopes = [...ALL_MCP_SCOPES, "schedule:native"];
    const nativeFree = await getToken("fb_free", nativeScopes);
    const nativePro = await getToken("fb_pro", nativeScopes);
    const nativeToolNames = async (token: string) => (await mcpRpc(base, token, "tools/list")).body.result.tools.map((t: any) => t.name).sort();
    assert.deepEqual(await nativeToolNames(nativeFree), await nativeToolNames(nativePro));
    assert.ok((await nativeToolNames(nativeFree)).includes("schedule_posts_native"));

    // Free user blocked at 14/15 when asking for 3 posts
    const genFail = await mcpRpc(base, freeTok, "tools/call", {
      name: "generate_posts",
      arguments: { topic: "Threads tips", count: 3 },
    });
    assert.equal(genFail.body.result.isError, true);

    // Unexpected provider errors must not leak secrets.
    const originalGenerate = adapter.generatePosts.bind(adapter);
    adapter.generatePosts = async () => { throw new Error("PRIVATE_PROVIDER_SECRET_TEST"); };
    const unexpected = await mcpRpc(base, proTok, "tools/call", {
      name: "generate_posts", arguments: { topic: "Security regression", count: 1 },
    });
    assert.equal(unexpected.body.result.isError, true);
    assert.ok(!JSON.stringify(unexpected.body).includes("PRIVATE_PROVIDER_SECRET_TEST"));
    adapter.generatePosts = originalGenerate;

    // Pro user previews -> confirms -> schedules -> cannot replay consumed token
    const slot = "2027-03-10T16:00:00.000Z";
    const prev = await mcpRpc(base, proTok, "tools/call", {
      name: "preview_schedule",
      arguments: { action: "schedule_posts", posts: [{ text: "Approved post", scheduledFor: slot }] },
    });
    const token = JSON.parse(prev.body.result.content[0].text).approvalToken;
    const details = await approvals.getForUser("u_pro", token);
    assert.deepEqual(details?.approvalPayload, { posts: [{ postId: "", text: "Approved post", threadParts: ["Approved post"], scheduledFor: slot }], timeZone: "UTC", conflicts: [], destination: { threadsUsername: "creator", threadsUserId: "" } });
    assert.equal(await approvals.getForUser("u_free", token), null);

    await fetch(`${base}/api/mcp/approvals/${token}/confirm`, {
      method: "POST",
      headers: { Authorization: "Bearer fb_pro" },
    });

    const okSched = await mcpRpc(base, proTok, "tools/call", {
      name: "schedule_posts",
      arguments: { approvalToken: token, posts: [{ text: "Approved post", scheduledFor: slot }] },
    });
    assert.equal(okSched.body.result.isError, false);

    const replay = await mcpRpc(base, proTok, "tools/call", {
      name: "schedule_posts",
      arguments: { approvalToken: token, posts: [{ text: "Approved post", scheduledFor: slot }] },
    });
    assert.equal(replay.body.result.isError, true);
    assert.ok(replay.body.result.content[0].text.includes("APPROVAL_ALREADY_USED"));
    const call = (name: string, args: object) => mcpRpc(base, proTok, "tools/call", { name, arguments: args });
    const timeZone = "America/Los_Angeles";
    const batch = Array.from({ length: 51 }, (_, i) => ({
      text: "Calendar post " + i, scheduledFor: new Date(Date.now() + (1000 + i) * 3600000).toISOString(),
    }));
    let approvalToken = "";
    for (const size of [1, 10, 41, 50]) {
      const response = await call("preview_schedule", { posts: batch.slice(0, size), timeZone });
      const data = response.body.result.structuredContent;
      assert.equal(data.proposedPosts.length, size);
      assert.deepEqual(data.conflicts, []);
      approvalToken = data.approvalToken;
      assert.equal(new URL(data.confirmationUrl).searchParams.get("approve_action"), approvalToken);
    }
    const posts = batch.slice(0, 50);
    for (const invalid of [batch, [posts[0], { ...posts[1], text: posts[0].text }]]) {
      const rejected = await call("preview_schedule", { posts: invalid, timeZone });
      assert.ok(rejected.body.error || rejected.body.result.isError);
    }
    const run = (changes = {}) => call("schedule_posts", { posts, timeZone, approvalToken, ...changes });
    assert.equal((await run()).body.result.isError, true);
    assert.equal((await approvals.confirmByUser("u_free", approvalToken)).ok, false);
    assert.equal((await approvals.confirmByUser("u_pro", approvalToken)).ok, true);
    for (const changes of [{ timeZone: "UTC" }, { posts: posts.slice(1) },
      { posts: [...posts.slice(0, 49), { ...posts[49], text: "Changed" }] },
      { posts: [...posts.slice(0, 49), { ...posts[49], scheduledFor: batch[50].scheduledFor }] }]) {
      assert.equal((await run(changes)).body.result.isError, true);
    }
    const results = await Promise.all([run(), run()]);
    assert.equal(results.filter(r => !r.body.result.isError).length, 1);
    const calendar = await adapter.getCalendar("u_pro");
    assert.equal(calendar.length, 51);
    assert.equal(new Set(calendar.map(p => p.id)).size, 51);
    assert.ok(posts.every(p => calendar.some(row => row.text === p.text && row.scheduledFor === p.scheduledFor)));
    const collision = (await call("preview_schedule", { posts, timeZone })).body.result.structuredContent;
    assert.ok(collision.conflicts.length >= 50);
    assert.equal((await approvals.confirmByUser("u_pro", collision.approvalToken)).ok, false);
    const expired = await approvals.issue("u_pro", "schedule_posts", { posts }, "Expired", -1);
    assert.equal((await approvals.confirmByUser("u_pro", expired.approvalToken)).errorCode, "APPROVAL_EXPIRED");

  });
});

test("Draft retries, recent results and edits respect the website publishing state", async () => {
  const { db } = createFakeFirestore();
  const a = new FirestoreMcpDataAdapter(db);
  const b = new FirestoreMcpDataAdapter(db);
  const input = { title: "Thread", text: "Start", threadParts: ["Start", "Reply"], idempotencyKey: "same" };
  for (let i = 0; i < 105; i++) {
    await db.collection("posts").doc("old" + i).set({ userId: "u", status: "Draft", updatedAt: "2020-01-01" });
  }
  const saved = await a.saveDraft("u", input);
  const id = saved.draft.id;
  assert.equal((await b.listDrafts("u", 1))[0].id, id);
  assert.equal((await b.saveDraft("u", input)).draft.id, id);
  await assert.rejects(b.saveDraft("u", { ...input, title: "Another" }));
  assert.equal(await a.updateDraft("other", id, { text: "No" }), null);
  assert.deepEqual((await b.updateDraft("u", id, { text: "New" }))?.threadParts, ["New", "Reply"]);
  const ref = db.collection("posts").doc(id);
  for (const status of ["Scheduled", "Publishing", "Published", "Canceled", "Unknown"]) {
    await ref.update({ status });
    assert.equal(await a.updateDraft("u", id, { text: "No" }), null);
    await assert.rejects(b.saveDraft("u", input));
  }
  await ref.update({ status: "Draft", scheduledFor: "2030-01-01T12:00:00Z" });
  assert.equal(await a.updateDraft("u", id, { text: "No" }), null);
  assert.equal((await ref.get()).data().singlePost, "New");
});

test("OAuth refresh rejects concurrent replay, expired credentials and revoked connections", async () => {
  const store = new InMemoryMcpOAuthPersistence();
  const oauth = new McpOAuthService(store);
  const raw = "tw_mcpr_test_refresh";
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  const token = {
    connectionId: "refresh-test", uid: "owner", clientId: "client",
    clientName: "Test", platform: "custom" as const,
    scopes: ["profile:read" as const], accessTokenHash: "old-access",
    refreshTokenHash: hash, revoked: false, createdAt: new Date().toISOString(),
    lastUsedAt: null, expiresAtMs: Date.now() - 1000,
    refreshExpiresAtMs: Date.now() + 60000,
  };
  await store.saveToken(token);
  const results = await Promise.all([
    oauth.exchangeRefreshToken({ refreshToken: raw, clientId: "client" }),
    oauth.exchangeRefreshToken({ refreshToken: raw, clientId: "client" }),
  ]);
  assert.equal(results.filter(r => r.ok).length, 1);
  const winner = results.find(r => r.ok);
  assert.ok(winner && winner.ok);
  assert.equal(await oauth.disconnectConnection("other", token.connectionId), false);
  assert.equal(await oauth.disconnectConnection("owner", token.connectionId), true);
  assert.equal((await oauth.exchangeRefreshToken({ refreshToken: winner.refreshToken, clientId: "client" })).ok, false);
  await store.saveToken({ ...token, refreshExpiresAtMs: Date.now() - 1000 });
  assert.equal((await oauth.exchangeRefreshToken({ refreshToken: raw, clientId: "client" })).ok, false);
});


test("Shared Cloud Run Preview fails closed, uses its tagged issuer, and isolates test account credentials and publishing", async () => {
  const { db, collections } = createFakeFirestore();
  const previewUrl = "https://preview---threadsworks-w6rbim5tsa-uw.a.run.app";
  const makeApp = (uids?: string[], baseUrl = previewUrl) => {
    const app = express();
    app.use(express.json());
    app.use(createThreadsWorksMcpRouter(db, null, {
      forceEnabled: true,
      baseUrl,
      previewTestUids: uids,
      verifyFirebaseToken: async (token) => ({ uid: token }),
    }));
    return app;
  };
  for (const [uids, issuer] of [[[], previewUrl], [["test_uid"], "https://threadsworks.com"]] as const) {
    await withServer(makeApp([...uids], issuer), async (base) => {
      assert.equal((await fetch(base + "/.well-known/oauth-protected-resource/mcp")).status, 503);
    });
  }

  await withServer(makeApp(["test_uid"]), async (base) => {
    const metadata = await (await fetch(base + "/.well-known/oauth-protected-resource/mcp")).json();
    assert.equal(metadata.resource, previewUrl + "/mcp");
    assert.deepEqual(metadata.authorization_servers, [previewUrl]);
    const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
    const regRes = await fetch(base + "/oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [redirectUri] }),
    });
    assert.equal(regRes.status, 201);
    const reg = await regRes.json();
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    const authorize = await fetch(base + "/oauth/authorize?" + new URLSearchParams({
      client_id: reg.client_id, redirect_uri: redirectUri,
      scope: ALL_MCP_SCOPES.join(" "), state: "preview-test",
      code_challenge: challenge, code_challenge_method: "S256",
    }), { redirect: "manual" });
    assert.equal(authorize.status, 302);
    const requestId = new URL(authorize.headers.get("location")!, base).searchParams.get("oauth_request");
    assert.ok(requestId);
    const approve = (uid: string) => fetch(base + "/api/mcp/oauth/approve", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + uid },
      body: JSON.stringify({ requestId, approvedScopes: ALL_MCP_SCOPES }),
    });
    assert.equal((await approve("customer_uid")).status, 401);
    const approvedRes = await approve("test_uid");
    assert.equal(approvedRes.status, 200);
    const approved = await approvedRes.json();
    const tokenResponse = await fetch(base + "/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code", code: approved.code, client_id: reg.client_id,
        redirect_uri: redirectUri, code_verifier: verifier,
      }),
    });
    assert.equal(tokenResponse.status, 200);
    const token = await tokenResponse.json();
    const tools = (await mcpRpc(base, token.access_token, "tools/list")).body.result.tools.map((t: any) => t.name);
    assert.equal(tools.length, 10);
    assert.ok(!tools.includes("preview_native_schedule"));
    assert.ok(tools.includes("preview_schedule"));
    assert.ok(!tools.includes("schedule_posts"));
    assert.ok(!tools.includes("cancel_schedule"));
    assert.ok(!tools.includes("schedule_posts_native"));
    assert.ok(!tools.includes("cancel_schedule_native"));
    assert.ok(collections.get("mcp_preview_oauth_tokens")?.size);
    await withServer(makeApp(undefined, "https://threadsworks.com"), async (production) => {
      assert.equal((await mcpRpc(production, token.access_token, "tools/list")).status, 401);
    });
    await withServer(makeApp(["other_test_uid"]), async (changed) => {
      assert.equal((await mcpRpc(changed, token.access_token, "tools/list")).status, 401);
      const refresh = await fetch(changed + "/oauth/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token.refresh_token, client_id: reg.client_id }),
      });
      assert.equal(refresh.status, 400);
    });
  });
});


test("Dedicated Preview test Pro is isolated from production and does not confer founder access", async () => {
  const env = { THREADSWORKS_DISABLE_BACKGROUND_WORKERS: "1", MCP_SERVER_ENABLED: "true",
    MCP_PUBLIC_BASE_URL: "https://preview---threadsworks-w6rbim5tsa-uw.a.run.app",
    MCP_PREVIEW_TEST_UIDS: "test_uid", CONTENTPAYS_FOUNDER_UID: "founder_uid" };
  assert.equal(hasPreviewMcpTestPro("test_uid", env), true);
  assert.equal(hasPreviewMcpTestPro("other_uid", env), false);
  assert.equal(hasPreviewMcpTestPro("founder_uid", { ...env, MCP_PREVIEW_TEST_UIDS: "founder_uid" }), false);
  assert.equal(hasPreviewMcpTestPro("test_uid", { ...env, THREADSWORKS_DISABLE_BACKGROUND_WORKERS: "0" }), false);
  assert.equal(hasPreviewMcpTestPro("test_uid", { ...env, MCP_PUBLIC_BASE_URL: "https://threadsworks.com" }), false);
  const { db } = createFakeFirestore();
  const membership = await readMembershipAccess(db, "test_uid", undefined, env);
  assert.deepEqual(membership.planIds, ["threadsworks-pro"]);
  assert.equal(membership.isOwner, false);
  assert.ok(membership.appIds.includes("threadsworks"));
});

test("Founder MCP pilot checks entitlement on OAuth approval, token exchange and every MCP call", async () => {
  const { db } = createFakeFirestore();
  let verifiedFounder = true;
  const app = express();
  app.use(express.json());
  app.use(createThreadsWorksMcpRouter(db, null, {
    forceEnabled: true, baseUrl: "https://threadsworks.com", founderOnly: true,
    verifyFirebaseToken: async token => ({ uid: token }),
    verifyFounderEntitlement: async uid => verifiedFounder && uid === "founder_uid",
  }));
  await withServer(app, async base => {
    const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
    const regResponse = await fetch(base + "/oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [redirectUri] }),
    });
    assert.equal(regResponse.status, 201);
    const reg = await regResponse.json();
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    const authorize = await fetch(base + "/oauth/authorize?" + new URLSearchParams({
      client_id: reg.client_id, redirect_uri: redirectUri,
      scope: ALL_MCP_SCOPES.join(" "), state: "founder-test",
      code_challenge: challenge, code_challenge_method: "S256",
    }), { redirect: "manual" });
    assert.equal(authorize.status, 302);
    const requestId = new URL(authorize.headers.get("location")!, base).searchParams.get("oauth_request");
    const approve = (uid: string) => fetch(base + "/api/mcp/oauth/approve", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + uid },
      body: JSON.stringify({ requestId, approvedScopes: ALL_MCP_SCOPES }),
    });
    assert.equal((await approve("customer_uid")).status, 401);
    const approvedRes = await approve("founder_uid");
    assert.equal(approvedRes.status, 200);
    const approved = await approvedRes.json();
    const exchange = await fetch(base + "/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: approved.code, client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier }),
    });
    assert.equal(exchange.status, 200);
    const token = await exchange.json();
    const tools = (await mcpRpc(base, token.access_token, "tools/list")).body.result.tools.map((t: any) => t.name);
    assert.ok(tools.includes("schedule_posts"));
    assert.ok(tools.includes("cancel_schedule"));
    verifiedFounder = false;
    assert.equal((await mcpRpc(base, token.access_token, "tools/list")).status, 401);
    const refresh = await fetch(base + "/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: token.refresh_token, client_id: reg.client_id }),
    });
    assert.equal(refresh.status, 400);
  });
});


test("Explicit ChatGPT OAuth native grant exposes host-confirmed writes only to founder and retains legacy approval", async () => {
  const adapter = new InMemoryMcpDataAdapter();
  adapter.seedUser("founder_uid", { isBundle: true, profile: { threadsConnected: true, threadsUsername: "founder" } });
  const approvals = new InMemoryMcpApprovalStore();
  const oauthService = new McpOAuthService(new InMemoryMcpOAuthPersistence(), uid => uid === "founder_uid");
  const app = express();
  app.use(express.json());
  app.use(createThreadsWorksMcpRouter(null, null, {
    forceEnabled: true, baseUrl: "https://threadsworks.com", founderOnly: true,
    verifyFounderEntitlement: async uid => uid === "founder_uid",
    verifyFirebaseToken: async token => ({ uid: token }),
    oauthService, adapter, approvals,
    // Test fixture only: allow 50 individual cancellation RPCs without waiting a minute.
    rateLimiter: new InMemoryMcpRateLimiter(120, 60_000),
    activityLogger: new InMemoryMcpActivityLogger(),
  }));
  await withServer(app, async base => {
    const callback = "https://chatgpt.com/connector/oauth/7NiVcNRM99Cv";
    const otherCallback = "https://chatgpt.com/connector/oauth/other-app";
    const reg = await (await fetch(base + "/oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [callback, otherCallback, callback + "/"] }),
    })).json();
    const requested = [...ALL_MCP_SCOPES, "schedule:native"];
    // Both registration and the separate exact native allowlist must match.
    for (const [clientId, redirectUri] of [
      [reg.client_id, otherCallback], [reg.client_id, callback + "/"],
      ["threadsworks-chatgpt", callback],
    ]) {
      const rejected = await oauthService.createPendingAuthorization({
        clientId, redirectUri, scope: requested.join(" "),
        codeChallenge: crypto.randomBytes(32).toString("base64url"), codeChallengeMethod: "S256",
      });
      assert.equal(rejected.ok, false);
    }
    async function connect(approvedScopes: string[]) {
      const verifier = crypto.randomBytes(32).toString("base64url");
      const codeChallenge = crypto.createHash("sha256").update(verifier).digest("base64url");
      const auth = await fetch(base + "/oauth/authorize?" + new URLSearchParams({
        client_id: reg.client_id, redirect_uri: callback, scope: requested.join(" "),
        code_challenge: codeChallenge, code_challenge_method: "S256",
      }), { redirect: "manual" });
      assert.equal(auth.status, 302);
      const requestId = new URL(auth.headers.get("location")!, base).searchParams.get("oauth_request");
      const approval = await fetch(base + "/api/mcp/oauth/approve", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer founder_uid" },
        body: JSON.stringify({ requestId, approvedScopes }),
      });
      if (!approval.ok) return null;
      const { code, redirectUrl } = await approval.json();
      assert.equal(redirectUrl.split("?")[0], callback);
      const token = await fetch(base + "/oauth/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: callback, code_verifier: verifier }),
      });
      assert.equal(token.status, 200);
      return (await token.json()).access_token as string;
    }
    assert.equal(await connect(["schedule:native"]), null);
    const legacy = (await connect([...ALL_MCP_SCOPES]))!;
    const plainTools = (await mcpRpc(base, legacy, "tools/list")).body.result.tools;
    assert.ok(!plainTools.some((t: any) => t.name === "schedule_posts_native"));
    assert.ok(!plainTools.some((t: any) => t.name === "cancel_schedule_native"));
    const entry = plainTools.find((t: any) => t.name === "preview_native_schedule");
    assert.deepEqual(entry.securitySchemes, [{ type: "oauth2", scopes: ["schedule:write", "schedule:native"] }]);
    assert.deepEqual(entry._meta.securitySchemes, entry.securitySchemes);
    const proposal = { timeZone: "UTC", posts: [{ text: "Private preview", scheduledFor: new Date(Date.now() + 3600000).toISOString() }] };
    const challenge = (await mcpRpc(base, legacy, "tools/call", {
      name: "preview_native_schedule", arguments: proposal,
    })).body.result;
    assert.equal(challenge.isError, true);
    const header = challenge._meta["mcp/www_authenticate"][0];
    assert.match(header, /error="insufficient_scope"/);
    assert.match(header, /error_description="[^"]+"/);
    assert.match(header, /scope="schedule:write schedule:native"/);
    assert.ok(header.includes("/.well-known/oauth-protected-resource/mcp"));
    assert.doesNotMatch(JSON.stringify(challenge), /Private preview|approvalToken|confirmationUrl/);
    const refused = await mcpRpc(base, legacy, "tools/call", {
      name: "schedule_posts_native", arguments: { ...proposal, threadsUsername: "founder" },
    });
    assert.ok(refused.body.error || refused.body.result.isError);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 0);
    const token = (await connect(requested))!;
    const tools = (await mcpRpc(base, token, "tools/list")).body.result.tools;
    const scheduleTool = tools.find((t: any) => t.name === "schedule_posts_native");
    for (const name of ["preview_schedule", "schedule_posts", "preview_native_schedule", "schedule_posts_native"]) {
      assert.equal(tools.find((t: any) => t.name === name).inputSchema.properties.posts.maxItems, 50);
    }
    // Tool descriptors inform the host's approval policy; these tests do not
    // assert that a particular ChatGPT client rendered an approval card.
    assert.equal(scheduleTool.annotations.readOnlyHint, false);
    assert.equal(scheduleTool.annotations.destructiveHint, true);
    assert.equal(scheduleTool.annotations.openWorldHint, true);
    const cancelTool = tools.find((t: any) => t.name === "cancel_schedule_native");
    assert.equal(cancelTool.annotations.readOnlyHint, false);
    assert.equal(cancelTool.annotations.destructiveHint, true);
    assert.equal(cancelTool.annotations.openWorldHint, false);
    const previewTool = tools.find((t: any) => t.name === "preview_native_schedule");
    assert.equal(previewTool.annotations.readOnlyHint, true);
    assert.equal(previewTool.annotations.destructiveHint, false);
    assert.equal(previewTool.annotations.openWorldHint, false);
    for (const tool of [scheduleTool, cancelTool, previewTool]) {
      assert.deepEqual(tool.securitySchemes, [{ type: "oauth2", scopes: ["schedule:write", "schedule:native"] }]);
      assert.deepEqual(tool._meta.securitySchemes, tool.securitySchemes);
    }

    const future = new Date(Date.now() + 24 * 3600_000);
    future.setUTCSeconds(0, 0);
    const posts = [
      { text: "First exact post", scheduledFor: future.toISOString() },
      { text: "Second exact post", scheduledFor: new Date(future.getTime() + 83 * 60_000).toISOString() },
    ];
    const call = (name: string, arguments_: Record<string, unknown>) => mcpRpc(base, token, "tools/call", { name, arguments: arguments_ });
    const preview = await call("preview_native_schedule", { posts, timeZone: "UTC" });
    assert.equal(preview.body.result.isError, false);
    assert.ok(!preview.body.result.structuredContent.confirmationUrl);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 0);
    const args = { posts, timeZone: "UTC", threadsUsername: "founder" };
    const mismatch = await call("schedule_posts_native", { ...args, threadsUsername: "other" });
    assert.equal(mismatch.body.result.isError, true);
    const scheduled = await call("schedule_posts_native", args);
    assert.equal(scheduled.body.result.isError, false);
    const rows = scheduled.body.result.structuredContent.scheduled;
    assert.deepEqual(rows.map((p: any) => p.scheduledFor), posts.map(p => p.scheduledFor));
    const replay = await call("schedule_posts_native", args);
    assert.equal(replay.body.result.structuredContent.deduplicated, true);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 2);
    const conflict = await call("schedule_posts_native", { ...args, posts: [{ ...posts[0], text: "Collision" }] });
    assert.equal(conflict.body.result.isError, true);
    const target = { postId: rows[0].id, scheduledFor: rows[0].scheduledFor, threadParts: rows[0].threadParts };
    assert.equal((await call("cancel_schedule_native", { ...target, threadParts: ["Changed"] })).body.result.isError, true);
    assert.equal((await call("cancel_schedule_native", target)).body.result.isError, false);
    assert.equal((await call("get_post_status", { postId: target.postId })).body.result.structuredContent.post.status, "draft");
    assert.equal((await call("get_post_status", { postId: rows[1].id })).body.result.structuredContent.publicationReceiptAvailable, false);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 1);
    const bulk = Array.from({ length: 50 }, (_, i) => ({
      text: "Native " + i, scheduledFor: new Date(future.getTime() + (100 + i) * 60000).toISOString(),
    }));
    const plan = await call("preview_native_schedule", { posts: bulk, timeZone: "UTC" });
    assert.deepEqual(plan.body.result.structuredContent.conflicts, []);
    // No write call after the preview (as when the host denies approval).
    assert.equal((await adapter.getCalendar("founder_uid")).length, 1);
    const receipt = await call("schedule_posts_native", { ...args, posts: bulk });
    const bulkRows = receipt.body.result.structuredContent.scheduled;
    assert.equal(bulkRows.length, 50);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 51);
    assert.equal(new Set(bulkRows.map((p: any) => p.id)).size, 50);
    assert.deepEqual(bulkRows.map((p: any) => p.scheduledFor), bulk.map(p => p.scheduledFor));
    // Native cancellation is one post per call, not an atomic batch endpoint.
    for (const row of bulkRows) {
      const result = await call("cancel_schedule_native", {
        postId: row.id, scheduledFor: row.scheduledFor, threadParts: row.threadParts,
      });
      assert.equal(result.body.result.isError, false);
      const canceled = await adapter.getPostById("founder_uid", row.id);
      assert.equal(canceled?.status, "draft");
      assert.equal(canceled?.scheduledFor, null);
      assert.deepEqual(canceled?.threadParts, row.threadParts);
    }
    assert.equal((await adapter.getCalendar("founder_uid")).length, 1);
  });
});


test("Public MCP activation offers creator parity and denies disabled accounts", async () => {
  const { db } = createFakeFirestore();
  const active = new Set(["founder_uid", "creator_uid"]);
  const makeApp = (founderOnly = false) => {
    const app = express();
    app.use(express.json());
    app.use(createThreadsWorksMcpRouter(db, null, {
      forceEnabled: true, baseUrl: "https://threadsworks.com",
      founderOnly, publicRollout: true,
      verifyPublicAccount: async uid => active.has(uid),
      verifyFounderEntitlement: async uid => uid === "founder_uid",
      verifyFirebaseToken: async token => ({ uid: token }),
    }));
    return app;
  };
  await withServer(makeApp(true), async base => {
    assert.equal((await fetch(base + "/.well-known/oauth-protected-resource")).status, 503);
  });
  await withServer(makeApp(), async base => {
    const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
    const discovery = await fetch(base + "/.well-known/oauth-protected-resource/mcp");
    assert.equal(discovery.status, 200);
    assert.equal((await discovery.json()).resource, "https://threadsworks.com/mcp");
    const reg = await (await fetch(base + "/oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [callback] }),
    })).json();
    const scopes = [...ALL_MCP_SCOPES, "schedule:native"];
    async function connect(uid: string) {
      const verifier = crypto.randomBytes(32).toString("base64url");
      const auth = await fetch(base + "/oauth/authorize?" + new URLSearchParams({
        client_id: reg.client_id, redirect_uri: callback, scope: scopes.join(" "),
        code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      }), { redirect: "manual" });
      assert.equal(auth.status, 302);
      const requestId = new URL(auth.headers.get("location")!, base).searchParams.get("oauth_request");
      const approved = await fetch(base + "/api/mcp/oauth/approve", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + uid },
        body: JSON.stringify({ requestId, approvedScopes: scopes }),
      });
      if (!approved.ok) return { status: approved.status };
      const { code } = await approved.json();
      const response = await fetch(base + "/oauth/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: callback, code_verifier: verifier }),
      });
      assert.equal(response.status, 200);
      return { status: response.status, ...(await response.json()) };
    }
    assert.equal((await connect("disabled_uid")).status, 401);
    const owner = await connect("founder_uid");
    const creator = await connect("creator_uid");
    assert.equal(owner.status, 200);
    assert.equal(creator.status, 200);
    const toolNames = async (token: string) => (await mcpRpc(base, token, "tools/list")).body.result.tools.map((t: any) => t.name).sort();
    const ownerTools = await toolNames(owner.access_token);
    assert.deepEqual(await toolNames(creator.access_token), ownerTools);
    assert.ok(ownerTools.includes("schedule_posts_native"));
    assert.ok(ownerTools.includes("cancel_schedule_native"));
    active.delete("creator_uid");
    assert.equal((await mcpRpc(base, creator.access_token, "tools/list")).status, 401);
    const refresh = await fetch(base + "/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: creator.refresh_token, client_id: reg.client_id }),
    });
    assert.equal(refresh.status, 400);
    assert.deepEqual(await toolNames(owner.access_token), ownerTools);
  });
});
