import React from "react";
import { CreditCard, Sparkles } from "lucide-react";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";
import { detectDeviceCategory, trackEvent } from "../../utils/analytics";

export interface UpgradeButtonProps {
  appId?: string;
  featureId?: string;
  featureName?: string;
  entryPoint?: string;
  label?: string;
  variant?: "primary" | "secondary" | "subtle";
  size?: "sm" | "md";
  hideWhenEntitled?: boolean;
  className?: string;
  onManageFallback?: () => void;
}

export function UpgradeButton({
  appId = "threadsworks",
  featureId,
  featureName,
  entryPoint = "upgrade_button",
  label,
  variant = "primary",
  size = "md",
  hideWhenEntitled = false,
  className = "",
  onManageFallback
}: UpgradeButtonProps) {
  const ctx = useOptionalAppEntitlements();
  const entitled = ctx ? ctx.hasAccess(appId) : false;

  if (entitled && hideWhenEntitled) return null;

  const cfg = ctx?.getAppConfig(appId);

  const handleClick = () => {
    if (entitled) {
      if (onManageFallback) {
        onManageFallback();
      } else if (ctx?.hasBillingPortal) {
        void ctx.openManageBilling();
      }
      return;
    }

    trackEvent("upgrade_cta_clicked", {
      application_id: appId,
      feature_id: featureId,
      entry_point: entryPoint,
      selected_plan: cfg?.planId,
      device_category: detectDeviceCategory()
    });

    ctx?.openUpgradeModal({
      appId,
      featureId,
      featureName,
      reason: featureId ? "premium_feature" : "voluntary",
      entryPoint
    });
  };

  const sizeClass =
    size === "sm"
      ? "min-h-[36px] px-3 py-1.5 text-xs rounded-xl"
      : "min-h-[44px] px-4 py-2.5 text-sm rounded-xl";

  const variantClass = entitled
    ? "border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800"
    : variant === "primary"
      ? "bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-sm"
      : variant === "secondary"
        ? "border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
        : "text-indigo-600 dark:text-indigo-400 hover:underline px-1";

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-1.5 font-bold transition-all cursor-pointer ${sizeClass} ${variantClass} ${className}`}
    >
      {entitled ? (
        <>
          <CreditCard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Manage Subscription</span>
        </>
      ) : (
        <>
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label || cfg?.upgradeButtonLabel || "Upgrade to Pro"}</span>
        </>
      )}
    </button>
  );
}
