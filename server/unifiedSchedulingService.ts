import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { ENTITLED_PRO_UIDS, ENTITLED_PRO_EMAILS } from "./generationLimitService";
import { readMembershipAccess } from "./membershipAccessService";
import { logStructuredEvent } from "./structuredLogger";

/**
 * Authoritative ThreadsWorks & Meta Threads scheduling constraints.
 *
 * Platform & product reconciliation (Prompt 12):
 * - Meta Threads Publishing API enforces 250 published posts per 24-hour rolling window
 *   (there is NO 1-post-per-hour platform limit; ThreadsWorks' dispatcher runs every 60s).
 * - ThreadsWorks Daily Content Plan & automatic gap-fill cadence uses 20-minute intervals
 *   from 06:00 to 23:40 local time (54 slots/day), preventing overlapping reservations
 *   inside the same 20-minute interval and respecting DST wall-clock transitions.
 * - Free membership allows up to 5 scheduled posts per local calendar day.
 * - Pro / ContentPaysBundle / Founder accounts receive unlimited daily scheduling within
 *   the platform operational safety ceiling (250 posts/day; max 54 daily gap-fill slots).
 */
export const DEFAULT_GAP_INTERVAL_MINUTES = 20;
export const DEFAULT_GAP_START_HOUR = 6;
export const DEFAULT_GAP_END_HOUR = 24;
export const FREE_DAILY_SCHEDULE_LIMIT = 5;
export const THREADS_DAILY_API_PUBLISH_LIMIT = 250;
export const ROLLING_PLATFORM_WINDOW_MS = 24 * 60 * 60 * 1000;
export const ESTIMATED_SECONDS_SAVED_PER_AUTO_POST = 45;
const MAX_STORED_BATCH_RECEIPTS = 25;
const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_.:-]{6,128}$/;

export interface PlatformPublishUnitEvent {
  ms: number;
  publishUnits: number;
}

/**
 * Counts how many Meta Threads API publish units a single post or multipart thread consumes.
 * Each part of a multipart thread publishes as an individual Threads post container toward
 * Meta's rolling 24-hour 250-post publishing limit (clamped to 1..15).
 */
export function countPublishUnitsForPost(data: Record<string, any> | null | undefined): number {
  if (!data || typeof data !== "object") return 1;
  if (Array.isArray(data.threadParts)) {
    const nonEmpty = data.threadParts.filter(
      (part: unknown) => typeof part === "string" && part.trim().length > 0
    ).length;
    if (nonEmpty > 0) return Math.min(15, nonEmpty);
  }
  return 1;
}

/**
 * Computes the exact peak sum of publish units in ANY sliding 24-hour window
 * `[windowStart, windowStart + 24h)` that includes `candidateMs`.
 */
export function computePeakRolling24hUnits(
  events: readonly PlatformPublishUnitEvent[],
  candidateMs: number,
  windowMs: number = ROLLING_PLATFORM_WINDOW_MS
): number {
  if (!Number.isFinite(candidateMs) || events.length === 0) return 0;

  const relevant = events.filter(
    (e) =>
      Number.isFinite(e.ms) &&
      e.publishUnits > 0 &&
      e.ms > candidateMs - windowMs &&
      e.ms < candidateMs + windowMs
  );
  if (relevant.length === 0) return 0;

  const windowStarts = new Set<number>([candidateMs - windowMs + 1, candidateMs]);
  for (const e of relevant) {
    if (e.ms <= candidateMs) {
      windowStarts.add(e.ms);
    }
    const trailingStart = e.ms - windowMs + 1;
    if (trailingStart > candidateMs - windowMs && trailingStart <= candidateMs) {
      windowStarts.add(trailingStart);
    }
  }

  let peak = 0;
  for (const start of windowStarts) {
    const end = start + windowMs;
    if (candidateMs < start || candidateMs >= end) continue;
    let sum = 0;
    for (const e of relevant) {
      if (e.ms >= start && e.ms < end) {
        sum += e.publishUnits;
      }
    }
    if (sum > peak) peak = sum;
  }
  return peak;
}

/**
 * Returns true iff adding `candidateUnits` at `candidateMs` keeps EVERY sliding 24-hour
 * platform window at or below `maxUnits` (default: 250 Meta Threads API publishes / rolling 24h).
 */
export function canFitRollingPlatformPublishLimit(
  events: readonly PlatformPublishUnitEvent[],
  candidateMs: number,
  candidateUnits: number,
  maxUnits: number = THREADS_DAILY_API_PUBLISH_LIMIT,
  windowMs: number = ROLLING_PLATFORM_WINDOW_MS
): boolean {
  const units = Math.max(1, Math.floor(candidateUnits));
  if (units > maxUnits) return false;
  const peak = computePeakRolling24hUnits(events, candidateMs, windowMs);
  return peak + units <= maxUnits;
}

export class UnifiedScheduleError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 409, code = "SCHEDULE_CONFLICT") {
    super(message);
    this.name = "UnifiedScheduleError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type SlotAvailabilityStatus =
  | "available"
  | "scheduled"
  | "published"
  | "unavailable_past"
  | "unavailable_limit";

export interface CalendarSlotView {
  scheduledFor: string;
  localDateKey: string;
  localTimeLabel: string;
  hour: number;
  minute: number;
  status: SlotAvailabilityStatus;
  occupied: boolean;
  postId?: string;
  postTitle?: string;
}

export interface DayAvailabilitySummary {
  dateKey: string;
  scheduledCount: number;
  publishedCount: number;
  dailyLimit: number;
  remainingAllowance: number;
  openSlotCount: number;
  totalFutureSlots: number;
  slots: CalendarSlotView[];
}

export interface EligibleDraftSummary {
  id: string;
  title: string;
  stage: string;
  status: string;
  plannedDate: string | null;
  threadPartsCount: number;
  updatedAt: string;
  validContent: boolean;
  invalidReason?: string;
}

export interface CalendarAvailabilityResponse {
  timeZone: string;
  planTier: "free" | "pro" | "owner";
  isPro: boolean;
  dailyLimit: number;
  platformDailyLimit: number;
  intervalMinutes: number;
  startHour: number;
  endHour: number;
  days: DayAvailabilitySummary[];
  eligibleDraftsCount: number;
  eligibleDrafts: EligibleDraftSummary[];
  generatedAt: string;
}

export interface AutoSchedulePreference {
  enabled: boolean;
  timeZone: string;
  dateKey?: string;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  allowAdditionalDays?: boolean;
}

export interface UnifiedScheduleItemInput {
  /** Existing Firestore doc ID (optional; if omitted or local-only, a persistent record is created atomically) */
  id?: string | null;
  /** Optional deterministic cloud doc ID for idempotent creation (e.g. genpost_<jobId>_<idx>) */
  deterministicDocId?: string;
  /** Optional optimistic concurrency timestamp for existing cloud drafts */
  updatedAt?: string | null;
  /** Exact approved UTC instant (only used by server-side exactSchedule). */
  exactScheduledFor?: string;
  /** Explicit planned YYYY-MM-DD day (used in weekly mode) */
  plannedDate?: string | null;
  /** Inline content fields used when creating/persisting newly generated or unsynced drafts */
  title?: string;
  hook?: string;
  singlePost?: string;
  threadParts?: string[];
  category?: string;
  topic?: string;
  topics?: string[];
  pillarTitle?: string | null;
  sourceIdeaId?: string | null;
  sourcePostId?: string | null;
  sourceApp?: string | null;
  cta?: string;
  postMode?: string;
  platform?: string;
  brandId?: string;
}

export interface ScheduledPostReceiptItem {
  id: string;
  title: string;
  scheduledFor: string;
  localDateKey: string;
  localTimeLabel: string;
  threadPartsCount: number;
}

export interface OverflowDraftReceiptItem {
  id: string;
  title: string;
  reason: string;
  reasonCode: string;
  threadPartsCount: number;
}

export interface UnifiedScheduleResult {
  mode: "auto_fill" | "bulk" | "weekly";
  timeZone: string;
  dateKey: string;
  createdCount: number;
  scheduledCount: number;
  draftCount: number;
  skippedCount: number;
  deduplicated: boolean;
  planTier: "free" | "pro" | "owner";
  dailyLimit: number;
  scheduled: ScheduledPostReceiptItem[];
  overflowDrafts: OverflowDraftReceiptItem[];
  unavailableReasons: string[];
  summaryText: string;
  updatedAt: string;
  requestId?: string;
}

export interface SchedulingTelemetryPayload {
  event:
    | "auto_schedule_requested"
    | "auto_schedule_completed"
    | "bulk_schedule_completed"
    | "scheduling_failed";
  userId: string;
  requestId?: string;
  jobId?: string;
  mode?: string;
  requestedCount?: number;
  scheduledCount?: number;
  overflowDraftCount?: number;
  skippedCount?: number;
  failureCode?: string;
  durationMs?: number;
}

const LOCAL_ONLY_ID_PATTERN =
  /^(?:local[_-]|attention-|trust-|sales-|auto-|manual-|best_post_|post_v3_|scheduled-|draft-)/i;

export function isEphemeralClientId(id: unknown): boolean {
  if (typeof id !== "string") return true;
  const trimmed = id.trim();
  if (!trimmed) return true;
  return LOCAL_ONLY_ID_PATTERN.test(trimmed);
}

export function normalizeUnifiedIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !IDEMPOTENCY_KEY_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function toIsoSafe(value: any): string | null {
  if (!value) return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value.toDate === "function") {
    try {
      date = value.toDate();
    } catch {
      return null;
    }
  } else if (typeof value.seconds === "number") {
    date = new Date(value.seconds * 1000);
  } else if (typeof value._seconds === "number") {
    date = new Date(value._seconds * 1000);
  } else {
    date = new Date(value);
  }
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function canonicalizeTimeZone(raw: unknown, fallback = "UTC"): string {
  const candidate = typeof raw === "string" && raw.trim().length > 0 && raw.trim().length <= 100
    ? raw.trim()
    : fallback;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: candidate }).resolvedOptions().timeZone;
  } catch {
    if (candidate !== fallback) {
      try {
        return new Intl.DateTimeFormat("en-US", { timeZone: fallback }).resolvedOptions().timeZone;
      } catch {
        return "UTC";
      }
    }
    throw new UnifiedScheduleError("Invalid calendar timezone.", 400, "INVALID_TIMEZONE");
  }
}

