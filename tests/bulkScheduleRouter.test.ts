import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBulkSlots } from "../server/bulkScheduleRouter";
const now = Date.parse("2030-01-01T00:00:00.000Z");
const slot = (id: string, minute = 1) => ({id,updatedAt:new Date(now-1000).toISOString(),scheduledFor:new Date(now+minute*60000).toISOString()});
test("server accepts distinct future draft slots", () => {
  assert.deepEqual(validateBulkSlots([slot("a"),slot("b",2)],now).map(s=>s.id),["a","b"]);
});
test("server rejects duplicate IDs and occupied minutes", () => {
  assert.throws(()=>validateBulkSlots([slot("a"),slot("a",2)],now));
  assert.throws(()=>validateBulkSlots([slot("a"),slot("b")],now));
  assert.throws(()=>validateBulkSlots([slot("a"),{...slot("b"),scheduledFor:new Date(now+61000).toISOString()}],now));
});
test("server rejects malformed, past, oversized and path-like requests", () => {
  for(const input of [null,[],[slot("a",0)],[slot("../a")],[{...slot("a"),updatedAt:"bad"}],[{...slot("a"),scheduledFor:"2030-01-01"}],Array.from({length:500},(_,i)=>slot(String(i),i+1))]) assert.throws(()=>validateBulkSlots(input,now));
});
