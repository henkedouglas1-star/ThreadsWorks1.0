import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FolderOpen,
  Layers,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  XCircle
} from "lucide-react";
import {
  BRAND_THEME_PRESETS,
  PRODUCT_FORMATS,
  getFormatDefinition,
  type BrandThemePresetId,
  type ProductDocument,
  type ProductJob,
  type ProductWorksEntitlementStatus,
  type RequestedProductFormat
} from "../../types/productworks";
import {
  cancelProductJob,
  fetchProductDocument,
  fetchProductJob,
  fetchProductWorksProducts,
  fetchProductWorksStatus,
  retryProductJob,
  startProductGeneration
} from "../../services/productworksClient";
import { ProductWorksEditorWorkspace } from "./ProductWorksEditorWorkspace";
import { ProductWorksEnhancedPanel } from "./ProductWorksEnhancedPanel";

interface ProductWorksStudioProps {
  onNavigateToThreadsWorksLibrary?: () => void;
  onOpenOriginalStudio?: () => void;
}

type StudioView = "create" | "products" | "editor" | "quick_launch";

const ACTIVE_JOB_STORAGE_KEY = "productworks_active_job_id";

export function ProductWorksStudio({
  onNavigateToThreadsWorksLibrary,
  onOpenOriginalStudio
}: ProductWorksStudioProps) {
  const [view, setView] = useState<StudioView>("create");
  const [entitlement, setEntitlement] = useState<ProductWorksEntitlementStatus | null>(null);
  const [products, setProducts] = useState<ProductDocument[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [activeProduct, setActiveProduct] = useState<ProductDocument | null>(null);

  // Create Form State
  const [idea, setIdea] = useState("");
  const [title, setTitle] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [tone, setTone] = useState("");
  const [selectedFormat, setSelectedFormat] = useState<RequestedProductFormat>("guide");
  const [themePreset, setThemePreset] = useState<BrandThemePresetId>("minimal_editorial");
  const [createMode, setCreateMode] = useState<"quick" | "guided">("quick");
  const [guidedStartingPoint, setGuidedStartingPoint] = useState("");
  const [guidedObstacle, setGuidedObstacle] = useState("");
  const [guidedDeliverable, setGuidedDeliverable] = useState("");
  const [useSharedIntelligence, setUseSharedIntelligence] = useState(true);

  // Durable Job State
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<(ProductJob & { stale?: boolean }) | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadWorkspaceData = async () => {
    setLoadingProducts(true);
    try {
      const [statusRes, prodRes] = await Promise.all([
        fetchProductWorksStatus().catch(() => null),
        fetchProductWorksProducts().catch(() => ({ success: true, products: [] as ProductDocument[] }))
      ]);
      if (statusRes?.entitlement) setEntitlement(statusRes.entitlement);
      if (prodRes?.products) setProducts(prodRes.products);

      // Reconnect to any durable in-flight job after page reload/disconnect
      const persistedJobId =
        (typeof window !== "undefined" ? window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY) : null) ||
        statusRes?.entitlement?.activeJobId ||
        null;
      if (persistedJobId) {
        try {
          const jobRes = await fetchProductJob(persistedJobId);
          setActiveJob(jobRes.job);
        } catch {
          if (typeof window !== "undefined") window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
        }
      }
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadWorkspaceData();
  }, []);

  // Real polling for durable async job states
  useEffect(() => {
    const terminalStates = new Set(["ready_for_review", "partially_completed", "failed", "cancelled"]);
    if (!activeJob || terminalStates.has(activeJob.status)) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await fetchProductJob(activeJob.id);
        setActiveJob(res.job);
        if (terminalStates.has(res.job.status)) {
          if (typeof window !== "undefined") window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
          const [prodRes, statusRes] = await Promise.all([
            fetchProductWorksProducts().catch(() => null),
            fetchProductWorksStatus().catch(() => null)
          ]);
          if (prodRes?.products) setProducts(prodRes.products);
          if (statusRes?.entitlement) setEntitlement(statusRes.entitlement);
          if (res.job.status === "ready_for_review" && res.job.productId) {
            const full = await fetchProductDocument(res.job.productId).catch(() => null);
            if (full?.product) {
              setActiveProduct(full.product);
              setView("editor");
            }
          }
        }
      } catch {
        // Keep retrying smoothly on transient network blips
      }
    }, 2200);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeJob?.id, activeJob?.status]);

  const handleStartGeneration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (idea.trim().length < 10) {
      setErrorMessage("Please describe your digital product idea in at least 10 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const guidedAnswers: Record<string, string> = {};
      if (createMode === "guided") {
        if (guidedStartingPoint.trim()) guidedAnswers.readerStartingPoint = guidedStartingPoint.trim();
        if (guidedObstacle.trim()) guidedAnswers.primaryObstacle = guidedObstacle.trim();
        if (guidedDeliverable.trim()) guidedAnswers.keyDeliverable = guidedDeliverable.trim();
      }

      const idempotencyKey = `pw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await startProductGeneration({
        idea: idea.trim(),
        title: title.trim() || undefined,
        sourceNotes: sourceNotes.trim() || undefined,
        targetAudience: targetAudience.trim() || undefined,
        desiredOutcome: desiredOutcome.trim() || undefined,
        tone: tone.trim() || undefined,
        format: selectedFormat,
        mode: createMode,
        guidedAnswers,
        useSharedIntelligence,
        themePreset,
        idempotencyKey
      });

      setActiveJob(res.job);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, res.job.id);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not start product generation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryJob = async () => {
    if (!activeJob) return;
    setErrorMessage(null);
    try {
      const res = await retryProductJob(activeJob.id);
      setActiveJob(res.job);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, res.job.id);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not retry failed sections.");
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    setErrorMessage(null);
    try {
      const res = await cancelProductJob(activeJob.id);
      setActiveJob(res.job);
      if (typeof window !== "undefined") window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not cancel job.");
    }
  };

  const handleOpenProduct = async (productId: string) => {
    setErrorMessage(null);
    try {
      const res = await fetchProductDocument(productId);
      setActiveProduct(res.product);
      setView("editor");
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not open saved product.");
    }
  };

  const isJobRunning =
    activeJob &&
    ["queued", "extracting", "planning", "generating", "validating"].includes(activeJob.status);

  return (
    <div className="space-y-5 text-left min-w-0">
      {/* Studio Top Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
            <BookOpen className="h-3.5 w-3.5" />
            <span>ProductWorks Digital Product Studio · Phase 1</span>
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-slate-950 dark:text-white">
            Idea → Knowledge → Blueprint → Finished Product → Download
          </h3>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Create complete, structured digital guides, workbooks, playbooks, and frameworks with inline editing, quality validation, and verified PDF / DOCX / Markdown / JSON downloads.
          </p>
        </div>

        {/* Workspace Mode Switcher */}
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setView("create")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              view === "create"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5" /> Create
          </button>
          <button
            type="button"
            onClick={() => setView("products")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              view === "products"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" /> My Products ({products.length})
          </button>
          {activeProduct && (
            <button
              type="button"
              onClick={() => setView("editor")}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                view === "editor"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Studio Editor
            </button>
          )}
          <button
            type="button"
            onClick={() => setView("quick_launch")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              view === "quick_launch"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" /> Quick-Launch Carousel Kit
          </button>
        </div>
      </div>

      {/* Entitlement Status Strip */}
      {entitlement && view !== "quick_launch" && (
        <div
          className={`rounded-xl border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
            entitlement.canGenerate
              ? "border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 text-slate-700 dark:text-zinc-300"
              : "border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
          }`}
        >
          <div className="flex items-center gap-2 font-semibold min-w-0">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            {entitlement.isPro ? (
              <span>
                {entitlement.isBundle ? "ContentPaysBundle" : "Pro"} Access Active — Full ProductWorks generations, editing, and verified exports
                {typeof entitlement.dailyGenerationsLimit === "number" &&
                typeof entitlement.dailyGenerationsUsed === "number"
                  ? ` (${entitlement.dailyGenerationsUsed}/${entitlement.dailyGenerationsLimit} fair-use builds today).`
                  : "."}
              </span>
            ) : entitlement.canGenerate ? (
              <span>
                Complimentary Introductory Generation Available ({entitlement.remainingFreeGenerations} of{" "}
                {entitlement.freeGenerationsLimit} remaining) — includes full structured editing and verified PDF/DOCX/Markdown/JSON export.
              </span>
            ) : (
              <span>{entitlement.reason}</span>
            )}
          </div>
          {!entitlement.canGenerate && products.length > 0 && (
            <button
              type="button"
              onClick={() => setView("products")}
              className="font-bold underline shrink-0 cursor-pointer"
            >
              Open Saved Products →
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 1: CREATE WORKFLOW + REAL-TIME DURABLE JOB TRACKER             */}
      {/* =================================================================== */}
      {view === "create" && (
        <div className="space-y-5">
          {/* Active Durable Job Progress Card */}
          {activeJob && (
            <div className="rounded-2xl border-2 border-indigo-500/70 bg-white dark:bg-[#111115] p-5 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {isJobRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : activeJob.status === "ready_for_review" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-amber-600" />
                    )}
                    <span>Durable Job · {activeJob.status.replace("_", " ")}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-950 dark:text-white">
                    {activeJob.currentStageLabel}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Progress is saved after every section. Safe to refresh or leave this page — generation continues in the background.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isJobRunning && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                  {(activeJob.status === "partially_completed" ||
                    activeJob.status === "failed" ||
                    activeJob.stale) && (
                    <button
                      type="button"
                      onClick={handleRetryJob}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry Failed Sections
                    </button>
                  )}
                  {(activeJob.status === "ready_for_review" ||
                    activeJob.status === "partially_completed") && (
                    <button
                      type="button"
                      onClick={() => handleOpenProduct(activeJob.productId)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Open in Studio Editor →
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  <span>
                    {activeJob.completedSections} of {activeJob.totalSections} sections completed
                  </span>
                  <span>{activeJob.progressPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(5, activeJob.progressPercent))}%` }}
                  />
                </div>
              </div>

              {/* Per-Section Checkpoints */}
              {activeJob.sectionStates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {activeJob.sectionStates.map((st, idx) => (
                    <div
                      key={st.sectionId}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                        {idx + 1}. {st.title}
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase font-bold shrink-0 ${
                          st.status === "completed"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : st.status === "failed"
                            ? "text-rose-600 dark:text-rose-400"
                            : st.status === "running"
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-slate-400"
                        }`}
                      >
                        {st.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {activeJob.errorMessage && (
                <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">
                  Details: {activeJob.errorMessage}
                </p>
              )}
            </div>
          )}

          {/* Create Form */}
          <form
            onSubmit={handleStartGeneration}
            className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 sm:p-6 space-y-6"
          >
            {/* Step 1: Idea & Optional Source Notes */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-sm font-extrabold text-slate-950 dark:text-white">
                  1. What digital product do you want to create?
                </label>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-700 p-0.5 bg-slate-50 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() => setCreateMode("quick")}
                    className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      createMode === "quick"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Quick Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode("guided")}
                    className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      createMode === "guided"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Guided Questions
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                required
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Describe your product idea, topic, or transformation (e.g., 'A practical step-by-step digital guide helping freelance designers package a fixed-scope website audit offer and close their first 3 clients without cold-pitching spam')..."
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    Working Title (optional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Leave blank to let Blueprint Architect propose a title"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    Target Audience (optional)
                  </label>
                  <input
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder="Auto-fills from Shared Intelligence if left blank"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    Promised Outcome (optional)
                  </label>
                  <input
                    type="text"
                    value={desiredOutcome}
                    onChange={(e) => setDesiredOutcome(e.target.value)}
                    placeholder="What should the reader accomplish after completing this?"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                    Tone & Style (optional)
                  </label>
                  <input
                    type="text"
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    placeholder="e.g., Clear, direct, peer-to-peer, practical"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                  Paste Source Notes, Frameworks, or Existing Posts (optional)
                </label>
                <textarea
                  rows={3}
                  value={sourceNotes}
                  onChange={(e) => setSourceNotes(e.target.value)}
                  placeholder="Paste your rough notes, outlines, process steps, or Threads posts. ProductWorks extracts your real knowledge without inventing fake metrics or testimonials."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              {createMode === "guided" && (
                <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                  <div className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                    Optional Guided Questions (Sharpens Your Blueprint)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Reader's Current Starting Point
                      </label>
                      <input
                        type="text"
                        value={guidedStartingPoint}
                        onChange={(e) => setGuidedStartingPoint(e.target.value)}
                        placeholder="Beginner, intermediate, stuck at..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Biggest Misconception or Obstacle
                      </label>
                      <input
                        type="text"
                        value={guidedObstacle}
                        onChange={(e) => setGuidedObstacle(e.target.value)}
                        placeholder="What stalls most people?"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Key Action Deliverable
                      </label>
                      <input
                        type="text"
                        value={guidedDeliverable}
                        onChange={(e) => setGuidedDeliverable(e.target.value)}
                        placeholder="Checklist, worksheet, template..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Product Format Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-extrabold text-slate-950 dark:text-white">
                  2. Choose Product Format
                </label>
                <button
                  type="button"
                  onClick={() => setSelectedFormat("ai_decide")}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    selectedFormat === "ai_decide"
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                      : "border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400"
                  }`}
                >
                  Let AI Recommend Format
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {PRODUCT_FORMATS.map((fmt) => {
                  const selected = selectedFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setSelectedFormat(fmt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                        selected
                          ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35"
                          : "border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {fmt.label}
                        </span>
                        {fmt.phase1Primary && (
                          <span className="text-[9px] font-mono uppercase font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-zinc-400 line-clamp-2">
                        {fmt.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Initial Visual Theme & Shared Intelligence */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <div className="space-y-1.5">
                <label className="text-xs font-extrabold text-slate-800 dark:text-zinc-200">
                  Starting Design Theme (changeable anytime in Design tab)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(BRAND_THEME_PRESETS) as BrandThemePresetId[]).map((key) => {
                    const preset = BRAND_THEME_PRESETS[key];
                    const selected = themePreset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setThemePreset(key)}
                        className={`p-2.5 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                          selected
                            ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35"
                            : "border-slate-200 dark:border-zinc-800"
                        }`}
                      >
                        <span className="text-[11px] font-bold text-slate-800 dark:text-zinc-200">
                          {preset.name}
                        </span>
                        <span
                          className="h-4 w-4 rounded-full shrink-0"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSharedIntelligence}
                    onChange={(e) => setUseSharedIntelligence(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Use Shared Intelligence & Creator Voice
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Automatically applies your saved ContentPaysUs business profile, voice, and audience without overwriting your profile.
                    </p>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={submitting || Boolean(isJobRunning) || entitlement?.canGenerate === false}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Starting Durable Generation...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" /> Build Complete Digital Product
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: MY SAVED DIGITAL PRODUCTS                                   */}
      {/* =================================================================== */}
      {view === "products" && (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-base font-extrabold text-slate-950 dark:text-white">
                Your Saved Digital Products
              </h4>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Reopen any product to edit blocks, switch visual themes, validate quality, or download verified exports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView("create")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" /> New Product
            </button>
          </div>

          {loadingProducts ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 py-8">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading your digital products...
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
                No digital products created yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                Start with a Digital Guide to experience the full Idea → Blueprint → Complete Draft → Design → Verified Download workflow.
              </p>
              <button
                type="button"
                onClick={() => setView("create")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" /> Create Your First Digital Guide
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {products.map((prod) => {
                const fmt = getFormatDefinition(prod.format);
                return (
                  <div
                    key={prod.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/50 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase font-bold">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          {fmt.label}
                        </span>
                        <span className="text-slate-500 dark:text-zinc-400">
                          {prod.status.replace("_", " ")}
                        </span>
                        {prod.validationReport && (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Quality {prod.validationReport.overallScore}/100
                          </span>
                        )}
                      </div>
                      <h5 className="text-sm font-extrabold text-slate-950 dark:text-white">
                        {prod.title}
                      </h5>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2">
                        {prod.subtitle || prod.promisedOutcome}
                      </p>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                        v{prod.currentVersion} · {prod.sections.length} sections · {prod.totalWordCount.toLocaleString()} words · Updated{" "}
                        {new Date(prod.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenProduct(prod.id)}
                      className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Open in Studio Editor →
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 3: STRUCTURED EDITOR / DESIGN / VALIDATE / EXPORT / VERSIONS   */}
      {/* =================================================================== */}
      {view === "editor" && activeProduct && (
        <ProductWorksEditorWorkspace
          product={activeProduct}
          onProductUpdated={(next) => {
            setActiveProduct(next);
            setProducts((prev) => prev.map((p) => (p.id === next.id ? next : p)));
          }}
          onBackToList={() => setView("products")}
          onNavigateToThreadsWorksLibrary={onNavigateToThreadsWorksLibrary}
        />
      )}

      {/* =================================================================== */}
      {/* VIEW 4: PRESERVED EXISTING QUICK-LAUNCH CAROUSEL & PLAYBOOK KIT     */}
      {/* =================================================================== */}
      {view === "quick_launch" && (
        <ProductWorksEnhancedPanel
          onNavigateToThreadsWorksLibrary={onNavigateToThreadsWorksLibrary}
          onOpenOriginalStudio={onOpenOriginalStudio}
        />
      )}
    </div>
  );
}
