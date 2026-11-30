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
  type SavedKnowledgeUnit,
  type ProductJob,
  type ProductWorksEntitlementStatus,
  type RequestedProductFormat
} from "../../types/productworks";
import {
  cancelProductJob,
  startProductWorksCheckout,
  fetchSavedKnowledge,
  saveKnowledgeFromProduct,
  updateKnowledgeApproval,
  fetchProductDocument,
  fetchProductJob,
  fetchProductWorksProducts,
  fetchProductWorksProjects,
  fetchProductWorksStatus,
  retryProductJob,
  startProductGeneration
} from "../../services/productworksClient";
import { ProductWorksEditorWorkspace } from "./ProductWorksEditorWorkspace";
import { ProductWorksEnhancedPanel } from "./ProductWorksEnhancedPanel";

interface ProductWorksStudioProps {
  onNavigateToThreadsWorksLibrary?: () => void;
  onOpenEcosystemDraft?: (appId: "offerworks" | "funnelworks" | "storeworks" | "deliveryworks", assetId: string) => void;
  onOpenOriginalStudio?: () => void;
}

type StudioView = "knowledge" | "create" | "products" | "editor" | "quick_launch";

const ACTIVE_JOB_STORAGE_KEY = "productworks_active_job_id";

export function ProductWorksStudio({
  onNavigateToThreadsWorksLibrary,
  onOpenEcosystemDraft,
  onOpenOriginalStudio
}: ProductWorksStudioProps) {
  const [view, setView] = useState<StudioView>("create");
  const [entitlement, setEntitlement] = useState<ProductWorksEntitlementStatus | null>(null);
  const [products, setProducts] = useState<ProductDocument[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [activeProduct, setActiveProduct] = useState<ProductDocument | null>(null);

  const [knowledge, setKnowledge] = useState<SavedKnowledgeUnit[]>([]);
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState("");
  const runKnowledgeAction = async (action?: () => Promise<unknown>) => {
    setKnowledgeBusy(true);
    setKnowledgeError("");
    try {
      if (action) await action();
      setKnowledge((await fetchSavedKnowledge()).knowledge);
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "Knowledge request failed.");
    } finally { setKnowledgeBusy(false); }
  };

  // Create Form State
  const [idea, setIdea] = useState("");
  const [title, setTitle] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [desiredOutcome, setDesiredOutcome] = useState("");
  const [tone, setTone] = useState("");
  const [selectedFormat, setSelectedFormat] = useState<RequestedProductFormat>("ai_decide");
  const [themePreset, setThemePreset] = useState<BrandThemePresetId>("minimal_editorial");
  const [createMode, setCreateMode] = useState<"quick" | "guided">("quick");
  const [guidedStartingPoint, setGuidedStartingPoint] = useState("");
  const [guidedObstacle, setGuidedObstacle] = useState("");
  const [guidedDeliverable, setGuidedDeliverable] = useState("");
  const [useSharedIntelligence, setUseSharedIntelligence] = useState(true);

  // Durable Job State
  const [submitting, setSubmitting] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const checkoutLock = useRef(false);
  const upgrade = async () => {
    if (checkoutLock.current) return;
    checkoutLock.current = true;
    setCheckoutBusy(true);
    setErrorMessage(null);
    try { await startProductWorksCheckout(); }
    catch (err) { setErrorMessage(err instanceof Error ? err.message : "Checkout unavailable."); }
    finally { checkoutLock.current = false; setCheckoutBusy(false); }
  };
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

  const retryLock = useRef(false);
  const [retryingProductId, setRetryingProductId] = useState<string | null>(null);
  const handleRetryProduct = async (product: ProductDocument) => {
    if (retryLock.current) return;
    retryLock.current = true;
    setRetryingProductId(product.id);
    setErrorMessage(null);
    try {
      const { projects } = await fetchProductWorksProjects();
      const project = projects.find(p => p.id === product.projectId && p.activeProductId === product.id);
      if (!project?.latestJobId) throw new Error("No matching generation job found for this product.");
      const { job } = await fetchProductJob(project.latestJobId);
      if (job.productId !== product.id || job.projectId !== product.projectId) throw new Error("Generation job does not match this product.");
      const res = await retryProductJob(job.id);
      setActiveJob(res.job);
      if (typeof window !== "undefined") window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, res.job.id);
      setView("create");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not retry this project.");
    } finally {
      retryLock.current = false;
      setRetryingProductId(null);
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
          <div className="inline-flex items-center gap-2 font-mono text-sm font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
            <BookOpen className="h-3.5 w-3.5" />
            <span>ProductWorks</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-semibold text-slate-950 dark:text-white">
            Create your digital product
          </h3>
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Turn your knowledge into a product you can edit and download.
          </p>
        </div>

        {/* Workspace Mode Switcher */}
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setView("create")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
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
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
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
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
                view === "editor"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Editor
            </button>
          )}
          <button
            type="button"
            onClick={() => setView("quick_launch")}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
              view === "quick_launch"
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-700 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" /> Launch Kit
          </button>
        </div>
      </div>

      {/* Entitlement Status Strip */}
      {entitlement && view !== "quick_launch" && (
        <div
          className={`rounded-xl border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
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
                Monthly Free Generation Available ({entitlement.remainingFreeGenerations} of{" "}
                {entitlement.freeGenerationsLimit} remaining) — includes full structured editing and verified PDF/DOCX/Markdown/JSON export.
              </span>
            ) : (
              <span>{entitlement.reason}</span>
            )}
          </div>
          {!entitlement.isPro && (
            <button type="button" disabled={checkoutBusy} onClick={upgrade} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-white font-semibold shrink-0 disabled:opacity-50">
              {checkoutBusy ? "Opening checkout…" : "Upgrade to Pro · $9/month"}
            </button>
          )}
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
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-sm font-semibold">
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
                  <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {isJobRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : activeJob.status === "ready_for_review" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-amber-600" />
                    )}
                    <span>Product progress · {activeJob.status.replace("_", " ")}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-950 dark:text-white">
                    {activeJob.currentStageLabel}
                  </div>
                  <p className="text-sm text-slate-500 dark:text-zinc-400">
                    Progress is saved after every section. Safe to refresh or leave this page — generation continues in the background.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isJobRunning && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-200 dark:border-rose-800 text-sm font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retry Failed Sections
                    </button>
                  )}
                  {(activeJob.status === "ready_for_review" ||
                    activeJob.status === "partially_completed") && (
                    <button
                      type="button"
                      onClick={() => handleOpenProduct(activeJob.productId)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
                    >
                      Open in Studio Editor →
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-sm font-semibold text-slate-500 dark:text-zinc-400">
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
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                        {idx + 1}. {st.title}
                      </span>
                      <span
                        className={`text-sm font-mono uppercase font-bold shrink-0 ${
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
                <p className="text-sm text-rose-700 dark:text-rose-300 font-medium">
                  Details: {activeJob.errorMessage}
                </p>
              )}
            </div>
          )}

          {/* Create Form */}
          <form
            onSubmit={handleStartGeneration}
            className="max-w-4xl mx-auto rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-6 space-y-4 sm:space-y-5"
          >
            <div className="space-y-1">
              <h4 className="text-base font-extrabold text-slate-950 dark:text-white">
                Start with your product idea
              </h4>
              <p className="text-sm text-slate-600 dark:text-zinc-400">
                Describe what you want to make in a few sentences. The other details are optional.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="productworks-idea" className="block text-sm font-bold text-slate-900 dark:text-white">
                Product idea or topic <span className="text-indigo-600 dark:text-indigo-400">Required</span>
              </label>
              <textarea
                id="productworks-idea"
                rows={5}
                minLength={10}
                required
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Example: A checklist to help a new creator turn one useful post into a simple digital offer."
                aria-describedby="productworks-idea-help"
                className="w-full min-h-[140px] px-4 py-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base leading-6 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p id="productworks-idea-help" className="text-sm text-slate-500 dark:text-zinc-400">
                Include who it is for and what it should help them do.
              </p>
            </div>

            <details className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50">
              <summary className="cursor-pointer px-4 py-3.5 text-left text-sm font-bold text-slate-900 dark:text-white">
                Add optional context
                <span className="block mt-1 text-sm font-normal text-slate-600 dark:text-zinc-400">
                  Title, audience, outcome, tone, source notes, or guided questions
                </span>
              </summary>
              <div className="border-t border-slate-200 dark:border-zinc-800 p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="productworks-title" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Working title <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="productworks-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Leave blank to get a title suggestion"
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="productworks-audience" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Target audience <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="productworks-audience"
                      type="text"
                      value={targetAudience}
                      onChange={(e) => setTargetAudience(e.target.value)}
                      placeholder="Who will use this product?"
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="productworks-outcome" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Reader outcome <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="productworks-outcome"
                      type="text"
                      value={desiredOutcome}
                      onChange={(e) => setDesiredOutcome(e.target.value)}
                      placeholder="What should they be able to do?"
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="productworks-tone" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Tone and style <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="productworks-tone"
                      type="text"
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      placeholder="For example: clear, practical, encouraging"
                      className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                    Input guidance
                  </label>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Input guidance">
                    <button
                      type="button"
                      aria-pressed={createMode === "quick"}
                      onClick={() => setCreateMode("quick")}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold cursor-pointer ${
                        createMode === "quick"
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : "border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                      }`}
                    >
                      Quick Create
                    </button>
                    <button
                      type="button"
                      aria-pressed={createMode === "guided"}
                      onClick={() => setCreateMode("guided")}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold cursor-pointer ${
                        createMode === "guided"
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : "border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                      }`}
                    >
                      Guided Questions
                    </button>
                  </div>
                </div>

                {createMode === "guided" && (
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-4">
                    <p className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                      Answer any that help clarify the product.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="productworks-starting-point" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                          Reader starting point
                        </label>
                        <input
                          id="productworks-starting-point"
                          type="text"
                          value={guidedStartingPoint}
                          onChange={(e) => setGuidedStartingPoint(e.target.value)}
                          placeholder="What do they know or have now?"
                          className="w-full min-h-11 px-3 py-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="productworks-obstacle" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                          Main obstacle
                        </label>
                        <input
                          id="productworks-obstacle"
                          type="text"
                          value={guidedObstacle}
                          onChange={(e) => setGuidedObstacle(e.target.value)}
                          placeholder="What tends to slow them down?"
                          className="w-full min-h-11 px-3 py-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <label htmlFor="productworks-deliverable" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                          Helpful deliverable
                        </label>
                        <input
                          id="productworks-deliverable"
                          type="text"
                          value={guidedDeliverable}
                          onChange={(e) => setGuidedDeliverable(e.target.value)}
                          placeholder="Checklist, worksheet, template, or another useful format"
                          className="w-full min-h-11 px-3 py-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="productworks-source-notes" className="block text-sm font-semibold text-slate-800 dark:text-zinc-200">
                    Source notes or existing material <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <textarea
                    id="productworks-source-notes"
                    rows={4}
                    value={sourceNotes}
                    onChange={(e) => setSourceNotes(e.target.value)}
                    placeholder="Paste your own notes, framework, or posts. ProductWorks will use this as source material."
                    className="w-full min-h-[120px] px-3.5 py-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base leading-6 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </details>

            <details className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50">
              <summary className="cursor-pointer px-4 py-3.5 text-left text-sm font-bold text-slate-900 dark:text-white">
                Customize format and design
                <span className="block mt-1 text-sm font-normal text-slate-600 dark:text-zinc-400">
                  Optional. AI format recommendation and Minimal Editorial theme are selected by default.
                </span>
              </summary>
              <div className="border-t border-slate-200 dark:border-zinc-800 p-4 space-y-5">
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <label className="text-sm font-semibold text-slate-900 dark:text-white">
                      Product format
                    </label>
                    <button
                      type="button"
                      aria-pressed={selectedFormat === "ai_decide"}
                      onClick={() => setSelectedFormat("ai_decide")}
                      className={`min-h-10 self-start sm:self-auto px-3 py-2 rounded-lg text-sm font-semibold border cursor-pointer ${
                        selectedFormat === "ai_decide"
                          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                          : "border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                      }`}
                    >
                      Let AI recommend
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {PRODUCT_FORMATS.map((fmt) => {
                      const selected = selectedFormat === fmt.id;
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSelectedFormat(fmt.id)}
                          className={`min-h-14 p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                            selected
                              ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35"
                              : "border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700"
                          }`}
                        >
                          <span className="block text-sm font-bold text-slate-900 dark:text-white">
                            {fmt.label}
                          </span>
                          <span className="block text-sm leading-5 text-slate-600 dark:text-zinc-400">
                            {fmt.tagline}
                          </span>
                          {fmt.phase1Primary && (
                            <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                              Recommended
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-900 dark:text-white">
                    Visual theme
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(Object.keys(BRAND_THEME_PRESETS) as BrandThemePresetId[]).map((key) => {
                      const preset = BRAND_THEME_PRESETS[key];
                      const selected = themePreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setThemePreset(key)}
                          className={`min-h-11 px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                            selected
                              ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35"
                              : "border-slate-200 dark:border-zinc-800"
                          }`}
                        >
                          <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                            {preset.name}
                          </span>
                          <span
                            className="h-5 w-5 rounded-full shrink-0"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSharedIntelligence}
                    onChange={(e) => setUseSharedIntelligence(e.target.checked)}
                    className="mt-1 h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                      Use Shared Intelligence and Creator Voice
                    </span>
                    <span className="block mt-1 text-sm leading-5 text-slate-600 dark:text-zinc-400">
                      Applies your saved business profile, voice, and audience to this product.
                    </span>
                  </span>
                </label>
              </div>
            </details>

            <button
              type="submit"
              disabled={submitting || Boolean(isJobRunning) || entitlement?.canGenerate === false}
              className="w-full min-h-12 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" /> Starting product draft...
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" /> Create Product Draft
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: MY SAVED DIGITAL PRODUCTS                                   */}
      {/* =================================================================== */}
      {view === "knowledge" && (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 space-y-4">
          <h4 className="text-xl font-semibold">Knowledge Library</h4>
          <p className="text-sm">Review knowledge saved from your products. Approval marks it eligible for future reuse.</p>
          {knowledgeError && <p role="alert" className="text-red-600">{knowledgeError}</p>}
          {knowledgeBusy && <p role="status">Loading knowledge…</p>}
          {!knowledgeBusy && knowledge.length === 0 && <p>No saved knowledge yet. Open My Products to save knowledge.</p>}
          {knowledge.map(unit => (
            <div key={unit.id} className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-2">
              <p className="text-base">{unit.content}</p>
              <p className="text-sm">{unit.provenance.replace(/_/g, " ")} · {unit.confidence} confidence · {unit.approvalStatus}</p>
              <button type="button" disabled={knowledgeBusy} className="underline text-sm min-h-10" onClick={() => runKnowledgeAction(() => updateKnowledgeApproval(unit.id, unit.approvalStatus !== "approved"))}>
                {unit.approvalStatus === "approved" ? "Revoke approval" : "Approve for reuse"}
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setView("products")} className="underline min-h-10">Back to My Products</button>
        </div>
      )}
      {view === "products" && (
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-base font-semibold text-slate-950 dark:text-white">
                Your Saved Digital Products
              </h4>
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                Reopen any product to edit blocks, switch visual themes, validate quality, or download verified exports.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView("create")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" /> New Product
            </button>
          </div>

          <button type="button" disabled={knowledgeBusy} onClick={() => { setView("knowledge"); void runKnowledgeAction(); }} className="underline min-h-10 text-sm font-semibold">Open Knowledge Library</button>
          {loadingProducts ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 py-8">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading your digital products...
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
                No digital products created yet.
              </p>
              <p className="text-sm text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                Start with a Digital Guide to experience the full Idea → Blueprint → Complete Draft → Design → Verified Download workflow.
              </p>
              <button
                type="button"
                onClick={() => setView("create")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold cursor-pointer"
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
                      <div className="flex flex-wrap items-center gap-2 text-sm font-mono uppercase font-bold">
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
                      <h5 className="text-sm font-semibold text-slate-950 dark:text-white">
                        {prod.title}
                      </h5>
                      <p className="text-sm text-slate-600 dark:text-zinc-400 line-clamp-2">
                        {prod.subtitle || prod.promisedOutcome}
                      </p>
                      <div className="text-sm text-slate-500 dark:text-zinc-400">
                        v{prod.currentVersion} · {prod.sections.length} sections · {prod.totalWordCount.toLocaleString()} words · Updated{" "}
                        {new Date(prod.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    {(prod.status === "failed" || prod.status === "partially_completed") && (
                      <button type="button" disabled={retryingProductId !== null || submitting || Boolean(activeJob && !["ready_for_review", "partially_completed", "failed", "cancelled"].includes(activeJob.status))}
                        onClick={() => void handleRetryProduct(prod)}
                        className="w-full min-h-11 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2">
                        <RefreshCw className={retryingProductId === prod.id ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                        {retryingProductId === prod.id ? "Retrying Project…" : "Retry Project"}
                      </button>
                    )}
                    <button type="button" disabled={knowledgeBusy || !prod.knowledgeUnits?.length} className="underline min-h-10 text-sm" onClick={() => { setView("knowledge"); void runKnowledgeAction(() => saveKnowledgeFromProduct(prod.id)); }}>Save knowledge</button>
                    <button
                      type="button"
                      onClick={() => handleOpenProduct(prod.id)}
                      className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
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
          onOpenEcosystemDraft={onOpenEcosystemDraft}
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
