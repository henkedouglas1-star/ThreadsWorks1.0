import { test } from "node:test";
import assert from "node:assert/strict";
import { planBulkSchedule, planWeeklySchedule } from "../src/lib/bulkSchedulePlan";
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

test("weekly schedule preserves days and skips occupied 20-minute slots", () => {
  const occupied = new Date(2030,0,1,8).toISOString();
  const slots = planWeeklySchedule([{id:"a",dateKey:"2030-01-01"},{id:"b",dateKey:"2030-01-01"},{id:"c",dateKey:"2030-01-02"}],"08:00",20,[occupied],Infinity,0);
  assert.deepEqual(slots.map(s=>s.scheduledFor),[new Date(2030,0,1,8,20),new Date(2030,0,1,8,40),new Date(2030,0,2,8)].map(d=>d.toISOString()));
});
test("weekly schedule rejects overflow rather than moving planned dates", () => {
  assert.throws(()=>planWeeklySchedule([{id:"a",dateKey:"2030-01-01"},{id:"b",dateKey:"2030-01-01"}],"08:00",20,[],1,0),/Not enough/);
});
test("weekly schedule skips elapsed slots today", () => {
  const slots=planWeeklySchedule([{id:"a",dateKey:"2030-01-01"}],"08:00",20,[],Infinity,new Date(2030,0,1,8,21).getTime());
  assert.equal(slots[0].scheduledFor,new Date(2030,0,1,8,40).toISOString());
});
