import React, { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Pencil, RefreshCw } from "lucide-react";
import {
  PRODUCT_FORMATS,
  getFormatDefinition,
  type ProductFormatId,
  type ProductStrategy
} from "../../../types/productworks";

export interface StrategyStageViewProps {
  strategy: ProductStrategy;
  onStrategyChange: (next: ProductStrategy) => void;
  onBack: () => void;
  onBuildBlueprint: () => void;
  onRegenerateStrategy: (clarificationAnswer?: string) => void;
  busy: boolean;
  regenerating: boolean;
}

type EditableGroup = "product" | "audience" | "promise" | null;

export function StrategyStageView({
  strategy,
  onStrategyChange,
  onBack,
  onBuildBlueprint,
  onRegenerateStrategy,
  busy,
  regenerating
}: StrategyStageViewProps) {
  const [editingGroup, setEditingGroup] = useState<EditableGroup>(null);
  const [changingFormat, setChangingFormat] = useState(false);
  const [clarificationText, setClarificationText] = useState("");

  const formatDef = getFormatDefinition(strategy.recommendedFormat);

  const patchStrategy = (patch: Partial<ProductStrategy>) => {
    onStrategyChange({
      ...strategy,
      ...patch,
      sourceTag: "user_edited"
    });
  };

  const handleSelectFormat = (fmtId: ProductFormatId) => {
    const nextFmt = getFormatDefinition(fmtId);
    patchStrategy({
      recommendedFormat: fmtId,
      formatRationale: nextFmt.tagline
    });
    setChangingFormat(false);
  };

  const handleSubmitClarification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clarificationText.trim() || regenerating) return;
    const answer = clarificationText.trim();
    setClarificationText("");
    onRegenerateStrategy(answer);
  };

  return (
    <div className="space-y-6">
      {/* Stage Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
            Let’s shape your product.
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
            ProductWorks has developed a recommended direction based on your idea and available knowledge.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || regenerating}
          onClick={() => onRegenerateStrategy()}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>{regenerating ? "Refreshing…" : "Refresh direction"}</span>
        </button>
      </div>

      {/* Optional Single Clarification Prompt (Only when idea is genuinely ambiguous) */}
      {strategy.clarificationQuestion && (
        <form
          onSubmit={handleSubmitClarification}
          className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 space-y-2.5"
        >
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            One quick question to sharpen this direction
          </p>
          <p className="text-sm text-slate-700 dark:text-zinc-300">{strategy.clarificationQuestion}</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={clarificationText}
              onChange={(e) => setClarificationText(e.target.value)}
              placeholder="Optional answer…"
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!clarificationText.trim() || regenerating}
              className="min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold disabled:opacity-50 cursor-pointer shrink-0"
            >
              Update direction
            </button>
          </div>
        </form>
      )}

      {/* Three Compact, Readable, Editable Recommendation Groups */}
      <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
        {/* Group 1: Your Product */}
        <section className="p-4 sm:p-5 space-y-3" aria-labelledby="pw2-group-product">
          <div className="flex items-center justify-between gap-2">
            <h3 id="pw2-group-product" className="text-sm font-semibold text-slate-950 dark:text-white">
              Your Product
            </h3>
            <button
              type="button"
              onClick={() => setEditingGroup(editingGroup === "product" ? null : "product")}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
            >
              {editingGroup === "product" ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                </>
              )}
            </button>
          </div>

          {editingGroup === "product" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="pw2-strat-title" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Product title
                </label>
                <input
                  id="pw2-strat-title"
                  type="text"
                  maxLength={140}
                  value={strategy.title}
                  onChange={(e) => patchStrategy({ title: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm sm:text-base text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw2-strat-deliverable" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Core deliverable
                </label>
                <textarea
                  id="pw2-strat-deliverable"
                  rows={2}
                  maxLength={320}
                  value={strategy.keyDeliverable}
                  onChange={(e) => patchStrategy({ keyDeliverable: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          ) : (
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Product title</dt>
                <dd className="text-base font-semibold text-slate-950 dark:text-white mt-0.5">
                  {strategy.title}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Recommended format</dt>
                <dd className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">
                      {formatDef.label}
                    </span>
                    <span className="text-slate-600 dark:text-zinc-400">
                      {" "}— {strategy.formatRationale}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChangingFormat((v) => !v)}
                    className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline min-h-[36px] shrink-0 cursor-pointer"
                  >
                    {changingFormat ? "Close formats" : "Change Format"}
                  </button>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Core deliverable</dt>
                <dd className="text-slate-800 dark:text-zinc-200 mt-0.5 leading-relaxed">
                  {strategy.keyDeliverable}
                </dd>
              </div>
            </dl>
          )}

          {/* Compact Inline Format Switcher (Only opens when user clicks Change Format) */}
          {changingFormat && (
            <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Choose a supported product format:
              </p>
              <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-lg border border-slate-200 dark:border-zinc-800 overflow-hidden">
                {PRODUCT_FORMATS.map((fmt) => {
                  const isSelected = fmt.id === strategy.recommendedFormat;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectFormat(fmt.id)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-indigo-50/80 dark:bg-indigo-950/40"
                          : "bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-900"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                          {fmt.label}
                        </span>
                        <span className="block text-xs text-slate-600 dark:text-zinc-400">
                          {fmt.tagline}
                        </span>
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Group 2: Your Audience */}
        <section className="p-4 sm:p-5 space-y-3" aria-labelledby="pw2-group-audience">
          <div className="flex items-center justify-between gap-2">
            <h3 id="pw2-group-audience" className="text-sm font-semibold text-slate-950 dark:text-white">
              Your Audience
            </h3>
            <button
              type="button"
              onClick={() => setEditingGroup(editingGroup === "audience" ? null : "audience")}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
            >
              {editingGroup === "audience" ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                </>
              )}
            </button>
          </div>

          {editingGroup === "audience" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="pw2-strat-audience" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Who the product helps
                </label>
                <input
                  id="pw2-strat-audience"
                  type="text"
                  maxLength={400}
                  value={strategy.targetAudience}
                  onChange={(e) => patchStrategy({ targetAudience: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw2-strat-problem" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  What problem they face
                </label>
                <textarea
                  id="pw2-strat-problem"
                  rows={2}
                  maxLength={400}
                  value={strategy.primaryProblem}
                  onChange={(e) => patchStrategy({ primaryProblem: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw2-strat-start" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Where they are starting
                </label>
                <input
                  id="pw2-strat-start"
                  type="text"
                  maxLength={320}
                  value={strategy.readerStartingPoint}
                  onChange={(e) => patchStrategy({ readerStartingPoint: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          ) : (
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Who the product helps</dt>
                <dd className="text-slate-900 dark:text-zinc-100 mt-0.5">{strategy.targetAudience}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">What problem they face</dt>
                <dd className="text-slate-800 dark:text-zinc-200 mt-0.5 leading-relaxed">
                  {strategy.primaryProblem}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Where they are starting</dt>
                <dd className="text-slate-800 dark:text-zinc-200 mt-0.5">{strategy.readerStartingPoint}</dd>
              </div>
            </dl>
          )}
        </section>

        {/* Group 3: Your Promise */}
        <section className="p-4 sm:p-5 space-y-3" aria-labelledby="pw2-group-promise">
          <div className="flex items-center justify-between gap-2">
            <h3 id="pw2-group-promise" className="text-sm font-semibold text-slate-950 dark:text-white">
              Your Promise
            </h3>
            <button
              type="button"
              onClick={() => setEditingGroup(editingGroup === "promise" ? null : "promise")}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
            >
              {editingGroup === "promise" ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                </>
              )}
            </button>
          </div>

          {editingGroup === "promise" ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="pw2-strat-outcome" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  What the reader will learn or accomplish
                </label>
                <textarea
                  id="pw2-strat-outcome"
                  rows={2}
                  maxLength={500}
                  value={strategy.desiredTransformation}
                  onChange={(e) => patchStrategy({ desiredTransformation: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw2-strat-positioning" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  How the product helps them move forward
                </label>
                <textarea
                  id="pw2-strat-positioning"
                  rows={2}
                  maxLength={400}
                  value={strategy.positioning}
                  onChange={(e) => patchStrategy({ positioning: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw2-strat-tone" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Recommended writing style
                </label>
                <input
                  id="pw2-strat-tone"
                  type="text"
                  maxLength={160}
                  value={strategy.recommendedTone}
                  onChange={(e) => patchStrategy({ recommendedTone: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          ) : (
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">
                  What the reader will learn or accomplish
                </dt>
                <dd className="text-slate-900 dark:text-zinc-100 mt-0.5 leading-relaxed">
                  {strategy.desiredTransformation}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">
                  How the product helps them move forward
                </dt>
                <dd className="text-slate-800 dark:text-zinc-200 mt-0.5 leading-relaxed">
                  {strategy.positioning}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Recommended writing style</dt>
                <dd className="text-slate-800 dark:text-zinc-200 mt-0.5">{strategy.recommendedTone}</dd>
              </div>
            </dl>
          )}
        </section>
      </div>

      {/* Approved Knowledge Reference Note */}
      {strategy.relevantKnowledgeHighlights.length > 0 && (
        <div className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 space-y-1">
          <p className="font-medium text-slate-800 dark:text-zinc-200">
            Grounded with your approved knowledge:
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {strategy.relevantKnowledgeHighlights.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Stage Footer Actions */}
      <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          disabled={busy || regenerating}
          onClick={onBack}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-50 cursor-pointer transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={busy || regenerating}
          onClick={onBuildBlueprint}
          className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Building your blueprint…</span>
            </>
          ) : (
            <>
              <span>Build My Product Blueprint</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
