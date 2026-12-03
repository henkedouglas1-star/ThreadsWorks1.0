import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_THREADS_SCOPES, requestedThreadsScopes, normalizeThreadsScopes, threadsScopeCapabilities, parseThreadsTokenGrants } from "../src/lib/threadsScopes";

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

test("server and browser entry points use the shared scope contract", () => {
  const server = readFileSync("server.ts", "utf8");
  const client = readFileSync("src/utils/threadsApi.ts", "utf8");
  const app = readFileSync("src/App.tsx", "utf8");
  assert.ok(server.includes("requestedThreadsScopes(req.body?.enableReplies === true"));
  assert.ok(client.includes("requestedThreadsScopes(enableReplies)"));
  assert.ok(client.includes("normalizeThreadsScopes(payload.grantedScopes)"));
  assert.ok(app.includes("normalizeThreadsScopes(data.grantedScopes)"));
  assert.ok(server.includes("if (grantsVerified)"));
  assert.ok(server.includes("if (!grantsVerified)"));
  assert.ok(!server.includes('grantedScopes.length === 0 || grantedScopes.includes("threads_content_publish")'));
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
