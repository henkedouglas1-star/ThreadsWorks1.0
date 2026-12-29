import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import http from "node:http";
import { createThreadsWorksMcpRouter } from "../server/mcp/mcpHttpRouter";
import { InMemoryMcpDataAdapter } from "../server/mcp/mcpDataAdapter";
import { McpOAuthService } from "../server/mcp/mcpAuthService";
import { McpApprovalStore } from "../server/mcp/mcpApprovalService";
import { ALL_MCP_SCOPES } from "../shared/mcpTypes";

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

test("MCP feature flag fails closed (503) by default when MCP_SERVER_ENABLED is unset", async () => {
  const prev = process.env.MCP_SERVER_ENABLED;
  delete process.env.MCP_SERVER_ENABLED;
  try {
    const app = express();
    app.use(express.json());
    app.use(createThreadsWorksMcpRouter(null, null));
    await withServer(app, async (base) => {
      const meta = await fetch(`${base}/.well-known/oauth-protected-resource`);
      assert.equal(meta.status, 503);
      const mcp = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      assert.equal(mcp.status, 503);
    });
  } finally {
    if (prev !== undefined) process.env.MCP_SERVER_ENABLED = prev;
  }
});

test("End-to-end Remote MCP Server: OAuth 2.1 PKCE, Discovery, All 12 Tools, Cross-Account Isolation, Subscription Limits, Approvals, Conflicts, Duplicates & Revocation", async () => {
  const adapter = new InMemoryMcpDataAdapter();
  adapter.seedUser("u_free", {
    profile: { displayName: "Free Creator", niche: "Photography", audience: "Local homeowners", threadsConnected: true, threadsUsername: "freephoto" },
    isPro: false,
    generatedThisMonth: 14, // Only 1 Free post left out of 15
  });
  adapter.seedUser("u_pro", {
    profile: { displayName: "Pro Creator", niche: "SaaS", audience: "Indie founders", threadsConnected: true, threadsUsername: "prosaas" },
    isPro: true,
    generatedThisMonth: 0,
  });

  const oauthService = new McpOAuthService();
  const approvals = new McpApprovalStore();

  const app = express();
  app.use(express.json());
  app.use(
    createThreadsWorksMcpRouter(null, null, {
      forceEnabled: true,
      baseUrl: "https://threadsworks.com",
      adapter,
      oauthService,
      approvals,
      verifyFirebaseToken: async (tok) => {
        if (tok === "fb_free") return { uid: "u_free", email: "free@example.com" };
        if (tok === "fb_pro") return { uid: "u_pro", email: "pro@example.com" };
        return null;
      },
    })
  );

  await withServer(app, async (base) => {
    // 1. OAuth Discovery Metadata (RFC 9728 & RFC 8414)
    const prm = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
    assert.equal(prm.resource, "https://threadsworks.com/mcp");
    const asm = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    assert.deepEqual(asm.code_challenge_methods_supported, ["S256"]);

    // Unauthenticated /mcp returns 401 with WWW-Authenticate resource_metadata
    const unauth = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    assert.equal(unauth.status, 401);
    assert.ok((unauth.headers.get("www-authenticate") || "").includes("oauth-protected-resource"));

    // 2. Dynamic Client Registration rejects untrusted redirect URI, accepts ChatGPT
    const badReg = await fetch(`${base}/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Evil", redirect_uris: ["https://evil.example/cb"] }),
    });
    assert.equal(badReg.status, 400);

    const goodReg = await (
      await fetch(`${base}/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "ChatGPT",
          redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
        }),
      })
    ).json();
    assert.ok(goodReg.client_id);

    // Helper: complete full PKCE S256 OAuth flow for a Firebase user
    async function issueTokenForUser(fbToken: string, scope = ALL_MCP_SCOPES.join(" ")) {
      const verifier = crypto.randomBytes(32).toString("base64url");
      const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
      const authRes = await fetch(
        `${base}/oauth/authorize?client_id=${encodeURIComponent(goodReg.client_id)}&redirect_uri=${encodeURIComponent(
          "https://chatgpt.com/connector_platform_oauth_redirect"
        )}&scope=${encodeURIComponent(scope)}&state=st1&code_challenge=${challenge}&code_challenge_method=S256`,
        { redirect: "manual" }
      );
      assert.equal(authRes.status, 302);
      const loc = authRes.headers.get("location") || "";
      const reqId = new URL(loc, "https://threadsworks.com").searchParams.get("oauth_request") || "";
      const approveRes = await (
        await fetch(`${base}/api/mcp/oauth/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${fbToken}` },
          body: JSON.stringify({ requestId: reqId }),
        })
      ).json();
      assert.ok(approveRes.code);

      const tokRes = await (
        await fetch(`${base}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code: approveRes.code,
            client_id: goodReg.client_id,
            redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
            code_verifier: verifier,
          }),
        })
      ).json();
      assert.ok(tokRes.access_token.startsWith("tw_mcp_"));
      return tokRes.access_token as string;
    }

    const freeToken = await issueTokenForUser("fb_free");
    const proToken = await issueTokenForUser("fb_pro");

    const readToken = await issueTokenForUser("fb_free", "drafts:read");
    const limited = await mcpRpc(base, readToken, "tools/list");
    assert.deepEqual(limited.body.result.tools.map((t: any) => t.name), ["list_drafts"]);
    assert.equal(limited.body.result.tools[0].annotations.readOnlyHint, true);
    const denied = await mcpRpc(base, readToken, "tools/call", {
      name: "save_draft", arguments: { title: "Denied", text: "No write grant" },
    });
    assert.ok(denied.body.error || denied.body.result?.isError);
    const foreign = await fetch(base + "/mcp", {
      method: "POST", headers: { Origin: "https://example.org", Authorization: "Bearer " + readToken },
    });
    assert.equal(foreign.status, 403);
    assert.equal(foreign.headers.get("cache-control"), "no-store");
    assert.equal((await fetch(base + "/mcp")).status, 405);

    // 3. MCP Initialize & Tool Discovery (all 12 tools present)
    const init = await mcpRpc(base, proToken, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "chatgpt-test", version: "1.0.0" },
    });
    assert.equal(init.status, 200);
    assert.equal(init.body.result.serverInfo.name, "ThreadsWorks");

    const listed = await mcpRpc(base, proToken, "tools/list", {}, 2);
    const toolNames = listed.body.result.tools.map((t: any) => t.name).sort();
    assert.deepEqual(toolNames, [
      "cancel_schedule",
      "find_available_slots",
      "generate_posts",
      "get_analytics",
      "get_calendar",
      "get_profile",
      "get_subscription",
      "list_drafts",
      "preview_schedule",
      "save_draft",
      "schedule_posts",
      "update_draft",
    ]);

    // 4. Draft creation, idempotency deduplication, editing & cross-account access prevention
    const save1 = await mcpRpc(base, proToken, "tools/call", {
      name: "save_draft",
      arguments: { title: "Launch Note", text: "Shipping our remote MCP server today.", idempotencyKey: "d-1" },
    });
    const savedDraft = JSON.parse(save1.body.result.content[0].text).draft;
    assert.ok(savedDraft.id);
    assert.equal(savedDraft.userId, undefined);
    assert.equal(savedDraft.idempotencyKey, undefined);
    const own = await mcpRpc(base, proToken, "tools/call", { name: "list_drafts", arguments: {} });
    assert.deepEqual(own.body.result.structuredContent.drafts, [savedDraft]);
    const other = await mcpRpc(base, readToken, "tools/call", { name: "list_drafts", arguments: {} });
    assert.deepEqual(other.body.result.structuredContent.drafts, []);

    const saveDup = await mcpRpc(base, proToken, "tools/call", {
      name: "save_draft",
      arguments: { title: "Launch Note", text: "Shipping our remote MCP server today.", idempotencyKey: "d-1" },
    });
    assert.equal(JSON.parse(saveDup.body.result.content[0].text).deduplicated, true);

    // Cross-account update_draft must be denied!
    const crossUpdate = await mcpRpc(base, freeToken, "tools/call", {
      name: "update_draft",
      arguments: { postId: savedDraft.id, text: "Hacked draft" },
    });
    assert.equal(crossUpdate.body.result.isError, true);

    // 5. Subscription enforcement: Free user with 14/15 used cannot generate 3 posts
    const freeGenBlocked = await mcpRpc(base, freeToken, "tools/call", {
      name: "generate_posts",
      arguments: { topic: "Home staging tips", count: 3 },
    });
    assert.equal(freeGenBlocked.body.result.isError, true);
    assert.ok(freeGenBlocked.body.result.content[0].text.includes("15 generated posts per month"));

    // 6. Explicit payload-bound approval enforcement, conflict check, duplicate prevention & cancellation
    const slotTime = "2027-01-15T14:00:00.000Z";
    const preview = await mcpRpc(base, proToken, "tools/call", {
      name: "preview_schedule",
      arguments: {
        action: "schedule_posts",
        posts: [{ postId: savedDraft.id, text: savedDraft.text, scheduledFor: slotTime }],
      },
    });
    const previewData = JSON.parse(preview.body.result.content[0].text);
    assert.ok(previewData.approvalToken.startsWith("appr_"));

    // Tampered payload with valid token MUST fail (APPROVAL_PAYLOAD_MISMATCH)
    const tampered = await mcpRpc(base, proToken, "tools/call", {
      name: "schedule_posts",
      arguments: {
        approvalToken: previewData.approvalToken,
        posts: [{ postId: savedDraft.id, text: "TAMPERED TEXT", scheduledFor: slotTime }],
      },
    });
    assert.equal(tampered.body.result.isError, true);
    assert.ok(tampered.body.result.content[0].text.includes("APPROVAL_PAYLOAD_MISMATCH"));

    // Exact approved payload succeeds
    const scheduled = await mcpRpc(base, proToken, "tools/call", {
      name: "schedule_posts",
      arguments: {
        approvalToken: previewData.approvalToken,
        idempotencyKey: "sched-1",
        posts: [{ postId: savedDraft.id, text: savedDraft.text, scheduledFor: slotTime }],
      },
    });
    assert.equal(scheduled.body.result.isError, false);

    // Replaying the consumed approval token MUST fail (APPROVAL_ALREADY_USED)
    const replay = await mcpRpc(base, proToken, "tools/call", {
      name: "schedule_posts",
      arguments: {
        approvalToken: previewData.approvalToken,
        posts: [{ postId: savedDraft.id, text: savedDraft.text, scheduledFor: slotTime }],
      },
    });
    assert.equal(replay.body.result.isError, true);
    assert.ok(replay.body.result.content[0].text.includes("APPROVAL_ALREADY_USED"));

    // Cancel requires explicit preview + approval token
    const cancelPreview = await mcpRpc(base, proToken, "tools/call", {
      name: "preview_schedule",
      arguments: { action: "cancel_schedule", cancelPostId: savedDraft.id },
    });
    const cancelToken = JSON.parse(cancelPreview.body.result.content[0].text).approvalToken;
    const canceled = await mcpRpc(base, proToken, "tools/call", {
      name: "cancel_schedule",
      arguments: { postId: savedDraft.id, approvalToken: cancelToken },
    });
    assert.equal(canceled.body.result.isError, false);

    // 7. Token revocation immediately blocks /mcp (401)
    await fetch(`${base}/oauth/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: proToken }),
    });
    const afterRevoke = await mcpRpc(base, proToken, "tools/list", {}, 99);
    assert.equal(afterRevoke.status, 401);
  });
});
