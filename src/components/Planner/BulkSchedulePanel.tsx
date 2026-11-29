import React, { useRef, useState } from "react";
import { auth, db } from "../../firebase";
import { doc, runTransaction, Timestamp, collection, query, where, getDocsFromServer } from "firebase/firestore";
import { type CanonicalContentRecord, isLocalOnlyId, formatLocalDateKey, toIsoStringSafe, invalidateCanonicalCache, emitContentUpdatedEvent, upsertLocalCanonicalRecord } from "../../lib/canonicalContent";
import { type BulkSlot, planBulkSchedule } from "../../lib/bulkSchedulePlan";
import { FREE_DAILY_SCHEDULE_LIMIT, isProUser } from "../../utils/contentLimit";
import type { UserProfile } from "../../types";

const button = "min-h-11 rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm font-semibold text-text-primary disabled:opacity-50";
const primary = "min-h-11 rounded-xl bg-purple-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50";
function eligible(r: CanonicalContentRecord, uid: string) {
  return r.userId === uid && r.stage === "Draft" && r.status === "Draft" && !r.scheduledFor && !r.isPublished;
}
function localStart() {
  const d = new Date(Date.now() + 20 * 60000);
  return formatLocalDateKey(d) + "T" + String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0");
}

export function BulkSchedulePanel({ visible, userId, profile, subscriptionStatus }: {
  records: CanonicalContentRecord[];
  visible: CanonicalContentRecord[];
  userId: string;
  profile?: UserProfile | null;
  subscriptionStatus?: string;
}) {
  const drafts = visible.filter(r => eligible(r,userId));
  const [open,setOpen] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);
  const [start,setStart] = useState(localStart);
  const [interval,setIntervalMinutes] = useState("20");
  const [preview,setPreview] = useState<BulkSlot[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const lock = useRef(false);
  const chosen = drafts.filter(r=>selected.includes(r.id));
  const dailyLimit = isProUser(profile,subscriptionStatus) ? Infinity : FREE_DAILY_SCHEDULE_LIMIT;
  async function freshPlan(ids: string[]) {
    const snap = await getDocsFromServer(query(collection(db,"posts"),where("userId","==",userId),where("status","==","Scheduled")));
    const times = snap.docs.map(d=>toIsoStringSafe(d.data().scheduledFor)).filter((t): t is string=>Boolean(t));
    return planBulkSchedule(ids,new Date(start),Number(interval),times,dailyLimit);
  }
  async function inspect() {
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try {
      if (!chosen.length) throw new Error("Select at least one draft.");
      setPreview(await freshPlan(chosen.map(r=>r.id)));
      setMessage("");
    } catch(e) { setPreview([]);setMessage(e instanceof Error?e.message:"Unable to preview."); }
    finally {lock.current=false;setBusy(false);}
  }
  async function commit() {
    if(lock.current || !preview.length)return;
    if(auth.currentUser?.uid!==userId){setMessage("Sign in again before scheduling.");return;}
    lock.current=true;setBusy(true);
    let saved=0;const failed:string[]=[];
    try {
      const fresh = await freshPlan(chosen.map(r=>r.id));
      if(JSON.stringify(fresh)!==JSON.stringify(preview))throw new Error("Calendar or selection changed. Preview the schedule again.");
      for(const slot of preview){
        const record=chosen.find(r=>r.id===slot.id);
        try{
          if(auth.currentUser?.uid!==userId || !record || isLocalOnlyId(record.id)) throw new Error("Draft is not synced to your account.");
          const date=new Date(slot.scheduledFor);
          const now=new Date().toISOString();
          const ref=doc(db,"posts",record.id);
          const current = await getDocsFromServer(query(collection(db,"posts"),where("userId","==",userId),where("status","==","Scheduled")));
          const occupied=current.docs.map(d=>toIsoStringSafe(d.data().scheduledFor)).filter((t):t is string=>Boolean(t));
          const checked=planBulkSchedule([record.id],date,Number(interval),occupied,dailyLimit);
          if(checked[0]?.scheduledFor!==slot.scheduledFor)throw new Error("Slot changed; preview again.");
          await runTransaction(db,async tx=>{
            const snap=await tx.get(ref);
            const data=snap.data();
            if(!snap.exists() || !data || data.userId!==userId || data.status!=="Draft" || (data.stage && data.stage!=="Draft") || data.scheduledFor || data.isPublished || (toIsoStringSafe(data.updatedAt)||toIsoStringSafe(data.createdAt))!==record.updatedAt)throw new Error("Draft changed. Refresh before scheduling.");
            const parts=Array.isArray(data.threadParts)&&data.threadParts.length?data.threadParts:[data.singlePost];
            if(!parts.length || parts.some((part:unknown)=>typeof part!=="string" || !part.trim() || Array.from(part).length>500) || date.getTime()<=Date.now())throw new Error("Invalid content or scheduling time.");
            tx.update(ref,{status:"Scheduled",stage:"Scheduled",scheduledFor:Timestamp.fromDate(date),scheduledAt:Timestamp.now(),plannedDate:formatLocalDateKey(date),isIdea:false,isPublished:false,isCanceled:false,isCancelled:false,canceledAt:null,cancelledAt:null,cancelRequested:false,cancelRequestedAt:null,publishingClaimToken:null,updatedAt:now});
          });
          saved++;
          try {upsertLocalCanonicalRecord(userId,{...record,stage:"Scheduled",status:"Scheduled",scheduledFor:slot.scheduledFor,scheduledAt:now,plannedDate:formatLocalDateKey(date),updatedAt:now,isIdea:false,isPublished:false});}catch{}
          invalidateCanonicalCache(userId);
        }catch(e){failed.push(record?.title || slot.id);}
      }
      emitContentUpdatedEvent({userId,action:"schedule"});
      setMessage(saved+" scheduled. "+failed.length+" not confirmed."+ (failed.length?" Review these drafts before retrying: "+failed.join(", "):""));
      setSelected([]);setPreview([]);
    }catch(e){setMessage(e instanceof Error?e.message:"Scheduling interrupted.");setPreview([]);}
    finally{lock.current=false;setBusy(false);}
  }
  if(!drafts.length&&!open)return null;
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-3">
    <button type="button" className={primary+" w-full"} disabled={busy || (!open&&!drafts.length)} onClick={()=>{setOpen(!open);setSelected(drafts.map(r=>r.id));setPreview([]);}}>{open?"Close bulk scheduler":"Schedule All to Calendar ("+drafts.length+")"}</button>
    {open&&<div className="space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={drafts.length>0&&chosen.length===drafts.length} onChange={e=>{setSelected(e.target.checked?drafts.map(r=>r.id):[]);setPreview([]);}}/>Select all visible drafts ({drafts.length})</label>
      <div className="max-h-48 overflow-auto space-y-2">{drafts.map(r=><label key={r.id} className="flex items-center gap-2 rounded-lg border border-border-primary p-2 text-sm"><input type="checkbox" disabled={busy} checked={selected.includes(r.id)} onChange={e=>{setSelected(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id));setPreview([]);}}/>{r.title}</label>)}</div>
      <label className="block text-sm">Start date and time (local)<input type="datetime-local" className={button+" block w-full mt-1"} value={start} disabled={busy} onChange={e=>{setStart(e.target.value);setPreview([]);}}/></label>
      <label className="block text-sm">Minutes between posts<input type="number" min="1" max="1440" className={button+" block w-full mt-1"} value={interval} disabled={busy} onChange={e=>{setIntervalMinutes(e.target.value);setPreview([]);}}/></label>
      <p className="text-xs text-text-secondary">{dailyLimit===Infinity?"Unlimited daily scheduling":"Free plan: up to "+dailyLimit+" posts per day"}. Occupied minutes are skipped.</p>
      <button type="button" className={button+" w-full"} disabled={busy||!chosen.length} onClick={inspect}>Preview schedule ({chosen.length})</button>
      {preview.length>0&&<div className="space-y-2"><div className="max-h-64 overflow-auto space-y-2">{preview.map(s=><div key={s.id} className="rounded-lg border border-border-primary p-2 text-sm"><strong>{chosen.find(r=>r.id===s.id)?.title}</strong><p>{new Date(s.scheduledFor).toLocaleString()}</p></div>)}</div><button type="button" className={primary+" w-full"} disabled={busy} onClick={commit}>{busy?"Scheduling…":"Confirm schedule ("+preview.length+")"}</button></div>}
      {message&&<p role="status" className="text-sm text-text-primary">{message}</p>}
    </div>}
  </section>;
}
