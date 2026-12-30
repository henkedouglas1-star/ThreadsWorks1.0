import React from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";
import { getUsageThresholdLevel } from "../../config/upgradeRegistry";

export interface UsageIndicatorProps {
  appId?: string;
  label?: string;
  used?: number;
  limit?: number;
  isUnlimited?: boolean;
  resetDateIso?: string;
  compact?: boolean;
  entryPoint?: string;
}

export function UsageIndicator({
  appId = "threadsworks",
  label = "Content Generation",
  used: propUsed,
  limit: propLimit,
  isUnlimited: propUnlimited,
  resetDateIso: propResetDate,
  compact = false,
  entryPoint = "usage_indicator"
}: UsageIndicatorProps) {
  const ctx = useOptionalAppEntitlements();
  const usage = ctx?.usage;

  const isUnlimited =
    propUnlimited ??
    Boolean(
      usage?.isUnlimited ||
      ctx?.entitlements?.isProSubscriber ||
      ctx?.entitlements?.isBundleSubscriber ||
      ctx?.entitlements?.isOwner
    );

  // Never render upgrade pressure for users who already have unlimited access
  if (isUnlimited) return null;

  const used = Math.max(0, propUsed ?? usage?.postsUsed ?? 0);
  const limit = Math.max(1, propLimit ?? usage?.postsLimit ?? ctx?.freeAllowances.aiGenerationsPerMonth ?? 15);
  const remaining = Math.max(0, limit - used);
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const threshold = getUsageThresholdLevel(pct, false);
  const resetDateIso = propResetDate ?? usage?.resetDateIso;

  const barColor =
    threshold === "reached"
      ? "bg-rose-500"
      : threshold === "recommend"
        ? "bg-amber-500"
        : threshold === "awareness"
          ? "bg-indigo-500"
          : "bg-violet-500";

  const handleOpenUpgrade = () => {
    ctx?.openUpgradeModal({
      appId,
      reason: threshold === "reached" ? "limit_reached" : "voluntary",
      entryPoint
    });
  };

  if (compact) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 px-3 py-2 text-xs">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-zinc-200 truncate">{label}</span>
            <span className="font-mono text-slate-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
              {used} of {limit} used
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${barColor}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        {(threshold === "recommend" || threshold === "reached") && ctx && (
          <button
            type="button"
            onClick={handleOpenUpgrade}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
          >
            <span>{threshold === "reached" ? "Unlock Pro" : "Upgrade"}</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            {label}
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {used} of {limit} used
            <span className="ml-2 text-xs font-medium text-slate-500 dark:text-zinc-400">
              ({remaining} remaining{resetDateIso ? ` · resets ${new Date(resetDateIso).toLocaleDateString()}` : ""})
            </span>
          </p>
        </div>

        {ctx && (
          <button
            type="button"
            onClick={handleOpenUpgrade}
            className={`inline-flex items-center gap-1.5 min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              threshold === "reached"
                ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
                : "border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Upgrade for Unlimited Access</span>
          </button>
        )}
      </div>

      <div
        className="h-2 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuenow={used}
        aria-valuemin={0}
        aria-valuemax={limit}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {threshold === "awareness" && (
        <p className="text-xs text-slate-600 dark:text-zinc-400">
          You&apos;ve created {used} posts this month ({remaining} left in your Free allowance).
        </p>
      )}
      {threshold === "recommend" && (
        <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
          You&apos;re close to your monthly Free limit ({remaining} remaining). Upgrade to Pro anytime for unlimited generations.
        </p>
      )}
      {threshold === "reached" && (
        <p className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
          You&apos;ve used all {limit} free generations this month. Upgrade to Pro to keep creating immediately.
        </p>
      )}
    </div>
  );
}
