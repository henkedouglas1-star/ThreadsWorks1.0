import React, { useState } from "react";
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Clock,
  Download,
  FileEdit,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  Wand2
} from "lucide-react";
import {
  getFormatDefinition,
  type ProductDocument,
  type ProductProject
} from "../../../types/productworks";

export interface MyProductsViewProps {
  products: ProductDocument[];
  draftProjects: ProductProject[];
  loading: boolean;
  retryingProductId: string | null;
  knowledgeBusy: boolean;
  onStartNewProduct: () => void;
  onOpenProduct: (productId: string) => void;
  onViewProgress: (product: ProductDocument) => void;
  onRetryProduct: (product: ProductDocument) => void;
  onContinueDraft: (project: ProductProject) => void;
  onDiscardDraft: (projectId: string) => void;
  onSaveKnowledge: (productId: string) => void;
  onExportPdf: (product: ProductDocument) => void;
  onOpenLaunchKit: () => void;
}

function getProductStatusMeta(status: ProductDocument["status"]) {
  switch (status) {
    case "approved":
      return { label: "Approved", icon: CheckCircle2, tone: "text-emerald-700 dark:text-emerald-400" };
    case "ready_for_review":
      return { label: "Completed", icon: CheckCircle2, tone: "text-emerald-700 dark:text-emerald-400" };
    case "revision_required":
      return { label: "Review suggested", icon: AlertCircle, tone: "text-amber-700 dark:text-amber-400" };
    case "generating":
      return { label: "Creating", icon: Loader2, spin: true, tone: "text-indigo-700 dark:text-indigo-400" };
    case "partially_completed":
      return { label: "Needs retry", icon: AlertCircle, tone: "text-amber-700 dark:text-amber-400" };
    case "failed":
      return { label: "Paused", icon: AlertCircle, tone: "text-rose-700 dark:text-rose-400" };
    default:
      return { label: "Draft", icon: Clock, tone: "text-slate-600 dark:text-zinc-400" };
  }
}

function formatStageName(stage?: ProductProject["workflowStage"]): string {
  switch (stage) {
    case "strategy":
      return "Strategy step";
    case "blueprint":
      return "Blueprint step";
    case "create":
      return "Creation step";
    case "finish":
      return "Finish step";
    default:
      return "Idea step";
  }
}

