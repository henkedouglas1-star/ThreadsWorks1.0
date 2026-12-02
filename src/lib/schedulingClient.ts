import { ecosystemFetch } from "../services/ecosystemClient";
import {
  emitContentUpdatedEvent,
  invalidateCanonicalCache,
} from "./canonicalContent";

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

export interface UnifiedScheduleItemPayload {
  id?: string | null;
  deterministicDocId?: string;
  updatedAt?: string | null;
  plannedDate?: string | null;
  title?: string;
  hook?: string;
  singlePost?: string;
  threadParts?: string[];
  category?: string;
  cta?: string;
  postMode?: string;
  platform?: string;
  brandId?: string;
}

export interface ScheduledPostReceipt {
  id: string;
  title: string;
  scheduledFor: string;
  localDateKey: string;
  localTimeLabel: string;
  threadPartsCount: number;
}

export interface OverflowDraftReceipt {
  id: string;
  title: string;
  reason: string;
  reasonCode: string;
  threadPartsCount?: number;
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
  scheduled: ScheduledPostReceipt[];
  overflowDrafts: OverflowDraftReceipt[];
  unavailableReasons: string[];
  summaryText: string;
  updatedAt: string;
  requestId?: string;
}

export function detectLocalTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim()) return tz.trim();
  } catch {
    // Fallback below
  }
  return "UTC";
}

export function formatLocalDateKeyForDate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function createScheduleIdempotencyKey(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "sched";
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${safePrefix}_${rand}`;
}

export async function fetchCalendarAvailability(params: {
  dateKey?: string;
  days?: number;
  timeZone?: string;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  signal?: AbortSignal;
} = {}): Promise<CalendarAvailabilityResponse> {
  const qs = new URLSearchParams();
  qs.set("timeZone", params.timeZone || detectLocalTimeZone());
  if (params.dateKey) qs.set("dateKey", params.dateKey);
  if (params.days !== undefined) qs.set("days", String(params.days));
  if (params.intervalMinutes !== undefined) qs.set("intervalMinutes", String(params.intervalMinutes));
  if (params.startHour !== undefined) qs.set("startHour", String(params.startHour));
  if (params.endHour !== undefined) qs.set("endHour", String(params.endHour));

  return ecosystemFetch<CalendarAvailabilityResponse>(
    `/api/posts/bulk-schedule/availability?${qs.toString()}`,
    { method: "GET", signal: params.signal }
  );
}

export async function executeUnifiedScheduleClient(params: {
  userId?: string;
  mode: "auto_fill" | "bulk" | "weekly";
  items: UnifiedScheduleItemPayload[];
  timeZone?: string;
  dateKey?: string;
  startAtIso?: string;
  dailyStartTime?: string;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  allowAdditionalDays?: boolean;
  allowPartial?: boolean;
  idempotencyKey?: string;
}): Promise<UnifiedScheduleResult> {
  const payload = {
    mode: params.mode,
    items: params.items,
    timeZone: params.timeZone || detectLocalTimeZone(),
    ...(params.dateKey ? { dateKey: params.dateKey } : {}),
    ...(params.startAtIso ? { startAtIso: params.startAtIso } : {}),
    ...(params.dailyStartTime ? { dailyStartTime: params.dailyStartTime } : {}),
    ...(params.intervalMinutes !== undefined ? { intervalMinutes: params.intervalMinutes } : {}),
    ...(params.startHour !== undefined ? { startHour: params.startHour } : {}),
    ...(params.endHour !== undefined ? { endHour: params.endHour } : {}),
    allowAdditionalDays: params.allowAdditionalDays === true,
    allowPartial: params.allowPartial !== false,
    idempotencyKey: params.idempotencyKey || createScheduleIdempotencyKey(params.mode),
  };

  try {
    const result = await ecosystemFetch<UnifiedScheduleResult>("/api/posts/bulk-schedule", {
      method: "POST",
      body: payload,
    });
    if (params.userId && params.userId !== "anonymous") {
      invalidateCanonicalCache(params.userId);
      emitContentUpdatedEvent({
        userId: params.userId,
        action: result.scheduledCount > 0 ? "schedule" : "refresh",
      });
    }
    return result;
  } catch (err) {
    if (params.userId && params.userId !== "anonymous") {
      invalidateCanonicalCache(params.userId);
      emitContentUpdatedEvent({ userId: params.userId, action: "refresh" });
    }
    throw err;
  }
}
