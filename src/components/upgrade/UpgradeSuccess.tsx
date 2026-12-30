import React from "react";
import { ArrowRight, Check, CheckCircle2, Loader2, AlertTriangle } from "lucide-react";
import { getAppUpgradeConfig } from "../../config/upgradeRegistry";
import { UPGRADE_RETURN_CONTEXT_KEY, type UpgradeReturnContext } from "../../context/AppEntitlementContext";

export interface UpgradeSuccessProps {
  status: "pending" | "confirmed" | "failed" | "cancelled";
  planId?: string | null;
  message?: string;
  onContinue?: (returnPath: string) => void;
  onRetryCheck?: () => void;
}

export function readStoredUpgradeReturnContext(): UpgradeReturnContext | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(UPGRADE_RETURN_CONTEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UpgradeReturnContext;
    return parsed?.returnPath ? parsed : null;
  } catch {
    return null;
  }
}

export function UpgradeSuccess({
  status,
  planId,
  message,
  onContinue,
  onRetryCheck
}: UpgradeSuccessProps) {
  const returnCtx = readStoredUpgradeReturnContext();
  const appCfg = getAppUpgradeConfig(
    planId === "app-productworks" ? "productworks" : returnCtx?.appId || "threadsworks"
  );
  const planTitle =
    planId === "contentpaysbundle"
      ? "ContentPaysBundle"
      : planId === "contentpaysclub"
        ? "ContentPaysClub"
        : appCfg.proPlanName;

  if (status === "pending") {
    return (
      <div
        role="status"
        className="rounded-2xl border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50/80 dark:bg-indigo-950/30 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-950 dark:text-white">
              Confirming Your Membership…
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300">
              {message || "We are verifying your Stripe payment confirmation. Your access unlocks automatically once verified."}
            </p>
          </div>
        </div>
        {onRetryCheck && (
          <button
            type="button"
            onClick={onRetryCheck}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-indigo-300 dark:border-indigo-500/40 bg-white dark:bg-zinc-900 text-xs font-bold text-indigo-700 dark:text-indigo-300 shrink-0 cursor-pointer"
          >
            Check Again
          </button>
        )}
      </div>
    );
  }

  if (status === "failed" || status === "cancelled") {
    return (
      <div
        role="status"
        className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/30 p-5 flex items-start gap-3"
      >
        <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-amber-950 dark:text-amber-100">
            {status === "cancelled" ? "Checkout Canceled" : "Payment Confirmation Incomplete"}
          </h3>
          <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            {message ||
              (status === "cancelled"
                ? "Checkout was canceled and no charges were made. Your existing drafts and account remain intact."
                : "Your payment has not completed yet. No premium access was granted—please try again or check your payment method.")}
          </p>
        </div>
      </div>
    );
  }

  const targetPath =
    returnCtx?.returnPath && !returnCtx.returnPath.startsWith("/pricing")
      ? returnCtx.returnPath
      : "/create";

  return (
    <div
      role="status"
      data-testid="upgrade-success-card"
      className="rounded-2xl border border-emerald-300 dark:border-emerald-500/40 bg-gradient-to-br from-emerald-50 via-white to-indigo-50/50 dark:from-emerald-950/40 dark:via-zinc-900 dark:to-indigo-950/30 p-5 sm:p-6 space-y-4 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-950 dark:text-white">
            Welcome to {planTitle}!
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Your premium tools are verified and ready.
          </p>
        </div>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {appCfg.premiumFeatures.slice(0, 4).map((feat) => (
          <li key={feat} className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-zinc-200">
            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{feat}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => {
            try {
              sessionStorage.removeItem(UPGRADE_RETURN_CONTEXT_KEY);
            } catch {
              // Non-fatal
            }
            if (onContinue) onContinue(targetPath);
            else window.location.assign(targetPath);
          }}
          className="inline-flex items-center gap-2 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white shadow-sm cursor-pointer"
        >
          <span>Continue Creating</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
