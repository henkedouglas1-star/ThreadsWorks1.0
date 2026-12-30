import { test } from "node:test";
import assert from "node:assert/strict";
import { canReadGrowthIntelligence, refreshMarketingGoogleToken } from "../server/growthIntelligenceAccess";
test("marketing access fails closed", () => {
  assert.equal(canReadGrowthIntelligence(null, "owner"), false);
  assert.equal(canReadGrowthIntelligence({uid:"owner"}, "owner"), false);
  assert.equal(canReadGrowthIntelligence({uid:"other",admin:true}, "owner"), false);
  assert.equal(canReadGrowthIntelligence({uid:"owner",admin:true}, undefined), false);
  assert.equal(canReadGrowthIntelligence({uid:"owner",admin:true}, "owner"), true);
});
test("refresh uses fixed endpoint and returns access token", async () => {
  const token = await refreshMarketingGoogleToken({clientId:"id",clientSecret:"secret",refreshToken:"refresh"}, async (url, init) => {
    assert.equal(String(url), "https://oauth2.googleapis.com/token");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.method, "POST");
    return new Response(JSON.stringify({access_token:"test-token"}));
  });
  assert.equal(token, "test-token");
});
test("refresh errors omit upstream secrets", async () => {
  await assert.rejects(refreshMarketingGoogleToken({clientId:"id",clientSecret:"secret",refreshToken:"refresh"}, async () => new Response("sensitive", {status:400})), {message:"Google marketing authorization failed (400)"});
});
