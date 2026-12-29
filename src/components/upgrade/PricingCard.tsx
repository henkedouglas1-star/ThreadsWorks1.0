import React, { useState } from "react";
import { Check, CheckCircle2, CreditCard, Loader2, Sparkles } from "lucide-react";
import { THREADSWORKS_PLAN_CONFIG } from "../../config/threadsWorksPlans";

export interface PricingCardProps {
  id: string;
  badge?: string;
  recommended?: boolean;
  title: string;
  subtitle: string;
  priceMonthlyLabel: string;
  priceAnnualLabel?: string;
  annualSavingsLabel?: string;
  trialBadge?: string;
  disclosureText?: string;
  features: string[];
  ctaLabel: string;
  isActive?: boolean;
  isCoveredByBundle?: boolean;
  isLoading?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  hasBillingPortal?: boolean;
  onSelect?: (interval: "monthly" | "yearly") => void;
  onManageBilling?: () => void;
  footerSlot?: React.ReactNode;
}

export function PricingCard({
  id,
  badge,
  recommended = false,
  title,
  subtitle,
  priceMonthlyLabel,
  priceAnnualLabel,
  annualSavingsLabel,
  trialBadge,
  disclosureText,
  features,
  ctaLabel,
  isActive = false,
  isCoveredByBundle = false,
  isLoading = false,
  disabled = false,
  disabledReason,
  hasBillingPortal = false,
  onSelect,
  onManageBilling,
  footerSlot
}: PricingCardProps) {
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const supportsAnnual = Boolean(priceAnnualLabel);
  const displayedPrice = supportsAnnual && interval === "yearly" ? priceAnnualLabel! : priceMonthlyLabel;

  return (
    <div
      data-testid={`pricing-card-${id}`}
      className={`relative flex flex-col justify-between rounded-2xl border p-5 sm:p-6 transition-all min-w-0 ${
        recommended
          ? "border-indigo-500 dark:border-indigo-400 bg-gradient-to-b from-indigo-50/70 via-white to-white dark:from-indigo-950/35 dark:via-zinc-900 dark:to-zinc-900 shadow-lg shadow-indigo-500/10"
          : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/95 shadow-xs dark:shadow-none"
      }`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {badge && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  recommended
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                {recommended && <Sparkles className="h-3 w-3" aria-hidden="true" />}
                {badge}
              </span>
            )}
            {trialBadge && !isActive && !isCoveredByBundle && (
              <span className="inline-flex items-center rounded-full border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {trialBadge}
              </span>
            )}
          </div>

          {(isActive || isCoveredByBundle) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              {isCoveredByBundle ? "Included in Bundle" : "Active"}
            </span>
          )}
        </div>

        <div>
          <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            {title}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
            {subtitle}
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white tabular-nums">
              {displayedPrice}
            </span>
            {supportsAnnual && interval === "yearly" && annualSavingsLabel && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {annualSavingsLabel}
              </span>
            )}
          </div>

          {supportsAnnual && !isActive && !isCoveredByBundle && (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setInterval("monthly")}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  interval === "monthly"
                    ? "bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-zinc-400"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval("yearly")}
                className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  interval === "yearly"
                    ? "bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-zinc-400"
                }`}
              >
                Yearly ({priceAnnualLabel})
              </button>
            </div>
          )}
        </div>

        <ul className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800/80">
          {features.map((feat) => (
            <li key={feat} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
              <Check
                className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{feat}</span>
            </li>
          ))}
        </ul>

        {footerSlot}
      </div>

      <div className="pt-6 space-y-2">
        {isActive || isCoveredByBundle ? (
          hasBillingPortal && onManageBilling ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={onManageBilling}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 px-4 py-2.5 text-sm font-bold text-slate-900 dark:text-white transition cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{THREADSWORKS_PLAN_CONFIG.pro.manageCtaLabel}</span>
            </button>
          ) : (
            <div className="w-full min-h-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/40 px-4 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              {isCoveredByBundle ? "Included in Your Bundle" : "Your Current Plan"}
            </div>
          )
        ) : (
          <button
            type="button"
            disabled={disabled || isLoading}
            onClick={() => onSelect?.(interval)}
            className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              recommended
                ? "bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-md shadow-indigo-600/20"
                : "border border-slate-300 dark:border-zinc-700 bg-slate-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90"
            }`}
          >
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{ctaLabel}</span>
          </button>
        )}

        {disabled && disabledReason && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 text-center">
            {disabledReason}
          </p>
        )}
        {disclosureText && !isActive && !isCoveredByBundle && (
          <p className="text-[11px] text-slate-500 dark:text-zinc-400 text-center leading-relaxed">
            {disclosureText}
          </p>
        )}
      </div>
    </div>
  );
}
