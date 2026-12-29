import React, { useEffect, useState } from "react";
import { Compass, RefreshCw, Check, X } from "lucide-react";
import type { DiscoverabilityMetadata } from "../../../shared/smartSeoTypes";

interface ImproveDiscoveryModalProps {
  isOpen: boolean;
  originalText: string;
  improvedText: string;
  discoverability?: DiscoverabilityMetadata | null;
  characterLimit?: number;
  isRegenerating?: boolean;
  onApply: (editedImprovedText: string) => void;
  onKeepOriginal: () => void;
  onRegenerate: () => void;
}

export const ImproveDiscoveryModal: React.FC<ImproveDiscoveryModalProps> = ({
  isOpen,
  originalText,
  improvedText,
  discoverability,
  characterLimit = 500,
  isRegenerating = false,
  onApply,
  onKeepOriginal,
  onRegenerate,
}) => {
  const [draftText, setDraftText] = useState(improvedText);

  useEffect(() => {
    setDraftText(improvedText);
  }, [improvedText]);

  if (!isOpen) return null;

  const overLimit = draftText.length > characterLimit;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="improve-discovery-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-border-primary bg-bg-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-primary">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-brand-primary" aria-hidden="true" />
            <div>
              <h2 id="improve-discovery-title" className="text-base font-bold text-text-primary">
                Improve Discovery Preview
              </h2>
              <p className="text-xs text-text-muted">
                Review or edit before applying. Your saved drafts and scheduled posts are untouched until you apply.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onKeepOriginal}
            aria-label="Close Improve Discovery preview"
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="rounded-xl border border-border-primary bg-bg-secondary/40 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted mb-1.5">
              Original Post
            </div>
            <p className="text-sm text-text-secondary whitespace-pre-wrap leading-relaxed">
              {originalText}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="improve-discovery-editor"
                className="text-[11px] font-bold uppercase tracking-wider text-brand-primary"
              >
                Improved Version (Editable)
              </label>
              <span
                className={`text-xs font-mono ${
                  overLimit ? "text-red-500 font-bold" : "text-text-muted"
                }`}
              >
                {draftText.length}/{characterLimit}
              </span>
            </div>
            <textarea
              id="improve-discovery-editor"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={6}
              disabled={isRegenerating}
              className="w-full rounded-xl border border-brand-primary/40 bg-bg-input p-3.5 text-sm text-text-primary leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            {discoverability?.primaryPhrase && (
              <p className="mt-1.5 text-[11px] text-text-muted">
                Focus phrase: <span className="font-semibold text-text-primary">{discoverability.primaryPhrase}</span>
                {discoverability.suggestedTopic ? ` • Suggested topic: ${discoverability.suggestedTopic}` : ""}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-border-primary bg-bg-secondary/30">
          <button
            type="button"
            disabled={isRegenerating}
            onClick={onRegenerate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border-primary text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? "animate-spin" : ""}`} />
            {isRegenerating ? "Regenerating..." : "Regenerate"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onKeepOriginal}
              className="px-3.5 py-2 rounded-lg border border-border-primary text-xs font-semibold text-text-secondary hover:text-text-primary"
            >
              Keep original
            </button>
            <button
              type="button"
              disabled={isRegenerating || !draftText.trim() || overLimit}
              onClick={() => onApply(draftText.trim())}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              Apply changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImproveDiscoveryModal;
