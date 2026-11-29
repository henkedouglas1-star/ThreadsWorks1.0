import { test } from "node:test";
import assert from "node:assert/strict";
import { runBoundedDiscoveryStage } from "../server/discoveryDeadline";
test("returns genuine stage result", async () => {
  assert.equal(await runBoundedDiscoveryStage(async () => "result", new AbortController().signal, 500), "result");
});
test("deadline aborts provider and rejects instead of accepting late results", async () => {
  let observed: AbortSignal | undefined;
  await assert.rejects(runBoundedDiscoveryStage(signal => {
    observed = signal;
    return new Promise<string>(() => {});
  }, new AbortController().signal, 10), /time limit/);
  assert.equal(observed?.aborted, true);
});
test("parent cancellation interrupts a hanging stage", async () => {
  const parent = new AbortController();
  let observed: AbortSignal | undefined;
  const result = runBoundedDiscoveryStage(signal => {
    observed = signal;
    return new Promise<string>(() => {});
  }, parent.signal, 500);
  await Promise.resolve();
  parent.abort();
  await assert.rejects(result, /cancelled/);
  assert.equal(observed?.aborted, true);
});
test("already cancelled stage does not call provider", async () => {
  const parent = new AbortController();
  parent.abort();
  let called = false;
  await assert.rejects(runBoundedDiscoveryStage(async () => { called = true; }, parent.signal, 500), /cancelled/);
  assert.equal(called, false);
});
