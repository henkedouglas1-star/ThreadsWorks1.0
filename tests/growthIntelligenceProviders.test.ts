import { test } from "node:test";
import assert from "node:assert/strict";
import { readSearchPerformance, readYouTubeChannels, readAnalyticsReport, MarketingProviderError } from "../server/growthIntelligenceProviders";
test("Search Console encodes property and sends bearer token", async () => {
  const transport: typeof fetch = async (url, init) => {
    assert.match(String(url), /sc-domain%3Athreadsworks.com/);
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test");
    assert.equal(init?.method, "POST");
    return new Response(JSON.stringify({ rows: [] }));
  };
  assert.deepEqual(await readSearchPerformance("test", "sc-domain:threadsworks.com", "2026-12-01", "2026-12-28", transport), { rows: [] });
});
test("YouTube errors do not expose provider response", async () => {
  await assert.rejects(readYouTubeChannels("test", async () => new Response("secret", {status: 403})), MarketingProviderError);
});
test("GA4 rejects invalid property IDs", () => {
  assert.throws(() => readAnalyticsReport("test", "../invalid", "today", "today"));
});
