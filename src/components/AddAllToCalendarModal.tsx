import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Calendar,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  FileText,
  Layers,
} from "lucide-react";
import { GeneratedPost } from "../context/ContentPersistenceContext";
import { auth } from "../firebase";
import {
  fetchCalendarAvailability,
  executeUnifiedScheduleClient,
  detectLocalTimeZone,
  formatLocalDateKeyForDate,
  createScheduleIdempotencyKey,
  type CalendarAvailabilityResponse,
  type UnifiedScheduleResult,
} from "../lib/schedulingClient";

interface AddAllToCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  posts: GeneratedPost[];
  category?: string;
  isPro?: boolean;
  onSaveDraft?: (post: GeneratedPost) => Promise<{ id: string } | null>;
  onNavigateToTab?: (tab: string) => void;
  onSuccess?: (count: number, scheduledRecordIds?: Record<string, string>) => void;
}

type ModalScheduleMode = "auto_fill" | "daily_cadence";

export default function AddAllToCalendarModal({
  isOpen,
  onClose,
  posts,
  category = "general",
  onNavigateToTab,
  onSuccess,
}: AddAllToCalendarModalProps) {
  const [scheduleMode, setScheduleMode] = useState<ModalScheduleMode>("auto_fill");
  const [startDate, setStartDate] = useState<string>(() => formatLocalDateKeyForDate(new Date()));
  const [postingTime, setPostingTime] = useState<string>("09:00");
  const [allowAdditionalDays, setAllowAdditionalDays] = useState<boolean>(false);
  const [availability, setAvailability] = useState<CalendarAvailabilityResponse | null>(null);
  const [loadingAvailability, setLoadingAvailability] = useState<boolean>(false);

  const [statusState, setStatusState] = useState<"idle" | "saving" | "success" | "partial" | "failed">("idle");
  const [scheduleResult, setScheduleResult] = useState<UnifiedScheduleResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");

  const submitLockRef = useRef(false);
  const sessionIdempotencyKeyRef = useRef<string>(createScheduleIdempotencyKey("addall"));

  const unscheduledPosts = useMemo(
    () => posts.filter((p) => p.stage !== "Scheduled" && p.stage !== "Published"),
    [posts]
  );
  const alreadyScheduledCount = posts.length - unscheduledPosts.length;
  const isAllAlreadyScheduled = posts.length > 0 && unscheduledPosts.length === 0;

  useEffect(() => {
    if (!isOpen) return;
    const todayKey = formatLocalDateKeyForDate(new Date());
    setStartDate(todayKey);
    setScheduleMode("auto_fill");
    setAllowAdditionalDays(false);
    setStatusState("idle");
    setScheduleResult(null);
    setErrorMessage("");
    sessionIdempotencyKeyRef.current = createScheduleIdempotencyKey("addall");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !auth.currentUser?.uid) return;
    const controller = new AbortController();
    setLoadingAvailability(true);
    void fetchCalendarAvailability({
      dateKey: startDate || formatLocalDateKeyForDate(new Date()),
      days: 1,
      timeZone: detectLocalTimeZone(),
      signal: controller.signal,
    })
      .then((res) => setAvailability(res))
      .catch((err: any) => {
        if (err?.name !== "AbortError") {
          setAvailability(null);
        }
      })
      .finally(() => setLoadingAvailability(false));

    return () => controller.abort();
  }, [isOpen, startDate]);

  if (!isOpen) return null;

  const dayAvailability = availability?.days?.[0] || null;
  const effectiveOpenSlots = dayAvailability
    ? Math.min(dayAvailability.openSlotCount, dayAvailability.remainingAllowance)
    : null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitLockRef.current) return;
    if (unscheduledPosts.length === 0) return;

    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMessage("Please sign in before scheduling posts to your Calendar.");
      setStatusState("failed");
      return;
    }

    submitLockRef.current = true;
    setStatusState("saving");
    setErrorMessage("");

    try {
      const tz = detectLocalTimeZone();
      const targetDateKey = startDate || formatLocalDateKeyForDate(new Date());
      let startAtIso: string | undefined;

      if (scheduleMode === "daily_cadence") {
        const [year, month, day] = targetDateKey.split("-").map(Number);
        const [hours, minutes] = (postingTime || "09:00").split(":").map(Number);
        const localStart = new Date(year, month - 1, day, hours, minutes, 0, 0);
        if (localStart.getTime() <= Date.now()) {
          localStart.setDate(localStart.getDate() + 1);
        }
        startAtIso = localStart.toISOString();
      }

      const items = unscheduledPosts.map((post) => {
        const parts =
          Array.isArray(post.threadParts) && post.threadParts.length > 0
            ? post.threadParts
            : [post.singlePost || post.hook || ""];
        return {
          id: post.savedRecordId || null,
          title: post.title || post.hook || parts[0] || "Generated Post",
          hook: post.hook,
          singlePost: parts[0] || post.singlePost || "",
          threadParts: parts,
          category: post.category || category || "general",
          cta: post.cta,
          postMode: parts.length > 1 ? "thread" : "single",
          platform: "threads",
        };
      });

      const result = await executeUnifiedScheduleClient({
        userId: uid,
        mode: scheduleMode === "auto_fill" ? "auto_fill" : "bulk",
        items,
        timeZone: tz,
        dateKey: targetDateKey,
        ...(startAtIso ? { startAtIso } : {}),
        intervalMinutes: scheduleMode === "auto_fill" ? 20 : 1440,
        startHour: 6,
        endHour: 24,
        allowAdditionalDays: scheduleMode === "auto_fill" ? allowAdditionalDays : true,
        allowPartial: true,
        idempotencyKey: sessionIdempotencyKeyRef.current,
      });

      setScheduleResult(result);

      const scheduledRecordIds: Record<string, string> = {};
      const scheduledByExistingId = new Map(result.scheduled.map((s) => [s.id, s]));
      let fallbackCursor = 0;
      unscheduledPosts.forEach((post) => {
        if (post.savedRecordId && scheduledByExistingId.has(post.savedRecordId)) {
          scheduledRecordIds[post.id] = post.savedRecordId;
        } else if (fallbackCursor < result.scheduled.length) {
          const next = result.scheduled[fallbackCursor++];
          scheduledRecordIds[post.id] = next.id;
        }
      });

      if (result.scheduledCount > 0 && result.draftCount === 0 && result.skippedCount === 0) {
        setStatusState("success");
      } else if (result.scheduledCount > 0 || result.draftCount > 0) {
        setStatusState("partial");
      } else {
        setStatusState("failed");
        setErrorMessage(
          result.unavailableReasons[0] ||
            "No eligible slots were available. Try enabling future days or choosing another date."
        );
      }

      if (result.scheduledCount > 0 && onSuccess) {
        // Notify parent without forcibly closing modal so the user can inspect scheduled times
        // and navigate to Calendar or Drafts cleanly.
        Object.keys(scheduledRecordIds).length > 0 &&
          window.setTimeout(() => {
            // Keep result visible; parent state updates immediately via callback on close or navigation
          }, 0);
      }
    } catch (err: any) {
      setStatusState("failed");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to schedule posts right now. Please try again."
      );
      // Allow a fresh retry attempt with a new idempotency key only after confirmed failure
      sessionIdempotencyKeyRef.current = createScheduleIdempotencyKey("addall_retry");
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleCloseWithSync = () => {
    if (scheduleResult && scheduleResult.scheduledCount > 0 && onSuccess) {
      const scheduledMap: Record<string, string> = {};
      let cursor = 0;
      unscheduledPosts.forEach((post) => {
        if (cursor < scheduleResult.scheduled.length) {
          scheduledMap[post.id] = scheduleResult.scheduled[cursor++].id;
        }
      });
      onSuccess(scheduleResult.scheduledCount, scheduledMap);
      return;
    }
    onClose();
  };

  const handleNavigate = (tab: string) => {
    if (scheduleResult && scheduleResult.scheduledCount > 0 && onSuccess) {
      const scheduledMap: Record<string, string> = {};
      let cursor = 0;
      unscheduledPosts.forEach((post) => {
        if (cursor < scheduleResult.scheduled.length) {
          scheduledMap[post.id] = scheduleResult.scheduled[cursor++].id;
        }
      });
      onSuccess(scheduleResult.scheduledCount, scheduledMap);
    } else {
      onClose();
    }
    if (onNavigateToTab) {
      onNavigateToTab(tab);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-all-modal-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border-primary bg-bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border-primary px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-600/15 text-purple-600 dark:text-purple-400">
              <Calendar className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 id="schedule-all-modal-title" className="text-base font-bold text-text-primary truncate">
                Schedule All to Calendar
              </h2>
              <p className="text-xs text-text-secondary">
                {unscheduledPosts.length} unscheduled post{unscheduledPosts.length === 1 ? "" : "s"} ready
                {alreadyScheduledCount > 0 ? ` · ${alreadyScheduledCount} already scheduled` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseWithSync}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-text-secondary hover:bg-bg-app hover:text-text-primary transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {isAllAlreadyScheduled && statusState === "idle" ? (
            <div className="rounded-xl border border-status-success-border bg-status-success-bg p-4 text-center space-y-3">
              <CheckCircle2 className="h-8 w-8 text-status-success-text mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-text-primary">All generated posts are scheduled</p>
                <p className="text-xs text-text-secondary">
                  Every post in this batch is already placed on your Calendar.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {onNavigateToTab && (
                  <button
                    type="button"
                    onClick={() => handleNavigate("calendar")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold px-4 py-2 text-xs"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>View Calendar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseWithSync}
                  className="rounded-xl border border-border-primary bg-bg-app px-4 py-2 text-xs font-semibold text-text-primary"
                >
                  Close
                </button>
              </div>
            </div>
          ) : statusState === "success" || statusState === "partial" ? (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  statusState === "success"
                    ? "border-status-success-border bg-status-success-bg"
                    : "border-status-warning-border bg-status-warning-bg"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {statusState === "success" ? (
                    <CheckCircle2 className="h-5 w-5 text-status-success-text shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-status-warning-text shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-text-primary">
                      {scheduleResult?.summaryText || "Scheduling complete."}
                    </p>
                    {scheduleResult && (
                      <p className="text-xs text-text-secondary">
                        Timezone: {scheduleResult.timeZone}
                        {scheduleResult.deduplicated ? " · Safely deduplicated" : ""}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {scheduleResult && scheduleResult.scheduled.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                    Scheduled Slots ({scheduleResult.scheduled.length})
                  </p>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {scheduleResult.scheduled.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border-primary bg-bg-app px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-text-primary truncate">{entry.title}</span>
                        <span className="shrink-0 font-mono text-purple-600 dark:text-purple-400">
                          {entry.localDateKey} · {entry.localTimeLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {scheduleResult && scheduleResult.unavailableReasons.length > 0 && (
                <div className="rounded-xl border border-border-primary bg-bg-app p-3 space-y-1">
                  <p className="text-xs font-bold text-text-primary">Why remaining posts stayed in drafts</p>
                  {scheduleResult.unavailableReasons.map((reason, idx) => (
                    <p key={idx} className="text-xs text-text-secondary">
                      • {reason}
                    </p>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {onNavigateToTab && (
                  <button
                    type="button"
                    onClick={() => handleNavigate("calendar")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-2.5 text-xs transition"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>View Calendar</span>
                  </button>
                )}
                {scheduleResult && scheduleResult.draftCount > 0 && onNavigateToTab && (
                  <button
                    type="button"
                    onClick={() => handleNavigate("library")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-primary font-semibold px-3.5 py-2.5 text-xs transition"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>View Remaining Drafts ({scheduleResult.draftCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseWithSync}
                  className="rounded-xl border border-border-primary bg-bg-card px-3.5 py-2.5 text-xs font-semibold text-text-secondary hover:text-text-primary"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Mode selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={statusState === "saving"}
                  onClick={() => setScheduleMode("auto_fill")}
                  className={`rounded-xl border p-3 text-left transition ${
                    scheduleMode === "auto_fill"
                      ? "border-purple-500 bg-purple-500/10 text-text-primary"
                      : "border-border-primary bg-bg-app text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Sparkles className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                    <span>Fill Open Calendar Gaps</span>
                  </div>
                  <p className="mt-1 text-[11px] text-text-secondary">
                    Uses earliest open 20-minute slots starting at 6:00 AM. Overflow stays in drafts.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={statusState === "saving"}
                  onClick={() => setScheduleMode("daily_cadence")}
                  className={`rounded-xl border p-3 text-left transition ${
                    scheduleMode === "daily_cadence"
                      ? "border-purple-500 bg-purple-500/10 text-text-primary"
                      : "border-border-primary bg-bg-app text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Layers className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                    <span>1 Post Per Day</span>
                  </div>
                  <p className="mt-1 text-[11px] text-text-secondary">
                    Spaces posts 1 day apart starting on your chosen date and local time.
                  </p>
                </button>
              </div>

              {/* Date / Time inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-semibold text-text-primary">
                  <span>Target Date</span>
                  <input
                    type="date"
                    value={startDate}
                    min={formatLocalDateKeyForDate(new Date())}
                    disabled={statusState === "saving"}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    required
                  />
                </label>

                {scheduleMode === "daily_cadence" ? (
                  <label className="block space-y-1 text-xs font-semibold text-text-primary">
                    <span>Daily Posting Time</span>
                    <div className="relative">
                      <Clock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-secondary" />
                      <input
                        type="time"
                        value={postingTime}
                        disabled={statusState === "saving"}
                        onChange={(e) => setPostingTime(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-border-primary bg-bg-app pl-9 pr-3 py-2 text-xs text-text-primary"
                        required
                      />
                    </div>
                  </label>
                ) : (
                  <div className="rounded-xl border border-border-primary bg-bg-app p-2.5 flex flex-col justify-center">
                    <span className="text-[11px] font-semibold text-text-secondary">Live Slot Availability</span>
                    {loadingAvailability ? (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-text-secondary">
                        <RefreshCw className="h-3 w-3 animate-spin" /> Checking…
                      </span>
                    ) : dayAvailability ? (
                      <span className="mt-0.5 text-xs font-bold text-text-primary">
                        {effectiveOpenSlots} schedulable slot{effectiveOpenSlots === 1 ? "" : "s"} on {dayAvailability.dateKey}
                      </span>
                    ) : (
                      <span className="mt-0.5 text-xs text-text-secondary">
                        20-minute intervals · {detectLocalTimeZone()}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {scheduleMode === "auto_fill" && (
                <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border-primary accent-purple-600"
                    checked={allowAdditionalDays}
                    disabled={statusState === "saving"}
                    onChange={(e) => setAllowAdditionalDays(e.target.checked)}
                  />
                  <span>Continue scheduling overflow posts onto the next available days</span>
                </label>
              )}

              {errorMessage && (
                <div className="rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger-text flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border-primary">
                <button
                  type="button"
                  disabled={statusState === "saving"}
                  onClick={handleCloseWithSync}
                  className="rounded-xl border border-border-primary bg-bg-app px-4 py-2.5 text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusState === "saving" || unscheduledPosts.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-4 py-2.5 text-xs shadow-md transition disabled:opacity-50"
                >
                  {statusState === "saving" ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Scheduling {unscheduledPosts.length} post{unscheduledPosts.length === 1 ? "" : "s"}…</span>
                    </>
                  ) : (
                    <>
                      <span>Schedule All ({unscheduledPosts.length})</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
