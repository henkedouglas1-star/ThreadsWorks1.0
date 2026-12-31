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
      collection(sub: string) { return db.collection(colName + "/" + id + "/" + sub); },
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
          const match = filters.every((f) => f.op === "==" ? data[f.field] === f.val : f.op === "<=" ? data[f.field] <= f.val : true);
          if (match) {
            docs.push({ id, ref:makeDocRef(colName,id), exists: true, data: () => structuredClone(data) });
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
        orderBy(field:string, direction:string) { return makeQuery(colName).orderBy(field,direction); },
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
        )}&scope=${encodeURIComponent([...ALL_MCP_SCOPES,"campaigns:manage"].join(" "))}&state=s1&code_challenge=${challenge}&code_challenge_method=S256`,
        { redirect: "manual" }
      );
      const reqId = new URL(authRes.headers.get("location") || "", "https://threadsworks.com").searchParams.get("oauth_request") || "";

      const approve = await (
        await fetch(`${instanceB}/api/mcp/oauth/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer fb_pro" },
          body: JSON.stringify({ requestId: reqId, approvedScopes: [...ALL_MCP_SCOPES,"campaigns:manage"] }),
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

      const tools = (await mcpRpc(instanceA,accessToken,"tools/list")).body.result.tools;
      assert.ok(tools.some((tool:any)=>tool.name==="creator_workspace"));
      const plan = {name:"Launch",topic:"Coffee",objective:"reach"};
      const savedCampaign = await mcpRpc(instanceA,accessToken,"tools/call",{
        name:"creator_workspace",arguments:{action:"save",plan}
      });
      assert.match(savedCampaign.body.result.structuredContent.campaignId,/^camp-/);
      const deniedReply = await mcpRpc(instanceB,accessToken,"tools/call",{
        name:"creator_workspace",arguments:{action:"reply",key:"one",opportunityId:"opp"}
      });
      assert.equal(deniedReply.body.result.isError,true);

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

test("Isolated unit tests: all 13 tools, Free 15/mo limit, independent confirmation, single-use replay & cross-account isolation", async () => {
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

    // All 13 tools discovered
    const tools = (await mcpRpc(base, proTok, "tools/list")).body.result.tools.map((t: any) => t.name).sort();
    assert.equal(tools.length, 13);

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

    const invoke = async (name: string, args: object, token = proTok) =>
      (await mcpRpc(base, token, "tools/call", { name, arguments: args })).body.result;
    const imported = await invoke("import_drafts", {
      drafts: [{ title: "After work", text: "Coffee ☕\n\nThen code." }], idempotencyKey: "coffee-import"
    });
    const sourceDraftId = imported.structuredContent.drafts[0].id;
    const request = { sourceDraftId, topic: "Focus on creators. ".repeat(30), tone: "Friendly and clear. ".repeat(8), goal: "hook" };
    assert.equal((await invoke("generate_posts", request, freeTok)).isError, true);
    assert.equal((await invoke("generate_posts", { ...request, goal: "analysis" })).structuredContent.chargedThisCall, 0);
    assert.equal((await invoke("generate_posts", request)).structuredContent.posts.length, 1);
    assert.equal((await adapter.getPostById("u_pro", sourceDraftId))?.text, "Coffee ☕\n\nThen code.");
    const change = { postId: sourceDraftId, text: "One shift ends. A second cup begins." };
    const { approvalToken: editToken } = (await invoke("update_draft", change)).structuredContent;
    const approvedEdit = { ...change, approvalToken: editToken };
    assert.equal((await invoke("update_draft", approvedEdit)).isError, true);
    assert.equal((await approvals.confirmByUser("u_free", editToken)).ok, false);
    assert.equal((await approvals.confirmByUser("u_pro", editToken)).ok, true);
    assert.equal((await invoke("update_draft", { ...approvedEdit, text: "Tampered" })).isError, true);
    assert.equal((await invoke("update_draft", approvedEdit)).structuredContent.draft.text, change.text);
    assert.equal((await invoke("update_draft", approvedEdit)).isError, true);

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
    assert.equal(tools.length, 11);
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
    rateLimiter: new InMemoryMcpRateLimiter(60, 60_000),
    activityLogger: new InMemoryMcpActivityLogger(),
  }));
  await withServer(app, async base => {
    const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
    const reg = await (await fetch(base + "/oauth/register", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "ChatGPT", redirect_uris: [callback] }),
    })).json();
    const requested = [...ALL_MCP_SCOPES, "schedule:native"];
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
      const { code } = await approval.json();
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
    const token = (await connect(requested))!;
    const tools = (await mcpRpc(base, token, "tools/list")).body.result.tools;
    const scheduleTool = tools.find((t: any) => t.name === "schedule_posts_native");
    for (const name of ["preview_schedule", "schedule_posts", "preview_native_schedule", "schedule_posts_native"]) {
      assert.equal(tools.find((t: any) => t.name === name).inputSchema.properties.posts.maxItems, 50);
    }
    assert.equal(scheduleTool.annotations.readOnlyHint, false);
    assert.equal(scheduleTool.annotations.destructiveHint, true);
    assert.equal(tools.find((t: any) => t.name === "cancel_schedule_native").annotations.readOnlyHint, false);
    assert.equal(tools.find((t: any) => t.name === "preview_native_schedule").annotations.readOnlyHint, true);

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
    const receipt = await call("schedule_posts_native", { ...args, posts: bulk });
    assert.equal(receipt.body.result.structuredContent.scheduled.length, 50);
    assert.equal((await adapter.getCalendar("founder_uid")).length, 51);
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