export function MyProductsView({
  products,
  draftProjects,
  loading,
  retryingProductId,
  knowledgeBusy,
  onStartNewProduct,
  onOpenProduct,
  onViewProgress,
  onRetryProduct,
  onContinueDraft,
  onDiscardDraft,
  onSaveKnowledge,
  onExportPdf,
  onOpenLaunchKit
}: MyProductsViewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  const handleQuickExportPdf = async (product: ProductDocument) => {
    setOpenMenuId(null);
    setExportingId(product.id);
    try {
      await onExportPdf(product);
    } finally {
      setExportingId(null);
    }
  };

  const hasAny = products.length > 0 || draftProjects.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
            My Products
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Continue unfinished drafts or reopen saved digital products to edit, export, and share.
          </p>
        </div>

        <button
          type="button"
          onClick={onStartNewProduct}
          className="self-start sm:self-auto min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Product</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400 py-10">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Loading your products…</span>
        </div>
      ) : !hasAny ? (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-8 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            No products yet
          </p>
          <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto">
            Start with one idea and ProductWorks will guide you from strategy and blueprint to a finished digital product.
          </p>
          <button
            type="button"
            onClick={onStartNewProduct}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Your First Product</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Unfinished Guided Drafts */}
          {draftProjects.length > 0 && (
            <section className="space-y-2.5" aria-labelledby="pw2-drafts-heading">
              <h3
                id="pw2-drafts-heading"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400"
              >
                In progress ({draftProjects.length})
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
                {draftProjects.map((draft) => {
                  const fmt = getFormatDefinition(draft.format);
                  const menuOpen = openMenuId === `draft_${draft.id}`;
                  return (
                    <div
                      key={draft.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm sm:text-base font-semibold text-slate-950 dark:text-white truncate">
                          {draft.title || draft.strategy?.title || draft.idea.slice(0, 72) || "Untitled draft"}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                          <span className="inline-flex items-center gap-1 font-medium text-indigo-700 dark:text-indigo-400">
                            <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Draft</span>
                          </span>
                          <span>·</span>
                          <span>{fmt.label}</span>
                          <span>·</span>
                          <span>{formatStageName(draft.workflowStage)}</span>
                          <span>·</span>
                          <span>Updated {new Date(draft.updatedAt).toLocaleDateString()}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 relative">
                        <button
                          type="button"
                          onClick={() => onContinueDraft(draft)}
                          className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                        >
                          Continue Creating
                        </button>

                        <button
                          type="button"
                          aria-label="More draft options"
                          aria-expanded={menuOpen}
                          onClick={() => setOpenMenuId(menuOpen ? null : `draft_${draft.id}`)}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 top-12 z-20 w-44 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg py-1">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onDiscardDraft(draft.id);
                              }}
                              className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Discard draft</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Saved Digital Products */}
          {products.length > 0 && (
            <section className="space-y-2.5" aria-labelledby="pw2-saved-heading">
              <h3
                id="pw2-saved-heading"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400"
              >
                Saved products ({products.length})
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
                {products.map((prod) => {
                  const fmt = getFormatDefinition(prod.format);
                  const statusMeta = getProductStatusMeta(prod.status);
                  const StatusIcon = statusMeta.icon;
                  const completedCount = prod.sections.filter((s) => s.status === "completed").length;
                  const isGenerating = prod.status === "generating";
                  const needsRetry = prod.status === "failed" || prod.status === "partially_completed";
                  const isRetrying = retryingProductId === prod.id;
                  const menuOpen = openMenuId === `prod_${prod.id}`;
                  const canExport = completedCount > 0 && prod.totalWordCount > 0;

                  return (
                    <div
                      key={prod.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm sm:text-base font-semibold text-slate-950 dark:text-white truncate">
                          {prod.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                          <span className={`inline-flex items-center gap-1 font-medium ${statusMeta.tone}`}>
                            <StatusIcon
                              className={`h-3.5 w-3.5 ${statusMeta.spin ? "animate-spin" : ""}`}
                              aria-hidden="true"
                            />
                            <span>{statusMeta.label}</span>
                          </span>
                          <span>·</span>
                          <span>{fmt.label}</span>
                          <span>·</span>
                          <span>
                            {completedCount}/{prod.sections.length} sections
                          </span>
                          <span>·</span>
                          <span>{prod.totalWordCount.toLocaleString()} words</span>
                          <span>·</span>
                          <span>Updated {new Date(prod.updatedAt).toLocaleDateString()}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 relative">
                        {/* Single State-Driven Primary Action */}
                        {isGenerating ? (
                          <button
                            type="button"
                            onClick={() => onViewProgress(prod)}
                            className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                          >
                            View Progress
                          </button>
                        ) : needsRetry ? (
                          <button
                            type="button"
                            disabled={retryingProductId !== null}
                            onClick={() => onRetryProduct(prod)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`} aria-hidden="true" />
                            <span>{isRetrying ? "Resuming…" : "Retry Project"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenProduct(prod.id)}
                            className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                          >
                            Open Product
                          </button>
                        )}

                        {/* Contextual More Menu for Secondary Actions */}
                        <button
                          type="button"
                          aria-label={`More actions for ${prod.title}`}
                          aria-expanded={menuOpen}
                          onClick={() => setOpenMenuId(menuOpen ? null : `prod_${prod.id}`)}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 top-12 z-20 w-52 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-lg py-1">
                            {(isGenerating || needsRetry) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onOpenProduct(prod.id);
                                }}
                                className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-2 cursor-pointer"
                              >
                                <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Open in editor</span>
                              </button>
                            )}
                            {isGenerating && (
                              <button
                                type="button"
                                disabled={retryingProductId !== null}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onRetryProduct(prod);
                                }}
                                className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-2 cursor-pointer"
                              >
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Resume generation</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!canExport || exportingId === prod.id}
                              onClick={() => void handleQuickExportPdf(prod)}
                              className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-40 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{exportingId === prod.id ? "Exporting PDF…" : "Download PDF"}</span>
                            </button>
                            {canExport && (
                              <a
                                href={`/marketplace/publish?importProduct=${encodeURIComponent(prod.id)}`}
                                onClick={() => setOpenMenuId(null)}
                                className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 inline-flex items-center gap-2 cursor-pointer"
                              >
                                <Store className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Publish to Marketplace</span>
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={knowledgeBusy || !prod.knowledgeUnits?.length}
                              onClick={() => {
                                setOpenMenuId(null);
                                onSaveKnowledge(prod.id);
                              }}
                              className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-40 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Save to Knowledge Library</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                onOpenLaunchKit();
                              }}
                              className="w-full min-h-[40px] px-3 text-left text-xs sm:text-sm font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Open Launch Kit</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
