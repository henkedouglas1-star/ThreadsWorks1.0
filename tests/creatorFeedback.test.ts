import test from "node:test";
import assert from "node:assert/strict";
import { performance, attributed } from "../server/creatorFeedback";
import { meteredCost } from "../server/creatorMetering";
import {
  recordSmartLinkClick,
  recordPublicSmartLinksVisit,
  InMemorySmartLinksStore,
} from "../server/smartLinks/smartLinksService";
const now = Date.parse("2026-12-31T12:00Z");
const day = (n: number) => new Date(now - 86400000 * n).toISOString();

test("Weekly coach requires a publication receipt and an owned Meta observation for every measured field", () => {
  const rows: any = [3, 4, 8, 9, 25].map((n, i) => ({
    id: "a" + i,
    userId: "me",
    threadsPostId: String(i),
    topic: "Design",
    threadParts: ["Post"],
    text: "Post",
    status: "published",
    publishedAt: day(n),
    permalink: "https://www.threads.com/@me/post/" + i,
  }));
  const signals = rows.map((r: any, i: number) => ({
    ownerId: "me",
    platformPostId: r.threadsPostId,
    status: "published",
    sourceCollection: "analytics_posts",
    metricsAvailable: true,
    metricsSource: "meta_threads_api",
    observedAt: day(0),
    metricFieldAvailability: { views: true, replies: true },
    metrics: { views: i * 10, replies: 5 - i, likes: 10 },
  }));
  const report = performance(
    [...rows, ...rows, { ...rows[0], threadsPostId: "88", permalink: null }],
    signals,
    "me",
    "UTC",
    now,
  );
  assert.equal(report.weekly.length, 2);
  assert.equal(report.totals.views.total, 10);
  assert.equal(report.totals.likes.total, null);
  assert.equal(report.emerging[0].topic, "Design");
  assert.equal(report.evergreen[0].mediaId, "4");
  assert.equal(performance(rows, signals, "other", "UTC", now).weekly.length, 0);
  assert.equal(
    performance(
      rows,
      signals.map((s: any) => ({ ...s, ownerId: "other" })),
      "me",
      "UTC",
      now,
    ).totals.views.total,
    null,
  );
  assert.equal(performance(rows, [], "me", "UTC", now).leaders.length, 0);
});

test("Tagged outcomes separate seller, live currency, consent status and refunded or disputed orders", () => {
  const order = {
    sellerUid: "me",
    mode: "live",
    campaignId: "camp-a",
    stripeCheckoutSessionId: "session",
    status: "paid",
    amountCents: 900,
    currency: "usd",
    paidAt: day(1),
  };
  const leads = [{ ownerId: "me", campaignId: "camp-a", status: "confirmed", confirmedAt: day(1) }];
  const r = attributed(
    "me",
    "camp-a",
    null,
    [...leads, { ...leads[0], status: "pending_confirmation" }],
    [
      order,
      { ...order, mode: "test" },
      { ...order, sellerUid: "other" },
      { ...order, refundedAt: day(0) },
      { ...order, disputedAt: day(0) },
      { ...order, campaignId: "other" },
    ],
    Date.parse(day(7)),
  );
  assert.equal(r.confirmedLeads, 1);
  assert.equal(r.paidOrders, 1);
  assert.deepEqual(r.grossMinorUnits, { USD: 900 });
  assert.equal(r.smartLinkVisitsAllTime, null);
  assert.equal(attributed("me", "camp-a", null, [], [], 0).grossMinorUnits, null);
});

test("Smart Links count an eligible tagged click once per event and preserve counters across visits", async () => {
  const store = new InMemorySmartLinksStore();
  await store.save({
    ownerUid: "u",
    username: "creator",
    links: [{ id: "link", url: "https://example.com", status: "active" }],
    analytics: { pageVisits: 0, utmCampaigns: {} },
  } as any);
  await recordPublicSmartLinksVisit(store, "creator", { utmCampaign: "camp-a" });
  await recordSmartLinkClick(store, "creator", "link", "camp-a");
  await recordSmartLinkClick(store, "creator", "missing", "camp-a");
  await recordPublicSmartLinksVisit(store, "creator", { utmCampaign: "camp-a" });
  const r = attributed("u", "camp-a", await store.getByOwner("u"), [], [], 0);
  assert.equal(r.smartLinkClicksAllTime, 1);
  assert.equal(r.smartLinkVisitsAllTime, 2);
});
test("Provider metering uses measured input, cache, output and thinking, declining unknown prices", () => {
  const u = {
    promptTokenCount: 1000,
    cachedContentTokenCount: 200,
    candidatesTokenCount: 100,
    thoughtsTokenCount: 20,
  };
  const rates = JSON.stringify({ model: { input: 1, output: 2, cached: 0.5 } });
  assert.equal(meteredCost(u, "model", rates), 1140 / 1e6);
  assert.equal(meteredCost(u, "other", rates), null);
  assert.equal(meteredCost(undefined, "model", rates), null);
});
