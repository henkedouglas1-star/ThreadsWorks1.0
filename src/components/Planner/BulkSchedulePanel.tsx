import React, { useRef, useState } from "react";
import { auth, db } from "../../firebase";
import { collection, query, where, getDocsFromServer } from "firebase/firestore";
import { type CanonicalContentRecord, isLocalOnlyId, formatLocalDateKey, toIsoStringSafe, invalidateCanonicalCache, emitContentUpdatedEvent, upsertLocalCanonicalRecord } from "../../lib/canonicalContent";
import { ecosystemFetch } from "../../services/ecosystemClient";
import { type BulkSlot, planBulkSchedule, planWeeklySchedule } from "../../lib/bulkSchedulePlan";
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

export function BulkSchedulePanel({ visible, userId, profile, subscriptionStatus, weekly = false }: {
  records: CanonicalContentRecord[];
  visible: CanonicalContentRecord[];
  userId: string;
  profile?: UserProfile | null;
  subscriptionStatus?: string;
  weekly?: boolean;
}) {
  const today = formatLocalDateKey(new Date());
  const pastPlanned = weekly ? visible.filter(r => r.userId === userId && r.stage === "Planned" && r.plannedDate && r.plannedDate < today).length : 0;
  const invalidPlanned = weekly ? visible.filter(r => r.userId === userId && r.stage === "Planned" && !r.isIdea && !r.isPublished && !r.scheduledFor && r.plannedDate && r.plannedDate >= today && (!r.threadParts.length || r.threadParts.length > 15 || r.threadParts.some(p => !p.trim() || Array.from(p).length > 500))).length : 0;
  const drafts = visible.filter(r => weekly ? r.userId === userId && r.stage === "Planned" && !r.isIdea && !r.isPublished && !r.scheduledFor && !!r.plannedDate && r.plannedDate >= today && r.threadParts.length > 0 && r.threadParts.length <= 15 && r.threadParts.every(p => p.trim() && Array.from(p).length <= 500) : eligible(r,userId));
  const [open,setOpen] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);
  const [start,setStart] = useState(localStart);
  const [dailyStart,setDailyStart] = useState("08:00");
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
    return weekly ? planWeeklySchedule(ids.map(id=>({id,dateKey:drafts.find(r=>r.id===id)!.plannedDate!})),dailyStart,Number(interval),times,dailyLimit) : planBulkSchedule(ids,new Date(start),Number(interval),times,dailyLimit);
  }
  async function inspect() {
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try {
      if (!chosen.length) throw new Error("Select at least one draft.");
      if(chosen.length>499)throw new Error("Select at most 499 drafts per batch.");
      if(chosen.some(r=>isLocalOnlyId(r.id)))throw new Error("Sync your selected drafts before scheduling.");
      setPreview(await freshPlan(chosen.map(r=>r.id)));
      setMessage("");
    } catch(e) { setPreview([]);setMessage(e instanceof Error?e.message:"Unable to preview."); }
    finally {lock.current=false;setBusy(false);}
  }
  async function commit() {
    if(lock.current || !preview.length)return;
    if(auth.currentUser?.uid!==userId){setMessage("Sign in again before scheduling.");return;}
    lock.current=true;setBusy(true);
    try {
      const fresh = await freshPlan(chosen.map(r=>r.id));
      if(JSON.stringify(fresh)!==JSON.stringify(preview))throw new Error("Calendar or selection changed. Preview the schedule again.");
      const slots = preview.map(slot=>{
        const record=chosen.find(r=>r.id===slot.id);
        if(!record || isLocalOnlyId(record.id))throw new Error("All drafts must be synced to your account before scheduling.");
        return {...slot,updatedAt:record.updatedAt};
      });
      const result = await ecosystemFetch<{scheduled: BulkSlot[]; updatedAt: string}>("/api/posts/bulk-schedule",{
        method:"POST",body:{slots,weekly,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}
      });
      if(!Array.isArray(result.scheduled) || result.scheduled.length!==slots.length || typeof result.updatedAt!=="string" || !Number.isFinite(Date.parse(result.updatedAt)) || result.scheduled.some((slot,i)=>slot.id!==slots[i].id || slot.scheduledFor!==slots[i].scheduledFor))throw new Error("Scheduling could not be confirmed. Refresh your calendar before retrying.");
      if(auth.currentUser?.uid!==userId)return;
      for(const slot of result.scheduled){
        const record=chosen.find(r=>r.id===slot.id)!;
        try {upsertLocalCanonicalRecord(userId,{...record,stage:"Scheduled",status:"Scheduled",scheduledFor:slot.scheduledFor,scheduledAt:result.updatedAt,plannedDate:formatLocalDateKey(new Date(slot.scheduledFor)),updatedAt:result.updatedAt,isIdea:false,isPublished:false});}catch{}
      }
      invalidateCanonicalCache(userId);
      emitContentUpdatedEvent({userId,action:"schedule"});
      setMessage(result.scheduled.length+" posts scheduled successfully.");
      setSelected([]);setPreview([]);
    }catch(e){
      invalidateCanonicalCache(userId);
      emitContentUpdatedEvent({userId,action:"refresh"});
      setMessage(e instanceof Error?e.message:"Scheduling could not be confirmed. Refresh before retrying.");
      setPreview([]);
    }
    finally{lock.current=false;setBusy(false);}
  }
  if(!weekly&&!drafts.length&&!open&&!message)return null;
  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-3">
    <button type="button" className={primary+" w-full"} disabled={busy || (!open&&!drafts.length)} onClick={()=>{setOpen(!open);setSelected(drafts.map(r=>r.id));setPreview([]);}}>{open?"Close bulk scheduler":"Schedule All to Calendar ("+drafts.length+")"}</button>
    {weekly&&!drafts.length&&!open&&<p className="text-xs text-text-secondary">Create and assign finished posts to this week first. Ideas and already scheduled posts are excluded.</p>}
    {weekly && pastPlanned > 0 && <p role="status" className="text-xs text-text-secondary">{pastPlanned} past-day planned posts excluded. Move them to a future day to schedule.</p>}
    {weekly && invalidPlanned > 0 && <p role="status" className="text-xs text-text-secondary">{invalidPlanned} planned posts need editing before scheduling (1–15 non-empty parts, each up to 500 characters).</p>}
    {open&&<div className="space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={drafts.length>0&&chosen.length===drafts.length} onChange={e=>{setSelected(e.target.checked?drafts.map(r=>r.id):[]);setPreview([]);}}/>Select all {weekly?"planned posts":"visible drafts"} ({drafts.length})</label>
      <div className="max-h-48 overflow-auto space-y-2">{drafts.map(r=><label key={r.id} className="flex items-center gap-2 rounded-lg border border-border-primary p-2 text-sm"><input type="checkbox" disabled={busy} checked={selected.includes(r.id)} onChange={e=>{const checked=e.target.checked;setSelected(old=>checked?[...old,r.id]:old.filter(id=>id!==r.id));setPreview([]);}}/>{r.title}</label>)}</div>
      {weekly ? <label className="block text-sm">Daily start time (local)<input type="time" className={button+" block w-full mt-1"} value={dailyStart} disabled={busy} onChange={e=>{setDailyStart(e.target.value);setPreview([]);}}/></label> : <label className="block text-sm">Start date and time (local)<input type="datetime-local" className={button+" block w-full mt-1"} value={start} disabled={busy} onChange={e=>{setStart(e.target.value);setPreview([]);}}/></label>}
      <label className="block text-sm">Minutes between posts<input type="number" min="1" max="1440" className={button+" block w-full mt-1"} value={interval} disabled={busy} onChange={e=>{setIntervalMinutes(e.target.value);setPreview([]);}}/></label>
      <p className="text-xs text-text-secondary">{dailyLimit===Infinity?"Unlimited daily scheduling":"Free plan: up to "+dailyLimit+" posts per day"}. Occupied minutes are skipped.</p>
      <button type="button" className={button+" w-full"} disabled={busy||!chosen.length} onClick={inspect}>Preview schedule ({chosen.length})</button>
      {preview.length>0&&<div className="space-y-2"><div className="max-h-64 overflow-auto space-y-2">{preview.map(s=><div key={s.id} className="rounded-lg border border-border-primary p-2 text-sm"><strong>{chosen.find(r=>r.id===s.id)?.title}</strong><p>{new Date(s.scheduledFor).toLocaleString()}</p></div>)}</div><button type="button" className={primary+" w-full"} disabled={busy} onClick={commit}>{busy?"Scheduling…":"Confirm schedule ("+preview.length+")"}</button></div>}
      {message&&<p role="status" className="text-sm text-text-primary">{message}</p>}
    </div>}
  </section>;
}
