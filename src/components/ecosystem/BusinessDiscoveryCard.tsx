import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  Globe,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2
} from "lucide-react";
import {
  clearDiscoveryDerivedApi,
  fetchBusinessDiscoveryState,
  type BusinessDiscoveryStateResponse
} from "../../services/businessDiscoveryClient";
import type { BusinessDiscoveryState } from "../../types/businessDiscovery";
import type { BusinessProfileRecord } from "../../types/businessProfile";
import { BusinessDiscoveryModal } from "./BusinessDiscoveryModal";

export interface BusinessDiscoveryCardProps {
  /** Called whenever discovery saves or clears updates so parent views refresh Creator Context immediately */
  onProfileSynced?: (profile?: BusinessProfileRecord) => void;
  /** Compact variant for embedding inside Shared Intelligence Memory or side panels */
  compact?: boolean;
}

export const BusinessDiscoveryCard: React.FC<BusinessDiscoveryCardProps> = ({
  onProfileSynced,
  compact = false
}) => {
  const [data, setData] = useState<BusinessDiscoveryStateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<"input" | "progress" | "review">("input");
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchBusinessDiscoveryState();
      setData(res);
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not load discovery status. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const state = data?.state || null;
  const activeJob = data?.activeJob || null;
  const isJobRunning = Boolean(
    activeJob &&
      ["pending", "discovering_pages", "extracting_information", "analyzing_business", "saving_intelligence"].includes(
        activeJob.status
      )
  );
  const latestJob = data?.latestJob;
  const pendingCount = state?.pendingUpdates?.length || 0;
  const hasExtraction = Boolean(state?.latestExtraction);
  const brandColors = state?.approvedIntelligence?.brandIdentity?.colors || [];

  const handleStateUpdated = (nextState: BusinessDiscoveryState, nextProfile?: BusinessProfileRecord) => {
    setData((prev) => (prev ? { ...prev, state: nextState } : prev));
    if (nextProfile) void loadState();
    if (nextProfile) {
      setStatusMessage("Approved business intelligence saved to your Creator Context & Intelligence Hub.");
      setTimeout(() => setStatusMessage(null), 5000);
      if (onProfileSynced) onProfileSynced(nextProfile);
    }
  };

  const handleClearDerived = async () => {
    setClearing(true);
    setErrorMessage(null);
    try {
      const res = await clearDiscoveryDerivedApi();
      setData((prev) => (prev ? { ...prev, state: res.state, activeJob: null } : prev));
      setConfirmClear(false);
      setStatusMessage(
        `Cleared ${res.clearedFields.length} discovery-derived field${res.clearedFields.length === 1 ? "" : "s"}. All manually entered data was preserved.`
      );
      setTimeout(() => setStatusMessage(null), 5000);
      if (onProfileSynced) onProfileSynced(res.profile);
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not clear discovery-derived data.");
    } finally {
      setClearing(false);
    }
  };

  const openModal = (mode: "input" | "progress" | "review") => {
    setModalMode(mode);
    setModalOpen(true);
  };

  return (
    <>
      <div
        className={`rounded-3xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 shadow-sm ${
          compact ? "p-5 space-y-4" : "p-6 md:p-7 space-y-5"
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                AI Business Discovery (Website &amp; Social Intelligence)
              </h2>
              {isJobRunning && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                  <Loader2 className="w-3 h-3 animate-spin" /> Analyzing
                </span>
              )}
              {!isJobRunning && pendingCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                  {pendingCount} Pending Review
                </span>
              )}
              {!isJobRunning && state?.onboardingStatus === "completed" && pendingCount === 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3" /> Synced
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
              Enter your website URL, a social media profile, or both once. ContentPaysUs automatically populates your Creator Context, Business Profile, Brand Identity, and Shared Intelligence across every application.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {isJobRunning ? (
              <button
                type="button"
                onClick={() => openModal("progress")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>View Progress</span>
              </button>
            ) : (
              <>
                {hasExtraction && (
                  <button
                    type="button"
                    onClick={() => openModal("review")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer"
                  >
                    <span>{pendingCount > 0 ? `Review Intelligence (${pendingCount})` : "Review Intelligence"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openModal("input")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  {state?.lastSuccessfulAnalysisAt ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{state?.lastSuccessfulAnalysisAt ? "Re-analyze Sources" : "Analyze Website & Social"}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {statusMessage && (
          <div className="p-3 rounded-xl border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-xl border border-rose-300 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {loading && <p role="status" className="text-xs text-slate-500">Loading analysis status…</p>}
        {!loading && (
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-3 space-y-1 text-xs" role="status">
            <p className="font-bold">{isJobRunning ? "Analysis in progress" : latestJob?.status === "failed" ? "Analysis failed" : pendingCount > 0 ? "Intelligence awaiting review" : state?.onboardingStatus === "completed" && state.lastSuccessfulAnalysisAt ? "Intelligence approved" : hasExtraction ? "Analysis available for review" : "No completed analysis yet"}</p>
            {latestJob && <p>{latestJob.pagesAnalyzed} pages analyzed · {latestJob.fieldsDiscovered} fields discovered</p>}
            {latestJob?.status === "failed" && <p className="text-rose-600">{latestJob.errorMessage || "Please retry analysis."}</p>}
            {state?.lastSuccessfulAnalysisAt && <p>Last successful analysis: {new Date(state.lastSuccessfulAnalysisAt).toLocaleString()}</p>}
            <button type="button" onClick={() => void loadState()} className="font-semibold text-indigo-600 dark:text-indigo-400">Refresh analysis status</button>
          </div>
        )}
        {/* Configured Source Cards */}
        {!loading && state && (state.websiteSource.url || state.socialSource.url) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 p-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-zinc-300">
                  <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Website Source</span>
                </div>
                <p className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                  {state.websiteSource.normalizedUrl || "Not configured"}
                </p>
                {state.websiteSource.lastAnalyzedAt && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {state.websiteSource.pagesAnalyzed} pages • Last analyzed{" "}
                    {new Date(state.websiteSource.lastAnalyzedAt).toLocaleDateString()}
                  </p>
                )}
              </div>
              {brandColors.length > 0 && (
                <div className="flex items-center gap-1 shrink-0 pt-0.5" title="Verified CSS brand colors">
                  {brandColors.slice(0, 4).map((c, idx) => (
                    <span
                      key={`${c.hex}_${idx}`}
                      className="w-4 h-4 rounded-full border border-slate-300 dark:border-zinc-700"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-zinc-300">
                <AtSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Social Source</span>
              </div>
              <p className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                {state.socialSource.url
                  ? `${state.socialSource.platform ? `${state.socialSource.platform.toUpperCase()} • ` : ""}${state.socialSource.handle ? `@${state.socialSource.handle}` : state.socialSource.url}`
                  : "Not configured"}
              </p>
              {state.socialSource.lastAnalyzedAt && (
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Mode: {state.socialSource.retrievalMode.replace(/_/g, " ")} • {state.socialSource.postsAnalyzedCount} posts analyzed
                </p>
              )}
            </div>
          </div>
        )}

        {/* Clear Discovery-Derived Controls */}
        {!loading && state && (state.discoveryDerivedFields.length > 0 || hasExtraction) && (
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-zinc-800">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              Your manual edits are always protected from silent overwrites.
            </span>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear discovery values</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                  Clear auto-discovered fields?
                </span>
                <button
                  type="button"
                  onClick={handleClearDerived}
                  disabled={clearing}
                  className="px-2.5 py-1 rounded text-[11px] font-bold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                >
                  {clearing ? "Clearing..." : "Confirm"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 rounded text-[11px] font-semibold text-slate-600 dark:text-zinc-400 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <BusinessDiscoveryModal
        isOpen={modalOpen}
        initialMode={modalMode}
        discoveryData={data}
        onClose={() => { setModalOpen(false); void loadState(); }}
        onStateUpdated={handleStateUpdated}
      />
    </>
  );
};
