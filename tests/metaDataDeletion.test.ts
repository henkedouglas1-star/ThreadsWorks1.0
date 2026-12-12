import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  META_DELETION_REQUESTS_COLLECTION,
  MetaDataDeletionError,
  deleteStoredThreadsDataForUser,
  getMetaDataDeletionStatus,
  handleMetaDataDeletionCallback,
  parseAndVerifyMetaSignedRequest
} from "../server/metaDataDeletionService";
import { PUBLIC_MARKETING_ROUTES, getPublicMarketingRoute } from "../src/marketing/marketingRoutes";

function createMockDb(seed: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]));
  const makeQuery = (col: string, filters: Array<{ f: string; v: any }> = [], max = 500) => ({
    where(f: string, _op: string, v: any) {
      return makeQuery(col, [...filters, { f, v }], max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`))
        .map(([k, data]) => ({ id: k.slice(col.length + 1), data: () => structuredClone(data) }))
        .filter((d) => filters.every(({ f, v }) => d.data()[f] === v))
        .slice(0, max);
      return { empty: docs.length === 0, docs };
    }
  });
  return {
    store,
    collection(col: string) {
      return {
        ...makeQuery(col),
        doc(id: string) {
          const key = `${col}/${id}`;
          return {
            id,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>) {
              store.set(key, structuredClone(data));
            },
            async delete() {
              store.delete(key);
            }
          };
        }
      };
    }
  } as any;
}

function makeSignedRequest(payload: Record<string, any>, secret: string): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const encodedSig = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
  return `${encodedSig}.${encodedPayload}`;
}

test("Meta signed_request verification accepts valid HMAC-SHA256 and rejects forged or malformed inputs", () => {
  const secret = "test_meta_app_secret_123";
  const valid = makeSignedRequest({ user_id: "th_user_99", algorithm: "HMAC-SHA256", issued_at: 1796000000 }, secret);
  const parsed = parseAndVerifyMetaSignedRequest(valid, secret);
  assert.equal(parsed.user_id, "th_user_99");
  assert.equal(parsed.algorithm, "HMAC-SHA256");

  // Wrong secret rejected
  assert.throws(
    () => parseAndVerifyMetaSignedRequest(valid, "wrong_secret"),
    (e: any) => e instanceof MetaDataDeletionError && e.status === 400 && e.code === "invalid_signature"
  );

  // Tampered payload rejected
  const [sig] = valid.split(".");
  const tamperedPayload = Buffer.from(JSON.stringify({ user_id: "victim", algorithm: "HMAC-SHA256" })).toString("base64url");
  assert.throws(
    () => parseAndVerifyMetaSignedRequest(`${sig}.${tamperedPayload}`, secret),
    (e: any) => e instanceof MetaDataDeletionError && e.code === "invalid_signature"
  );

  // Malformed rejected
  assert.throws(
    () => parseAndVerifyMetaSignedRequest("not_a_signed_request", secret),
    (e: any) => e instanceof MetaDataDeletionError && e.status === 400
  );
});

test("deleteStoredThreadsDataForUser deletes tokens, metadata, synced analytics, cache, and preserves non-Meta drafts", async () => {
  const db = createMockDb({
    "connections/uid_1": { userId: "uid_1", threadsUserId: "th_1", threadsUsername: "creator1" },
    "connections_secure/uid_1": { threadsAccessToken: "secret_tok_1" },
    "analytics_account/uid_1": { userId: "uid_1", followersCount: 420 },
    "analytics_sync_state/uid_1": { userId: "uid_1", lastSyncedAt: "2026-12-01T00:00:00Z" },
    "analytics_posts/p1": { userId: "uid_1", text: "Post 1", views: 100 },
    "analytics_posts/p2": { userId: "uid_1", text: "Post 2", views: 200 },
    "analytics_posts/other_user_post": { userId: "uid_2", text: "Keep other user", views: 50 },
    "shared_intelligence_historical_content/h_meta": { userId: "uid_1", sourceCollection: "analytics_posts" },
    "shared_intelligence_historical_content/h_draft": { userId: "uid_1", sourceCollection: "posts" },
    "shared_intelligence_content_aliases/a1": { userId: "uid_1", platformId: "th_post_1" }
  });

  const cleared: string[] = [];
  const summary = await deleteStoredThreadsDataForUser(db, "uid_1", {
    clearCache: (u) => cleared.push(u),
    deleteSyncedAnalytics: true
  });

  assert.equal(summary.status, "completed");
  assert.match(summary.confirmationCode, /^twdel_[a-f0-9]{20}$/);
  assert.deepEqual(cleared, ["uid_1"]);
  assert.equal(summary.deletedCounts.connections, 1);
  assert.equal(summary.deletedCounts.connectionsSecure, 1);
  assert.equal(summary.deletedCounts.analyticsAccount, 1);
  assert.equal(summary.deletedCounts.analyticsSyncState, 1);
  assert.equal(summary.deletedCounts.analyticsPosts, 2);
  assert.equal(summary.deletedCounts.historicalAnalyticsProjections, 1);
  assert.equal(summary.deletedCounts.contentAliases, 1);

  // Deleted records are actually gone
  assert.equal(db.store.has("connections/uid_1"), false);
  assert.equal(db.store.has("connections_secure/uid_1"), false);
  assert.equal(db.store.has("analytics_posts/p1"), false);
  // Other user's data and non-Meta creator draft projection are preserved
  assert.equal(db.store.has("analytics_posts/other_user_post"), true);
  assert.equal(db.store.has("shared_intelligence_historical_content/h_draft"), true);

  // Confirmation record is PII-free
  const receipt = db.store.get(`${META_DELETION_REQUESTS_COLLECTION}/${summary.confirmationCode}`);
  assert.ok(receipt);
  const receiptJson = JSON.stringify(receipt);
  assert.ok(!receiptJson.includes("secret_tok_1"));
  assert.ok(!receiptJson.includes("creator1"));
  assert.ok(!receiptJson.includes("uid_1"));
});

test("handleMetaDataDeletionCallback deletes user by threadsUserId and returns verifiable status", async () => {
  const secret = "meta_callback_secret_456";
  const db = createMockDb({
    "connections/uid_cb": { userId: "uid_cb", threadsUserId: "th_999", threadsUsername: "cb_user" },
    "connections_secure/uid_cb": { threadsAccessToken: "tok_cb" },
    "analytics_posts/cb_p1": { userId: "uid_cb", text: "Synced post" }
  });

  const signed = makeSignedRequest({ user_id: "th_999", algorithm: "HMAC-SHA256" }, secret);
  const res = await handleMetaDataDeletionCallback(db, signed, secret, { baseUrl: "https://threadsworks.com" });

  assert.match(res.confirmation_code, /^twdel_[a-f0-9]{20}$/);
  assert.equal(res.url, `https://threadsworks.com/data-deletion?confirmation=${res.confirmation_code}`);
  assert.equal(db.store.has("connections/uid_cb"), false);
  assert.equal(db.store.has("connections_secure/uid_cb"), false);
  assert.equal(db.store.has("analytics_posts/cb_p1"), false);

  const status = await getMetaDataDeletionStatus(db, res.confirmation_code);
  assert.equal(status.found, true);
  assert.equal(status.status, "completed");
  assert.equal(status.confirmationCode, res.confirmation_code);

  const missing = await getMetaDataDeletionStatus(db, "twdel_00000000000000000000");
  assert.equal(missing.found, false);
  assert.equal(missing.status, "not_found");
});

test("Public /data-deletion page is registered, unauthenticated, and linked in public footers", () => {
  const route = getPublicMarketingRoute("/data-deletion");
  assert.ok(route, "/data-deletion must exist in PUBLIC_MARKETING_ROUTES");
  assert.equal(route!.outputFile, "data-deletion.html");
  assert.equal(route!.kind, "legal");
  assert.ok(PUBLIC_MARKETING_ROUTES.some((r) => r.path === "/data-deletion"));

  const appSource = readFileSync("src/App.tsx", "utf8");
  assert.ok(appSource.includes('legalPath === "/data-deletion"'), "App.tsx must render /data-deletion publicly without auth");

  const marketingFooter = readFileSync("src/components/PublicMarketingPage.tsx", "utf8");
  const layoutFooter = readFileSync("src/components/contentpaysus/ContentPaysUsLayout.tsx", "utf8");
  assert.ok(marketingFooter.includes('href="/data-deletion"'));
  assert.ok(layoutFooter.includes('href="/data-deletion"'));
});
