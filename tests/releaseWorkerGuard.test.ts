import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("release smoke mode guards both startup workers and both periodic intervals", () => {
  const source = readFileSync("server.ts", "utf8");
  const main = source.slice(source.indexOf("async function main()"));
  const guard = main.indexOf('if (process.env.THREADSWORKS_DISABLE_BACKGROUND_WORKERS !== "1")');
  const end = main.indexOf("Background workers disabled for release smoke testing.");
  assert.ok(guard >= 0 && end > guard);
  const block = main.slice(guard, end);
  assert.equal((block.match(/runScheduledPostDispatcher\(\)/g) || []).length, 2);
  assert.equal((block.match(/runProductWorksWorkerSweep\(serverDb\)/g) || []).length, 2);
  assert.equal((block.match(/setInterval\(/g) || []).length, 2);
});
