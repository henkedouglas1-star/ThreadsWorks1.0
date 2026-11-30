import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBulkSlots, isBulkScheduleEligible } from "../server/bulkScheduleRouter";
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

test("weekly scheduling accepts owned planned posts only on their assigned date", () => {
  const updatedAt = new Date(now-1000).toISOString();
  const base = {userId:"owner",status:"Planned",stage:"Planned",plannedDate:"2030-01-01",updatedAt};
  const eligible = (data: any, uid = "owner", version = updatedAt, day = "2030-01-01") => isBulkScheduleEligible(data,uid,version,day,true);
  assert.equal(eligible(base),true);
  assert.equal(eligible({...base,status:"Draft",stage:"Ready"}),true);
  assert.equal(eligible(base,"attacker"),false);
  assert.equal(eligible(base,"owner",new Date(now).toISOString()),false);
  assert.equal(eligible(base,"owner",updatedAt,"2030-01-02"),false);
  for (const patch of [{isIdea:true},{isPublished:true},{isCanceled:true},{isCancelled:true},{cancelRequested:true},{publishingClaimToken:"claim"},{scheduledFor:new Date(now).toISOString()},{status:"Scheduled"},{stage:"Idea"},{plannedDate:null}]) assert.equal(eligible({...base,...patch}),false);
  assert.equal(isBulkScheduleEligible(base,"owner",updatedAt,"2030-01-01",false),false);
  assert.equal(isBulkScheduleEligible({...base,status:"Draft",stage:"Draft",plannedDate:null},"owner",updatedAt,"2030-01-01",false),true);
});
