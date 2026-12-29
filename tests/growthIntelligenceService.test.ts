import { test } from "node:test";
import assert from "node:assert/strict";
import { createGrowthIntelligenceService } from "../server/growthIntelligenceService";

function setup(configured = true, expectedChannel = true, failedIndex = false) {
  let time = Date.parse("2026-12-29T12:00:00Z");
  let calls = 0;
  let tokenCalls = 0;
  const audit: string[] = [];
  const env = {
    GROWTH_INTELLIGENCE_ADMIN_UID: "owner",
    ...(configured ? {
      GROWTH_GOOGLE_CLIENT_ID: "client",
      GROWTH_GOOGLE_CLIENT_SECRET: "fake-client-secret",
      GROWTH_GOOGLE_REFRESH_TOKEN: "fake-refresh",
      GROWTH_GA4_PROPERTY_ID: "1234",
      GROWTH_BING_API_KEY: "fake-bing",
      GROWTH_ARTICLE_URLS: Array.from({length: 9}, (_, i) => "https://threadsworks.com/blog/article-" + i).join(","),
    } : {}),
  };
  const overview = createGrowthIntelligenceService({
    env,
    verify: async token => {
      if (token === "revoked") throw new Error("fake-client-secret");
      return {uid: token === "other-admin" ? "other" : "owner", admin: token !== "non-admin"};
    },
    now: () => time,
    audit: entry => audit.push(entry),
    readThreads: async () => ({views: 123}),
    readRevenue: async () => ({totals: {usd: {invoiceCount: 1, amountMinor: 700}}}),
    transport: async (url, init) => {
      calls++;
      assert.equal(init?.redirect, "error");
      const parsed = new URL(String(url));
      const json = (data: unknown) => new Response(JSON.stringify(data));
      if (parsed.hostname === "oauth2.googleapis.com") {
        tokenCalls++;
        return json({access_token: "fake-access"});
      }
      if (parsed.hostname === "ssl.bing.com") return json({d: [{Query: "test", Clicks: 1}]});
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fake-access");
      if (parsed.pathname.includes("searchAnalytics")) return json({rows: [{clicks: 4, impressions: 50}]});
      if (parsed.hostname === "analyticsdata.googleapis.com") return json({rowCount: 1, rows: []});
      if (parsed.pathname.includes("/channels")) return json({items: [{id: expectedChannel ? "UCLWcSIGhrCwcXtS5aiq2YnA" : "wrong-channel", statistics: {viewCount: "10"}, secret: "never-return-this"}]});
      if (parsed.hostname === "searchconsole.googleapis.com") {
        if (failedIndex) return new Response("fake-client-secret", {status: 403});
        return json({inspectionResult: {indexStatusResult: {verdict: "PASS"}}});
      }
      throw new Error("Unexpected endpoint");
    },
  });
  return {overview, audit, calls: () => calls, tokenCalls: () => tokenCalls, advance: () => {time += 301000;}};
}
test("unauthenticated, non-admin, wrong-admin and revoked tokens never call providers", async () => {
  const {overview, calls, audit} = setup();
  for (const [header, status] of [["", 401], ["Bearer ", 401], ["Bearer revoked", 401], ["Bearer non-admin", 403], ["Bearer other-admin", 403]] as const) {
    const result = await overview(header);
    assert.equal(result.status, status);
    assert.doesNotMatch(JSON.stringify(result.body), /fake-client-secret/);
  }
  assert.equal(calls(), 0);
  assert.deepEqual(audit, ["unauthenticated", "unauthenticated", "unauthenticated", "denied", "denied"]);
});
test("authorized concurrent reads share refresh, cache results, and reauthorize cache hits", async () => {
  const {overview, calls, tokenCalls, advance, audit} = setup();
  const [a, b] = await Promise.all([overview("Bearer owner"), overview("Bearer owner")]);
  assert.equal(a.status, 200);
  assert.deepEqual(a.body, b.body);
  assert.equal(tokenCalls(), 1);
  const count = calls();
  const serialized = JSON.stringify(a.body);
  assert.match(serialized, /"indexing":\{"status":"ok"/);
  assert.match(serialized, /"search":\{"status":"ok"/);
  assert.doesNotMatch(serialized, /fake-access|fake-refresh|fake-client-secret|fake-bing|never-return-this/);
  assert.equal((await overview("Bearer revoked")).status, 401);
  assert.equal((await overview("Bearer other-admin")).status, 403);
  assert.deepEqual(await overview("Bearer owner"), a);
  assert.equal(calls(), count);
  assert.ok(audit.includes("cache_hit"));
  advance();
  await overview("Bearer owner");
  assert.equal(tokenCalls(), 2);
});
test("missing config makes no provider calls and is not reported as connected", async () => {
  const {overview, calls} = setup(false);
  const result = await overview("Bearer owner");
  assert.equal(result.status, 200);
  assert.equal(calls(), 0);
  const body = JSON.stringify(result.body);
  for (const name of ["search", "analytics", "youtube", "bing", "indexing"]) {
    assert.ok(body.includes('"' + name + '":{"status":"not_configured"'));
  }
});
test("wrong YouTube channel and failed inspections do not hide independent provider results", async () => {
  const {overview} = setup(true, false, true);
  const result = await overview("Bearer owner");
  const body = JSON.stringify(result.body);
  assert.equal(result.status, 200);
  assert.match(body, /"youtube":\{"status":"unavailable"/);
  assert.match(body, /"indexing":\{"status":"unavailable"/);
  assert.match(body, /"bing":\{"status":"ok"/);
  assert.match(body, /"analytics":\{"status":"ok"/);
  assert.doesNotMatch(body, /fake-client-secret|wrong-channel/);
});