test("Production writer pages 1, 7, 25 and 50, honors context and replays without another provider call", async () => {
  const { db } = createFakeFirestore();
  let calls = 0;
  class Writer extends FirestoreMcpDataAdapter {
    protected getWritingClient(): any {
      return { models: { generateContent: async (params: any) => {
        calls++;
        assert.equal(params.config.httpOptions.retryOptions.attempts, 1);
        assert.ok(!params.config.systemInstruction.includes("Populate hookVariants"));
        const pageCount = JSON.parse(params.contents).postCount;
        assert.ok(params.config.httpOptions.timeout <= 28000);
        if(pageCount === 7) assert.ok(params.config.httpOptions.timeout >= 26000);
        if(pageCount === 1) assert.ok(params.config.httpOptions.timeout <= 14000);
        assert.ok(params.config.httpOptions.timeout >= 10000);
        const request = JSON.parse(params.contents);
        assert.equal(request.contentRequest.length, 1200);
        assert.equal(request.settings.toneOverride.length, 300);
        assert.equal(request.avoidPreviousOpenings.length, request.startingIndex - 1);
        assert.ok(request.postCount <= 7);
        const posts = Array.from({ length: request.postCount }, (_, i) => {
          const singlePost = "Practical lesson " + (i + request.startingIndex);
          return { singlePost, threadParts: [singlePost], title: "Lesson", hook: singlePost };
        });
        return { text: JSON.stringify({ posts }) };
      } } };
    }
  }
  for (const count of [1, 7, 25, 50]) {
    const uid = "creator" + count;
    await db.collection("users").doc(uid).set({ audience: "Writers", rawVoice: "Plainspoken", subscriptionActive: count > 15 });
    const args = { topic: "a".repeat(1200), tone: "b".repeat(300), count, idempotencyKey: "same" };
    let offset = 0;
    const texts = new Set<string>();
    do {
      const receipt: any = await new Writer(db).generatePosts(uid, { ...args, offset });
      assert.equal(receipt.creatorContextApplied, true);
      receipt.posts.forEach((p: any) => texts.add(p.text));
      assert.equal(receipt.completed, texts.size);
      offset = receipt.nextOffset;
    } while (offset !== null);
    assert.equal(texts.size, count);
    const prior = calls;
    const replay: any = await new Writer(db).generatePosts(uid, args);
    assert.equal(replay.chargedThisCall, 0);
    assert.equal(replay.deduplicated, true);
    assert.equal(calls, prior);
    assert.equal((await db.collection("generation_usage").doc(uid).get()).data()?.count, count <= 15 ? count : undefined);
    await assert.rejects(new Writer(db).generatePosts(uid, { ...args, topic: "Changed" }), /source changed/);
  }
  assert.equal(calls, 14);
});

test("Generation failures release the page, keep earlier receipts and reject duplicate text, races and over-limit requests", async () => {
  const { generatePage } = await import("../server/mcp/generationSession");
  const { db } = createFakeFirestore();
  const run = (count: number, fn: any, offset = 0) => generatePage(db, "mcp", "free", { topic: "Tips", count, offset }, fn);
  const usage = async () => (await db.collection("generation_usage").doc("free").get()).data();
  const output = (n: number, start = 0) => ({ creatorContextApplied: true, posts: Array.from({ length: n }, (_, i) => ({ text: "Tip " + (start + i) })) });
  await assert.rejects(run(25, assert.fail), /insufficient/);
  await assert.rejects(run(51, assert.fail), /1–50/);
  await assert.rejects(run(8, () => output(1)), /Incomplete/);
  await assert.rejects(run(8, () => { throw Object.assign(new Error("private"), { code: "ETIMEDOUT" }); }), /timed out/);
  assert.equal((await usage()).inFlight, 0);
  await run(8, async () => {
    await assert.rejects(run(8, assert.fail), /progress/);
    return output(7);
  });
  await assert.rejects(run(8, () => output(1), 7), /repeated/);
  assert.equal((await usage()).count, 7);
  await run(8, () => output(1, 7), 7);
  await run(8, assert.fail, 7);
  assert.equal((await usage()).count, 8);
  assert.equal((await usage()).inFlight, 0);
  assert.equal((await db.collection("users").doc("free").get()).data().generationUsage.remaining, 7);
});

