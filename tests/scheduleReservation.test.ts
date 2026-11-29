import { test } from "node:test";
import assert from "node:assert/strict";
import { reserveScheduleSlot } from "../server/bulkScheduleRouter";
test("single and bulk reservations reject an occupied minute even for Pro", () => {
  const occupied = new Set<number>(); const counts = new Map<string, number>();
  reserveScheduleSlot(occupied, counts, 100, "2026-12-01", true);
  assert.throws(() => reserveScheduleSlot(occupied, counts, 100, "2026-12-01", true));
  assert.equal(counts.get("2026-12-01"), 1);
});
test("free daily limit includes reservations in the current batch", () => {
  const occupied = new Set<number>(); const counts = new Map([["2026-12-01", 4]]);
  reserveScheduleSlot(occupied, counts, 100, "2026-12-01", false);
  assert.throws(() => reserveScheduleSlot(occupied, counts, 101, "2026-12-01", false));
  assert.equal(occupied.has(101), false);
  reserveScheduleSlot(occupied, counts, 102, "2026-12-02", false);
});
test("Pro can reserve more than five distinct minutes", () => {
  const occupied = new Set<number>(); const counts = new Map([["2026-12-01", 5]]);
  reserveScheduleSlot(occupied, counts, 100, "2026-12-01", true);
  assert.equal(counts.get("2026-12-01"), 6);
});
