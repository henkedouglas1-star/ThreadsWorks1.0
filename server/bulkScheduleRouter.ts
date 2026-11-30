import { Router } from "express";
import type { Auth } from "firebase-admin/auth";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { ENTITLED_PRO_UIDS, ENTITLED_PRO_EMAILS } from "./generationLimitService";
import { readMembershipAccess } from "./membershipAccessService";

class ScheduleConflict extends Error {}
export function resolveScheduleTimeZone(requested: string, stored?: unknown): string {
  const canonical = (zone: string) => new Intl.DateTimeFormat("en-US", {timeZone: zone}).resolvedOptions().timeZone;
  try {
    const zone = canonical(requested);
    if (typeof stored === "string" && canonical(stored) !== zone) throw new ScheduleConflict("Calendar timezone differs from your saved scheduling timezone.");
    return zone;
  } catch (error) {
    if (error instanceof ScheduleConflict) throw error;
    throw new ScheduleConflict("Invalid calendar timezone.");
  }
}
function iso(value: any): string | null {
  if (!value) return null;
  const date = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
/** Eligibility is checked inside the same transaction that reserves calendar slots. */
export function isBulkScheduleEligible(data: any, uid: string, updatedAt: string, day: string, weekly: boolean): boolean {
  if (!data || data.userId !== uid || data.cancelRequested || data.publishingClaimToken || data.isCanceled || data.isCancelled || data.scheduledFor || data.isPublished || data.isIdea || (iso(data.updatedAt)||iso(data.createdAt)) !== updatedAt) return false;
  if (weekly) return ["Draft","Ready","Planned"].includes(data.status) && (!data.stage || ["Draft","Ready","Planned"].includes(data.stage)) && data.plannedDate === day;
  return data.status === "Draft" && (!data.stage || data.stage === "Draft");
}
export function reserveScheduleSlot(occupied: Set<number>, counts: Map<string, number>, minute: number, day: string, pro: boolean) {
  if (occupied.has(minute) || (!pro && (counts.get(day)||0)>=5)) throw new ScheduleConflict("Calendar availability or plan limit changed. Preview again.");
  occupied.add(minute);
  counts.set(day,(counts.get(day)||0)+1);
}
export function validateBulkSlots(input: unknown, now = Date.now()) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 499) throw new ScheduleConflict("Select between 1 and 499 synced drafts.");
  const ids = new Set<string>();
  const minutes = new Set<number>();
  return input.map((item: any) => {
    if (!item || typeof item.id !== "string" || !item.id || item.id.length > 1500 || item.id.includes("/") || item.id === "." || item.id === ".." || typeof item.updatedAt !== "string" || !Number.isFinite(Date.parse(item.updatedAt)) || typeof item.scheduledFor !== "string") throw new ScheduleConflict("Invalid draft selection.");
    const date = new Date(item.scheduledFor);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== item.scheduledFor) throw new ScheduleConflict("Use a valid ISO scheduling timestamp.");
    const minute = Math.floor(date.getTime() / 60000);
    if (!Number.isFinite(minute) || date.getTime() <= now || ids.has(item.id) || minutes.has(minute)) throw new ScheduleConflict("Duplicate draft, occupied minute or invalid scheduling time.");
    ids.add(item.id); minutes.add(minute);
    return { id: item.id, updatedAt: item.updatedAt as string, date, minute };
  });
}
export function createBulkScheduleRouter(db: Firestore, auth: Auth) {
  const router = Router();
  router.post("/", async (req, res) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return res.status(401).json({error:"Sign in before scheduling."});
    let caller;
    try { caller = await auth.verifyIdToken(header.slice(7)); }
    catch { return res.status(401).json({error:"Sign in again before scheduling."}); }
    const uid = caller.uid;
    try {
      const single = req.body?.single;
      const weekly = req.body?.weekly === true;
      const fillGaps = req.body?.fillGaps === true;
      if (fillGaps && (single || weekly)) throw new ScheduleConflict("Choose one scheduling mode.");
      if (single && weekly) throw new ScheduleConflict("Choose one scheduling mode.");
      if (single !== undefined && (!single || typeof single !== "object" || Array.isArray(single) || (single.id !== undefined && (typeof single.id !== "string" || !single.id)))) throw new ScheduleConflict("Invalid single-post selection.");
      if (single && req.body?.slots) throw new ScheduleConflict("Choose one scheduling mode.");
      const newRef = single && !single.id ? db.collection("posts").doc() : null;
      const slots = validateBulkSlots(single ? [{id: single.id || newRef?.id, updatedAt: new Date().toISOString(), scheduledFor: single.scheduledFor}] : req.body?.slots);
      const edit = single ? {
        title: single.title,
        threadParts: single.threadParts,
        topic: single.topic,
        topics: single.topics,
        pillarTitle: single.pillarTitle,
        sourceIdeaId: single.sourceIdeaId
      } : null;
      if (edit && (typeof edit.title !== "string" || !edit.title.trim() || edit.title.length > 500 || !Array.isArray(edit.threadParts) || edit.threadParts.length < 1 || edit.threadParts.length > 15 || edit.threadParts.some((p: unknown) => typeof p !== "string" || !p.trim() || Array.from(p).length > 500))) throw new ScheduleConflict("Invalid thread content.");
      const zone = req.body?.timeZone;
      if (typeof zone !== "string" || zone.length > 100) throw new ScheduleConflict("Invalid calendar timezone.");
      let formatter: Intl.DateTimeFormat;
      try { formatter = new Intl.DateTimeFormat("en-CA", {timeZone: zone, year:"numeric",month:"2-digit",day:"2-digit"}); }
      catch { throw new ScheduleConflict("Invalid calendar timezone."); }
      const slotClock = new Intl.DateTimeFormat("en-GB", {timeZone: zone, hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23"});
      const day = (date: Date) => {
        const parts = formatter.formatToParts(date);
        return ["year","month","day"].map(key => parts.find(p=>p.type===key)?.value).join("-");
      };
      const result = await db.runTransaction(async tx => {
        // All bulk requests for an account contend on this server-owned document.
        const guard = db.collection("bulk_schedule_guards").doc(uid);
        const guardSnapshot = await tx.get(guard);
        const canonicalZone = resolveScheduleTimeZone(zone, guardSnapshot.data()?.timeZone);
        const subs = await tx.get(db.collection("stripe_subscriptions").where("userId","==",uid).where("status","in",["active","trialing"]).limit(1));
        const membership = await readMembershipAccess(db, uid, tx);
        const pro = ENTITLED_PRO_UIDS.has(uid) || (caller.email_verified === true && ENTITLED_PRO_EMAILS.has((caller.email || "").toLowerCase())) || !subs.empty || membership.appIds.includes("threadsworks");
        const current = await tx.get(db.collection("posts").where("userId","==",uid).where("status","==","Scheduled"));
        const occupied = new Set<number>();
        const occupiedIntervals = new Set<string>();
        const intervalKey = (date: Date) => {
          const [hour, minute] = slotClock.format(date).split(":").map(Number);
          return `${day(date)}:${hour}:${Math.floor(minute / 20)}`;
        };
        const counts = new Map<string, number>();
        for (const doc of current.docs) {
          if (single && doc.id === slots[0].id) continue;
          const time = iso(doc.data().scheduledFor);
          if (!time) continue;
          const date = new Date(time);
          occupied.add(Math.floor(date.getTime()/60000));
          occupiedIntervals.add(intervalKey(date));
          const key = day(date);
          counts.set(key,(counts.get(key)||0)+1);
        }
        const refs = slots.map(s=>db.collection("posts").doc(s.id));
        const drafts = new Map((await tx.getAll(...refs)).map(snapshot => [snapshot.id, snapshot]));
        const now = new Date();
        for (let i=0;i<slots.length;i++) {
          const slot = slots[i], data = drafts.get(slot.id)?.data(), key = day(slot.date);
          if (single ? (!newRef && (!data || data.userId !== uid || !["Draft","Ready","Planned","Scheduled","Idea"].includes(data.status) || data.isPublished || data.publishingClaimToken || data.cancelRequested || data.isCanceled || data.isCancelled)) : !isBulkScheduleEligible(data, uid, slot.updatedAt, key, weekly)) throw new ScheduleConflict("A draft changed or is unavailable. Refresh and preview again.");
          const parts = edit ? edit.threadParts : Array.isArray(data?.threadParts) && data.threadParts.length ? data.threadParts : [data?.singlePost];
          if (parts.length > 15 || parts.some((p: unknown)=>typeof p !== "string" || !p.trim() || Array.from(p).length>500) || slot.date.getTime() <= now.getTime()) throw new ScheduleConflict("A draft has invalid content or scheduling time.");
          if (fillGaps) {
            const [hour, minute, second] = slotClock.format(slot.date).split(":").map(Number);
            const interval = intervalKey(slot.date);
            if (hour < 6 || minute % 20 !== 0 || second !== 0 || slot.date.getUTCMilliseconds() !== 0 || occupiedIntervals.has(interval)) throw new ScheduleConflict("A calendar gap is no longer available. Preview again.");
            occupiedIntervals.add(interval);
          }
          reserveScheduleSlot(occupied, counts, slot.minute, key, pro);
        }
        for (let i=0;i<slots.length;i++) {
          const slot=slots[i];
          const schedule = {status:"Scheduled",stage:"Scheduled",scheduledFor:Timestamp.fromDate(slot.date),scheduledAt:Timestamp.fromDate(now),plannedDate:day(slot.date),isIdea:false,isPublished:false,isCanceled:false,isCancelled:false,canceledAt:null,cancelledAt:null,cancelRequested:false,cancelRequestedAt:null,publishingClaimToken:null,updatedAt:now.toISOString()};
          if (edit) {
            const metadata = Object.fromEntries(Object.entries(edit).filter(([key,value]) => key === "threadParts" || (key === "topics" ? Array.isArray(value) && value.length <= 50 && value.every(v => typeof v === "string" && v.length <= 500) : typeof value === "string" && value.length <= 500)));
            const content = {...metadata, singlePost:edit.threadParts[0],hook:edit.threadParts[0].slice(0,100),userId:uid};
            if (newRef) tx.create(refs[i],{...content,...schedule,createdAt:now.toISOString()});
            else tx.update(refs[i],{...content,...schedule});
          } else tx.update(refs[i],schedule);
        }
        tx.set(guard,{timeZone:canonicalZone,updatedAt:Timestamp.fromDate(now)},{merge:true});
        return {scheduled:slots.map(s=>({id:s.id,scheduledFor:s.date.toISOString()})),updatedAt:now.toISOString()};
      });
      return res.json(result);
    } catch (error) {
      if (error instanceof ScheduleConflict) return res.status(409).json({error:error.message});
      console.error("[BULK_SCHEDULE]",error);
      return res.status(503).json({error:"Scheduling could not be confirmed. Refresh your calendar before retrying."});
    }
  });
  return router;
}
