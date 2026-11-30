import React, { useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderCheck,
  Layers,
  Loader2,
  Megaphone,
  Package,
  RefreshCw,
  Sparkles,
  Store,
  Wand2
} from "lucide-react";
import {
  getFormatDefinition,
  type ExportFormat,
  type HandoffTargetApp,
  type ProductDocument
} from "../../../types/productworks";
import {
  createAndDownloadProductExport,
  handoffProduct
} from "../../../services/productworksClient";

export interface FinishStageViewProps {
  product: ProductDocument;
  onOpenEditor: () => void;
  onOpenLaunchKit: () => void;
  onGoToMyProducts: () => void;
  onStartNewProduct: () => void;
  onRetrySharedBrainSync?: () => void;
  syncingBrain?: boolean;
  onNavigateToThreadsWorksLibrary?: () => void;
}

const EXPORT_FORMATS: ReadonlyArray<{ id: ExportFormat; label: string; detail: string }> = [
  { id: "pdf", label: "PDF Document", detail: "Print & reader-ready" },
  { id: "docx", label: "Word Document (DOCX)", detail: "Editable in Word or Docs" },
  { id: "markdown", label: "Markdown (.md)", detail: "Plain structured text" },
  { id: "json", label: "Structured JSON", detail: "Complete backup" }
];

const ECOSYSTEM_ACTIONS: ReadonlyArray<{
  target: HandoffTargetApp;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    target: "threadsworks",
    title: "Create promotional content in ThreadsWorks",
    description: "Draft posts in your ThreadsWorks Library based on this product.",
    icon: Megaphone
  },
  {
    target: "offerworks",
    title: "Build an offer in OfferWorks",
    description: "Prepare a draft offer positioning this digital product.",
    icon: Sparkles
  },
  {
    target: "funnelworks",
    title: "Create a sales page in FunnelWorks",
    description: "Generate a draft sales page structure from your finished product.",
    icon: Layers
  },
  {
    target: "storeworks",
    title: "Prepare a listing in StoreWorks",
    description: "Stage a draft product listing without publishing automatically.",
    icon: Store
  },
  {
    target: "deliveryworks",
    title: "Prepare customer delivery in DeliveryWorks",
    description: "Stage a draft delivery package for buyers or subscribers.",
    icon: Package
  }
];

