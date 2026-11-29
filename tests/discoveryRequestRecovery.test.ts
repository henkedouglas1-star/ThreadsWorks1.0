import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverDiscoveryJob, withDiscoveryRequestDeadline } from "../src/services/discoveryRequestRecovery";
import type { DiscoveryJobRecord, BusinessDiscoveryState } from "../src/types/businessDiscovery";
const now = Date.now();
const job = (id: string, status: DiscoveryJobRecord["status"], createdAt = now): DiscoveryJobRecord => ({ id, status, createdAt: new Date(createdAt).toISOString(), businessId: "primary" } as DiscoveryJobRecord);
const state = (id: string) => ({ businessId: "primary", lastJobId: id, latestExtraction: {} } as BusinessDiscoveryState);
test("recovers completed current analysis after lost connection", () => {
  const current = job("new", "ready_for_review");
  assert.equal(recoverDiscoveryJob({ activeJob: null, latestJob: current, state: state("new") }, null, "old", now)?.id, "new");
});
test("does not recover old or unrelated completed analysis", () => {
  const previous = job("old", "ready_for_review", now - 60000);
  assert.equal(recoverDiscoveryJob({ activeJob: null, latestJob: previous, state: state("old") }, null, "old", now), null);
  assert.equal(recoverDiscoveryJob({ activeJob: null, latestJob: job("new", "ready_for_review"), state: state("other") }, null, "old", now), null);
});
test("known job cannot be replaced by a competing job", () => {
  assert.equal(recoverDiscoveryJob({ activeJob: job("other", "pending"), latestJob: null, state: state("other") }, "mine", null, now), null);
});
test("request timeout bounds even an unresponsive transport", async () => {
  let observed: AbortSignal | undefined;
  await assert.rejects(withDiscoveryRequestDeadline(signal => { observed = signal; return new Promise(() => {}); }, 10), /timed out/);
  assert.equal(observed?.aborted, true);
});
test("request deadline preserves successful results", async () => {
  assert.equal(await withDiscoveryRequestDeadline(async () => "ok", 100), "ok");
});
