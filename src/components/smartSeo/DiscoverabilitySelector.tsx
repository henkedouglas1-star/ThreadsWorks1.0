import React from "react";
import { Compass } from "lucide-react";
import {
  DISCOVERABILITY_MODES,
  type DiscoverabilityMode,
  isSmartSeoEnabled,
} from "../../../shared/smartSeoTypes";

interface DiscoverabilitySelectorProps {
  value: DiscoverabilityMode;
  onChange: (mode: DiscoverabilityMode) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const DiscoverabilitySelector: React.FC<DiscoverabilitySelectorProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  if (!isSmartSeoEnabled()) return null;

  return (
    <div
      className={`rounded-xl border border-border-primary bg-bg-card/80 ${
        compact ? "p-3" : "p-3.5"
      }`}
      data-testid="discoverability-selector"
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor="tw-discoverability-mode"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-text-secondary"
        >
          <Compass className="w-3.5 h-3.5 text-brand-primary" aria-hidden="true" />
          Discoverability
        </label>
        <span className="text-[11px] font-medium text-text-muted">
          Automatic
        </span>
      </div>

      <div
        id="tw-discoverability-mode"
        role="radiogroup"
        aria-label="Discoverability"
        className="grid grid-cols-1 sm:grid-cols-3 gap-1.5"
      >
        {DISCOVERABILITY_MODES.map((option) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(option.id)}
              className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                selected
                  ? "border-brand-primary bg-brand-primary/10 text-text-primary shadow-sm"
                  : "border-border-primary bg-bg-secondary/50 text-text-secondary hover:border-border-hover hover:text-text-primary"
              } disabled:opacity-50`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold truncate">{option.label}</span>
                {option.badge && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-brand-primary/15 text-brand-primary shrink-0">
                    {option.badge}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <p className="mt-1.5 text-[11px] text-text-muted leading-relaxed">
        Help the right people discover your content while keeping your voice.
      </p>
    </div>
  );
};

export default DiscoverabilitySelector;
