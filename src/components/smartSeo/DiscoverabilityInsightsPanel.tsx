import React, { useState } from "react";
import { ChevronDown, ChevronUp, Compass, Check, X, AlertCircle, Sparkles } from "lucide-react";
import {
  type DiscoverabilityMetadata,
  formatDataSourceLabel,
  formatDiscoverabilityModeLabel,
  formatSearchIntentLabel,
  isSmartSeoEnabled,
} from "../../../shared/smartSeoTypes";

interface DiscoverabilityInsightsPanelProps {
  discoverability?: DiscoverabilityMetadata | null;
  onToggleOpen?: (opened: boolean) => void;
  onAcceptTopic?: (topic: string) => void;
  onDismissTopic?: (topic: string) => void;
}

export const DiscoverabilityInsightsPanel: React.FC<DiscoverabilityInsightsPanelProps> = ({
  discoverability,
  onToggleOpen,
  onAcceptTopic,
  onDismissTopic,
}) => {
  const [open, setOpen] = useState(false);

  if (!isSmartSeoEnabled() || !discoverability) return null;

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next && onToggleOpen) {
      onToggleOpen(true);
    }
  };

  const phrases = Array.from(
    new Set([
      ...(discoverability.primaryPhrase ? [discoverability.primaryPhrase] : []),
      ...(discoverability.relatedPhrases || []),
    ])
  ).slice(0, 4);

  const checks = discoverability.qualityChecks;

  return (
    <div
      className="mt-3 rounded-xl border border-border-primary bg-bg-secondary/40 overflow-hidden"
      data-testid="discoverability-insights-panel"
    >
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Compass className="w-3.5 h-3.5 text-brand-primary shrink-0" aria-hidden="true" />
          <span className="font-bold text-text-primary">Discoverability Insights</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-brand-primary/10 text-brand-primary">
            {formatDiscoverabilityModeLabel(discoverability.mode)}
          </span>
          {discoverability.outdated && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-500">
              <AlertCircle className="w-3 h-3" />
              Edited
            </span>
          )}
        </span>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-border-primary/70 space-y-2.5 text-xs">
          {discoverability.outdated && (
            <p className="text-[11px] text-amber-500/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
              You edited this post manually. Run Improve Discovery if you want updated insights for your new wording.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Primary topic
              </div>
              <div className="mt-0.5 font-semibold text-text-primary break-words">
                {discoverability.primaryTopic || "General"}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Audience intent
              </div>
              <div className="mt-0.5 font-semibold text-text-primary">
                {formatSearchIntentLabel(discoverability.searchIntent)}
              </div>
            </div>
          </div>

          {phrases.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                Relevant phrases
              </div>
              <div className="flex flex-wrap gap-1.5">
                {phrases.map((phrase) => (
                  <span
                    key={phrase}
                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-bg-card border border-border-primary text-[11px] text-text-primary"
                  >
                    {phrase}
                  </span>
                ))}
              </div>
            </div>
          )}

          {discoverability.suggestedTopic && discoverability.topicDecision !== "dismissed" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-card border border-border-primary px-2.5 py-2">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Suggested topic (optional)
                </div>
                <div className="font-semibold text-text-primary flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-brand-primary shrink-0" aria-hidden="true" />
                  <span>{discoverability.suggestedTopic}</span>
                  {discoverability.topicDecision === "accepted" && (
                    <span className="text-[10px] text-emerald-500 font-bold">Saved</span>
                  )}
                </div>
              </div>
              {discoverability.topicDecision !== "accepted" && (onAcceptTopic || onDismissTopic) && (
                <div className="flex items-center gap-1.5">
                  {onAcceptTopic && (
                    <button
                      type="button"
                      onClick={() => onAcceptTopic(discoverability.suggestedTopic!)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-brand-primary/15 text-brand-primary hover:bg-brand-primary/25 text-[11px] font-semibold transition-colors"
                    >
                      <Check className="w-3 h-3" />
                      Accept
                    </button>
                  )}
                  {onDismissTopic && (
                    <button
                      type="button"
                      onClick={() => onDismissTopic(discoverability.suggestedTopic!)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border-primary text-text-muted hover:text-text-primary text-[11px] font-semibold transition-colors"
                    >
                      <X className="w-3 h-3" />
                      Dismiss
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-primary/50 text-[11px] text-text-muted">
            <div className="flex flex-wrap items-center gap-2">
              <span>Optimization: {formatDiscoverabilityModeLabel(discoverability.mode)}</span>
              <span>•</span>
              <span>Source: {formatDataSourceLabel(discoverability.dataSource)}</span>
            </div>
            {checks && (
              <span className="text-[10px]">
                {checks.naturalLanguage && checks.characterLimit && !checks.keywordStuffingDetected
                  ? "Natural tone & length checked"
                  : "Review wording or length"}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DiscoverabilityInsightsPanel;
