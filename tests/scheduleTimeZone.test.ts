import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveScheduleTimeZone } from "../server/bulkScheduleRouter";

test("first scheduling request establishes a canonical timezone", () => {
  assert.equal(resolveScheduleTimeZone("America/Los_Angeles"), "America/Los_Angeles");
});
test("subsequent requests cannot change the account scheduling timezone", () => {
  assert.throws(() => resolveScheduleTimeZone("Asia/Tokyo", "America/Los_Angeles"), /saved scheduling timezone/);
});
test("timezone aliases are compared canonically", () => {
  assert.equal(resolveScheduleTimeZone("US/Pacific", "America/Los_Angeles"), "America/Los_Angeles");
});
test("invalid timezone is rejected", () => {
  assert.throws(() => resolveScheduleTimeZone("not-a-zone"), /Invalid calendar timezone/);
});
