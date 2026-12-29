import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Auth } from "firebase-admin/auth";
import express from "express";
import { createGrowthIntelligenceRouter } from "../server/growthIntelligenceRouter";

test("HTTP overview is private, GET-only, checks token revocation and gates every cache hit", async () => {
  const keys = ["GROWTH_INTELLIGENCE_ADMIN_UID", "GROWTH_GOOGLE_CLIENT_ID", "GROWTH_GOOGLE_CLIENT_SECRET", "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_GA4_PROPERTY_ID", "GROWTH_BING_API_KEY", "GROWTH_ARTICLE_URLS"];
  const original = keys.map(key => process.env[key]);
  keys.forEach(key => { delete process.env[key]; });
  process.env.GROWTH_INTELLIGENCE_ADMIN_UID = "owner";
  const verified: string[] = [];
  const auth = {
    verifyIdToken: async (token: string, checkRevoked: boolean) => {
      assert.equal(checkRevoked, true);
      verified.push(token);
      if (token === "revoked") throw new Error("private error");
      return {uid: token === "other" ? "other" : "owner", admin: token !== "regular"};
    },
  } as unknown as Auth;
  const app = express();
  app.use("/api/growth-intelligence", createGrowthIntelligenceRouter(auth, null));
  // Restore process environment immediately: the router snapshots only its startup config.
  keys.forEach((key, i) => {if (original[i] === undefined) delete process.env[key]; else process.env[key] = original[i];});
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => {server.once("listening", resolve); server.once("error", reject);});
    const address = server.address() as AddressInfo;
    const url = "http://127.0.0.1:" + address.port + "/api/growth-intelligence/overview";
    const response = await fetch(url, {headers: {Cookie: "session=owner"}});
    assert.equal(response.status, 401);
    assert.match(response.headers.get("Cache-Control") || "", /no-store/);
    assert.match(response.headers.get("Vary") || "", /Authorization/);
    assert.equal(verified.length, 0);
    const get = (token: string) => fetch(url, {headers: {Authorization: "Bearer " + token}});
    assert.equal((await get("regular")).status, 403);
    assert.equal((await get("other")).status, 403);
    const owner = await get("owner");
    assert.equal(owner.status, 200);
    const result = await owner.json() as {search?: {status?: string}};
    assert.equal(result.search?.status, "not_configured");
    const revoked = await get("revoked");
    assert.equal(revoked.status, 401);
    assert.doesNotMatch(await revoked.text(), /private error/);
    assert.equal((await get("other")).status, 403);
    assert.equal((await get("owner")).status, 200);
    assert.deepEqual(verified, ["regular", "other", "owner", "revoked", "other", "owner"]);
    assert.equal((await fetch(url, {method: "POST", headers: {Authorization: "Bearer owner"}})).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
