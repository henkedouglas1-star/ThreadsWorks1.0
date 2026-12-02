import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, CheckCircle2, AlertCircle, RefreshCw, Sparkles } from "lucide-react";
import { auth } from "../../firebase";
import {
  type CanonicalContentRecord,
  formatLocalDateKey,
  upsertLocalCanonicalRecord,
} from "../../lib/canonicalContent";
import {
  executeUnifiedScheduleClient,
  detectLocalTimeZone,
  formatLocalDateKeyForDate,
  createScheduleIdempotencyKey,
  type UnifiedScheduleResult,
} from "../../lib/schedulingClient";
import { FREE_DAILY_SCHEDULE_LIMIT, isProUser } from "../../utils/contentLimit";
import type { UserProfile } from "../../types";

const inputClass =
  "min-h-[42px] rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs font-medium text-text-primary disabled:opacity-50";
const primaryBtnClass =
  "min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:opacity-45";

function isValidPostContent(r: CanonicalContentRecord): boolean {
  const parts =
    Array.isArray(r.threadParts) && r.threadParts.length > 0
      ? r.threadParts
      : [r.singlePost || ""];
  return (
    parts.length > 0 &&
    parts.length <= 15 &&
    parts.every((p) => typeof p === "string" && p.trim().length > 0 && Array.from(p).length <= 500)
  );
}

function isEligibleBulkRecord(r: CanonicalContentRecord, uid: string): boolean {
  if (r.userId && uid && r.userId !== uid) return false;
  if (r.isIdea || r.isPublished || r.scheduledFor) return false;
  const stage = String(r.stage || "").toLowerCase();
  const status = String(r.status || "").toLowerCase();
  if (
    stage === "scheduled" ||
    stage === "published" ||
    stage === "failed" ||
    status === "scheduled" ||
    status === "published" ||
    status === "publishing" ||
    status === "canceled" ||
    status === "cancelled"
  ) {
    return false;
  }
  return (stage === "draft" || stage === "ready" || stage === "planned") && isValidPostContent(r);
}

