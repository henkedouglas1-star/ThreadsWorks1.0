import React, { useRef, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Layers,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
  Zap
} from "lucide-react";
import { useVoiceToText } from "../../../hooks/useVoiceToText";
import {
  getFormatDefinition,
  PRODUCT_FORMATS,
  type ProductCreationMode,
  type ProductDiscoveryResult,
  type ProductDocument,
  type ProductOpportunityRecommendation,
  type ProductWorksContextSummary,
  type RequestedProductFormat
} from "../../../types/productworks";

export interface IdeaStageViewProps {
  mode: ProductCreationMode;
  onModeChange: (mode: ProductCreationMode) => void;
  idea: string;
  onIdeaChange: (value: string) => void;
  sourceNotes: string;
  onSourceNotesChange: (value: string) => void;
  quickFormat: RequestedProductFormat;
  onQuickFormatChange: (format: RequestedProductFormat) => void;
  useSharedIntelligence: boolean;
  onUseSharedIntelligenceChange: (enabled: boolean) => void;
  selectedKnowledgeIds: string[];
  onToggleKnowledgeId: (id: string) => void;
  contextSummary: ProductWorksContextSummary | null;
  loadingContext: boolean;
  busy: boolean;
  creatingQuick?: boolean;
  discovering?: boolean;
  discoveryResult?: ProductDiscoveryResult | null;
  discoveryError?: string | null;
  existingProducts?: ProductDocument[];
  onBuildStrategy: () => void;
  onQuickCreate: (format: RequestedProductFormat) => void;
  onDiscoverOpportunities: (focusTopic: string) => void;
  onUseDiscoveredOpportunity: (opportunity: ProductOpportunityRecommendation) => void;
  onOpenExistingProduct: (productId: string) => void;
  onImproveExistingProduct: (product: ProductDocument, improvementGoal: string) => void;
}

const MODE_OPTIONS: ReadonlyArray<{
  id: ProductCreationMode;
  label: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "guided",
    label: "Guided Create",
    detail: "Strategy and blueprint before full generation",
    icon: Sparkles
  },
  {
    id: "quick",
    label: "Quick Create",
    detail: "Direct to durable generation from one clear idea",
    icon: Zap
  },
  {
    id: "discover",
    label: "Discover Product",
    detail: "Find high-leverage products in what you already know",
    icon: Compass
  },
  {
    id: "improve",
    label: "Improve Existing",
    detail: "Upgrade a saved product or paste an existing draft",
    icon: Layers
  }
];

