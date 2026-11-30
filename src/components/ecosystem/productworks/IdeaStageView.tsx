import React, { useRef, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles
} from "lucide-react";
import { useVoiceToText } from "../../../hooks/useVoiceToText";
import type { ProductWorksContextSummary } from "../../../types/productworks";

export interface IdeaStageViewProps {
  idea: string;
  onIdeaChange: (value: string) => void;
  sourceNotes: string;
  onSourceNotesChange: (value: string) => void;
  useSharedIntelligence: boolean;
  onUseSharedIntelligenceChange: (enabled: boolean) => void;
  selectedKnowledgeIds: string[];
  onToggleKnowledgeId: (id: string) => void;
  contextSummary: ProductWorksContextSummary | null;
  loadingContext: boolean;
  busy: boolean;
  onBuildStrategy: () => void;
}

export function IdeaStageView({
  idea,
  onIdeaChange,
  sourceNotes,
  onSourceNotesChange,
  useSharedIntelligence,
  onUseSharedIntelligenceChange,
  selectedKnowledgeIds,
  onToggleKnowledgeId,
  contextSummary,
  loadingContext,
  busy,
  onBuildStrategy
}: IdeaStageViewProps) {
  const ideaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showNotes, setShowNotes] = useState(Boolean(sourceNotes.trim()));
  const [showKnowledgePicker, setShowKnowledgePicker] = useState(false);
  const [showContextDetails, setShowContextDetails] = useState(false);

  const voice = useVoiceToText({
    value: idea,
    onChange: onIdeaChange,
    inputRef: ideaRef,
    disabled: busy
  });

  const approvedKnowledge = contextSummary?.approvedKnowledge || [];
  const selectedCount = selectedKnowledgeIds.length;
  const canProceed = idea.trim().length >= 10 && !busy;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canProceed) return;
    if (voice.isListening) voice.stopListening();
    onBuildStrategy();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Stage Heading */}
      <div className="space-y-1.5">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance">
          What do you want to create?
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
          Describe what you know, what you teach, or what you want to help someone accomplish.
        </p>
      </div>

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
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Undo dictation
              </button>
            )}
            {voice.isSupported && (
              <button
                type="button"
                disabled={busy}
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
          Start with a sentence or paste rough notes. ProductWorks will recommend your structure, audience, and format next.
        </p>
      </div>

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
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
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
                className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline min-h-[36px] px-1 cursor-pointer"
              >
                {showContextDetails ? "Hide details" : "Inspect"}
              </button>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer min-h-[36px]">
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
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>{sourceNotes.trim() ? "Edit notes or framework" : "Paste notes or framework"}</span>
            {showNotes ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {approvedKnowledge.length > 0 && (
            <button
              type="button"
              onClick={() => setShowKnowledgePicker((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer tabular-nums"
            >
              <BookMarked className="h-4 w-4" aria-hidden="true" />
              <span>
                Approved knowledge ({selectedCount} of {approvedKnowledge.length} selected)
              </span>
              {showKnowledgePicker ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>

        {showNotes && (
          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="pw2-source-notes"
              className="block text-sm font-medium text-slate-800 dark:text-zinc-200"
            >
              Existing notes, outlines, or frameworks (optional)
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
        <button
          type="submit"
          disabled={!canProceed}
          className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-base font-semibold shadow-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Building your strategy…</span>
            </>
          ) : (
            <>
              <span>Build My Product Strategy</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