test("Exact imports and hybrid revisions use the Content Library, preserve the original and consume no generation units", async () => {
  const { db, collections } = createFakeFirestore();
  const a = new FirestoreMcpDataAdapter(db);
  const rows = Array.from({ length: 50 }, (_, i) => ({ title: "Title", text: "  Coffee ☕\n" + i + "  " }));
  const first = await a.importDrafts("u", rows, "batch");
  assert.deepEqual(first.drafts.map(d => d.text), rows.map(d => d.text));
  assert.equal((await a.importDrafts("u", rows, "batch")).deduplicated, true);
  assert.equal((await a.listDrafts("u", 50)).length, 50);
  await assert.rejects(a.importDrafts("u", rows.slice(1), "batch"), /conflict/);
  await assert.rejects(a.importDrafts("u", [rows[0], rows[0]], "dup"), /duplicate/);
  const id = first.drafts[0].id;
  const variant = { title: "Hook", text: "What did coffee teach you?", origin: "hybrid" as const, sourceDraftId: id };
  await assert.rejects(a.saveDraft("other", variant), /unavailable/);
  await a.saveDraft("u", variant);
  assert.equal((await a.getPostById("u", id))?.text, rows[0].text);
  assert.equal(await a.getPostById("other", id), null);
  await assert.rejects(a.updateDraft("u", id, { text: "overwrite", expectedUpdatedAt: "stale" }), /changed/);
  await a.updateDraft("u", id, { text: variant.text });
  assert.equal([...collections.get("mcp_draft_revisions")!.values()][0].threadParts[0], rows[0].text);
  assert.equal(collections.get("generation_usage")?.size || 0, 0);
});

test("Campaign desk shares saved posts, isolates prompts, requires grants and checkpoints web jobs", async t => {
  const {workspace,runCreatorSweep} = await import("../server/creatorWorkspace");
  const {db} = createFakeFirestore();
  const run = (args:object,uid="writer")=>workspace(db,{uid},args);
  const plan={name:"Launch",topic:"Coffee shops",objective:"sales",count:8};
  const {campaignId} = await run({action:"save",plan});
  const {promptId} = await run({action:"save_prompt",plan:{...plan,count:7}});
  await run({action:"save_memory",memory:{voice:"matter of fact"}});
  const desk=await run({action:"today"});
  assert.equal(desk.prompts[0].id,promptId);
  assert.equal(desk.memory.voice,"matter of fact");
  await assert.rejects(run({action:"duplicate",campaignId},"other"),/unavailable/);
  await assert.rejects(run({action:"save_prompt",promptId,plan},"other"),/unavailable/);
  await assert.rejects(workspace(db,{uid:"writer",scopes:["drafts:write"]},{action:"save",plan}),/grant/);
  await assert.rejects(workspace(db,{uid:"writer",scopes:["campaigns:manage"]},{action:"queue",campaignId,key:"q"}),/web app/);
  await run({action:"pause",campaignId});
  await assert.rejects(run({action:"generate",campaignId,key:"first"}),/resume/);
  await run({action:"resume",campaignId});
  const auth:any={getUser:async()=>({disabled:false})};
  const seen:number[]=[];
  t.mock.method(FirestoreMcpDataAdapter.prototype as unknown as { getWritingClient: () => any },"getWritingClient",()=>({models:{generateContent:async(params:any)=>{
    const r=JSON.parse(params.contents);
    assert.equal(r.creatorApprovedPreferences.voice,"matter of fact");
    seen.push(r.startingIndex);
    return {text:JSON.stringify({posts:Array.from({length:r.postCount},(_,i)=>({
      title:"Test",hook:"Hook",singlePost:"coffee "+(r.startingIndex+i),threadParts:["coffee "+(r.startingIndex+i)]
    }))})};
  }}}));
  await run({action:"queue",campaignId,key:"q"});
  await runCreatorSweep(db,auth);
  assert.equal((await run({action:"today"})).runs[0].remaining,1);
  await run({action:"queue",campaignId,key:"q"});
  await runCreatorSweep(db,auth);
  assert.equal((await run({action:"today"})).totalDrafts,8);
  assert.deepEqual(seen,[1,8]);
  const prompt=await run({action:"run_prompt",promptId,key:"prompt"});
  assert.equal(prompt.completed,7);
  assert.equal((await run({action:"run_prompt",promptId,key:"prompt"})).chargedThisCall,0);
  assert.equal((await db.collection("generation_usage").doc("writer").get()).data().count,15);
  assert.equal((await run({action:"today"},"other")).totalDrafts,0);
  await run({action:"reset_memory"});
  assert.deepEqual((await run({action:"today"})).memory,{});
});