export function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

export function getZonedWallClockParts(
  date: Date,
  timeZone: string
): { dateKey: string; year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(date);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const year = num("year");
  const month = num("month");
  const day = num("day");
  let hour = num("hour");
  if (hour === 24) hour = 0;
  const minute = num("minute");
  const second = num("second");
  return {
    dateKey: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

export function formatLocalTimeLabel(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new UnifiedScheduleError("Invalid calendar date format (expected YYYY-MM-DD).", 400, "INVALID_DATE");
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays, 12, 0, 0));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Converts a local wall-clock dateKey + hour + minute in an IANA timezone to its exact UTC Date.
 * - Handles Spring Forward DST gaps cleanly by returning `null` if the requested local time does not exist.
 * - Handles Fall Back DST overlaps deterministically by choosing the earlier occurrence.
 */
export function zonedWallClockToUtcDate(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone: string
): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guessMs = targetAsUtcMs;

  // Iterative fixed-point refinement converges in 2 steps for all IANA zones including DST transitions.
  for (let i = 0; i < 4; i++) {
    const zoned = getZonedWallClockParts(new Date(guessMs), timeZone);
    const zonedAsUtcMs = Date.UTC(zoned.year, zoned.month - 1, zoned.day, zoned.hour, zoned.minute, zoned.second, 0);
    const diffMs = targetAsUtcMs - zonedAsUtcMs;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }

  const candidate = new Date(guessMs);
  const check = getZonedWallClockParts(candidate, timeZone);
  if (check.dateKey !== dateKey || check.hour !== hour || check.minute !== minute) {
    // Non-existent wall-clock time during a Spring Forward DST jump (e.g. 02:20 AM America/Los_Angeles).
    return null;
  }

  // On Fall Back DST overlap, prefer the earlier instant if candidate - 1 hour maps to the same wall clock.
  const earlier = new Date(guessMs - 60 * 60 * 1000);
  const earlierCheck = getZonedWallClockParts(earlier, timeZone);
  if (earlierCheck.dateKey === dateKey && earlierCheck.hour === hour && earlierCheck.minute === minute) {
    return earlier;
  }

  return candidate;
}

export function extractValidThreadParts(data: any): { valid: boolean; parts: string[]; reason?: string } {
  const rawParts: unknown[] =
    Array.isArray(data?.threadParts) && data.threadParts.length > 0
      ? data.threadParts
      : typeof data?.singlePost === "string" && data.singlePost.trim()
        ? [data.singlePost]
        : typeof data?.content === "string" && data.content.trim()
          ? [data.content]
          : [];
  const cleaned = rawParts
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.trim())
    .filter(Boolean);

  if (cleaned.length < 1) {
    return { valid: false, parts: [], reason: "Post has empty content and cannot be scheduled." };
  }
  if (cleaned.length > 15) {
    return { valid: false, parts: [], reason: "Threads cannot exceed 15 parts." };
  }
  const tooLongIdx = cleaned.findIndex((p) => Array.from(p).length > 500);
  if (tooLongIdx >= 0) {
    return {
      valid: false,
      parts: [],
      reason: `Thread part ${tooLongIdx + 1} exceeds the 500-character Threads limit.`,
    };
  }
  return { valid: true, parts: cleaned };
}

export function isDraftEligibleForUnifiedBulk(data: any, uid: string): boolean {
  if (!data || data.userId !== uid) return false;
  if (data.isPublished || data.isIdea || data.publishingClaimToken || data.cancelRequested) return false;
  if (data.scheduledFor) return false;
  const rawStatus = String(data.status || "").trim().toLowerCase();
  const rawStage = String(data.stage || "").trim().toLowerCase();
  if (rawStatus === "canceled" || rawStatus === "cancelled" || rawStage === "canceled" || rawStage === "cancelled") {
    return false;
  }
  if (rawStatus === "published" || rawStage === "published" || rawStatus === "publishing" || rawStatus === "scheduled" || rawStage === "scheduled") {
    return false;
  }
  const allowed = new Set(["draft", "ready", "planned", ""]);
  return allowed.has(rawStatus) && allowed.has(rawStage);
}

/**
 * Resolves server-authoritative scheduling membership allowance.
 * Reuses centralized `readMembershipAccess` (which verifies `hasOwnerEntitlement`,
 * `ContentPaysBundle`, and ThreadsWorks Pro) plus legacy Stripe subscription fallback.
 */
export async function resolveSchedulingAllowance(
  db: Firestore,
  uid: string,
  caller: { email?: string | null; email_verified?: boolean } | null,
  tx?: FirebaseFirestore.Transaction
): Promise<{ planTier: "free" | "pro" | "owner"; isPro: boolean; dailyLimit: number }> {
  const membership = await readMembershipAccess(db, uid, tx);
  if (membership.isOwner) {
    return { planTier: "owner", isPro: true, dailyLimit: THREADS_DAILY_API_PUBLISH_LIMIT };
  }
  const subQuery = db
    .collection("stripe_subscriptions")
    .where("userId", "==", uid)
    .where("status", "in", ["active", "trialing"])
    .limit(1);
  const subs = tx ? await tx.get(subQuery) : await subQuery.get();
  const hasPro =
    ENTITLED_PRO_UIDS.has(uid) ||
    (caller?.email_verified === true && ENTITLED_PRO_EMAILS.has((caller.email || "").toLowerCase())) ||
    !subs.empty ||
    membership.appIds.includes("threadsworks");

  return hasPro
    ? { planTier: "pro", isPro: true, dailyLimit: THREADS_DAILY_API_PUBLISH_LIMIT }
    : { planTier: "free", isPro: false, dailyLimit: FREE_DAILY_SCHEDULE_LIMIT };
}

