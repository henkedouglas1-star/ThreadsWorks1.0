import React, { useState } from "react";
import { Check, Loader2, ShieldCheck, ExternalLink, Clock } from "lucide-react";
import type { CommercePlanDefinition } from "../../types/commerce";
import { THREADSWORKS_PLAN_CONFIG } from "../../config/threadsWorksPlans";

export interface PlanCardProps {
  plan: CommercePlanDefinition;
  isCurrentFreePlan?: boolean;
  isActiveDirect?: boolean;
  isCoveredByBundle?: boolean;
  isConfirming?: boolean;
  isLoading?: boolean;
  hasBillingPortal?: boolean;
  onCheckout: (planId: string, billingInterval: "monthly" | "yearly" | "one_time") => void;
  onManageBilling: () => void;
}

function formatUsd(cents: number | null): string {
  if (cents === null || cents === undefined) return "TBA";
  if (cents === 0) return "$0";
  const dollars = cents / 100;
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
}

export const PlanCard: React.FC<PlanCardProps> = ({
  plan,
  isCurrentFreePlan = false,
  isActiveDirect = false,
  isCoveredByBundle = false,
  isConfirming = false,
  isLoading = false,
  hasBillingPortal = false,
  onCheckout,
  onManageBilling,
}) => {
  const [selectedInterval, setSelectedInterval] = useState<"monthly" | "yearly">("monthly");

  const isAnnualSelected = plan.supportsAnnualOption && selectedInterval === "yearly";
  const displayCents =
    plan.billingType === "free"
      ? 0
      : plan.billingType === "one_time"
      ? plan.oneTimeCents
      : isAnnualSelected
      ? plan.annualCents
      : plan.monthlyCents;

  const displayPeriod =
    plan.billingType === "free"
      ? "/ month"
      : plan.billingType === "one_time"
      ? "one-time"
      : isAnnualSelected
      ? "/ year"
      : "/ month";

  const isBundle = plan.category === "bundle";
  const isProductWorks = plan.id === "app-productworks";

  // Determine button state per Section 16 Button State Matrix
  const renderAction = () => {
    if (plan.id === "free") {
      return (
        <div
          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center ${
            isCurrentFreePlan
              ? "border-border-primary bg-bg-app text-text-secondary"
              : "border-border-primary/70 bg-transparent text-text-muted"
          }`}
        >
          {isCurrentFreePlan ? "Current Plan" : "Included Free Tier"}
        </div>
      );
    }

    if (isConfirming) {
      return (
        <button
          type="button"
          disabled
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-purple-600/80 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-wait"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Confirming Your Membership…</span>
        </button>
      );
    }

    if (isActiveDirect) {
      if (isProductWorks) {
        return (
          <div className="space-y-2">
            <div className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-sm font-semibold flex items-center justify-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ProductWorksPro Active</span>
            </div>
            {hasBillingPortal && (
              <button
                type="button"
                onClick={onManageBilling}
                disabled={isLoading}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-primary text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>Manage Subscription</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      }

      return (
        <button
          type="button"
          onClick={onManageBilling}
          disabled={isLoading || !hasBillingPortal}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Opening Billing…</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Manage Subscription</span>
            </>
          )}
        </button>
      );
    }

    if (isCoveredByBundle) {
      return (
        <div className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300 text-sm font-semibold flex items-center justify-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Included in Your Membership</span>
        </div>
      );
    }

    if (plan.availabilityStatus === "coming_soon" || !plan.purchasable) {
      return (
        <button
          type="button"
          disabled
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-border-primary bg-bg-app text-text-muted text-sm font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Coming Soon</span>
        </button>
      );
    }

    if (!plan.checkoutReady) {
      return (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-border-primary bg-bg-app text-text-muted text-sm font-semibold flex items-center justify-center cursor-not-allowed"
          >
            Checkout Unavailable
          </button>
          {plan.checkoutUnavailableReason && (
            <p className="text-xs text-text-muted leading-snug">
              {plan.checkoutUnavailableReason}
            </p>
          )}
        </div>
      );
    }

    const checkoutInterval: "monthly" | "yearly" | "one_time" =
      plan.billingType === "one_time" ? "one_time" : isAnnualSelected ? "yearly" : "monthly";

    const isThreadsWorksPro = plan.id === "threadsworks-pro";
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => onCheckout(plan.id, checkoutInterval)}
          disabled={isLoading}
          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
            isBundle
              ? "bg-purple-600 hover:bg-purple-700 text-white"
              : "bg-slate-900 hover:bg-slate-800 dark:bg-purple-600 dark:hover:bg-purple-500 text-white"
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Opening Secure Checkout…</span>
            </>
          ) : (
            <span>{isThreadsWorksPro ? THREADSWORKS_PLAN_CONFIG.pro.ctaLabel : plan.ctaLabel}</span>
          )}
        </button>
        {isThreadsWorksPro && (
          <p className="text-[11px] text-text-muted leading-snug text-center">
            {THREADSWORKS_PLAN_CONFIG.pro.trialDisclosure}
          </p>
        )}
      </div>
    );
  };

  return (
    <article
      data-plan-id={plan.id}
      className={`rounded-2xl border p-5 sm:p-6 flex flex-col justify-between transition-colors ${
        isBundle
          ? "border-purple-400 dark:border-purple-500/70 bg-bg-card"
          : isActiveDirect || isCoveredByBundle
          ? "border-emerald-300/90 dark:border-emerald-800/70 bg-bg-card"
          : "border-border-primary bg-bg-card"
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold tracking-tight text-text-primary">
            {plan.name}
          </h3>
          {isActiveDirect && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
              Active
            </span>
          )}
          {!isActiveDirect && isCoveredByBundle && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
              Bundle Included
            </span>
          )}
          {!isActiveDirect && !isCoveredByBundle && isBundle && (
            <span className="text-xs font-semibold text-purple-700 dark:text-purple-400 shrink-0">
              Full Access
            </span>
          )}
        </div>

        <p className="mt-1.5 text-sm text-text-secondary leading-relaxed">
          {plan.description}
        </p>

        {/* Price display */}
        <div className="mt-5 flex items-baseline gap-1.5">
          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-text-primary tabular-nums">
            {formatUsd(displayCents)}
          </span>
          <span className="text-sm font-medium text-text-muted">{displayPeriod}</span>
        </div>

        {/* Billing interval selector ONLY on plans that offer Monthly + Annual (ThreadsWorks Pro) */}
        {plan.supportsAnnualOption && plan.monthlyCents && plan.annualCents && (
          <div className="mt-4 space-y-2">
            <div
              role="radiogroup"
              aria-label={`${plan.name} billing cycle`}
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-bg-app border border-border-primary"
            >
              <button
                type="button"
                role="radio"
                aria-checked={selectedInterval === "monthly"}
                onClick={() => setSelectedInterval("monthly")}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                  selectedInterval === "monthly"
                    ? "bg-bg-card text-text-primary border border-border-primary shadow-xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                Monthly · {formatUsd(plan.monthlyCents)}/mo
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={selectedInterval === "yearly"}
                onClick={() => setSelectedInterval("yearly")}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                  selectedInterval === "yearly"
                    ? "bg-purple-600 text-white"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                Annual · {formatUsd(plan.annualCents)}/yr
              </button>
            </div>
            {plan.annualSavingsCents && plan.annualSavingsCents > 0 && (
              <p className="text-xs font-medium text-purple-700 dark:text-purple-400 tabular-nums">
                Annual billing saves {formatUsd(plan.annualSavingsCents)}/year
                {plan.annualSavingsPercent ? ` (${plan.annualSavingsPercent}% off)` : ""}
              </p>
            )}
          </div>
        )}

        {/* Included features */}
        {plan.features.length > 0 && (
          <ul className="mt-5 pt-5 border-t border-border-primary/70 space-y-2.5 text-sm text-text-secondary">
            {plan.features.map((feature, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <Check
                  className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="leading-snug">{feature}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 pt-2">{renderAction()}</div>
    </article>
  );
};
