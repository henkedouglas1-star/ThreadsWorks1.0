import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_THREADS_SCOPES, requestedThreadsScopes, normalizeThreadsScopes, threadsScopeCapabilities, parseThreadsTokenGrants, sanitizeOAuthOrigin } from "../src/lib/threadsScopes";

const core = ["threads_basic", "threads_content_publish", "threads_manage_insights"];
const replies = ["threads_read_replies", "threads_manage_replies"];

test("default authorization uses exactly the three App Review scopes", () => {
  assert.equal(DEFAULT_THREADS_SCOPES, core.join(","));
  assert.equal(requestedThreadsScopes(), core.join(","));
  assert.equal(requestedThreadsScopes(false), core.join(","));
  assert.equal(requestedThreadsScopes(true), [...core, ...replies].join(","));
});

test("missing grants and partial permissions never imply publishing or reply access", () => {
  assert.deepEqual(normalizeThreadsScopes(undefined), []);
  assert.equal(threadsScopeCapabilities([]).hasPublish, false);
  assert.equal(threadsScopeCapabilities(["threads_basic"]).hasPublish, false);
  assert.equal(threadsScopeCapabilities(core).hasPublish, true);
  assert.equal(threadsScopeCapabilities(core).hasInsights, true);
  assert.equal(threadsScopeCapabilities(core).hasManageReplies, false);
  assert.equal(threadsScopeCapabilities(core).hasReadReplies, false);
});

test("verified grant response preserves existing reply grants and honors revocation", () => {
  const all = [...core, ...replies];
  assert.deepEqual(parseThreadsTokenGrants({data:{app_id:"123",is_valid:true,scopes:all}}, "123"), all);
  assert.deepEqual(parseThreadsTokenGrants({data:{app_id:"123",is_valid:true,scopes:core}}, "123"), core);
  assert.deepEqual(parseThreadsTokenGrants({data:{app_id:"123",is_valid:false,scopes:all}}, "123"), []);
  assert.equal(parseThreadsTokenGrants({data:{app_id:"456",is_valid:true,scopes:all}}, "123"), null);
  assert.equal(parseThreadsTokenGrants({data:{app_id:"123",is_valid:true}}, "123"), null);
  assert.equal(parseThreadsTokenGrants({error:{code:190}}, "123"), null);
});

test("Threads documented debug response does not require app_id but must match known user", () => {
  const data = { type: "USER", user_id: "1234567890123456", is_valid: true, scopes: core };
  assert.deepEqual(parseThreadsTokenGrants({ data }, "123", data.user_id), core);
  assert.equal(parseThreadsTokenGrants({ data }, "123", "987654321"), null);
  assert.equal(parseThreadsTokenGrants({ data: { ...data, user_id: undefined } }, "123", data.user_id), null);
  assert.equal(parseThreadsTokenGrants({ data: { ...data, app_id: "456" } }, "123", data.user_id), null);
  assert.equal(parseThreadsTokenGrants({ data: { ...data, type: "APP" } }, "123", data.user_id), null);
  assert.equal(parseThreadsTokenGrants({ data: { ...data, error: { code: 190 } } }, "123", data.user_id), null);
  assert.equal(parseThreadsTokenGrants({ data, error: { code: 190 } }, "123", data.user_id), null);
  assert.equal(parseThreadsTokenGrants({ data: { ...data, scopes: undefined } }, "123", data.user_id), null);
  assert.deepEqual(parseThreadsTokenGrants({ data: { ...data, is_valid: false } }, "123", data.user_id), []);
  assert.deepEqual(parseThreadsTokenGrants({ data: { ...data, scopes: ["threads_basic"] } }, "123", data.user_id), ["threads_basic"]);
});

test("OAuth callback origin allowlist blocks open redirects and accepts trusted hosts", () => {
  assert.equal(sanitizeOAuthOrigin("https://threadsworks.com/analytics"), "https://threadsworks.com");
  assert.equal(sanitizeOAuthOrigin("https://www.threadsworks.com"), "https://www.threadsworks.com");
  assert.equal(sanitizeOAuthOrigin("https://preview.threadsworks.com"), "https://preview.threadsworks.com");
  assert.equal(sanitizeOAuthOrigin("https://preview---threadsworks-w6rbim5tsa-uw.a.run.app"), "https://preview---threadsworks-w6rbim5tsa-uw.a.run.app");
  assert.equal(sanitizeOAuthOrigin("https://untrusted-service.run.app"), "");
  assert.equal(sanitizeOAuthOrigin("https://threadsworks.com:8443"), "");
  assert.equal(sanitizeOAuthOrigin("https://attacker:password@threadsworks.com"), "");
  assert.equal(sanitizeOAuthOrigin("http://localhost:3000"), "http://localhost:3000");
  assert.equal(sanitizeOAuthOrigin("https://evil.example"), "");
  assert.equal(sanitizeOAuthOrigin("https://threadsworks.com.evil.example"), "");
  assert.equal(sanitizeOAuthOrigin("http://threadsworks.com"), "");
  assert.equal(sanitizeOAuthOrigin("javascript:alert(1)"), "");
  assert.equal(sanitizeOAuthOrigin(undefined), "");
});

test("server and browser entry points use the shared scope contract and safe Firestore merges", () => {
  const server = readFileSync("server.ts", "utf8");
  const client = readFileSync("src/utils/threadsApi.ts", "utf8");
  const app = readFileSync("src/App.tsx", "utf8");
  assert.ok(server.includes("requestedThreadsScopes(req.body?.enableReplies === true"));
  assert.ok(client.includes("requestedThreadsScopes(enableReplies)"));
  assert.ok(client.includes("normalizeThreadsScopes(sData.grantedScopes)"));
  assert.ok(client.includes("checkThreadsConnection(userId, true)"));
  assert.ok(!client.includes("payload.accessToken || payload.threadsAccessToken"));
  assert.ok(app.includes("normalizeThreadsScopes(data.grantedScopes)"));
  assert.ok(server.includes("if (grantsVerified)"));
  assert.ok(server.includes("if (!grantsVerified)"));
  assert.ok(!server.includes('grantedScopes.length === 0 || grantedScopes.includes("threads_content_publish")'));
  // Ensure Firestore set({ merge: true }) uses nested tokenMetadata rather than dotted top-level keys
  assert.ok(!server.includes('"tokenMetadata.grantedScopes"'));
  // Ensure OAuth state is HMAC-signed and callback verifies signature + origin allowlist
  assert.ok(server.includes('createHmac("sha256", signingSecret)'));
  assert.ok(server.includes("timingSafeEqual(a, b)"));
  assert.ok(server.includes("sanitizeOAuthOrigin(origin)"));
  assert.ok(server.includes("verifiedState.userId !== targetUserId"));
  assert.ok(server.includes("validateThreadsOAuthState(rawStateStr)"));
  assert.ok(app.includes('state: queryParams.get("state")'));
  assert.ok(!server.includes("else if (!signingSecret && rawStateStr)"));
});

test("OAuth identity checks require verified Firebase tokens before connection mutation", () => {
  const server = readFileSync("server.ts", "utf8");
  for (const endpoint of ["sync-credentials", "status", "verify-connection", "exchange-code", "permissions", "disconnect"]) {
    const index = server.indexOf('/api/threads/' + endpoint + '"');
    assert.ok(index >= 0, endpoint);
    assert.ok(server.slice(index, index + 600).includes("requireThreadsOAuthIdentity"), endpoint);
  }
  assert.ok(server.includes("verifyAuthUser(req, target as string | undefined, { requiredToken: true })"));
  assert.ok(!server.includes("authUser?.uid || req.body?.userId;"));
});