/**
 * Computes the complete timezone- & DST-aware daily slot grid for a single local calendar day.
 */
export function computeDailySlotGrid(params: {
  dateKey: string;
  timeZone: string;
  scheduledPosts: Array<{ id: string; title: string; scheduledForMs: number; publishUnits?: number }>;
  publishedPosts?: Array<{ id: string; title: string; publishedAtMs: number; publishUnits?: number }>;
  rollingPlatformEvents?: readonly PlatformPublishUnitEvent[];
  dailyLimit: number;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  nowMs?: number;
}): DayAvailabilitySummary {
  const intervalMinutes = Math.max(5, Math.min(60, Math.floor(params.intervalMinutes ?? DEFAULT_GAP_INTERVAL_MINUTES)));
  const startHour = Math.max(0, Math.min(23, Math.floor(params.startHour ?? DEFAULT_GAP_START_HOUR)));
  const endHour = Math.max(startHour + 1, Math.min(24, Math.floor(params.endHour ?? DEFAULT_GAP_END_HOUR)));
  const nowMs = params.nowMs ?? Date.now();
  const publishedPosts = params.publishedPosts ?? [];
  const rollingEvents: readonly PlatformPublishUnitEvent[] =
    params.rollingPlatformEvents ?? [
      ...params.scheduledPosts.map((p) => ({ ms: p.scheduledForMs, publishUnits: p.publishUnits ?? 1 })),
      ...publishedPosts.map((p) => ({ ms: p.publishedAtMs, publishUnits: p.publishUnits ?? 1 })),
    ];

  // Count scheduled posts already placed on this local calendar date (even outside 06:00-24:00)
  const scheduledOnDay = params.scheduledPosts.filter(
    (p) => formatDateKeyInTimeZone(new Date(p.scheduledForMs), params.timeZone) === params.dateKey
  );
  const publishedOnDay = publishedPosts.filter(
    (p) => formatDateKeyInTimeZone(new Date(p.publishedAtMs), params.timeZone) === params.dateKey
  );

  const scheduledCount = scheduledOnDay.length;
  const publishedCount = publishedOnDay.length;
  const effectiveDailyLimit = Math.min(THREADS_DAILY_API_PUBLISH_LIMIT, Math.max(0, params.dailyLimit));
  const remainingAllowance = Math.max(0, effectiveDailyLimit - scheduledCount);

  const slots: CalendarSlotView[] = [];
  let totalFutureSlots = 0;
  let openSlotCount = 0;

  for (let totalMinutes = startHour * 60; totalMinutes < endHour * 60; totalMinutes += intervalMinutes) {
    const hour = Math.floor(totalMinutes / 60);
    const minute = totalMinutes % 60;
    const slotDate = zonedWallClockToUtcDate(params.dateKey, hour, minute, params.timeZone);
    if (!slotDate) {
      // Skipped non-existent DST Spring Forward wall-clock slot
      continue;
    }
    const slotMs = slotDate.getTime();
    const slotEndMs = slotMs + intervalMinutes * 60_000;

    const scheduledMatch = scheduledOnDay.find(
      (p) => p.scheduledForMs >= slotMs && p.scheduledForMs < slotEndMs
    );
    const publishedMatch = !scheduledMatch
      ? publishedOnDay.find((p) => p.publishedAtMs >= slotMs && p.publishedAtMs < slotEndMs)
      : undefined;

    let status: SlotAvailabilityStatus;
    let occupied = false;
    let postId: string | undefined;
    let postTitle: string | undefined;

    if (scheduledMatch) {
      status = "scheduled";
      occupied = true;
      postId = scheduledMatch.id;
      postTitle = scheduledMatch.title;
    } else if (publishedMatch) {
      status = "published";
      occupied = true;
      postId = publishedMatch.id;
      postTitle = publishedMatch.title;
    } else if (slotMs <= nowMs) {
      status = "unavailable_past";
      occupied = false;
    } else {
      totalFutureSlots++;
      const fitsRolling24h = canFitRollingPlatformPublishLimit(rollingEvents, slotMs, 1, THREADS_DAILY_API_PUBLISH_LIMIT);
      if (remainingAllowance <= 0 || !fitsRolling24h) {
        status = "unavailable_limit";
        occupied = false;
      } else {
        status = "available";
        occupied = false;
        openSlotCount++;
      }
    }

    slots.push({
      scheduledFor: slotDate.toISOString(),
      localDateKey: params.dateKey,
      localTimeLabel: formatLocalTimeLabel(slotDate, params.timeZone),
      hour,
      minute,
      status,
      occupied,
      ...(postId ? { postId } : {}),
      ...(postTitle ? { postTitle } : {}),
    });
  }

  return {
    dateKey: params.dateKey,
    scheduledCount,
    publishedCount,
    dailyLimit: effectiveDailyLimit,
    remainingAllowance,
    openSlotCount: Math.min(openSlotCount, remainingAllowance),
    totalFutureSlots,
    slots,
  };
}

/**
 * Queries real Firestore reservations and drafts for 1–7 days to power Daily Plan,
 * Weekly Plan, Content Engine auto-schedule preview, and Schedule All controls.
 */
