import { test } from "node:test";
import assert from "node:assert/strict";
import { planBulkSchedule } from "../src/lib/bulkSchedulePlan";
test("skips occupied slots and duplicate ids", () => {
  const start = new Date(2030,0,1,9);
  const slots = planBulkSchedule(["a","a","b"],start,30,[start.toISOString()],Infinity,0);
  assert.equal(slots.length,2);
  assert.equal(slots[0].scheduledFor,new Date(start.getTime()+1800000).toISOString());
});
test("respects existing daily counts", () => {
  const start = new Date(2030,0,1,9);
  const slots = planBulkSchedule(["a","b"],start,20,[new Date(2030,0,1,8).toISOString()],2,0);
  assert.equal(new Date(slots[1].scheduledFor).getDate(),2);
});
test("rejects past dates and zero intervals", () => {
  assert.throws(()=>planBulkSchedule(["a"],new Date(0),20,[],5,1));
  assert.throws(()=>planBulkSchedule(["a"],new Date(2030,0,1),0,[],5,0));
});
