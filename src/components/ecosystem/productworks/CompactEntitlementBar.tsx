import React from "react";
import { ShieldCheck } from "lucide-react";
import type { ProductWorksEntitlementStatus } from "../../../types/productworks";

export interface CompactEntitlementBarProps {
  entitlement: ProductWorksEntitlementStatus | null;
  checkoutBusy: boolean;
  onUpgrade: () => void;
  showUpgradeAction?: boolean;
}

export function CompactEntitlementBar({
  entitlement,
  checkoutBusy,
  onUpgrade,
  showUpgradeAction = true,
}: CompactEntitlementBarProps) {
  if (!entitlement) return null;

  const summaryText = entitlement.isPro
    ? entitlement.isBundle
      ? "Included in Your Membership · ContentPaysBundle active"
      : "ProductWorksPro Active · Full product creation & exports"
    : entitlement.canGenerate
    ? `Free plan · ${entitlement.remainingFreeGenerations ?? 1} of ${entitlement.freeGenerationsLimit} monthly product available`
    : entitlement.reason ||
      "Monthly free product limit reached · Existing products remain editable and downloadable";

  const showCta = showUpgradeAction && !entitlement.isPro;

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 px-3.5 rounded-xl border text-xs sm:text-sm ${
        entitlement.canGenerate
          ? "border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 text-slate-700 dark:text-zinc-300"
          : "border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldCheck
          className={`h-4 w-4 shrink-0 ${
            entitlement.canGenerate
              ? "text-purple-600 dark:text-purple-400"
              : "text-amber-600 dark:text-amber-400"
          }`}
          aria-hidden="true"
        />
        <span className="leading-snug tabular-nums">{summaryText}</span>
      </div>
      {showCta && (
        <button
          type="button"
          disabled={checkoutBusy}
          onClick={onUpgrade}
          className="self-start sm:self-auto min-h-[44px] px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
        >
          {checkoutBusy ? "Opening Secure Checkout…" : "Get ProductWorksPro $9/month"}
        </button>
      )}
    </div>
  );
}