export function IdeaStageView({
  mode,
  onModeChange,
  idea,
  onIdeaChange,
  sourceNotes,
  onSourceNotesChange,
  quickFormat,
  onQuickFormatChange,
  useSharedIntelligence,
  onUseSharedIntelligenceChange,
  selectedKnowledgeIds,
  onToggleKnowledgeId,
  contextSummary,
  loadingContext,
  busy,
  creatingQuick = false,
  discovering = false,
  discoveryResult = null,
  discoveryError = null,
  existingProducts = [],
  onBuildStrategy,
  onQuickCreate,
  onDiscoverOpportunities,
  onUseDiscoveredOpportunity,
  onOpenExistingProduct,
  onImproveExistingProduct
}: IdeaStageViewProps) {
  const ideaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showNotes, setShowNotes] = useState(Boolean(sourceNotes.trim()));
  const [showKnowledgePicker, setShowKnowledgePicker] = useState(false);
  const [showContextDetails, setShowContextDetails] = useState(false);
  const [discoverTopic, setDiscoverTopic] = useState("");
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [selectedExistingId, setSelectedExistingId] = useState<string>(existingProducts[0]?.id || "");
  const [improveGoal, setImproveGoal] = useState("");

  const voice = useVoiceToText({
    value: idea,
    onChange: onIdeaChange,
    inputRef: ideaRef,
    disabled: busy || creatingQuick
  });

  const approvedKnowledge = contextSummary?.approvedKnowledge || [];
  const selectedCount = selectedKnowledgeIds.length;
  const isActionBusy = busy || creatingQuick || discovering;
  const canProceedIdea = idea.trim().length >= 10 && !isActionBusy;

  const visibleOpportunities = (discoveryResult?.recommendations || []).filter(
    (opp) => !dismissedIds.includes(opp.id)
  );

  const selectedExistingProduct =
    existingProducts.find((p) => p.id === selectedExistingId) || existingProducts[0] || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (voice.isListening) voice.stopListening();

    if (mode === "discover") {
      if (!isActionBusy) onDiscoverOpportunities(discoverTopic.trim());
      return;
    }

    if (mode === "quick") {
      if (canProceedIdea) onQuickCreate(quickFormat);
      return;
    }

    if (canProceedIdea) {
      onBuildStrategy();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Stage Heading */}
      <div className="space-y-1.5">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
          {mode === "discover"
            ? "Discover your next digital product"
            : mode === "improve"
            ? "Improve an existing product or draft"
            : mode === "quick"
            ? "Create a complete product fast"
            : "What do you want to create?"}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
          {mode === "discover"
            ? "Analyze your creator expertise, approved knowledge, and business direction to uncover 2–4 commercially focused product ideas."
            : mode === "improve"
            ? "Open any saved product in the editor, build an upgraded edition from it, or paste an existing draft to restructure and elevate."
            : mode === "quick"
            ? "Share your topic and preferred format. ProductWorks will generate the full structured product directly through the durable creation engine."
            : "Describe what you know, what you teach, or what you want to help someone accomplish."}
        </p>
      </div>

      {/* Creation Mode Selector (Clean Segmented Grid, 44px+ touch targets) */}
      <div
        role="tablist"
        aria-label="Product creation modes"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2"
      >
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={isActionBusy}
              onClick={() => onModeChange(opt.id)}
              className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                active
                  ? "border-indigo-600 dark:border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/35 text-slate-950 dark:text-white"
                  : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-zinc-700"
              }`}
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-zinc-500"
                  }`}
                />
                <span className="truncate">{opt.label}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 line-clamp-2 leading-snug">
                {opt.detail}
              </p>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* MODE: DISCOVER PRODUCT                                            */}
      {/* ================================================================= */}
      {mode === "discover" && (
        <div className="space-y-5">
          <div className="space-y-2">
            <label
              htmlFor="pw3-discover-topic"
              className="block text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              Topic focus or audience goal (optional)
            </label>
            <input
              id="pw3-discover-topic"
              type="text"
              maxLength={400}
              value={discoverTopic}
              onChange={(e) => setDiscoverTopic(e.target.value)}
              placeholder="e.g., Growing an audience on Threads, client onboarding systems, or leave blank to analyze your full profile"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm sm:text-base text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Product discovery does not consume a generation credit. You choose which opportunity to turn into a product blueprint.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="pw3-discover-notes"
              className="block text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              Extra notes, past posts, or expertise to consider (optional)
            </label>
            <textarea
              id="pw3-discover-notes"
              rows={3}
              maxLength={24000}
              value={sourceNotes}
              onChange={(e) => onSourceNotesChange(e.target.value)}
              placeholder="Paste recurring questions your audience asks, client wins, or rough ideas."
              className="w-full min-h-[96px] px-4 py-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm sm:text-base text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {discoveryError && (
            <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300">
              {discoveryError}
            </p>
          )}

          {visibleOpportunities.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                  Recommended Product Opportunities ({visibleOpportunities.length})
                </h3>
                {discoveryResult && (
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {discoveryResult.usedSharedIntelligence
                      ? `Grounded with creator intelligence · ${discoveryResult.approvedKnowledgeUsed} approved knowledge ${
                          discoveryResult.approvedKnowledgeUsed === 1 ? "item" : "items"
                        }`
                      : "Grounded from your explicit topic and notes"}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {visibleOpportunities.map((opp) => {
                  const fmt = getFormatDefinition(opp.recommendedFormat);
                  return (
                    <article
                      key={opp.id}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-mono uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                            {fmt.label} · {opp.suggestedOutline.length} sections
                          </p>
                          <h4 className="text-base sm:text-lg font-semibold text-slate-950 dark:text-white">
                            {opp.title}
                          </h4>
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
                            {opp.formatRationale}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Dismiss ${opp.title}`}
                          onClick={() => setDismissedIds((prev) => [...prev, opp.id])}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-900 cursor-pointer shrink-0"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm border-t border-slate-100 dark:border-zinc-800 pt-3">
                        <div>
                          <dt className="font-semibold text-slate-800 dark:text-zinc-200">Audience Problem</dt>
                          <dd className="text-slate-600 dark:text-zinc-400 mt-0.5">{opp.audienceProblem}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-800 dark:text-zinc-200">Desired Outcome</dt>
                          <dd className="text-slate-600 dark:text-zinc-400 mt-0.5">{opp.desiredOutcome}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-800 dark:text-zinc-200">Useful Knowledge</dt>
                          <dd className="text-slate-600 dark:text-zinc-400 mt-0.5">{opp.usefulKnowledgeSummary}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-800 dark:text-zinc-200">Positioning & Differentiation</dt>
                          <dd className="text-slate-600 dark:text-zinc-400 mt-0.5">
                            {opp.positioning} {opp.differentiation}
                          </dd>
                        </div>
                      </dl>

                      {opp.suggestedOutline.length > 0 && (
                        <div className="text-xs text-slate-600 dark:text-zinc-400 border-t border-slate-100 dark:border-zinc-800 pt-2.5">
                          <span className="font-semibold text-slate-800 dark:text-zinc-200">Outline: </span>
                          {opp.suggestedOutline.join(" · ")}
                        </div>
                      )}

                      {opp.knowledgeGaps.length > 0 && (
                        <div className="text-xs text-amber-800 dark:text-amber-300">
                          <span className="font-semibold">Notes to sharpen: </span>
                          {opp.knowledgeGaps.join(" · ")}
                        </div>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isActionBusy}
                          onClick={() => onUseDiscoveredOpportunity(opp)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                        >
                          <Wand2 className="h-4 w-4" aria-hidden="true" />
                          <span>Use This Opportunity</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE: IMPROVE EXISTING                                            */}
      {/* ================================================================= */}
      {mode === "improve" && (
        <div className="space-y-5">
          {existingProducts.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                  Choose a saved product to edit or upgrade
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                  Open it directly in the Product Editor for block-level revisions, or create a restructured next edition.
                </p>
              </div>

              <div className="space-y-3">
                <select
                  aria-label="Select saved product to improve"
                  value={selectedExistingProduct?.id || ""}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-medium text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {existingProducts.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.title} ({getFormatDefinition(prod.format).label} · {prod.sections.length} sections · {prod.totalWordCount.toLocaleString()} words)
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  maxLength={500}
                  value={improveGoal}
                  onChange={(e) => setImproveGoal(e.target.value)}
                  placeholder="Optional upgrade goal (e.g., Add hands-on exercises, convert into a workbook, tighten for beginners)"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                {selectedExistingProduct && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isActionBusy}
                      onClick={() => onOpenExistingProduct(selectedExistingProduct.id)}
                      className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                    >
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>Open in Product Editor</span>
                    </button>
                    <button
                      type="button"
                      disabled={isActionBusy}
                      onClick={() => onImproveExistingProduct(selectedExistingProduct, improveGoal.trim())}
                      className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Build Upgraded Edition Strategy</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="pw2-idea-input"
              className="block text-sm font-semibold text-slate-900 dark:text-zinc-100"
            >
              Or describe the existing draft you want to restructure
            </label>
            <textarea
              ref={ideaRef}
              id="pw2-idea-input"
              rows={4}
              minLength={10}
              maxLength={6000}
              value={idea}
              onChange={(e) => onIdeaChange(e.target.value)}
              placeholder="Describe what your existing draft covers and how you want ProductWorks to improve it."
              className="w-full min-h-[120px] px-4 py-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base leading-relaxed text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE: GUIDED CREATE OR QUICK CREATE                               */}
      {/* ================================================================= */}
      {(mode === "guided" || mode === "quick") && (
        <div className="space-y-4">
          {/* Primary Idea Input + Voice Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pw2-idea-input"
                className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
              >
                Your product idea
              </label>
              <div className="flex items-center gap-2">
                {voice.canUndoLastDictation && (
                  <button
                    type="button"
                    onClick={voice.clearLastDictation}
                    className="inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Undo dictation
                  </button>
                )}
                {voice.isSupported && (
                  <button
                    type="button"
                    disabled={isActionBusy}
                    aria-pressed={voice.isListening}
                    onClick={voice.toggleListening}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      voice.isListening
                        ? "border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                        : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {voice.isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" aria-hidden="true" /> Stop voice
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" /> Speak idea
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <textarea
              ref={ideaRef}
              id="pw2-idea-input"
              rows={5}
              required
              minLength={10}
              maxLength={6000}
              value={idea}
              onChange={(e) => onIdeaChange(e.target.value)}
              placeholder="I want to create a practical guide that teaches creators how to get their first million views."
              aria-describedby="pw2-idea-helper"
              className="w-full min-h-[144px] px-4 py-3.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-base leading-relaxed text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            />

            {voice.isListening && (
              <p role="status" aria-live="polite" className="text-xs text-indigo-700 dark:text-indigo-300 font-medium">
                Listening… {voice.interimTranscript || "Speak naturally; click Stop voice when finished."}
              </p>
            )}

            {voice.error && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                {voice.error.message}
              </p>
            )}

            <p id="pw2-idea-helper" className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
              {mode === "quick"
                ? "Quick Create uses the same durable generation engine as Guided Create—checkpointed section by section."
                : "Start with a sentence or paste rough notes. ProductWorks will recommend your structure, audience, and format next."}
            </p>
          </div>

          {/* Format selector for Quick Create (all 7 formats + AI Decide) */}
          {mode === "quick" && (
            <div className="space-y-2">
              <label
                htmlFor="pw3-quick-format"
                className="block text-sm font-semibold text-slate-900 dark:text-zinc-100"
              >
                Product format
              </label>
              <select
                id="pw3-quick-format"
                value={quickFormat}
                onChange={(e) => onQuickFormatChange(e.target.value as RequestedProductFormat)}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm sm:text-base font-medium text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ai_decide">Let ProductWorks choose the simplest effective format</option>
                {PRODUCT_FORMATS.map((def) => (
                  <option key={def.id} value={def.id}>
                    {def.label} — {def.tagline}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Compact Shared Intelligence Indicator */}
      <div className="border-t border-slate-200 dark:border-zinc-800 pt-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Sparkles
              className={`h-4 w-4 mt-0.5 shrink-0 ${
                useSharedIntelligence
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-slate-400 dark:text-zinc-500"
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                {loadingContext
                  ? "Checking your creator intelligence…"
                  : !useSharedIntelligence
                  ? "Creator intelligence is turned off for this product."
                  : contextSummary?.ready
                  ? "Your creator intelligence is ready to help shape this product."
                  : "ProductWorks will shape this product from your idea and notes."}
              </p>
              {useSharedIntelligence && contextSummary?.ready && (
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                  {[
                    contextSummary.businessName,
                    contextSummary.targetAudience ? `Audience: ${contextSummary.targetAudience}` : null,
                    contextSummary.approvedKnowledgeCount > 0
                      ? `${selectedCount || contextSummary.approvedKnowledgeCount} approved knowledge ${
                          (selectedCount || contextSummary.approvedKnowledgeCount) === 1 ? "item" : "items"
                        }`
                      : null
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 pl-6 sm:pl-0">
            {contextSummary?.ready && (
              <button
                type="button"
                onClick={() => setShowContextDetails((v) => !v)}
                className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline min-h-[40px] px-1 cursor-pointer"
              >
                {showContextDetails ? "Hide details" : "Inspect"}
              </button>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer min-h-[40px]">
              <input
                type="checkbox"
                checked={useSharedIntelligence}
                onChange={(e) => onUseSharedIntelligenceChange(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Use</span>
            </label>
          </div>
        </div>

        {showContextDetails && contextSummary?.ready && (
          <div className="pl-6 text-xs sm:text-sm text-slate-600 dark:text-zinc-400 space-y-1">
            {contextSummary.creatorName && (
              <p>
                <span className="font-medium text-slate-800 dark:text-zinc-200">Creator:</span>{" "}
                {contextSummary.creatorName}
              </p>
            )}
            {contextSummary.businessName && (
              <p>
                <span className="font-medium text-slate-800 dark:text-zinc-200">Business:</span>{" "}
                {contextSummary.businessName}
              </p>
            )}
            {contextSummary.voiceStyle && (
              <p>
                <span className="font-medium text-slate-800 dark:text-zinc-200">Voice:</span>{" "}
                {contextSummary.voiceStyle}
              </p>
            )}
            {contextSummary.positioning && (
              <p>
                <span className="font-medium text-slate-800 dark:text-zinc-200">Positioning:</span>{" "}
                {contextSummary.positioning}
              </p>
            )}
          </div>
        )}

        {/* Progressive Disclosure Helpers: Source Notes & Approved Knowledge Library */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1">
          {mode !== "discover" && (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>
                {mode === "improve"
                  ? sourceNotes.trim()
                    ? "Edit pasted product draft"
                    : "Paste existing product draft"
                  : sourceNotes.trim()
                  ? "Edit notes or framework"
                  : "Paste notes or framework"}
              </span>
              {showNotes ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}

          {approvedKnowledge.length > 0 && (
            <button
              type="button"
              onClick={() => setShowKnowledgePicker((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer tabular-nums"
            >
              <BookMarked className="h-4 w-4" aria-hidden="true" />
              <span>
                Approved knowledge ({selectedCount} of {approvedKnowledge.length} selected)
              </span>
              {showKnowledgePicker ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>

        {mode !== "discover" && showNotes && (
          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="pw2-source-notes"
              className="block text-sm font-medium text-slate-800 dark:text-zinc-200"
            >
              {mode === "improve"
                ? "Existing draft, outline, or chapters to improve"
                : "Existing notes, outlines, or frameworks (optional)"}
            </label>
            <textarea
              id="pw2-source-notes"
              rows={4}
              maxLength={24000}
              value={sourceNotes}
              onChange={(e) => onSourceNotesChange(e.target.value)}
              placeholder="Paste posts, lessons, frameworks, or bullet notes you want ProductWorks to build from."
              className="w-full min-h-[112px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm sm:text-base leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}

        {showKnowledgePicker && approvedKnowledge.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Only approved knowledge from your Knowledge Library is shown. Uncheck any item you want to exclude.
            </p>
            <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/50">
              {approvedKnowledge.map((unit) => {
                const checked = selectedKnowledgeIds.includes(unit.id);
                return (
                  <label
                    key={unit.id}
                    className="flex items-start gap-3 p-3 cursor-pointer hover:bg-slate-100/60 dark:hover:bg-zinc-900/50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleKnowledgeId(unit.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                    />
                    <span className="min-w-0 text-sm text-slate-800 dark:text-zinc-200 leading-snug">
                      {unit.content}
                      <span className="block text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        {unit.type} · {unit.provenance.replace(/_/g, " ")}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Single Primary Action */}
      <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-end gap-3">
        {mode === "discover" ? (
          <button
            type="submit"
            disabled={isActionBusy}
            className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {discovering ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Analyzing your expertise…</span>
              </>
            ) : (
              <>
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>{visibleOpportunities.length > 0 ? "Refresh Opportunities" : "Discover Product Opportunities"}</span>
              </>
            )}
          </button>
        ) : mode === "quick" ? (
          <button
            type="submit"
            disabled={!canProceedIdea}
            className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {creatingQuick ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Starting product generation…</span>
              </>
            ) : (
              <>
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>Create Product Now</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canProceedIdea}
            className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Building your strategy…</span>
              </>
            ) : (
              <>
                <span>{mode === "improve" ? "Build Upgrade Strategy" : "Build My Product Strategy"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}
