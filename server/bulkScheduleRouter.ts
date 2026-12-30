import { Router } from "express";
import type { Auth } from "firebase-admin/auth";
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { ENTITLED_PRO_UIDS, ENTITLED_PRO_EMAILS } from "./generationLimitService";
import { readMembershipAccess } from "./membershipAccessService";
import { getRequestId, logStructuredError } from "./structuredLogger";
import {
  ROLLING_PLATFORM_WINDOW_MS,
  THREADS_DAILY_API_PUBLISH_LIMIT,
  UnifiedScheduleError,
  canFitRollingPlatformPublishLimit,
  countPublishUnitsForPost,
  executeUnifiedSchedule,
  getCalendarAvailability,
  normalizeUnifiedIdempotencyKey,
  type PlatformPublishUnitEvent,
} from "./unifiedSchedulingService";

export class ScheduleConflict extends Error {}
const CLIENT_REQUEST_ID_PATTERN = /^[a-zA-Z0-9_.:-]{6,128}$/;
const SINGLE_SCHEDULABLE_STATUSES = new Set(["draft", "ready", "planned", "scheduled", "idea", "failed"]);
const MAX_STORED_SINGLE_REQUESTS = 25;

interface StoredSingleScheduleReceipt {
  id: string;
  scheduledFor: string;
  updatedAt: string;
  recordedAtMs: number;
}

