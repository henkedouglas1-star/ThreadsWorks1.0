import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Compass,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles
} from "lucide-react";
import { ecosystemFetch } from "../../services/ecosystemClient";
import type {
  EnhancedFirstSaleEngineState,
  FirstSaleReadiness,
  FirstSaleStage
} from "../../../server/firstSaleSuccessService";

interface FirstSaleEnginePanelProps {
  onLaunchApp: (appId: string) => void;
  onLaunchThreadsWorks: () => void;
}

const INPUT_CLS =
  "w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500";

export function FirstSaleEnginePanel({
  onLaunchApp,
  onLaunchThreadsWorks
}: FirstSaleEnginePanelProps) {
  const [state, setState] = useState<EnhancedFirstSaleEngineState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<"all" | FirstSaleStage>("all");

  // Compact onboarding baseline form
  const [showBaselineForm, setShowBaselineForm] = useState(false);
  const [targetAudience, setTargetAudience] = useState("");
  const [coreProblem, setCoreProblem] = useState("");
  const [starterOffer, setStarterOffer] = useState("");
  const [readiness, setReadiness] = useState<FirstSaleReadiness>("building");
  const [savingBaseline, setSavingBaseline] = useState(false);

  // Optional weekly review form
  const [showWeeklyForm, setShowWeeklyForm] = useState(false);
  const [shippedSummary, setShippedSummary] = useState("");
  const [conversationsCount, setConversationsCount] = useState("0");
  const [offersMadeCount, setOffersMadeCount] = useState("0");
  const [nextWeekFocus, setNextWeekFocus] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ecosystemFetch<EnhancedFirstSaleEngineState>("/api/ecosystem/first-sale-status");
      setState(data);
      if (data.baseline) {
        setTargetAudience(data.baseline.targetAudience || "");
        setCoreProblem(data.baseline.coreProblem || "");
        setStarterOffer(data.baseline.starterOffer || "");
        setReadiness(data.baseline.readiness || "building");
      } else if (!data.isReturningCreator) {
        setShowBaselineForm(true);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load First Sale Engine progress.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleOpenStep = (appId: string, deepLinkPath?: string) => {
    if (deepLinkPath && deepLinkPath.startsWith("/academy")) {
      window.history.pushState({}, "", deepLinkPath);
      window.dispatchEvent(new PopStateEvent("popstate"));
      return;
    }
    if (deepLinkPath === "/marketplace" || appId === "storeworks") {
      onLaunchApp("storeworks");
      return;
    }
    if (appId === "threadsworks") {
      onLaunchThreadsWorks();
    } else {
      onLaunchApp(appId);
    }
  };

  const handleDraftHandoff = (targetAppId: "threadsworks" | "storeworks", suggestedTopic: string) => {
    try {
      sessionStorage.setItem(
        "threadsworks_first_sale_handoff",
        JSON.stringify({ suggestedTopic, source: "first_sale_engine", createdAt: new Date().toISOString() })
      );
    } catch {
      // Ignore storage restrictions
    }
    handleOpenStep(targetAppId);
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBaseline(true);
    setError(null);
    try {
      await ecosystemFetch("/api/ecosystem/first-sale-baseline", {
        method: "PUT",
        body: { targetAudience, coreProblem, starterOffer, readiness }
      });
      setShowBaselineForm(false);
      await loadStatus();
    } catch (err: any) {
      setError(err?.message || "Unable to save onboarding baseline.");
    } finally {
      setSavingBaseline(false);
    }
  };

  const handleStepOverride = async (
    stepId: string,
    action: "skip" | "unskip" | "self_report_complete" | "clear"
  ) => {
    setError(null);
    try {
      await ecosystemFetch("/api/ecosystem/first-sale-step-override", {
        method: "PUT",
        body: { stepId, action }
      });
      await loadStatus();
    } catch (err: any) {
      setError(err?.message || "Unable to update milestone status.");
    }
  };

  const handleSaveWeeklyReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReview(true);
    setError(null);
    try {
      await ecosystemFetch("/api/ecosystem/first-sale-weekly-review", {
        method: "POST",
        body: {
          shippedSummary,
          conversationsCount: Number(conversationsCount) || 0,
          offersMadeCount: Number(offersMadeCount) || 0,
          nextWeekFocus
        }
      });
      setShippedSummary("");
      setConversationsCount("0");
      setOffersMadeCount("0");
      setNextWeekFocus("");
      setShowWeeklyForm(false);
      await loadStatus();
    } catch (err: any) {
      setError(err?.message || "Unable to save weekly review.");
    } finally {
      setSavingReview(false);
    }
  };

  if (loading && !state) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-8 flex items-center gap-3 text-xs text-slate-600 dark:text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        Inspecting your real ContentPaysUs workspace records...
      </div>
    );
  }

  const visibleMilestones = state
    ? activeStage === "all"
      ? state.milestones
      : state.milestones.filter((m) => m.stage === activeStage)
    : [];

  return (
    <div className="space-y-6">
      {/* Verified First Sale Celebration — ONLY on real verified customer sale evidence */}
      {state?.celebrationUnlocked && (
        <div className="rounded-2xl border border-emerald-400/60 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 dark:from-emerald-950/50 dark:via-teal-950/40 dark:to-emerald-950/50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Award className="h-6 w-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Verified Milestone Achieved
              </div>
              <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                First Verified Creator Sale Confirmed ({state.verifiedCreatorSalesCount})
              </h3>
              <p className="text-xs text-slate-700 dark:text-zinc-300">
                Backed by eligible verified customer sale evidence (excluding test, self-purchase, refunded, and SaaS subscription transactions).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOpenStep("proofworks")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shrink-0"
          >
            Document Outcome in ProofWorks <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Header + Progress + Single Primary Next-Best-Action */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Compass className="h-4 w-4" />
              Guided First Sale Journey (Distinct from App Hub Exploration)
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              First Sale Engine & Success Score
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              {state?.guidedVsExplorerNote ||
                "Automatically inspects your completed creator records across Foundation, Build, Attract, Convert, and Operate so you always know your one highest-impact next step."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBaselineForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              {state?.baseline ? "Edit Baseline" : "Quick Baseline"}
            </button>
            <button
              type="button"
              onClick={loadStatus}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        {/* Compact Personalized Baseline Form */}
        {showBaselineForm && (
          <form
            onSubmit={handleSaveBaseline}
            className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3"
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Quick Personalized Baseline (4 Compact Inputs — Synced to Shared Intelligence)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="Who do you help? (e.g., Solo coaches & designers)"
                className={INPUT_CLS}
              />
              <input
                type="text"
                value={coreProblem}
                onChange={(e) => setCoreProblem(e.target.value)}
                placeholder="What concrete problem do you solve?"
                className={INPUT_CLS}
              />
              <input
                type="text"
                value={starterOffer}
                onChange={(e) => setStarterOffer(e.target.value)}
                placeholder="Starter offer idea (e.g., $29 Playbook or Free Toolkit)"
                className={INPUT_CLS}
              />
              <select
                value={readiness}
                onChange={(e) => setReadiness(e.target.value as FirstSaleReadiness)}
                className={INPUT_CLS}
                aria-label="Current readiness stage"
              >
                <option value="exploring">Exploring my first offer</option>
                <option value="building">Building my first product</option>
                <option value="ready_to_sell">Ready to share and sell</option>
                <option value="selling">Already making offers / sales</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingBaseline}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-50"
              >
                {savingBaseline ? "Saving…" : "Save Baseline"}
              </button>
              <button
                type="button"
                onClick={() => setShowBaselineForm(false)}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                Close
              </button>
            </div>
          </form>
        )}

        {state && (
          <>
            {/* Real Progress Bar */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-slate-800 dark:text-zinc-200">
                  {state.completedCount} of {state.totalMilestones} milestones completed ({state.percentComplete}%)
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Success Score: {state.successScore.score}/100 ({state.successScore.band}) · Verified Sales: {state.verifiedCreatorSalesCount}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                  style={{ width: `${state.percentComplete}%` }}
                />
              </div>
            </div>

            {/* Single Primary Explainable Next-Best-Action */}
            {state.nextBestAction ? (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50/70 dark:bg-indigo-950/30 p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                      <span>Primary Next Action · {state.nextBestAction.milestone.stageLabel}</span>
                      <span className="px-2 py-0.5 rounded bg-indigo-500/15">{state.nextBestAction.estimatedEffort}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950 dark:text-white">
                      Step {state.nextBestAction.milestone.step}: {state.nextBestAction.milestone.title}
                    </h3>
                    <p className="text-xs text-slate-700 dark:text-zinc-300">{state.nextBestAction.reason}</p>
                    <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                      <strong>Completion criteria:</strong> {state.nextBestAction.completionCriteria}
                    </p>
                  </div>
                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenStep(
                          state.nextBestAction!.milestone.appId,
                          state.nextBestAction!.deepLinkPath
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                    >
                      {state.nextBestAction.primaryActionLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    {state.nextBestAction.milestone.canSkip && !state.nextBestAction.milestone.skipped && (
                      <button
                        type="button"
                        onClick={() => handleStepOverride(state.nextBestAction!.milestone.id, "skip")}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <SkipForward className="h-3 w-3" /> Skip for now
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-indigo-200/70 dark:border-indigo-500/20 text-xs">
                  {state.nextBestAction.academyPath && (
                    <button
                      type="button"
                      onClick={() => handleOpenStep("academy", state.nextBestAction!.academyPath!)}
                      className="inline-flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" /> {state.nextBestAction.academyLabel}
                    </button>
                  )}
                  {state.nextBestAction.draftHandoff && (
                    <button
                      type="button"
                      onClick={() =>
                        handleDraftHandoff(
                          state.nextBestAction!.draftHandoff!.targetAppId,
                          state.nextBestAction!.draftHandoff!.suggestedTopic
                        )
                      }
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> {state.nextBestAction.draftHandoff.label}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-5 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                All 12 First Sale Engine milestones are complete, including your verified creator sale!
              </div>
            )}

            {/* Verification Integrity Notice */}
            <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#09090b] p-3.5 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-zinc-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900 dark:text-zinc-200">Verified Sale & Scoring Integrity:</strong> {state.successScore.disclaimer}
                {state.excludedSalesCount > 0 && ` (${state.excludedSalesCount} ineligible/test record(s) automatically excluded.)`}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Explainable Success Score Rubric Breakdown */}
      {state && (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-950 dark:text-white">
                Explainable Success Score (Rubric v{state.successScore.rubricVersion})
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Verified points: <strong>{state.successScore.verifiedPoints}</strong> · Self-reported points: <strong>{state.successScore.selfReportedPoints}</strong> · Total: <strong>{state.successScore.score}/100</strong>
              </p>
            </div>
            <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              {state.successScore.band}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {state.successScore.factors.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-900 dark:text-white">
                  <span>{f.label}</span>
                  <span className="font-mono">{f.earnedPoints}/{f.maxPoints}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 dark:bg-indigo-400"
                    style={{ width: `${Math.round((f.earnedPoints / f.maxPoints) * 100)}%` }}
                  />
                </div>
                <div className="font-mono text-[10px] uppercase text-slate-500">
                  {f.evidenceType}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug">{f.evidenceSummary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5-Stage Filter Bar + Milestones Grid */}
      {state && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveStage("all")}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                activeStage === "all"
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : "border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
              }`}
            >
              All Stages ({state.completedCount}/{state.totalMilestones})
            </button>
            {state.stages.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveStage(s.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  activeStage === s.id
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                }`}
              >
                {s.label} ({s.completedCount}/{s.totalCount})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleMilestones.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                  m.evidenceType === "verified"
                    ? "border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/10"
                    : m.evidenceType === "self_reported"
                    ? "border-indigo-300/80 dark:border-indigo-500/30 bg-indigo-50/30 dark:bg-indigo-950/10"
                    : m.skipped
                    ? "border-amber-300/60 dark:border-amber-500/30 bg-amber-50/20 dark:bg-amber-950/10"
                    : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                      STEP {String(m.step).padStart(2, "0")} · {m.stageLabel} · {m.estimatedEffort}
                    </span>
                    {m.evidenceType === "verified" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                      </span>
                    ) : m.evidenceType === "self_reported" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Self-Reported
                      </span>
                    ) : m.skipped ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        Skipped
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
                        <Circle className="h-3.5 w-3.5" /> Pending
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">{m.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">{m.summary}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => handleOpenStep(m.appId, m.deepLinkPath)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {m.completed ? `Open ${m.appName}` : m.actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <div className="flex items-center gap-2 text-[11px]">
                    {m.skipped && (
                      <button
                        type="button"
                        onClick={() => handleStepOverride(m.id, "unskip")}
                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Revisit
                      </button>
                    )}
                    {!m.completed && !m.skipped && m.canSkip && (
                      <button
                        type="button"
                        onClick={() => handleStepOverride(m.id, "skip")}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        Skip
                      </button>
                    )}
                    {m.evidenceType === "pending" && m.canSelfReport && (
                      <button
                        type="button"
                        onClick={() => handleStepOverride(m.id, "self_report_complete")}
                        className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                      >
                        Mark Done
                      </button>
                    )}
                    {m.evidenceType === "self_reported" && (
                      <button
                        type="button"
                        onClick={() => handleStepOverride(m.id, "clear")}
                        className="text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        Undo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Outcomes & Optional Weekly Review */}
      {state && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">Recent Outcomes & Activity</h3>
            {state.recentOutcomes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Completed milestones, approved intelligence updates, and published assets will appear here automatically.
              </p>
            ) : (
              <div className="space-y-2">
                {state.recentOutcomes.slice(0, 5).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
                      <span>{ev.sourceAppId} · {ev.provenance}</span>
                      <span>{ev.occurredAt.slice(0, 10)}</span>
                    </div>
                    <div className="text-slate-800 dark:text-zinc-200 mt-0.5">{ev.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Optional Weekly Review
              </h3>
              <button
                type="button"
                onClick={() => setShowWeeklyForm((v) => !v)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {showWeeklyForm ? "Cancel" : "Log Weekly Review"}
              </button>
            </div>

            {showWeeklyForm && (
              <form onSubmit={handleSaveWeeklyReview} className="space-y-2.5">
                <input
                  type="text"
                  value={shippedSummary}
                  onChange={(e) => setShippedSummary(e.target.value)}
                  placeholder="What did you ship this week?"
                  className={INPUT_CLS}
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={conversationsCount}
                    onChange={(e) => setConversationsCount(e.target.value)}
                    placeholder="Conversations"
                    className={INPUT_CLS}
                  />
                  <input
                    type="number"
                    min={0}
                    value={offersMadeCount}
                    onChange={(e) => setOffersMadeCount(e.target.value)}
                    placeholder="Offers made"
                    className={INPUT_CLS}
                  />
                </div>
                <input
                  type="text"
                  value={nextWeekFocus}
                  onChange={(e) => setNextWeekFocus(e.target.value)}
                  placeholder="One primary focus for next week"
                  className={INPUT_CLS}
                />
                <button
                  type="submit"
                  disabled={savingReview}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {savingReview ? "Saving…" : "Save Review"}
                </button>
              </form>
            )}

            {state.weeklyReviews.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Track weekly momentum — conversations started, offers made, and one clear focus for next week.
              </p>
            ) : (
              <div className="space-y-2">
                {state.weeklyReviews.slice(0, 3).map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] px-3 py-2 text-xs space-y-0.5"
                  >
                    <div className="font-mono text-[10px] text-slate-500">
                      Week of {r.weekStart} · {r.conversationsCount} conversations · {r.offersMadeCount} offers
                    </div>
                    {r.shippedSummary && <div className="text-slate-800 dark:text-zinc-200">{r.shippedSummary}</div>}
                    {r.nextWeekFocus && (
                      <div className="text-[11px] text-indigo-700 dark:text-indigo-300">Next focus: {r.nextWeekFocus}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