export async function getCalendarAvailability(params: {
  db: Firestore;
  uid: string;
  caller?: { email?: string | null; email_verified?: boolean } | null;
  timeZone: string;
  startDateKey?: string;
  days?: number;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  nowMs?: number;
}): Promise<CalendarAvailabilityResponse> {
  const timeZone = canonicalizeTimeZone(params.timeZone);
  const nowMs = params.nowMs ?? Date.now();
  const startDateKey =
    params.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(params.startDateKey)
      ? params.startDateKey
      : formatDateKeyInTimeZone(new Date(nowMs), timeZone);
  const dayCount = Math.max(1, Math.min(14, Math.floor(params.days ?? 1)));
  const intervalMinutes = Math.max(5, Math.min(60, Math.floor(params.intervalMinutes ?? DEFAULT_GAP_INTERVAL_MINUTES)));
  const startHour = Math.max(0, Math.min(23, Math.floor(params.startHour ?? DEFAULT_GAP_START_HOUR)));
  const endHour = Math.max(startHour + 1, Math.min(24, Math.floor(params.endHour ?? DEFAULT_GAP_END_HOUR)));

  const [allowance, userPostsSnap] = await Promise.all([
    resolveSchedulingAllowance(params.db, params.uid, params.caller ?? null),
    params.db.collection("posts").where("userId", "==", params.uid).get(),
  ]);

  const scheduledPosts: Array<{ id: string; title: string; scheduledForMs: number; publishUnits: number }> = [];
  const publishedPosts: Array<{ id: string; title: string; publishedAtMs: number; publishUnits: number }> = [];
  const eligibleDrafts: EligibleDraftSummary[] = [];

  for (const docSnap of userPostsSnap.docs) {
    const data = docSnap.data();
    const rawStatus = String(data?.status || "").trim().toLowerCase();
    const rawStage = String(data?.stage || "").trim().toLowerCase();
    const title = String(data?.title || data?.hook || "Untitled Post").slice(0, 120);
    const publishUnits = countPublishUnitsForPost(data);

    if (
      (rawStatus === "scheduled" || rawStatus === "publishing") &&
      !data?.isPublished &&
      !data?.isCanceled &&
      !data?.isCancelled &&
      !data?.cancelRequested
    ) {
      const isoStr = toIsoSafe(data?.scheduledFor);
      if (isoStr) {
        scheduledPosts.push({ id: docSnap.id, title, scheduledForMs: Date.parse(isoStr), publishUnits });
      }
      continue;
    }

    if (data?.isPublished || rawStatus === "published" || rawStage === "published") {
      const pubIso = toIsoSafe(data?.publishedAt || data?.scheduledFor || data?.updatedAt);
      if (pubIso) {
        publishedPosts.push({ id: docSnap.id, title, publishedAtMs: Date.parse(pubIso), publishUnits });
      }
      continue;
    }

    if (isDraftEligibleForUnifiedBulk(data, params.uid)) {
      const contentCheck = extractValidThreadParts(data);
      const updatedAt = toIsoSafe(data?.updatedAt) || toIsoSafe(data?.createdAt) || new Date(nowMs).toISOString();
      eligibleDrafts.push({
        id: docSnap.id,
        title,
        stage: String(data?.stage || data?.status || "Draft"),
        status: String(data?.status || "Draft"),
        plannedDate: typeof data?.plannedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.plannedDate) ? data.plannedDate : null,
        threadPartsCount: contentCheck.parts.length,
        updatedAt,
        validContent: contentCheck.valid,
        ...(contentCheck.reason ? { invalidReason: contentCheck.reason } : {}),
      });
    }
  }

  eligibleDrafts.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const rollingPlatformEvents: PlatformPublishUnitEvent[] = [
    ...scheduledPosts.map((p) => ({ ms: p.scheduledForMs, publishUnits: p.publishUnits })),
    ...publishedPosts.map((p) => ({ ms: p.publishedAtMs, publishUnits: p.publishUnits })),
  ];

  const days: DayAvailabilitySummary[] = [];
  for (let d = 0; d < dayCount; d++) {
    const dateKey = addDaysToDateKey(startDateKey, d);
    days.push(
      computeDailySlotGrid({
        dateKey,
        timeZone,
        scheduledPosts,
        publishedPosts,
        rollingPlatformEvents,
        dailyLimit: allowance.dailyLimit,
        intervalMinutes,
        startHour,
        endHour,
        nowMs,
      })
    );
  }

  return {
    timeZone,
    planTier: allowance.planTier,
    isPro: allowance.isPro,
    dailyLimit: allowance.dailyLimit,
    platformDailyLimit: THREADS_DAILY_API_PUBLISH_LIMIT,
    intervalMinutes,
    startHour,
    endHour,
    days,
    eligibleDraftsCount: eligibleDrafts.filter((d) => d.validContent).length,
    eligibleDrafts,
    generatedAt: new Date(nowMs).toISOString(),
  };
}

function pruneBatchReceipts(
  existing: unknown,
  nextKey: string,
  receipt: UnifiedScheduleResult
): Record<string, UnifiedScheduleResult & { recordedAtMs: number }> {
  const entries: Array<[string, UnifiedScheduleResult & { recordedAtMs: number }]> = [];
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    for (const [k, v] of Object.entries(existing as Record<string, any>)) {
      if (k !== nextKey && v && typeof v === "object" && Array.isArray(v.scheduled)) {
        entries.push([k, v as UnifiedScheduleResult & { recordedAtMs: number }]);
      }
    }
  }
  entries.push([nextKey, { ...receipt, recordedAtMs: Date.now() }]);
  entries.sort((a, b) => (b[1].recordedAtMs || 0) - (a[1].recordedAtMs || 0));
  return Object.fromEntries(entries.slice(0, MAX_STORED_BATCH_RECEIPTS));
}

export function formatSchedulingSummaryText(params: {
  createdCount?: number;
  scheduledCount: number;
  draftCount: number;
  skippedCount?: number;
  isGenerationAutoSchedule?: boolean;
}): string {
  const parts: string[] = [];
  if (params.isGenerationAutoSchedule && typeof params.createdCount === "number" && params.createdCount > 0) {
    parts.push(`${params.createdCount} ${params.createdCount === 1 ? "post" : "posts"} created.`);
  }
  parts.push(`${params.scheduledCount} scheduled.`);
  if (params.draftCount > 0) {
    parts.push(`${params.draftCount} saved as ${params.draftCount === 1 ? "draft" : "drafts"}.`);
  } else if ((params.skippedCount || 0) > 0) {
    parts.push(`${params.skippedCount} skipped.`);
  }
  return parts.join(" ");
}

/**
 * Records privacy-safe, real-outcome scheduling telemetry to structured logs and
 * aggregate user counters (reusable by Prompt 15: First Sale Engine & Creator Success Score).
 * Explicitly separates measured execution metrics (`measuredSchedulingDurationMs`) from
 * heuristic time-savings estimates (`estimatedWorkflowSecondsSaved`, `timeSavingsBasis: "estimate"`).
 * Never blocks or fails a scheduling transaction and never presents estimates as measured savings.
 */
export async function recordSchedulingTelemetryEvent(
  db: Firestore | null,
  payload: SchedulingTelemetryPayload
): Promise<void> {
  const scheduledCount = Math.max(0, Math.floor(payload.scheduledCount ?? 0));
  const overflowDraftCount = Math.max(0, Math.floor(payload.overflowDraftCount ?? 0));
  const estimatedSecondsSaved = scheduledCount * ESTIMATED_SECONDS_SAVED_PER_AUTO_POST;
  const measuredSchedulingDurationMs =
    typeof payload.durationMs === "number" && Number.isFinite(payload.durationMs)
      ? Math.max(0, Math.round(payload.durationMs))
      : null;

  logStructuredEvent({
    severity: payload.event === "scheduling_failed" ? "WARNING" : "INFO",
    event: `scheduling_${payload.event}`,
    app: "calendar",
    requestId: payload.requestId,
    jobId: payload.jobId,
    durationMs: payload.durationMs,
    details: {
      mode: payload.mode,
      requestedCount: payload.requestedCount,
      scheduledCount,
      overflowDraftCount,
      skippedCount: payload.skippedCount ?? 0,
      measuredSchedulingDurationMs,
      measuredWorkflowSecondsSaved: null,
      estimatedWorkflowSecondsSaved: estimatedSecondsSaved,
      estimatedSecondsSavedPerPost: ESTIMATED_SECONDS_SAVED_PER_AUTO_POST,
      timeSavingsBasis: "estimate",
      workflowTimeSavingsIsEstimate: true,
      ...(payload.failureCode ? { failureCode: payload.failureCode } : {}),
    },
  });

  if (!db || !payload.userId || payload.userId === "anonymous") return;

  try {
    const metricsRef = db.collection("users").doc(payload.userId).collection("telemetry").doc("scheduling_metrics");
    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      timeSavingsBasis: "estimate",
      workflowTimeSavingsIsEstimate: true,
      estimatedSecondsSavedPerPost: ESTIMATED_SECONDS_SAVED_PER_AUTO_POST,
    };
    if (measuredSchedulingDurationMs !== null) {
      patch.measuredSchedulingDurationMsTotal = FieldValue.increment(measuredSchedulingDurationMs);
    }
    if (payload.event === "auto_schedule_requested") {
      patch.autoScheduleRequestedCount = FieldValue.increment(1);
    } else if (payload.event === "auto_schedule_completed") {
      patch.autoScheduleCompletedCount = FieldValue.increment(1);
      if (scheduledCount > 0) {
        patch.postsAutoScheduledTotal = FieldValue.increment(scheduledCount);
        patch.estimatedWorkflowSecondsSavedTotal = FieldValue.increment(estimatedSecondsSaved);
      }
      if (overflowDraftCount > 0) {
        patch.overflowDraftsCreatedTotal = FieldValue.increment(overflowDraftCount);
      }
    } else if (payload.event === "bulk_schedule_completed") {
      patch.bulkScheduleCompletedCount = FieldValue.increment(1);
      if (scheduledCount > 0) {
        patch.postsBulkScheduledTotal = FieldValue.increment(scheduledCount);
        patch.estimatedWorkflowSecondsSavedTotal = FieldValue.increment(estimatedSecondsSaved);
      }
      if (overflowDraftCount > 0) {
        patch.overflowDraftsCreatedTotal = FieldValue.increment(overflowDraftCount);
      }
    } else if (payload.event === "scheduling_failed") {
      patch.schedulingFailuresTotal = FieldValue.increment(1);
    }

    await metricsRef.set(patch, { merge: true });
  } catch {
    // Non-critical telemetry must never break user scheduling workflows
  }
}

