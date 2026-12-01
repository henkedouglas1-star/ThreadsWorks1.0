import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  XCircle
} from "lucide-react";
import type { ProductJob } from "../../../types/productworks";

export interface CreateProgressStageViewProps {
  job: (ProductJob & { stale?: boolean }) | null;
  productTitle?: string;
  retrying: boolean;
  cancelling: boolean;
  checkingStatus?: boolean;
  pollPaused?: boolean;
  pollError?: string | null;
  productFetchError?: string | null;
  onRetryJob: () => void;
  onCancelJob: () => void;
  onCheckStatus?: () => void;
  onOpenFinish: () => void;
  onReturnToBlueprint: () => void;
}

function getHumanStageLabel(job: ProductJob): string {
  const total = Math.max(1, job.totalSections || job.sectionStates.length || 1);
  if (job.status === "ready_for_review") return "Your product is ready.";
  if (job.status === "queued") {
    if (job.dispatchMode === "manual_recovery") return "Continuing from your saved progress.";
    if (job.dispatchErrorCode === "WORKER_CONFIG_ERROR") return "Worker configuration needs attention.";
    if (job.dispatchErrorCode) return "Waiting for the background worker to recover.";
    if (job.workerInstanceId) return "The worker has started preparing your product.";
    if (job.dispatchedAt) return "Queued for background generation.";
  }
  if (job.status === "validating") return "Validating your product.";
  if (job.status === "generating") {
    const runningIndex = job.sectionStates.findIndex((s) => s.status === "running");
    const activeNum = runningIndex >= 0 ? runningIndex + 1 : Math.min(total, job.completedSections + 1);
    return `Writing section ${activeNum} of ${total}.`;
  }
  if (job.status === "partially_completed") {
    return `${job.completedSections} of ${total} sections completed. ${job.failedSections} ${
      job.failedSections === 1 ? "section needs" : "sections need"
    } attention.`;
  }
  if (job.status === "failed") {
    return "Creation paused before completion. You can retry without using another credit.";
  }
  if (job.status === "cancelled") {
    return "Product creation was cancelled.";
  }
  return "Preparing your product.";
}

function getSectionStatePresentation(status: "pending" | "running" | "completed" | "failed") {
  switch (status) {
    case "completed":
      return {
        label: "Completed",
        icon: CheckCircle2,
        tone: "text-emerald-700 dark:text-emerald-400"
      };
    case "running":
      return {
        label: "Writing",
        icon: Loader2,
        spin: true,
        tone: "text-indigo-700 dark:text-indigo-400"
      };
    case "failed":
      return {
        label: "Needs attention",
        icon: AlertCircle,
        tone: "text-rose-700 dark:text-rose-400"
      };
    default:
      return {
        label: "Waiting",
        icon: Clock,
        tone: "text-slate-500 dark:text-zinc-400"
      };
  }
}