export function normalizeScheduleClientRequestId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !CLIENT_REQUEST_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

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
  let date: Date;
  if (typeof value.toDate === "function") {
    date = value.toDate();
  } else if (typeof value.seconds === "number") {
    date = new Date(value.seconds * 1000);
  } else if (typeof value._seconds === "number") {
    date = new Date(value._seconds * 1000);
  } else {
    date = new Date(value);
  }
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
/** Single-post scheduling eligibility checked inside the transaction for existing cloud documents. */
export function isSingleScheduleEligible(data: any, uid: string): boolean {
  if (!data || data.userId !== uid) return false;
  if (data.isPublished || data.publishingClaimToken || data.cancelRequested) return false;
  const rawStatus = String(data.status || data.stage || "").trim().toLowerCase();
  if (!SINGLE_SCHEDULABLE_STATUSES.has(rawStatus)) return false;
  // Permanently canceled posts (status "Canceled") are already excluded above.
  // Posts unscheduled back to Draft/Ready/Planned carry isCanceled: true from cancelScheduledPostTransaction
  // solely to abort stale dispatchers and must remain re-schedulable in single mode.
  if (rawStatus === "scheduled" && (data.isCanceled || data.isCancelled)) return false;
  return true;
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
function pruneSingleRequestReceipts(
  existing: unknown,
  nextKey: string,
  nextReceipt: StoredSingleScheduleReceipt
): Record<string, StoredSingleScheduleReceipt> {
  const entries: Array<[string, StoredSingleScheduleReceipt]> = [];
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    for (const [k, v] of Object.entries(existing as Record<string, any>)) {
      if (
        k !== nextKey &&
        v &&
        typeof v.id === "string" &&
        typeof v.scheduledFor === "string" &&
        typeof v.updatedAt === "string"
      ) {
        entries.push([
          k,
          {
            id: v.id,
            scheduledFor: v.scheduledFor,
            updatedAt: v.updatedAt,
            recordedAtMs: typeof v.recordedAtMs === "number" ? v.recordedAtMs : 0,
          },
        ]);
      }
    }
  }
  entries.push([nextKey, nextReceipt]);
  entries.sort((a, b) => b[1].recordedAtMs - a[1].recordedAtMs);
  return Object.fromEntries(entries.slice(0, MAX_STORED_SINGLE_REQUESTS));
}
/** Shared exact-time transaction for the Calendar and scoped automation API. */
export async function executeExactSchedule(
  db: Firestore,
  caller: {uid: string; email?: string; email_verified?: boolean},
  body: any,
  fallbackIdempotencyKey?: unknown,
  automationNewId?: string
) {
  const uid = caller.uid;
      const single = body?.single;
      const weekly = body?.weekly === true;
      const fillGaps = body?.fillGaps === true;
      if (fillGaps && (single || weekly)) throw new ScheduleConflict("Choose one scheduling mode.");
      if (single && weekly) throw new ScheduleConflict("Choose one scheduling mode.");
      if (single !== undefined && (!single || typeof single !== "object" || Array.isArray(single) || (single.id !== undefined && (typeof single.id !== "string" || !single.id)))) throw new ScheduleConflict("Invalid single-post selection.");
      if (single && body?.slots) throw new ScheduleConflict("Choose one scheduling mode.");
      const singleClientRequestId = single
        ? normalizeScheduleClientRequestId(single.clientRequestId ?? body?.clientRequestId ?? fallbackIdempotencyKey)
        : null;
      const newRef = single && !single.id ? (automationNewId ? db.collection("posts").doc(automationNewId) : db.collection("posts").doc()) : null;
      const slots = validateBulkSlots(single ? [{id: single.id || newRef?.id, updatedAt: new Date().toISOString(), scheduledFor: single.scheduledFor}] : body?.slots);
      const edit = single ? {
        title: single.title,
        threadParts: single.threadParts,
        topic: single.topic,
        topics: single.topics,
        pillarTitle: single.pillarTitle,
        sourceIdeaId: single.sourceIdeaId
      } : null;
      if (edit && (typeof edit.title !== "string" || !edit.title.trim() || edit.title.length > 500 || !Array.isArray(edit.threadParts) || edit.threadParts.length < 1 || edit.threadParts.length > 15 || edit.threadParts.some((p: unknown) => typeof p !== "string" || !p.trim() || Array.from(p).length > 500))) throw new ScheduleConflict("Invalid thread content.");
      const zone = body?.timeZone;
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
        const guardData = guardSnapshot.data();
        const canonicalZone = resolveScheduleTimeZone(zone, guardData?.timeZone);

        if (automationNewId && newRef) {
          const existing = await tx.get(newRef);
          if (existing.exists) {
            const prior = existing.data();
            if (prior?.userId !== uid || prior?.automationRequestId !== automationNewId) throw new ScheduleConflict("Automation request ID conflict.");
            return { scheduled: [{id: existing.id, scheduledFor: prior.automationScheduledFor}], updatedAt: iso(prior.updatedAt), deduplicated: true };
          }
        }
        // Idempotent replay check for single-post scheduling retries (prevents duplicates on lost HTTP responses).
        if (single && singleClientRequestId) {
          const prior = guardData?.singleRequests?.[singleClientRequestId];
          if (prior && typeof prior.id === "string" && typeof prior.scheduledFor === "string") {
            const priorSnap = await tx.get(db.collection("posts").doc(prior.id));
            const priorData = priorSnap.data();
            if (priorSnap.exists && priorData?.userId === uid) {
              return {
                scheduled: [{ id: prior.id, scheduledFor: prior.scheduledFor }],
                updatedAt: typeof prior.updatedAt === "string" ? prior.updatedAt : iso(priorData.updatedAt) || new Date().toISOString(),
                deduplicated: true,
              };
            }
          }
        }

        const subs = await tx.get(db.collection("stripe_subscriptions").where("userId","==",uid).where("status","in",["active","trialing"]).limit(1));
        const membership = await readMembershipAccess(db, uid, tx);
        const pro = membership.isOwner || ENTITLED_PRO_UIDS.has(uid) || (caller.email_verified === true && ENTITLED_PRO_EMAILS.has((caller.email || "").toLowerCase())) || !subs.empty || membership.appIds.includes("threadsworks");
        const [current, currentPublished] = await Promise.all([
          tx.get(db.collection("posts").where("userId","==",uid).where("status","==","Scheduled")),
          tx.get(db.collection("posts").where("userId","==",uid).where("status","==","Published")),
        ]);
        const occupied = new Set<number>();
        const occupiedIntervals = new Set<string>();
        const rollingPlatformEvents: PlatformPublishUnitEvent[] = [];
        const intervalKey = (date: Date) => {
          const [hour, minute] = slotClock.format(date).split(":").map(Number);
          return `${day(date)}:${hour}:${Math.floor(minute / 20)}`;
        };
        const counts = new Map<string, number>();
        for (const doc of current.docs) {
          if (single && doc.id === slots[0].id) continue;
          const docData = doc.data();
          if (docData?.isPublished || docData?.isCanceled || docData?.isCancelled || docData?.cancelRequested) continue;
          const time = iso(docData.scheduledFor);
          if (!time) continue;
          const date = new Date(time);
          occupied.add(Math.floor(date.getTime()/60000));
          occupiedIntervals.add(intervalKey(date));
          const key = day(date);
          counts.set(key,(counts.get(key)||0)+1);
          rollingPlatformEvents.push({ ms: date.getTime(), publishUnits: countPublishUnitsForPost(docData) });
        }
        const now = new Date();
        for (const doc of currentPublished.docs) {
          const docData = doc.data();
          const pubTime = iso(docData?.publishedAt || docData?.scheduledFor || docData?.updatedAt);
          if (!pubTime) continue;
          const pubMs = Date.parse(pubTime);
          if (Number.isFinite(pubMs) && pubMs >= now.getTime() - ROLLING_PLATFORM_WINDOW_MS) {
            rollingPlatformEvents.push({ ms: pubMs, publishUnits: countPublishUnitsForPost(docData) });
          }
        }
        const refs = slots.map(s=>db.collection("posts").doc(s.id));
        const drafts = new Map((await tx.getAll(...refs)).map(snapshot => [snapshot.id, snapshot]));
        for (let i=0;i<slots.length;i++) {
          const slot = slots[i], data = drafts.get(slot.id)?.data(), key = day(slot.date);
          if (single ? (!newRef && !isSingleScheduleEligible(data, uid)) : !isBulkScheduleEligible(data, uid, slot.updatedAt, key, weekly)) throw new ScheduleConflict("A draft changed or is unavailable. Refresh and preview again.");
          const parts = edit ? edit.threadParts : Array.isArray(data?.threadParts) && data.threadParts.length ? data.threadParts : [data?.singlePost];
          if (parts.length > 15 || parts.some((p: unknown)=>typeof p !== "string" || !p.trim() || Array.from(p).length>500) || slot.date.getTime() <= now.getTime()) throw new ScheduleConflict("A draft has invalid content or scheduling time.");
          if (fillGaps) {
            const [hour, minute, second] = slotClock.format(slot.date).split(":").map(Number);
            const interval = intervalKey(slot.date);
            if (hour < 6 || minute % 20 !== 0 || second !== 0 || slot.date.getUTCMilliseconds() !== 0 || occupiedIntervals.has(interval)) throw new ScheduleConflict("A calendar gap is no longer available. Preview again.");
            occupiedIntervals.add(interval);
          }
          if (!canFitRollingPlatformPublishLimit(rollingPlatformEvents, slot.date.getTime(), parts.length, THREADS_DAILY_API_PUBLISH_LIMIT)) {
            throw new ScheduleConflict(`Meta Threads rolling 24-hour publishing limit (${THREADS_DAILY_API_PUBLISH_LIMIT} posts/parts per 24h) would be exceeded by this ${parts.length}-part post.`);
          }
          reserveScheduleSlot(occupied, counts, slot.minute, key, pro);
          rollingPlatformEvents.push({ ms: slot.date.getTime(), publishUnits: parts.length });
        }
        for (let i=0;i<slots.length;i++) {
          const slot=slots[i];
          const schedule = {status:"Scheduled",stage:"Scheduled",scheduledFor:Timestamp.fromDate(slot.date),scheduledAt:Timestamp.fromDate(now),plannedDate:day(slot.date),isIdea:false,isPublished:false,isCanceled:false,isCancelled:false,canceledAt:null,cancelledAt:null,cancelRequested:false,cancelRequestedAt:null,publishingClaimToken:null,updatedAt:now.toISOString()};
          if (edit) {
            const metadata = Object.fromEntries(Object.entries(edit).filter(([key,value]) => key === "threadParts" || (key === "topics" ? Array.isArray(value) && value.length <= 50 && value.every(v => typeof v === "string" && v.length <= 500) : typeof value === "string" && value.length <= 500)));
            const content = {...metadata, singlePost:edit.threadParts[0],hook:edit.threadParts[0].slice(0,100),userId:uid};
            if (newRef) tx.create(refs[i],{...content,...schedule,createdAt:now.toISOString(),...(automationNewId ? {automationRequestId:automationNewId,automationScheduledFor:slot.date.toISOString()} : {})});
            else tx.update(refs[i],{...content,...schedule});
          } else tx.update(refs[i],schedule);
        }
        const guardUpdate: Record<string, unknown> = {timeZone:canonicalZone,updatedAt:Timestamp.fromDate(now)};
        if (single && singleClientRequestId) {
          guardUpdate.singleRequests = pruneSingleRequestReceipts(guardData?.singleRequests, singleClientRequestId, {
            id: slots[0].id,
            scheduledFor: slots[0].date.toISOString(),
            updatedAt: now.toISOString(),
            recordedAtMs: now.getTime(),
          });
        }
        tx.set(guard,guardUpdate,{merge:true});
        return {scheduled:slots.map(s=>({id:s.id,scheduledFor:s.date.toISOString()})),updatedAt:now.toISOString()};
      });

  return result;
}