function defaultLocalDateTimeInput(): string {
  const d = new Date(Date.now() + 20 * 60_000);
  return `${formatLocalDateKey(d)}T${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

export function BulkSchedulePanel({
  records,
  visible,
  userId,
  profile,
  subscriptionStatus,
  weekly = false,
}: {
  records: CanonicalContentRecord[];
  visible: CanonicalContentRecord[];
  userId: string;
  profile?: UserProfile | null;
  subscriptionStatus?: string;
  weekly?: boolean;
}) {
  const today = formatLocalDateKey(new Date());

  const { drafts, pastPlanned, invalidCount } = useMemo(() => {
    const sourcePool = weekly ? visible : visible.length > 0 ? visible : records;
    if (weekly) {
      const past = sourcePool.filter(
        (r) =>
          (!r.userId || r.userId === userId) &&
          r.stage === "Planned" &&
          !r.scheduledFor &&
          !r.isPublished &&
          Boolean(r.plannedDate) &&
          r.plannedDate! < today
      ).length;

      const invalid = sourcePool.filter(
        (r) =>
          (!r.userId || r.userId === userId) &&
          r.stage === "Planned" &&
          !r.isIdea &&
          !r.isPublished &&
          !r.scheduledFor &&
          Boolean(r.plannedDate) &&
          r.plannedDate! >= today &&
          !isValidPostContent(r)
      ).length;

      const eligible = sourcePool.filter(
        (r) =>
          (!r.userId || r.userId === userId) &&
          r.stage === "Planned" &&
          !r.isIdea &&
          !r.isPublished &&
          !r.scheduledFor &&
          Boolean(r.plannedDate) &&
          r.plannedDate! >= today &&
          isValidPostContent(r)
      );

      return { drafts: eligible, pastPlanned: past, invalidCount: invalid };
    }

    const invalid = sourcePool.filter(
      (r) =>
        (!r.userId || r.userId === userId) &&
        !r.isIdea &&
        !r.isPublished &&
        !r.scheduledFor &&
        ["draft", "ready", "planned"].includes(String(r.stage || "").toLowerCase()) &&
        !isValidPostContent(r)
    ).length;

    const eligible = sourcePool.filter((r) => isEligibleBulkRecord(r, userId));
    return { drafts: eligible, pastPlanned: 0, invalidCount: invalid };
  }, [records, visible, userId, weekly, today]);

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [scheduleStrategy, setScheduleStrategy] = useState<"auto_fill" | "custom">("auto_fill");
  const [start, setStart] = useState(defaultLocalDateTimeInput);
  const [dailyStart, setDailyStart] = useState("08:00");
  const [interval, setIntervalMinutes] = useState("20");
  const [allowAdditionalDays, setAllowAdditionalDays] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UnifiedScheduleResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const lock = useRef(false);

  // Keep selected IDs continuously synchronized when drafts change so buttons never go stale
  const draftIdSignature = useMemo(() => drafts.map((d) => d.id).join("|"), [drafts]);
  useEffect(() => {
    const validIds = new Set(drafts.map((d) => d.id));
    setSelected((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return drafts.map((d) => d.id);
    });
  }, [draftIdSignature]);

  const chosen = useMemo(
    () => drafts.filter((r) => selected.includes(r.id)),
    [drafts, selected]
  );
  const dailyLimit = isProUser(profile, subscriptionStatus) ? Infinity : FREE_DAILY_SCHEDULE_LIMIT;

  async function commitSchedule() {
    if (lock.current || busy) return;
    const currentUid = auth.currentUser?.uid || userId;
    if (!currentUid) {
      setErrorMessage("Please sign in again before scheduling.");
      return;
    }
    if (chosen.length === 0) {
      setErrorMessage("Select at least one eligible post to schedule.");
      return;
    }
    if (chosen.length > 499) {
      setErrorMessage("Select at most 499 posts per batch.");
      return;
    }

    lock.current = true;
    setBusy(true);
    setErrorMessage("");
    setResult(null);

    try {
      const parsedInterval = Math.max(1, Math.min(1440, Math.floor(Number(interval) || 20)));
      const timeZone = detectLocalTimeZone();

      const items = chosen.map((rec) => {
        const parts =
          Array.isArray(rec.threadParts) && rec.threadParts.length > 0
            ? rec.threadParts
            : [rec.singlePost || ""];
        return {
          id: rec.id,
          updatedAt: rec.updatedAt,
          plannedDate: rec.plannedDate || null,
          title: rec.title || parts[0].slice(0, 80),
          singlePost: parts[0],
          threadParts: parts,
          category: rec.category,
          postMode: parts.length > 1 ? "thread" : "single",
          platform: "threads",
        };
      });

      const mode: "auto_fill" | "bulk" | "weekly" = weekly
        ? "weekly"
        : scheduleStrategy === "auto_fill"
        ? "auto_fill"
        : "bulk";

      let startAtIso: string | undefined;
      if (mode === "bulk") {
        const parsedStart = new Date(start);
        if (!Number.isFinite(parsedStart.getTime())) {
          throw new Error("Choose a valid start date and time.");
        }
        startAtIso = parsedStart.toISOString();
      }

      const scheduleRes = await executeUnifiedScheduleClient({
        userId: currentUid,
        mode,
        items,
        timeZone,
        dateKey: formatLocalDateKeyForDate(new Date()),
        ...(startAtIso ? { startAtIso } : {}),
        ...(weekly ? { dailyStartTime: dailyStart } : {}),
        intervalMinutes: parsedInterval,
        startHour: 6,
        endHour: 24,
        allowAdditionalDays: mode === "auto_fill" ? allowAdditionalDays : true,
        allowPartial: true,
        idempotencyKey: createScheduleIdempotencyKey(weekly ? "weekly_bulk" : "lib_bulk"),
      });

      // Immediately update local canonical cache for confirmed scheduled posts
      const byId = new Map(chosen.map((c) => [c.id, c]));
      for (const sched of scheduleRes.scheduled) {
        const original = byId.get(sched.id);
        if (original) {
          try {
            upsertLocalCanonicalRecord(currentUid, {
              ...original,
              stage: "Scheduled",
              status: "Scheduled",
              scheduledFor: sched.scheduledFor,
              scheduledAt: scheduleRes.updatedAt,
              plannedDate: sched.localDateKey,
              updatedAt: scheduleRes.updatedAt,
              isIdea: false,
              isPublished: false,
            });
          } catch {
            // Non-fatal local cache sync error
          }
        }
      }

      setResult(scheduleRes);
      if (scheduleRes.scheduledCount === 0 && scheduleRes.unavailableReasons.length > 0) {
        setErrorMessage(scheduleRes.unavailableReasons[0]);
      }
    } catch (err: any) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Scheduling could not be completed. Refresh and try again."
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!weekly && drafts.length === 0 && !open && !result && !errorMessage) {
    return null;
  }

  return (
    <section
      className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-3"
      id={weekly ? "weekly-bulk-schedule-panel" : "library-bulk-schedule-panel"}
    >
      <button
        type="button"
        className={`${primaryBtnClass} w-full`}
        disabled={busy || (!open && drafts.length === 0)}
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) {
            setSelected(drafts.map((r) => r.id));
            setErrorMessage("");
          }
        }}
      >
        <Calendar className="h-4 w-4" />
        <span>
          {open
            ? "Close Bulk Scheduler"
            : `Schedule All to Calendar (${drafts.length})`}
        </span>
      </button>

      {weekly && drafts.length === 0 && !open && (
        <p className="text-xs text-text-secondary">
          Assign finished posts to upcoming days in this week first. Ideas and already scheduled posts are excluded.
        </p>
      )}
      {weekly && pastPlanned > 0 && (
        <p role="status" className="text-xs text-text-secondary">
          {pastPlanned} past-day planned post{pastPlanned === 1 ? "" : "s"} excluded. Move them to a future day to schedule.
        </p>
      )}
      {invalidCount > 0 && (
        <p role="status" className="text-xs text-text-secondary">
          {invalidCount} post{invalidCount === 1 ? "" : "s"} need editing before scheduling (1–15 non-empty parts, up to 500 characters each).
        </p>
      )}

      {open && (
        <div className="space-y-3 pt-1">
          {!weekly && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setScheduleStrategy("auto_fill")}
                className={`rounded-xl border p-2.5 text-left text-xs transition ${
                  scheduleStrategy === "auto_fill"
                    ? "border-purple-500 bg-purple-500/10 text-text-primary font-semibold"
                    : "border-border-primary bg-bg-app text-text-secondary"
                }`}
              >
                Fill Open 20-Min Calendar Gaps
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setScheduleStrategy("custom")}
                className={`rounded-xl border p-2.5 text-left text-xs transition ${
                  scheduleStrategy === "custom"
                    ? "border-purple-500 bg-purple-500/10 text-text-primary font-semibold"
                    : "border-border-primary bg-bg-app text-text-secondary"
                }`}
              >
                Custom Start Time & Interval
              </button>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-semibold text-text-primary cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 rounded accent-purple-600"
              disabled={busy}
              checked={drafts.length > 0 && chosen.length === drafts.length}
              onChange={(e) => setSelected(e.target.checked ? drafts.map((r) => r.id) : [])}
            />
            <span>
              Select all {weekly ? "planned posts" : "eligible drafts"} ({drafts.length})
            </span>
          </label>

          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {drafts.map((r) => (
              <label
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded accent-purple-600 shrink-0"
                    disabled={busy}
                    checked={selected.includes(r.id)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelected((old) =>
                        checked ? [...new Set([...old, r.id])] : old.filter((id) => id !== r.id)
                      );
                    }}
                  />
                  <span className="truncate font-medium text-text-primary">{r.title}</span>
                </span>
                <span className="shrink-0 rounded-full border border-border-primary bg-bg-card px-2 py-0.5 text-[10px] text-text-secondary">
                  {weekly && r.plannedDate ? r.plannedDate : r.stage}
                </span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {weekly ? (
              <label className="block text-xs font-semibold text-text-primary">
                Daily start time (local)
                <input
                  type="time"
                  className={`${inputClass} block w-full mt-1`}
                  value={dailyStart}
                  disabled={busy}
                  onChange={(e) => setDailyStart(e.target.value)}
                />
              </label>
            ) : scheduleStrategy === "custom" ? (
              <label className="block text-xs font-semibold text-text-primary">
                Start date and time (local)
                <input
                  type="datetime-local"
                  className={`${inputClass} block w-full mt-1`}
                  value={start}
                  disabled={busy}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
            ) : (
              <label className="flex items-center gap-2 rounded-xl border border-border-primary bg-bg-app px-3 py-2.5 text-xs text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded accent-purple-600"
                  checked={allowAdditionalDays}
                  disabled={busy}
                  onChange={(e) => setAllowAdditionalDays(e.target.checked)}
                />
                <span>Continue onto next available days if today fills up</span>
              </label>
            )}

            <label className="block text-xs font-semibold text-text-primary">
              Minutes between posts
              <input
                type="number"
                min="1"
                max="1440"
                className={`${inputClass} block w-full mt-1`}
                value={interval}
                disabled={busy}
                onChange={(e) => setIntervalMinutes(e.target.value)}
              />
            </label>
          </div>

          <p className="text-[11px] text-text-secondary">
            {dailyLimit === Infinity
              ? "Pro / Founder: unlimited daily scheduling (up to 250/day platform ceiling)."
              : `Free plan: up to ${dailyLimit} scheduled posts per day.`}{" "}
            Occupied slots are skipped automatically; overflow posts remain safely in drafts.
          </p>

          <button
            type="button"
            className={`${primaryBtnClass} w-full`}
            disabled={busy || chosen.length === 0}
            onClick={() => void commitSchedule()}
          >
            {busy ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Scheduling {chosen.length} post{chosen.length === 1 ? "" : "s"}…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Confirm Schedule All ({chosen.length})</span>
              </>
            )}
          </button>
        </div>
      )}

      {result && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 space-y-2 text-xs ${
            result.scheduledCount > 0 && result.draftCount === 0
              ? "border-status-success-border bg-status-success-bg"
              : "border-status-warning-border bg-status-warning-bg"
          }`}
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-status-success-text shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-text-primary">{result.summaryText}</p>
              {result.unavailableReasons.map((reason, idx) => (
                <p key={idx} className="text-text-secondary">
                  • {reason}
                </p>
              ))}
            </div>
          </div>
          {result.scheduled.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {result.scheduled.map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card px-2 py-1 text-[11px] font-medium text-text-primary"
                >
                  <span>{s.localDateKey}</span>
                  <span className="font-mono text-purple-600 dark:text-purple-400">
                    {s.localTimeLabel}
                  </span>
                </span>
              ))}
            </div>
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
    </section>
  );
}