/**
 * Unified server-authoritative transactional scheduling engine shared by:
 * - Automatic scheduling after durable content generation (1, 4, 7 posts)
 * - Schedule All to Calendar (Content Engine, Content Library, Daily Plan, Weekly Plan)
 * - Bulk draft scheduling & calendar gap filling
 */
export async function executeUnifiedSchedule(params: {
  db: Firestore;
  uid: string;
  caller?: { email?: string | null; email_verified?: boolean } | null;
  mode: "auto_fill" | "bulk" | "weekly";
  items: UnifiedScheduleItemInput[];
  timeZone: string;
  dateKey?: string;
  startAtIso?: string;
  dailyStartTime?: string;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  allowAdditionalDays?: boolean;
  allowPartial?: boolean;
  /** Server-only: schedule precisely the supplied instants, never shift or partially commit. */
  exactSchedule?: boolean;
  expectedConnection?: { threadsUsername: string; threadsUserId: string };
  idempotencyKey?: string | null;
  requestId?: string;
  jobId?: string;
  isGenerationAutoSchedule?: boolean;
  nowMs?: number;
}): Promise<UnifiedScheduleResult> {
  const startedAt = Date.now();
  const timeZone = canonicalizeTimeZone(params.timeZone);
  const nowMs = params.nowMs ?? Date.now();
  const now = new Date(nowMs);
  const nowIso = now.toISOString();
  const exactSchedule = params.exactSchedule === true;
  const allowPartial = !exactSchedule && params.allowPartial !== false;
  const allowAdditionalDays = params.allowAdditionalDays === true;
  const idempotencyKey = normalizeUnifiedIdempotencyKey(params.idempotencyKey);

  if (!Array.isArray(params.items) || params.items.length < 1 || params.items.length > 499) {
    throw new UnifiedScheduleError("Select between 1 and 499 posts to schedule.", 400, "INVALID_SELECTION");
  }

  const targetDateKey =
    params.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(params.dateKey)
      ? params.dateKey
      : formatDateKeyInTimeZone(now, timeZone);

  const intervalMinutes = Math.max(
    1,
    Math.min(1440, Math.floor(params.intervalMinutes ?? DEFAULT_GAP_INTERVAL_MINUTES))
  );
  const gapIntervalMinutes = Math.max(
    5,
    Math.min(60, Math.floor(params.intervalMinutes ?? DEFAULT_GAP_INTERVAL_MINUTES))
  );
  const startHour = Math.max(0, Math.min(23, Math.floor(params.startHour ?? DEFAULT_GAP_START_HOUR)));
  const endHour = Math.max(startHour + 1, Math.min(24, Math.floor(params.endHour ?? DEFAULT_GAP_END_HOUR)));
  const dailyStartTime =
    params.dailyStartTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(params.dailyStartTime)
      ? params.dailyStartTime
      : "08:00";

  // Deduplicate input IDs while preserving exact order
  const seenInputIds = new Set<string>();
  const normalizedItems: UnifiedScheduleItemInput[] = [];
  for (const item of params.items) {
    if (!item || typeof item !== "object") continue;
    const dedupKey =
      (item.deterministicDocId && item.deterministicDocId.trim()) ||
      (item.id && !isEphemeralClientId(item.id) ? item.id.trim() : null);
    if (dedupKey) {
      if (seenInputIds.has(dedupKey)) {
        if (exactSchedule) throw new UnifiedScheduleError("Duplicate post in schedule.", 400, "DUPLICATE_POST");
        continue;
      }
      seenInputIds.add(dedupKey);
    }
    normalizedItems.push(item);
  }
  if (normalizedItems.length === 0) {
    throw new UnifiedScheduleError("No eligible posts were provided for scheduling.", 400, "INVALID_SELECTION");
  }

  try {
    const result = await params.db.runTransaction(async (tx) => {
      // Contend on the per-user server-owned scheduling guard to prevent concurrent races.
      const guardRef = params.db.collection("bulk_schedule_guards").doc(params.uid);
      const guardSnap = await tx.get(guardRef);
      const guardData = guardSnap.data();

      if (exactSchedule && params.expectedConnection) {
        const connection = (await tx.get(params.db.collection("connections").doc(params.uid))).data();
        if (connection?.connectionStatus !== "connected" ||
            String(connection.threadsUsername || "").trim() !== params.expectedConnection.threadsUsername ||
            String(connection.threadsUserId || "") !== params.expectedConnection.threadsUserId) {
          throw new UnifiedScheduleError("Threads account changed. Request a fresh preview.", 409, "ACCOUNT_CHANGED");
        }
      }

      // 1. Transactional idempotency replay check — zero duplicates on retries or reconnects!
      if (idempotencyKey && guardData?.batchReceipts?.[idempotencyKey]) {
        const prior = guardData.batchReceipts[idempotencyKey] as UnifiedScheduleResult;
        return {
          ...prior,
          deduplicated: true,
          requestId: params.requestId || prior.requestId,
        };
      }

      // 2. Server-authoritative membership allowance & existing active reservations + recent published posts
      const allowance = await resolveSchedulingAllowance(params.db, params.uid, params.caller ?? null, tx);
      const [currentScheduledSnap, currentPublishedSnap] = await Promise.all([
        tx.get(params.db.collection("posts").where("userId", "==", params.uid).where("status", "==", "Scheduled")),
        tx.get(params.db.collection("posts").where("userId", "==", params.uid).where("status", "==", "Published")),
      ]);

      const occupiedMinutes = new Set<number>();
      const occupiedGapIntervals = new Set<string>();
      const countsByDay = new Map<string, number>();
      const rollingPlatformEvents: PlatformPublishUnitEvent[] = [];

      const makeGapKey = (date: Date) => {
        const z = getZonedWallClockParts(date, timeZone);
        return `${z.dateKey}:${z.hour}:${Math.floor(z.minute / gapIntervalMinutes)}`;
      };

      const activeContent = new Set<string>();
      const activeScheduledDocs = exactSchedule
        ? [...currentScheduledSnap.docs, ...(await tx.get(params.db.collection("posts").where("userId", "==", params.uid).where("status", "==", "Publishing"))).docs]
        : currentScheduledSnap.docs;
      for (const docSnap of activeScheduledDocs) {
        const data = docSnap.data();
        if (data?.isPublished || data?.isCanceled || data?.isCancelled || data?.cancelRequested) continue;
        if (exactSchedule) activeContent.add(JSON.stringify(extractValidThreadParts(data).parts));
        const isoStr = toIsoSafe(data?.scheduledFor);
        if (!isoStr) continue;
        const d = new Date(isoStr);
        occupiedMinutes.add(Math.floor(d.getTime() / 60_000));
        occupiedGapIntervals.add(makeGapKey(d));
        const dKey = formatDateKeyInTimeZone(d, timeZone);
        countsByDay.set(dKey, (countsByDay.get(dKey) || 0) + 1);
        rollingPlatformEvents.push({ ms: d.getTime(), publishUnits: countPublishUnitsForPost(data) });
      }

      for (const docSnap of currentPublishedSnap.docs) {
        const data = docSnap.data();
        const pubIso = toIsoSafe(data?.publishedAt || data?.scheduledFor || data?.updatedAt);
        if (!pubIso) continue;
        const pubMs = Date.parse(pubIso);
        if (!Number.isFinite(pubMs)) continue;
        // Include published posts from the last 24h (or future edge) toward Meta's rolling 24h ceiling
        if (pubMs >= nowMs - ROLLING_PLATFORM_WINDOW_MS) {
          rollingPlatformEvents.push({ ms: pubMs, publishUnits: countPublishUnitsForPost(data) });
        }
      }

      // 3. Resolve existing cloud documents cleanly before writing (all reads before writes!)
      const docRefs = normalizedItems.map((item) => {
        if (item.deterministicDocId && !item.deterministicDocId.includes("/")) {
          return params.db.collection("posts").doc(item.deterministicDocId);
        }
        if (item.id && !isEphemeralClientId(item.id) && !item.id.includes("/")) {
          return params.db.collection("posts").doc(item.id);
        }
        return params.db.collection("posts").doc();
      });

      const existingSnaps = docRefs.length > 0 ? await tx.getAll(...docRefs) : [];

      const scheduled: ScheduledPostReceiptItem[] = [];
      const overflowDrafts: OverflowDraftReceiptItem[] = [];
      const unavailableReasonsSet = new Set<string>();
      let skippedCount = 0;

      // Helper to find the next available gap slot on a day (or across up to 14 days if allowAdditionalDays)
      const allocateGapSlot = (
        startDayKey: string,
        candidateUnits: number
      ): { date: Date; dateKey: string } | { reason: string; reasonCode: string } => {
        const maxDays = allowAdditionalDays ? 14 : 1;
        let sawFreeLimitBlock = false;
        let sawRollingPlatformBlock = false;

        for (let dayOffset = 0; dayOffset < maxDays; dayOffset++) {
          const dKey = addDaysToDateKey(startDayKey, dayOffset);
          const dayCount = countsByDay.get(dKey) || 0;
          if (!allowance.isPro && dayCount >= allowance.dailyLimit) {
            sawFreeLimitBlock = true;
            continue;
          }

          for (let mins = startHour * 60; mins < endHour * 60; mins += gapIntervalMinutes) {
            const h = Math.floor(mins / 60);
            const m = mins % 60;
            const candidate = zonedWallClockToUtcDate(dKey, h, m, timeZone);
            if (!candidate) continue;
            const candidateMs = candidate.getTime();
            if (candidateMs <= nowMs) continue;
            const minuteKey = Math.floor(candidateMs / 60_000);
            const gapKey = `${dKey}:${h}:${Math.floor(m / gapIntervalMinutes)}`;
            if (occupiedMinutes.has(minuteKey) || occupiedGapIntervals.has(gapKey)) continue;

            if (!canFitRollingPlatformPublishLimit(rollingPlatformEvents, candidateMs, candidateUnits, THREADS_DAILY_API_PUBLISH_LIMIT)) {
              sawRollingPlatformBlock = true;
              continue;
            }

            occupiedMinutes.add(minuteKey);
            occupiedGapIntervals.add(gapKey);
            countsByDay.set(dKey, dayCount + 1);
            rollingPlatformEvents.push({ ms: candidateMs, publishUnits: candidateUnits });
            return { date: candidate, dateKey: dKey };
          }
        }

        if (sawRollingPlatformBlock) {
          return {
            reason: `Meta Threads rolling 24-hour publishing limit (${THREADS_DAILY_API_PUBLISH_LIMIT} posts/parts per 24h) would be exceeded by this ${candidateUnits}-part post on ${startDayKey}.`,
            reasonCode: "PLATFORM_ROLLING_24H_LIMIT_REACHED",
          };
        }
        if (sawFreeLimitBlock) {
          return {
            reason: `Free plan daily scheduling limit (${FREE_DAILY_SCHEDULE_LIMIT}/day) reached for ${startDayKey}. Upgrade to Pro for unlimited daily scheduling.`,
            reasonCode: "FREE_DAILY_LIMIT_REACHED",
          };
        }
        return {
          reason: `No remaining future ${gapIntervalMinutes}-minute calendar gaps available on ${startDayKey}.`,
          reasonCode: "NO_REMAINING_SLOTS_TODAY",
        };
      };

      // Cursor for bulk mode
      let bulkCursorMs = (() => {
        if (params.startAtIso) {
          const parsed = Date.parse(params.startAtIso);
          if (Number.isFinite(parsed) && parsed > nowMs) return parsed;
        }
        return Math.ceil((nowMs + 5 * 60_000) / 60_000) * 60_000;
      })();

      const allocateBulkSlot = (
        candidateUnits: number
      ): { date: Date; dateKey: string } | { reason: string; reasonCode: string } => {
        let sawRollingPlatformBlock = false;
        for (let attempts = 0; attempts < 5000; attempts++) {
          const candidate = new Date(bulkCursorMs);
          const candidateMs = candidate.getTime();
          if (candidateMs <= nowMs) {
            bulkCursorMs = Math.ceil((nowMs + 60_000) / 60_000) * 60_000;
            continue;
          }
          const dKey = formatDateKeyInTimeZone(candidate, timeZone);
          const dayCount = countsByDay.get(dKey) || 0;
          if (!allowance.isPro && dayCount >= allowance.dailyLimit) {
            if (!allowAdditionalDays && params.dateKey && dKey === params.dateKey) {
              return {
                reason: `Free plan daily scheduling limit (${FREE_DAILY_SCHEDULE_LIMIT}/day) reached for ${dKey}.`,
                reasonCode: "FREE_DAILY_LIMIT_REACHED",
              };
            }
            const nextDay = addDaysToDateKey(dKey, 1);
            const nextStart = zonedWallClockToUtcDate(nextDay, startHour, 0, timeZone) || new Date(bulkCursorMs + 60 * 60_000);
            bulkCursorMs = nextStart.getTime();
            continue;
          }
          const minuteKey = Math.floor(candidateMs / 60_000);
          if (occupiedMinutes.has(minuteKey)) {
            bulkCursorMs += intervalMinutes * 60_000;
            continue;
          }
          if (!canFitRollingPlatformPublishLimit(rollingPlatformEvents, candidateMs, candidateUnits, THREADS_DAILY_API_PUBLISH_LIMIT)) {
            sawRollingPlatformBlock = true;
            if (!allowAdditionalDays && params.dateKey && dKey === params.dateKey) {
              return {
                reason: `Meta Threads rolling 24-hour publishing limit (${THREADS_DAILY_API_PUBLISH_LIMIT} posts/parts per 24h) would be exceeded by this ${candidateUnits}-part post on ${dKey}.`,
                reasonCode: "PLATFORM_ROLLING_24H_LIMIT_REACHED",
              };
            }
            bulkCursorMs += Math.max(intervalMinutes, 20) * 60_000;
            continue;
          }
          occupiedMinutes.add(minuteKey);
          countsByDay.set(dKey, dayCount + 1);
          rollingPlatformEvents.push({ ms: candidateMs, publishUnits: candidateUnits });
          bulkCursorMs += intervalMinutes * 60_000;
          return { date: candidate, dateKey: dKey };
        }
        if (sawRollingPlatformBlock) {
          return {
            reason: `Meta Threads rolling 24-hour publishing limit (${THREADS_DAILY_API_PUBLISH_LIMIT} posts/parts per 24h) reached.`,
            reasonCode: "PLATFORM_ROLLING_24H_LIMIT_REACHED",
          };
        }
        return { reason: "No available future calendar slot could be found.", reasonCode: "NO_AVAILABLE_SLOT" };
      };

      const allocateWeeklySlot = (
        plannedDateKey: string,
        candidateUnits: number
      ): { date: Date; dateKey: string } | { reason: string; reasonCode: string } => {
        const todayKey = formatDateKeyInTimeZone(now, timeZone);
        if (plannedDateKey < todayKey) {
          return {
            reason: `Planned date ${plannedDateKey} is in the past. Move the post to today or a future day.`,
            reasonCode: "PAST_PLANNED_DATE",
          };
        }
        const dayCount = countsByDay.get(plannedDateKey) || 0;
        if (!allowance.isPro && dayCount >= allowance.dailyLimit) {
          return {
            reason: `Free plan daily scheduling limit (${FREE_DAILY_SCHEDULE_LIMIT}/day) reached for ${plannedDateKey}.`,
            reasonCode: "FREE_DAILY_LIMIT_REACHED",
          };
        }
        let sawRollingPlatformBlock = false;
        const [startH, startM] = dailyStartTime.split(":").map(Number);
        for (let mins = startH * 60 + startM; mins < 24 * 60; mins += intervalMinutes) {
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          const candidate = zonedWallClockToUtcDate(plannedDateKey, h, m, timeZone);
          if (!candidate || candidate.getTime() <= nowMs) continue;
          const candidateMs = candidate.getTime();
          const minuteKey = Math.floor(candidateMs / 60_000);
          if (occupiedMinutes.has(minuteKey)) continue;
          if (!canFitRollingPlatformPublishLimit(rollingPlatformEvents, candidateMs, candidateUnits, THREADS_DAILY_API_PUBLISH_LIMIT)) {
            sawRollingPlatformBlock = true;
            continue;
          }
          occupiedMinutes.add(minuteKey);
          countsByDay.set(plannedDateKey, dayCount + 1);
          rollingPlatformEvents.push({ ms: candidateMs, publishUnits: candidateUnits });
          return { date: candidate, dateKey: plannedDateKey };
        }
        if (sawRollingPlatformBlock) {
          return {
            reason: `Meta Threads rolling 24-hour publishing limit (${THREADS_DAILY_API_PUBLISH_LIMIT} posts/parts per 24h) would be exceeded by this ${candidateUnits}-part post on ${plannedDateKey}.`,
            reasonCode: "PLATFORM_ROLLING_24H_LIMIT_REACHED",
          };
        }
        return {
          reason: `No remaining future slots on ${plannedDateKey}. Move this post to another day or reduce the interval.`,
          reasonCode: "NO_REMAINING_SLOTS_ON_PLANNED_DAY",
        };
      };

      // Prepare writes (execute all tx writes after all tx reads!)
      const pendingWrites: Array<() => void> = [];

      for (let i = 0; i < normalizedItems.length; i++) {
        const item = normalizedItems[i];
        const ref = docRefs[i];
        const snap = existingSnaps[i];
        const existingData = snap?.exists ? snap.data() : null;
        if (exactSchedule) {
          if (item.id && (!existingData || ref.id !== item.id)) {
            throw new UnifiedScheduleError("Selected draft is unavailable.", 409, "DRAFT_UNAVAILABLE");
          }
          // Deterministic IDs prevent a repeated native request from re-creating a post
          // after the bounded batch-receipt cache has pruned its original receipt.
          if (item.deterministicDocId && existingData) {
            throw new UnifiedScheduleError("This exact post already exists. Check your calendar.", 409, "DUPLICATE_POST");
          }
          if (existingData && existingData.userId === params.uid) {
            const approved = extractValidThreadParts(item);
            const current = extractValidThreadParts(existingData);
            if (!approved.valid || !current.valid || JSON.stringify(approved.parts) !== JSON.stringify(current.parts)) {
              throw new UnifiedScheduleError("Draft content changed. Review the current draft before scheduling.", 409, "DRAFT_CHANGED");
            }
          }
        }

        // Ownership & state guard for existing Firestore documents
        if (existingData) {
          if (existingData.userId !== params.uid) {
            if (!allowPartial) {
              throw new UnifiedScheduleError("You do not have permission to schedule one of the selected drafts.", 403, "FORBIDDEN");
            }
            skippedCount++;
            unavailableReasonsSet.add("Skipped a post belonging to a different account.");
            continue;
          }

          // If deterministic doc already scheduled (e.g. partial retry), treat cleanly without duplicating!
          if (
            item.deterministicDocId &&
            String(existingData.status || "").toLowerCase() === "scheduled" &&
            !existingData.isCanceled &&
            !existingData.isCancelled &&
            toIsoSafe(existingData.scheduledFor)
          ) {
            const existingIso = toIsoSafe(existingData.scheduledFor)!;
            const d = new Date(existingIso);
            const parts = extractValidThreadParts(existingData).parts;
            scheduled.push({
              id: ref.id,
              title: String(existingData.title || `Post ${i + 1}`).slice(0, 120),
              scheduledFor: existingIso,
              localDateKey: formatDateKeyInTimeZone(d, timeZone),
              localTimeLabel: formatLocalTimeLabel(d, timeZone),
              threadPartsCount: Math.max(1, parts.length),
            });
            continue;
          }

          if (!isDraftEligibleForUnifiedBulk(existingData, params.uid)) {
            if (!allowPartial) {
              throw new UnifiedScheduleError("A draft changed or is no longer eligible to schedule. Refresh and try again.", 409, "DRAFT_UNAVAILABLE");
            }
            skippedCount++;
            unavailableReasonsSet.add("Some posts were already scheduled, published, or canceled and were skipped.");
            continue;
          }
        }

        // Resolve content (from existing doc or inline generated payload)
        const mergedSource = existingData
          ? {
              ...existingData,
              ...(Array.isArray(item.threadParts) && item.threadParts.length > 0 ? { threadParts: item.threadParts } : {}),
              ...(item.title ? { title: item.title } : {}),
            }
          : item;
        const contentCheck = extractValidThreadParts(mergedSource);
        const title = String(mergedSource.title || contentCheck.parts[0]?.slice(0, 80) || `Post ${i + 1}`).trim().slice(0, 500);
        const hook = String(mergedSource.hook || contentCheck.parts[0] || "").slice(0, 300);
        const singlePost = contentCheck.parts[0] || String(mergedSource.singlePost || "");
        const topics = Array.isArray(mergedSource.topics)
          ? mergedSource.topics.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0).slice(0, 50)
          : [];
        const topic = typeof mergedSource.topic === "string" && mergedSource.topic.trim()
          ? mergedSource.topic.trim().slice(0, 500)
          : topics[0] || String(mergedSource.pillarTitle || "General").slice(0, 500);

        const baseRecordFields: Record<string, unknown> = {
          userId: params.uid,
          title,
          hook,
          singlePost,
          threadParts: contentCheck.parts.length > 0 ? contentCheck.parts : [singlePost],
          format: contentCheck.parts.length > 1 ? "thread" : "post",
          category: typeof mergedSource.category === "string" ? mergedSource.category : "trust",
          topic,
          topics,
          ...(typeof mergedSource.pillarTitle === "string" && mergedSource.pillarTitle.trim()
            ? { pillarTitle: mergedSource.pillarTitle.trim().slice(0, 200) }
            : {}),
          ...(typeof mergedSource.sourceIdeaId === "string" && mergedSource.sourceIdeaId.trim()
            ? { sourceIdeaId: mergedSource.sourceIdeaId.trim().slice(0, 200) }
            : {}),
          ...(typeof mergedSource.sourcePostId === "string" && mergedSource.sourcePostId.trim()
            ? { sourcePostId: mergedSource.sourcePostId.trim().slice(0, 200) }
            : {}),
          ...(typeof mergedSource.sourceApp === "string" && mergedSource.sourceApp.trim()
            ? { sourceApp: mergedSource.sourceApp.trim().slice(0, 80) }
            : {}),
          updatedAt: nowIso,
        };

        if (!contentCheck.valid) {
          const reason = contentCheck.reason || "Invalid thread content.";
          if (!allowPartial) {
            throw new UnifiedScheduleError(reason, 400, "INVALID_CONTENT");
          }
          unavailableReasonsSet.add(reason);
          if (!existingData) {
            pendingWrites.push(() => {
              tx.set(ref, {
                ...baseRecordFields,
                status: "Draft",
                stage: "Draft",
                scheduledFor: null,
                isIdea: false,
                isPublished: false,
                isCanceled: false,
                isCancelled: false,
                cancelRequested: false,
                createdAt: nowIso,
              });
            });
          }
          overflowDrafts.push({
            id: ref.id,
            title,
            reason,
            reasonCode: "INVALID_CONTENT",
            threadPartsCount: contentCheck.parts.length,
          });
          continue;
        }

        // Allocate the next valid future slot according to mode, accounting for multipart thread publish units
        const candidatePublishUnits = Math.max(1, contentCheck.parts.length);
        let allocation: { date: Date; dateKey: string } | { reason: string; reasonCode: string };
        if (exactSchedule) {
          const contentKey = JSON.stringify(contentCheck.parts);
          if (activeContent.has(contentKey)) {
            throw new UnifiedScheduleError("This content is already scheduled.", 409, "DUPLICATE_POST");
          }
          activeContent.add(contentKey);
          const raw = item.exactScheduledFor;
          const ms = raw && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(raw) ? Date.parse(raw) : NaN;
          if (!Number.isFinite(ms) || ms <= (params.nowMs ?? Date.now())) {
            throw new UnifiedScheduleError("Each scheduled time must be a future ISO timestamp with an explicit timezone.", 400, "INVALID_SCHEDULE_TIME");
          }
          const date = new Date(ms);
          const dateKey = formatDateKeyInTimeZone(date, timeZone);
          const minute = Math.floor(ms / 60_000);
          const dayCount = countsByDay.get(dateKey) || 0;
          if (occupiedMinutes.has(minute)) {
            throw new UnifiedScheduleError("The requested calendar minute is occupied. Choose another time.", 409, "SCHEDULE_CONFLICT");
          }
          if (!allowance.isPro && dayCount >= allowance.dailyLimit) {
            throw new UnifiedScheduleError("Daily scheduling allowance reached for " + dateKey + ".", 409, "FREE_DAILY_LIMIT_REACHED");
          }
          if (!canFitRollingPlatformPublishLimit(rollingPlatformEvents, ms, candidatePublishUnits, THREADS_DAILY_API_PUBLISH_LIMIT)) {
            throw new UnifiedScheduleError("Meta Threads rolling 24-hour publishing limit would be exceeded.", 409, "PLATFORM_ROLLING_24H_LIMIT_REACHED");
          }
          occupiedMinutes.add(minute);
          countsByDay.set(dateKey, dayCount + 1);
          rollingPlatformEvents.push({ ms, publishUnits: candidatePublishUnits });
          allocation = { date, dateKey };
        } else if (params.mode === "auto_fill") {
          allocation = allocateGapSlot(targetDateKey, candidatePublishUnits);
        } else if (params.mode === "weekly") {
          const itemDay =
            (item.plannedDate && /^\d{4}-\d{2}-\d{2}$/.test(item.plannedDate) && item.plannedDate) ||
            (typeof existingData?.plannedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(existingData.plannedDate)
              ? existingData.plannedDate
              : targetDateKey);
          allocation = allocateWeeklySlot(itemDay, candidatePublishUnits);
        } else {
          allocation = allocateBulkSlot(candidatePublishUnits);
        }

        if ("reason" in allocation) {
          if (!allowPartial) {
            throw new UnifiedScheduleError(allocation.reason, 409, allocation.reasonCode);
          }
          unavailableReasonsSet.add(allocation.reason);
          // Preserve overflow cleanly as persistent Draft (never lose generated content!)
          if (!existingData) {
            pendingWrites.push(() => {
              tx.set(ref, {
                ...baseRecordFields,
                status: "Draft",
                stage: "Draft",
                plannedDate: item.plannedDate || null,
                scheduledFor: null,
                isIdea: false,
                isPublished: false,
                isCanceled: false,
                isCancelled: false,
                canceledAt: null,
                cancelledAt: null,
                cancelRequested: false,
                cancelRequestedAt: null,
                publishingClaimToken: null,
                createdAt: nowIso,
              });
            });
          }
          overflowDrafts.push({
            id: ref.id,
            title,
            reason: allocation.reason,
            reasonCode: allocation.reasonCode,
            threadPartsCount: contentCheck.parts.length,
          });
          continue;
        }

        // Schedule atomically as a single multipart unit!
        const schedulePatch = {
          status: "Scheduled",
          stage: "Scheduled",
          scheduledFor: Timestamp.fromDate(allocation.date),
          scheduledAt: Timestamp.fromDate(now),
          plannedDate: allocation.dateKey,
          isIdea: false,
          isPublished: false,
          isCanceled: false,
          isCancelled: false,
          canceledAt: null,
          cancelledAt: null,
          cancelRequested: false,
          cancelRequestedAt: null,
          publishingClaimToken: null,
          updatedAt: nowIso,
        };

        if (existingData) {
          pendingWrites.push(() => {
            tx.update(ref, {
              ...baseRecordFields,
              ...schedulePatch,
            });
          });
        } else {
          pendingWrites.push(() => {
            tx.set(ref, {
              ...baseRecordFields,
              ...schedulePatch,
              createdAt: nowIso,
            });
          });
        }

        scheduled.push({
          id: ref.id,
          title,
          scheduledFor: allocation.date.toISOString(),
          localDateKey: allocation.dateKey,
          localTimeLabel: formatLocalTimeLabel(allocation.date, timeZone),
          threadPartsCount: contentCheck.parts.length,
        });
      }

      const unavailableReasons = Array.from(unavailableReasonsSet);
      const summaryText = formatSchedulingSummaryText({
        createdCount: normalizedItems.length,
        scheduledCount: scheduled.length,
        draftCount: overflowDrafts.length,
        skippedCount,
        isGenerationAutoSchedule: params.isGenerationAutoSchedule,
      });

      const receipt: UnifiedScheduleResult = {
        mode: params.mode,
        timeZone,
        dateKey: targetDateKey,
        createdCount: normalizedItems.length,
        scheduledCount: scheduled.length,
        draftCount: overflowDrafts.length,
        skippedCount,
        deduplicated: false,
        planTier: allowance.planTier,
        dailyLimit: allowance.dailyLimit,
        scheduled,
        overflowDrafts,
        unavailableReasons,
        summaryText,
        updatedAt: nowIso,
        ...(params.requestId ? { requestId: params.requestId } : {}),
      };

      // Commit all Firestore writes atomically inside the transaction
      for (const write of pendingWrites) {
        write();
      }

      const guardUpdate: Record<string, unknown> = {
        timeZone,
        updatedAt: Timestamp.fromDate(now),
      };
      if (idempotencyKey) {
        guardUpdate.batchReceipts = pruneBatchReceipts(guardData?.batchReceipts, idempotencyKey, receipt);
      }
      // Replace the bounded map as a whole so pruned receipt keys are actually removed.
      tx.set(guardRef, guardUpdate, { mergeFields: Object.keys(guardUpdate) });

      return receipt;
    });

    void recordSchedulingTelemetryEvent(params.db, {
      event: params.isGenerationAutoSchedule ? "auto_schedule_completed" : "bulk_schedule_completed",
      userId: params.uid,
      requestId: params.requestId,
      jobId: params.jobId,
      mode: params.mode,
      requestedCount: normalizedItems.length,
      scheduledCount: result.scheduledCount,
      overflowDraftCount: result.draftCount,
      skippedCount: result.skippedCount,
      durationMs: Date.now() - startedAt,
    });

    return result;
  } catch (err: any) {
    void recordSchedulingTelemetryEvent(params.db, {
      event: "scheduling_failed",
      userId: params.uid,
      requestId: params.requestId,
      jobId: params.jobId,
      mode: params.mode,
      requestedCount: normalizedItems.length,
      failureCode: err instanceof UnifiedScheduleError ? err.code : "INTERNAL_ERROR",
      durationMs: Date.now() - startedAt,
    });
    throw err;
  }
}