export function createBulkScheduleRouter(db: Firestore, auth: Auth) {
  const router = Router();

  // Authoritative real-time calendar availability & eligible draft counts for Daily Plan,
  // Weekly Plan, Content Engine auto-schedule, and Schedule All controls.
  router.get("/availability", async (req, res) => {
    const requestId = getRequestId(req, res);
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to view calendar availability.", requestId });
    let caller;
    try { caller = await auth.verifyIdToken(header.slice(7)); }
    catch { return res.status(401).json({ error: "Sign in again to view calendar availability.", requestId }); }

    try {
      const timeZone = typeof req.query.timeZone === "string" ? req.query.timeZone : "UTC";
      const startDateKey =
        typeof req.query.date === "string"
          ? req.query.date
          : typeof req.query.dateKey === "string"
          ? req.query.dateKey
          : undefined;
      const days = req.query.days !== undefined ? Number(req.query.days) : 1;
      const intervalMinutes = req.query.intervalMinutes !== undefined ? Number(req.query.intervalMinutes) : undefined;
      const startHour = req.query.startHour !== undefined ? Number(req.query.startHour) : undefined;
      const endHour = req.query.endHour !== undefined ? Number(req.query.endHour) : undefined;

      const availability = await getCalendarAvailability({
        db,
        uid: caller.uid,
        caller: { email: caller.email, email_verified: caller.email_verified },
        timeZone,
        startDateKey,
        days: Number.isFinite(days) ? days : 1,
        intervalMinutes: Number.isFinite(intervalMinutes) ? intervalMinutes : undefined,
        startHour: Number.isFinite(startHour) ? startHour : undefined,
        endHour: Number.isFinite(endHour) ? endHour : undefined,
      });
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ...availability, requestId });
    } catch (error) {
      if (error instanceof UnifiedScheduleError) {
        return res.status(error.statusCode).json({ error: error.message, code: error.code, requestId });
      }
      logStructuredError({
        event: "calendar_availability_failed",
        app: "calendar",
        route: "/api/posts/bulk-schedule/availability",
        method: "GET",
        statusCode: 503,
        requestId,
        error,
      });
      return res.status(503).json({ error: "Could not load live calendar availability. Please try again.", requestId });
    }
  });

  router.post("/", async (req, res) => {
    const requestId = getRequestId(req, res);
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return res.status(401).json({error:"Sign in before scheduling."});
    let caller;
    try { caller = await auth.verifyIdToken(header.slice(7)); }
    catch { return res.status(401).json({error:"Sign in again before scheduling."}); }
    const uid = caller.uid;

    // Unified server-authoritative scheduling path (auto_fill, bulk, weekly with server-side slot allocation,
    // idempotent receipts, local/generated draft resolution, and graceful overflow-to-drafts).
    const requestedMode = req.body?.mode;
    if (
      requestedMode === "auto_fill" ||
      requestedMode === "bulk" ||
      requestedMode === "weekly" ||
      Array.isArray(req.body?.items)
    ) {
      try {
        const mode: "auto_fill" | "bulk" | "weekly" =
          requestedMode === "weekly"
            ? "weekly"
            : requestedMode === "bulk"
              ? "bulk"
              : "auto_fill";
        const idempotencyKey = normalizeUnifiedIdempotencyKey(
          req.body?.idempotencyKey ?? req.body?.clientRequestId ?? req.headers["x-idempotency-key"]
        );
        const unifiedResult = await executeUnifiedSchedule({
          db,
          uid,
          caller: { email: caller.email, email_verified: caller.email_verified },
          mode,
          items: Array.isArray(req.body?.items) ? req.body.items : [],
          timeZone: typeof req.body?.timeZone === "string" ? req.body.timeZone : "UTC",
          dateKey: typeof req.body?.dateKey === "string" ? req.body.dateKey : undefined,
          startAtIso: typeof req.body?.startAtIso === "string" ? req.body.startAtIso : undefined,
          dailyStartTime: typeof req.body?.dailyStartTime === "string" ? req.body.dailyStartTime : undefined,
          intervalMinutes: typeof req.body?.intervalMinutes === "number" ? req.body.intervalMinutes : undefined,
          startHour: typeof req.body?.startHour === "number" ? req.body.startHour : undefined,
          endHour: typeof req.body?.endHour === "number" ? req.body.endHour : undefined,
          allowAdditionalDays: req.body?.allowAdditionalDays === true,
          allowPartial: req.body?.allowPartial !== false,
          idempotencyKey,
          requestId,
        });
        return res.json(unifiedResult);
      } catch (error) {
        if (error instanceof UnifiedScheduleError) {
          return res.status(error.statusCode).json({ error: error.message, code: error.code, requestId });
        }
        logStructuredError({
          event: "unified_schedule_failed",
          app: "calendar",
          route: "/api/posts/bulk-schedule",
          method: "POST",
          statusCode: 503,
          requestId,
          error,
        });
        return res.status(503).json({
          error: "Scheduling could not be confirmed. Refresh your calendar before retrying.",
          requestId,
        });
      }
    }

    try {
      const result = await executeExactSchedule(db, caller, req.body, req.headers["x-idempotency-key"]);
      return res.json(result);
    } catch (error) {
      if (error instanceof ScheduleConflict) return res.status(409).json({error:error.message, requestId});
      logStructuredError({
        event: "bulk_schedule_failed",
        app: "calendar",
        route: "/api/posts/bulk-schedule",
        method: "POST",
        statusCode: 503,
        requestId,
        error,
      });
      return res.status(503).json({error:"Scheduling could not be confirmed. Refresh your calendar before retrying.", requestId});
    }
  });
  return router;
}