export function CreateProgressStageView({
  job,
  productTitle,
  retrying,
  cancelling,
  checkingStatus = false,
  pollPaused = false,
  pollError = null,
  productFetchError = null,
  onRetryJob,
  onCancelJob,
  onCheckStatus,
  onOpenFinish,
  onReturnToBlueprint
}: CreateProgressStageViewProps) {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  if (!job) {
    if (pollError) {
      return (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-5 space-y-4">
          <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-100">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">Unable to load current generation status</p>
              <p className="text-xs sm:text-sm leading-relaxed">{pollError}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onCheckStatus && (
              <button
                type="button"
                disabled={checkingStatus}
                onClick={onCheckStatus}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{checkingStatus ? "Checking Status…" : "Check Status Again"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onReturnToBlueprint}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
            >
              Back to Blueprint
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4 py-6">
        <div className="flex items-center gap-2.5 text-slate-700 dark:text-zinc-300">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          <p className="text-base font-medium">Preparing your product…</p>
        </div>
      </div>
    );
  }

  const isRunning = ["queued", "extracting", "planning", "generating", "validating"].includes(job.status);
  const foreground = isRunning && job.dispatchMode === "manual_recovery";
  const showActiveSpinner = isRunning && !pollPaused && (foreground || !job.dispatchErrorCode);
  const canRetry =
    job.status === "partially_completed" ||
    job.status === "failed" ||
    (!foreground && (Boolean(job.stale) || Boolean(job.recoverySuggested)));
  const canContinueToFinish =
    job.status === "ready_for_review" ||
    (job.status === "partially_completed" && job.completedSections > 0);

  const stageHeadline = pollPaused && isRunning
    ? "Status updates paused — connection interrupted."
    : getHumanStageLabel(job);
  const progressValue = Math.min(100, Math.max(isRunning ? 6 : 0, job.progressPercent || 0));

  const durabilityNote = foreground
    ? "Keep this page open while ProductWorks finishes. If you leave, reopen the product to continue from the last saved section."
    : job.dispatchMode === "inline_fallback"
      ? "Progress is saved after every section. If anything interrupts this run, you can safely resume from My Products without losing completed sections."
      : "Progress is saved after every section. You can safely leave or refresh this page and return to your progress anytime.";

  return (
    <div className="space-y-6">
      {/* Stage Heading */}
      <div className="space-y-1.5">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
          {job.status === "ready_for_review"
            ? "Your product is ready."
            : pollPaused && isRunning
            ? "Waiting to reconnect to your run."
            : job.dispatchErrorCode && !foreground
            ? "Your progress is saved."
            : "We’re creating your product."}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
          ProductWorks is turning your approved blueprint into a complete digital product.
        </p>
      </div>

      {/* Progress Card */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-6 space-y-5">
        <div className="space-y-2" role="status" aria-live="polite">
          {productTitle && (
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 truncate">
              {productTitle}
            </p>
          )}
          <div className="flex items-center gap-2.5">
            {showActiveSpinner ? (
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
            ) : job.status === "ready_for_review" ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            )}
            <p className="text-base sm:text-lg font-semibold text-slate-950 dark:text-white">
              {stageHeadline}
            </p>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">
            {durabilityNote}
          </p>
        </div>

        {/* Real Backend Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-slate-600 dark:text-zinc-400 tabular-nums">
            <span>
              {job.completedSections} of {Math.max(1, job.totalSections || job.sectionStates.length)} sections completed
            </span>
            <span>{progressValue}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressValue}
            aria-label="Product creation progress"
            className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                job.status === "failed"
                  ? "bg-rose-600 dark:bg-rose-500"
                  : job.status === "ready_for_review"
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : "bg-indigo-600 dark:bg-indigo-500"
              }`}
              style={{ width: `${progressValue}%` }}
            />
          </div>
        </div>

        {/* Polling Paused / Connection Interruption Recovery Notice */}
        {pollError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-sm text-amber-950 dark:text-amber-100 space-y-2.5"
          >
            <p className="leading-relaxed">{pollError}</p>
            {onCheckStatus && (
              <button
                type="button"
                disabled={checkingStatus}
                onClick={onCheckStatus}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{checkingStatus ? "Checking Status…" : "Check Status Again"}</span>
              </button>
            )}
          </div>
        )}

        {/* Completed Product Retrieval Failure Notice */}
        {productFetchError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-sm text-amber-950 dark:text-amber-100 space-y-2.5"
          >
            <p className="leading-relaxed">{productFetchError}</p>
            <button
              type="button"
              onClick={onOpenFinish}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <span>Retry Loading Completed Product</span>
            </button>
          </div>
        )}

        {/* Stale / Recovery Notice */}
        {(job.stale || job.recoverySuggested) && isRunning && !foreground && !job.dispatchErrorCode && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-sm text-amber-950 dark:text-amber-100 space-y-1">
            <p className="font-semibold">
              Creation is waiting to continue. Click “Resume Generation Now” to pick up right where it left off without using another credit.
            </p>
          </div>
        )}

        {/* Section Progress List */}
        {job.sectionStates.length > 0 && (
          <ol className="divide-y divide-slate-200 dark:divide-zinc-800 border-t border-slate-200 dark:border-zinc-800 pt-1">
            {job.sectionStates.map((section, idx) => {
              const state = getSectionStatePresentation(section.status);
              const Icon = state.icon;
              return (
                <li key={section.sectionId} className="py-3 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 min-w-0 truncate">
                      <span className="text-slate-400 dark:text-zinc-500 tabular-nums mr-2">{idx + 1}.</span>
                      {section.title}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${state.tone}`}>
                      <Icon
                        className={`h-3.5 w-3.5 ${state.spin && !pollPaused ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      <span>{state.label}</span>
                    </span>
                  </div>
                  {section.status === "failed" && section.error && (
                    <p className="text-xs text-rose-700 dark:text-rose-300 pl-5 leading-snug">
                      {section.error}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {/* Error Summary + Optional Technical Details Disclosure */}
        {(job.errorMessage || (!foreground && job.dispatchErrorMessage)) && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/25 p-3.5 space-y-2">
            <p className="text-sm font-medium text-rose-900 dark:text-rose-200">
              {job.errorMessage || job.dispatchErrorMessage}
            </p>
            <div>
              <button
                type="button"
                onClick={() => setShowTechnicalDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800 dark:text-rose-300 hover:underline cursor-pointer"
              >
                <span>Technical details</span>
                {showTechnicalDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {showTechnicalDetails && (
                <dl className="mt-2 text-xs text-rose-900/90 dark:text-rose-200/90 space-y-1 font-mono break-all">
                  <div>Status: {job.status}</div>
                  {job.errorCode && <div>Code: {job.errorCode}</div>}
                  {job.dispatchMode && <div>Dispatch: {job.dispatchMode}</div>}
                  {job.dispatchErrorMessage && <div>Dispatch note: {job.dispatchErrorMessage}</div>}
                  <div>Run reference: {job.id}</div>
                </dl>
              )}
            </div>
          </div>
        )}

        {/* Action Controls */}
        <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isRunning && (
              <button
                type="button"
                disabled={cancelling}
                onClick={onCancelJob}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <span>{cancelling ? "Cancelling…" : "Cancel"}</span>
              </button>
            )}
            {isRunning && onCheckStatus && (
              <button
                type="button"
                disabled={checkingStatus}
                onClick={onCheckStatus}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${checkingStatus ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{checkingStatus ? "Checking…" : "Check Status"}</span>
              </button>
            )}
            {job.status === "cancelled" && (
              <button
                type="button"
                onClick={onReturnToBlueprint}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
              >
                Back to Blueprint
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRetry && (
              <button
                type="button"
                disabled={retrying}
                onClick={onRetryJob}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>
                  {retrying
                    ? "Resuming…"
                    : job.stale || job.recoverySuggested || job.status === "queued"
                    ? "Resume Generation Now"
                    : "Retry Failed Sections"}
                </span>
              </button>
            )}

            {canContinueToFinish && (
              <button
                type="button"
                onClick={onOpenFinish}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                <span>Open Product</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