export function FinishStageView({
  product,
  onOpenEditor,
  onOpenLaunchKit,
  onGoToMyProducts,
  onStartNewProduct,
  onRetrySharedBrainSync,
  syncingBrain = false,
  onNavigateToThreadsWorksLibrary
}: FinishStageViewProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<ExportFormat | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [handoffBusy, setHandoffBusy] = useState<HandoffTargetApp | null>(null);
  const [handoffResults, setHandoffResults] = useState<Partial<Record<HandoffTargetApp, string>>>({});
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const formatDef = getFormatDefinition(product.format);
  const completedSections = product.sections.filter((s) => s.status === "completed");
  const hasCompletedContent = completedSections.length > 0 && product.totalWordCount > 0;
  const validationStatusLabel = product.validationReport
    ? product.validationReport.status === "passed"
      ? `Validated (${product.validationReport.overallScore}/100)`
      : `Review suggested (${product.validationReport.overallScore}/100)`
    : "Ready for review";

  const handleDownload = async (fmt: ExportFormat) => {
    if (!hasCompletedContent || downloadingFormat) return;
    setDownloadingFormat(fmt);
    setDownloadError(null);
    setDownloadNotice(null);
    try {
      const record = await createAndDownloadProductExport(product.id, fmt);
      setDownloadNotice(`Downloaded ${record.filename}`);
      setShowDownloadMenu(false);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Could not download export.");
    } finally {
      setDownloadingFormat(null);
    }
  };

  const handleHandoff = async (target: HandoffTargetApp) => {
    if (!hasCompletedContent || handoffBusy) return;
    setHandoffBusy(target);
    setHandoffError(null);
    try {
      const res = await handoffProduct(product.id, target);
      setHandoffResults((prev) => ({
        ...prev,
        [target]: res.summary || "Draft saved in target workspace."
      }));
    } catch (err) {
      setHandoffError(err instanceof Error ? err.message : "Could not send draft to workspace.");
    } finally {
      setHandoffBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stage Heading */}
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Complete</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
          Your product is ready.
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
          Review, edit, download, or turn your finished product into promotional and commercial assets.
        </p>
      </div>

      {/* Completion Summary Card */}
      <section className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-5">
        <div className="space-y-2">
          <h3 className="text-xl font-semibold text-slate-950 dark:text-white leading-snug">
            {product.title}
          </h3>
          {product.subtitle && (
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              {product.subtitle}
            </p>
          )}
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 tabular-nums">
            {[
              formatDef.label,
              `${completedSections.length} of ${product.sections.length} sections`,
              `${product.totalWordCount.toLocaleString()} words`,
              validationStatusLabel
            ].join(" · ")}
          </p>
        </div>

        {/* Non-blocking Shared Brain Sync Notice if needed */}
        {product.sharedBrainSyncError && onRetrySharedBrainSync && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            <span>
              Your product is complete, but creator intelligence sync did not finish automatically.
            </span>
            <button
              type="button"
              disabled={syncingBrain}
              onClick={onRetrySharedBrainSync}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingBrain ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>{syncingBrain ? "Syncing…" : "Retry Sync"}</span>
            </button>
          </div>
        )}

        {/* Primary + Secondary Actions */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenEditor}
              className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Open Product Editor</span>
            </button>

            <button
              type="button"
              disabled={!hasCompletedContent}
              onClick={() => setShowPreview((v) => !v)}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
            >
              {showPreview ? (
                <>
                  <EyeOff className="h-4 w-4" aria-hidden="true" /> Hide Preview
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" aria-hidden="true" /> Preview Product
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!hasCompletedContent}
              onClick={() => setShowDownloadMenu((v) => !v)}
              aria-expanded={showDownloadMenu}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Product</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1">
            <button
              type="button"
              onClick={onOpenLaunchKit}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              <span>Create Launch Kit</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSavedNotice(true);
                onGoToMyProducts();
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <FolderCheck className="h-4 w-4" aria-hidden="true" />
              <span>{savedNotice ? "Saved in My Products" : "Save to My Products"}</span>
            </button>

            <button
              type="button"
              onClick={onStartNewProduct}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <span>Create another product</span>
            </button>
          </div>
        </div>

        {/* Inline Download Format Picker */}
        {showDownloadMenu && hasCompletedContent && (
          <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
              Choose an export format (generated from your saved product version):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EXPORT_FORMATS.map((fmt) => {
                const isDownloading = downloadingFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={downloadingFormat !== null}
                    onClick={() => void handleDownload(fmt.id)}
                    className="min-h-[48px] px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 hover:border-indigo-400 dark:hover:border-indigo-600 text-left flex items-center justify-between gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                        {fmt.label}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-zinc-400">
                        {fmt.detail}
                      </span>
                    </span>
                    {isDownloading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {downloadNotice && (
          <p role="status" className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400">
            {downloadNotice}
          </p>
        )}
        {downloadError && (
          <p role="alert" className="text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-300">
            {downloadError}
          </p>
        )}

        {/* Inline Compact Product Preview */}
        {showPreview && hasCompletedContent && (
          <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
              Product preview
            </p>
            <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1">
              {completedSections.map((sec, idx) => (
                <article key={sec.id} className="space-y-1.5">
                  <h4 className="text-sm sm:text-base font-semibold text-slate-950 dark:text-white">
                    {idx + 1}. {sec.title}
                  </h4>
                  {sec.summary && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {sec.summary}
                    </p>
                  )}
                  {sec.blocks.slice(0, 2).map((blk) => (
                    <p key={blk.id} className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                      {blk.text}
                    </p>
                  ))}
                </article>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Ecosystem Next Steps (Draft-Only Handoffs) */}
      <section className="space-y-3" aria-labelledby="pw2-ecosystem-next-heading">
        <div className="space-y-1">
          <h3
            id="pw2-ecosystem-next-heading"
            className="text-lg font-semibold text-slate-950 dark:text-white"
          >
            What would you like to do with your product?
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
            Each action creates an editable draft from your saved product. Nothing is published automatically.
          </p>
        </div>

        {handoffError && (
          <p role="alert" className="text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-300">
            {handoffError}
          </p>
        )}

        <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
          {ECOSYSTEM_ACTIONS.map((action) => {
            const Icon = action.icon;
            const isBusy = handoffBusy === action.target;
            const completedMsg = handoffResults[action.target];
            return (
              <div
                key={action.target}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon className="h-4 w-4 mt-1 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">
                      {action.title}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                      {completedMsg || action.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                  {completedMsg && action.target === "threadsworks" && onNavigateToThreadsWorksLibrary ? (
                    <button
                      type="button"
                      onClick={onNavigateToThreadsWorksLibrary}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <span>Open Library</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : completedMsg ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-2">
                      <Check className="h-4 w-4" aria-hidden="true" /> Draft ready
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!hasCompletedContent || handoffBusy !== null}
                      onClick={() => void handleHandoff(action.target)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Creating draft…</span>
                        </>
                      ) : (
                        <span>Create draft</span>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
