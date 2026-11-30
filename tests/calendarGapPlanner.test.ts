import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyGapSlots, selectUpcomingGaps, planDailyGapAssignments } from "../src/lib/calendarGapPlanner";

const day = new Date(2026, 11, 1);
const at = (hour: number, minute = 0) => new Date(2026, 11, 1, hour, minute).toISOString();

test("daily planner creates 54 twenty-minute slots from 6 AM to midnight", () => {
  const slots = buildDailyGapSlots(day, [], { now: day });
  assert.equal(slots.length, 54);
  assert.equal(slots[0].scheduledFor, at(6));
  assert.equal(slots[53].scheduledFor, at(23, 40));
});

test("gap allocation skips past slots and occupied intervals", () => {
  const slots = buildDailyGapSlots(day, [at(6, 40), at(7, 5)], { now: new Date(2026, 11, 1, 6, 10) });
  assert.deepEqual(selectUpcomingGaps(slots, 4), [at(6, 20), at(7, 20), at(7, 40), at(8)]);
});

test("gap allocation never returns duplicate slots or exceeds availability", () => {
  const slots = buildDailyGapSlots(day, [at(6)], { now: day, endHour: 7 });
  assert.deepEqual(selectUpcomingGaps([...slots, ...slots], 7), [at(6, 20), at(6, 40)]);
  assert.deepEqual(selectUpcomingGaps(slots, 0), []);
});

test("invalid planning windows and counts are rejected", () => {
  assert.throws(() => buildDailyGapSlots(day, [], { intervalMinutes: 0 }));
  assert.throws(() => selectUpcomingGaps([], -1));
});

test("free daily capacity includes existing scheduled posts outside gap hours", () => {
  const plan = planDailyGapAssignments(day, ["a","b","c","d"], [at(5),at(6),at(7)], 5, day);
  assert.deepEqual(plan.slots, [{id:"a",scheduledFor:at(6,20)},{id:"b",scheduledFor:at(6,40)}]);
  assert.deepEqual(plan.overflowIds, ["c","d"]);
});
test("full daily allowance preserves every overflow draft", () => {
  assert.deepEqual(planDailyGapAssignments(day, ["a","b"], [at(6)], 1, day), {slots:[],overflowIds:["a","b"]});
});
test("conflicting duplicate slot records are never selected", () => {
  assert.deepEqual(selectUpcomingGaps([{scheduledFor:at(6),occupied:false},{scheduledFor:at(6),occupied:true}], 1), []);
});
test("duplicate draft IDs and negative daily limits are rejected", () => {
  assert.throws(()=>planDailyGapAssignments(day,["a","a"],[],5,day));
  assert.throws(()=>planDailyGapAssignments(day,["a"],[],-1,day));
});
