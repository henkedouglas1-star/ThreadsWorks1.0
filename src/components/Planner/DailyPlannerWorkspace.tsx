import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Sparkles,
  FileText,
  Send,
} from "lucide-react";
import { auth } from "../../firebase";
import {
  CONTENT_UPDATED_EVENT,
  type CanonicalContentRecord,
} from "../../lib/canonicalContent";
import { buildDailyGapSlots } from "../../lib/calendarGapPlanner";
import {
  fetchCalendarAvailability,
  executeUnifiedScheduleClient,
  detectLocalTimeZone,
  formatLocalDateKeyForDate,
  createScheduleIdempotencyKey,
  type CalendarAvailabilityResponse,
  type CalendarSlotView,
  type UnifiedScheduleResult,
} from "../../lib/schedulingClient";

interface DailyPlannerWorkspaceProps {
  scheduledTimes?: string[];
  userId?: string;
  records?: CanonicalContentRecord[];
  onNavigateToView?: (view: "calendar" | "weekly" | "library") => void;
}

function isEligibleClientDraft(rec: CanonicalContentRecord, uid: string): boolean {
  if (rec.userId && uid && rec.userId !== uid) return false;
  if (rec.isIdea || rec.isPublished || rec.scheduledFor) return false;
  const stage = String(rec.stage || "").toLowerCase();
  const status = String(rec.status || "").toLowerCase();
  if (stage === "scheduled" || stage === "published" || status === "scheduled" || status === "published") {
    return false;
  }
  return stage === "draft" || stage === "ready" || stage === "planned";
}

