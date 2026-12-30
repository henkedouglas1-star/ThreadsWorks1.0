import React from "react";
import { Lock, Sparkles } from "lucide-react";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";

export interface FeatureGateProps {
  appId: string;
  featureId: string;
  featureName: string;
  featureDescription: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  entryPoint?: string;
}

/**
 * Reusable server-authoritative feature gate.
 * Entitled users see children immediately with zero upgrade clutter.
 * Non-entitled users see a clear outcome-focused unlock card that opens UpgradeModal
 * without unmounting surrounding drafts or state.
 */
export function FeatureGate({
  appId,
  featureId,
  featureName,
  featureDescription,
  children,
  fallback,
  entryPoint = "feature_gate"
}: FeatureGateProps) {
  const ctx = useOptionalAppEntitlements();
  const hasAccess = ctx ? ctx.hasAccess(appId) : false;

  if (hasAccess) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  const cfg = ctx?.getAppConfig(appId);

  return (
    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/20 p-5 sm:p-6 space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Unlock {featureName}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
            {featureDescription}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() =>
            ctx?.openUpgradeModal({
              appId,
              featureId,
              featureName,
              featureDescription,
              reason: "premium_feature",
              entryPoint
            })
          }
          className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm cursor-pointer"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Unlock This Feature</span>
        </button>
        {cfg && (
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Included in {cfg.proPlanName} ({cfg.monthlyPriceLabel}) & ContentPaysBundle
          </span>
        )}
      </div>
    </div>
  );
}