export default function DailyPlannerWorkspace({
  scheduledTimes = [],
  userId,
  records = [],
  onNavigateToView,
}: DailyPlannerWorkspaceProps) {
  const [offset, setOffset] = useState(0);
  const [availability, setAvailability] = useState<CalendarAvailabilityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [allowAdditionalDays, setAllowAdditionalDays] = useState(false);
  const [showPastSlots, setShowPastSlots] = useState(false);
  const [scheduleResult, setScheduleResult] = useState<UnifiedScheduleResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");

  const scheduleLockRef = useRef(false);
  const effectiveUserId = userId || auth.currentUser?.uid || "";

  const targetDay = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  }, [offset]);

  const targetDateKey = useMemo(() => formatLocalDateKeyForDate(targetDay), [targetDay]);
  const timeZone = useMemo(() => detectLocalTimeZone(), []);

  const loadAvailability = useCallback(
    async (signal?: AbortSignal) => {
      if (!auth.currentUser?.uid) {
        setAvailability(null);
        return;
      }
      setLoading(true);
      try {
        const res = await fetchCalendarAvailability({
          dateKey: targetDateKey,
          days: 1,
          timeZone,
          intervalMinutes: 20,
          startHour: 6,
          endHour: 24,
          signal,
        });
        setAvailability(res);
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setAvailability(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [targetDateKey, timeZone]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAvailability(controller.signal);
    return () => controller.abort();
  }, [loadAvailability]);

  useEffect(() => {
    const handleUpdated = () => {
      void loadAvailability();
    };
    window.addEventListener(CONTENT_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(CONTENT_UPDATED_EVENT, handleUpdated);
  }, [loadAvailability]);

  const daySummary = availability?.days?.[0] || null;

  // Fallback slot computation if offline or unauthenticated
  const fallbackSlots = useMemo<CalendarSlotView[]>(() => {
    const built = buildDailyGapSlots(targetDay, scheduledTimes, { now: new Date() });
    return built.map((slot) => {
      const dt = new Date(slot.scheduledFor);
      return {
        scheduledFor: slot.scheduledFor,
        localDateKey: targetDateKey,
        localTimeLabel: dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
        hour: dt.getHours(),
        minute: dt.getMinutes(),
        status: slot.occupied ? "scheduled" : "available",
        occupied: slot.occupied,
      };
    });
  }, [targetDay, scheduledTimes, targetDateKey]);

  const allSlots = daySummary ? daySummary.slots : fallbackSlots;
  const visibleSlots = useMemo(
    () => (showPastSlots ? allSlots : allSlots.filter((s) => s.status !== "unavailable_past")),
    [allSlots, showPastSlots]
  );

  const scheduledCount = daySummary
    ? daySummary.scheduledCount
    : allSlots.filter((s) => s.status === "scheduled").length;
  const publishedCount = daySummary
    ? daySummary.publishedCount
    : allSlots.filter((s) => s.status === "published").length;
  const openSlotCount = daySummary
    ? Math.min(daySummary.openSlotCount, daySummary.remainingAllowance)
    : allSlots.filter((s) => s.status === "available").length;
  const unavailableCount = allSlots.filter(
    (s) => s.status === "unavailable_past" || s.status === "unavailable_limit"
  ).length;

  // Combine server-authoritative eligible drafts with any unsynced local drafts
  const eligibleDraftItems = useMemo(() => {
    const map = new Map<
      string,
      {
        id?: string | null;
        title: string;
        singlePost?: string;
        threadParts?: string[];
        updatedAt?: string;
        category?: string;
      }
    >();

    if (availability?.eligibleDrafts) {
      for (const draft of availability.eligibleDrafts) {
        if (!draft.validContent) continue;
        map.set(draft.id, {
          id: draft.id,
          title: draft.title,
          updatedAt: draft.updatedAt,
        });
      }
    }

    for (const rec of records) {
      if (!isEligibleClientDraft(rec, effectiveUserId)) continue;
      const parts = Array.isArray(rec.threadParts) && rec.threadParts.length > 0 ? rec.threadParts : [rec.singlePost || ""];
      if (!parts.some((p) => p && p.trim())) continue;
      if (!map.has(rec.id)) {
        map.set(rec.id, {
          id: rec.id,
          title: rec.title || parts[0].slice(0, 80),
          singlePost: parts[0],
          threadParts: parts,
          updatedAt: rec.updatedAt,
          category: rec.category,
        });
      }
    }

    return Array.from(map.values());
  }, [availability, records, effectiveUserId]);

  const handleScheduleAllEligible = async () => {
    if (scheduleLockRef.current || scheduling) return;
    const uid = auth.currentUser?.uid || effectiveUserId;
    if (!uid) {
      setErrorMessage("Please sign in before scheduling drafts.");
      return;
    }
    if (eligibleDraftItems.length === 0) {
      setErrorMessage("No eligible unscheduled drafts are ready to schedule.");
      return;
    }

    scheduleLockRef.current = true;
    setScheduling(true);
    setErrorMessage("");
    setScheduleResult(null);

    try {
      const result = await executeUnifiedScheduleClient({
        userId: uid,
        mode: "auto_fill",
        items: eligibleDraftItems,
        timeZone,
        dateKey: targetDateKey,
        intervalMinutes: 20,
        startHour: 6,
        endHour: 24,
        allowAdditionalDays,
        allowPartial: true,
        idempotencyKey: createScheduleIdempotencyKey(`daily_${targetDateKey}`),
      });
      setScheduleResult(result);
      await loadAvailability();
    } catch (err: any) {
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to schedule drafts right now. Please try again."
      );
    } finally {
      scheduleLockRef.current = false;
      setScheduling(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-5 space-y-4"
      id="daily-content-plan-workspace"
    >
      {/* Header & Day Navigation */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-text-primary">Daily Content Plan</h2>
            {availability && (
              <span className="rounded-full border border-border-primary bg-bg-app px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
                {availability.isPro
                  ? `Pro · up to ${availability.dailyLimit}/day`
                  : `Free · ${daySummary?.remainingAllowance ?? 0}/${availability.dailyLimit} left`}
              </span>
            )}
          </div>
          <p className="text-xs text-text-secondary">
            20-minute publishing slots from 6:00 AM – 11:40 PM · {timeZone}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => {
              setOffset((n) => Math.max(0, n - 1));
              setScheduleResult(null);
              setErrorMessage("");
            }}
            className="min-h-[38px] rounded-xl border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => {
              setOffset(0);
              setScheduleResult(null);
              setErrorMessage("");
            }}
            className="min-h-[38px] rounded-xl border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              setOffset((n) => n + 1);
              setScheduleResult(null);
              setErrorMessage("");
            }}
            className="min-h-[38px] rounded-xl border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover"
          >
            Next
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAvailability()}
            aria-label="Refresh daily slot availability"
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Date heading + Schedule All action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-primary bg-bg-app/70 p-3.5">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-text-primary">
            {targetDay.toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </h3>
          <p className="text-xs text-text-secondary">
            {eligibleDraftItems.length} eligible unscheduled draft{eligibleDraftItems.length === 1 ? "" : "s"} ready ·{" "}
            {openSlotCount} schedulable open slot{openSlotCount === 1 ? "" : "s"} on this day
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 rounded accent-purple-600"
              checked={allowAdditionalDays}
              disabled={scheduling}
              onChange={(e) => setAllowAdditionalDays(e.target.checked)}
            />
            <span>Overflow to future days</span>
          </label>
          <button
            type="button"
            id="daily-plan-schedule-all-btn"
            disabled={scheduling || eligibleDraftItems.length === 0 || (openSlotCount === 0 && !allowAdditionalDays)}
            onClick={() => void handleScheduleAllEligible()}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-4 py-2 text-xs shadow-sm transition disabled:opacity-45"
          >
            {scheduling ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Scheduling…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Schedule All to Calendar ({eligibleDraftItems.length})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Completion Summary or Error Banner */}
      {scheduleResult && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 space-y-2 ${
            scheduleResult.scheduledCount > 0 && scheduleResult.draftCount === 0
              ? "border-status-success-border bg-status-success-bg"
              : "border-status-warning-border bg-status-warning-bg"
          }`}
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-status-success-text shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-text-primary">{scheduleResult.summaryText}</p>
              {scheduleResult.unavailableReasons.map((reason, idx) => (
                <p key={idx} className="text-text-secondary">
                  • {reason}
                </p>
              ))}
            </div>
          </div>
          {scheduleResult.scheduled.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {scheduleResult.scheduled.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card px-2 py-1 text-[11px] font-medium text-text-primary"
                >
                  <Calendar className="h-3 w-3 text-purple-600 dark:text-purple-400" />
                  <span>{item.localDateKey}</span>
                  <span className="font-mono">{item.localTimeLabel}</span>
                </span>
              ))}
            </div>
          )}
          {scheduleResult.draftCount > 0 && onNavigateToView && (
            <button
              type="button"
              onClick={() => onNavigateToView("library")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-primary bg-bg-card px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>View Remaining Drafts ({scheduleResult.draftCount})</span>
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="status"
          className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger-text flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl border border-border-primary bg-bg-app p-3">
          <strong className="block text-xl font-bold text-purple-600 dark:text-purple-400">
            {scheduledCount}
          </strong>
          <span className="text-text-secondary">Scheduled</span>
        </div>
        <div className="rounded-xl border border-border-primary bg-bg-app p-3">
          <strong className="block text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {publishedCount}
          </strong>
          <span className="text-text-secondary">Published</span>
        </div>
        <div className="rounded-xl border border-border-primary bg-bg-app p-3">
          <strong className="block text-xl font-bold text-text-primary">{openSlotCount}</strong>
          <span className="text-text-secondary">Open Slots</span>
        </div>
        <div className="rounded-xl border border-border-primary bg-bg-app p-3">
          <strong className="block text-xl font-bold text-text-muted">{unavailableCount}</strong>
          <span className="text-text-secondary">Unavailable</span>
        </div>
      </div>

      {/* Slot Grid Controls */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-text-secondary">
          Showing {visibleSlots.length} slot{visibleSlots.length === 1 ? "" : "s"}
        </span>
        <label className="inline-flex items-center gap-1.5 text-text-secondary cursor-pointer">
          <input
            type="checkbox"
            className="h-3.5 w-3.5 rounded accent-purple-600"
            checked={showPastSlots}
            onChange={(e) => setShowPastSlots(e.target.checked)}
          />
          <span>Show past slots</span>
        </label>
      </div>

      {/* Real Slot Grid */}
      {visibleSlots.length === 0 ? (
        <div className="rounded-xl border border-border-primary bg-bg-app p-5 text-center text-xs text-text-secondary">
          No upcoming slots remain on {targetDateKey}. Select Next to view tomorrow's open slots.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {visibleSlots.map((slot) => {
            const badge =
              slot.status === "scheduled"
                ? {
                    label: "Scheduled",
                    cls: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
                    icon: <Clock className="h-3 w-3 shrink-0" />,
                  }
                : slot.status === "published"
                ? {
                    label: "Published",
                    cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
                    icon: <Send className="h-3 w-3 shrink-0" />,
                  }
                : slot.status === "available"
                ? {
                    label: "Open",
                    cls: "bg-bg-card text-text-secondary border-border-primary",
                    icon: null,
                  }
                : slot.status === "unavailable_limit"
                ? {
                    label: "Daily Limit",
                    cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
                    icon: null,
                  }
                : {
                    label: "Past",
                    cls: "bg-bg-app text-text-muted border-border-primary opacity-70",
                    icon: null,
                  };

            return (
              <div
                key={slot.scheduledFor}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  slot.status === "unavailable_past"
                    ? "border-border-primary/60 bg-bg-app/40 opacity-65"
                    : "border-border-primary bg-bg-app/70"
                }`}
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-text-primary block">
                    {slot.localTimeLabel}
                  </span>
                  {slot.postTitle && (
                    <span className="block truncate text-[11px] text-text-secondary max-w-[170px]">
                      {slot.postTitle}
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${badge.cls}`}
                >
                  {badge.icon}
                  <span>{badge.label}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
