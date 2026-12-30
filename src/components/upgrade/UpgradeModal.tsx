import React, { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Sparkles, X } from "lucide-react";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";
import { shouldRecommendBundle } from "../../config/upgradeRegistry";
import { THREADSWORKS_PLAN_CONFIG } from "../../config/threadsWorksPlans";
import { APP_HUB_ICON_MAP } from "../apphub/AppHubIconTile";

export interface UpgradeModalProps {
  onNavigateToPricing?: (appId?: string) => void;
}

/**
 * Global contextual UpgradeModal.
 * Opens over the active workspace without unmounting drafts, uploads, or inputs.
 * Mobile-Safari-safe scrollable sheet with Escape close & >=44px touch targets.
 */
export function UpgradeModal({ onNavigateToPricing }: UpgradeModalProps) {
  const ctx = useOptionalAppEntitlements();
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const modalState = ctx?.modalState ?? null;

  useEffect(() => {
    if (!modalState) {
      setCheckoutBusy(false);
      setErrorMsg(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") ctx?.closeUpgradeModal(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalState, ctx]);

  if (!ctx || !modalState) return null;

  const appCfg = ctx.getAppConfig(modalState.appId);
  const Icon = APP_HUB_ICON_MAP[appCfg.icon] || Sparkles;
  const recommendBundle = shouldRecommendBundle(ctx.entitlements, modalState.entryPoint || modalState.reason);
  const targetPlanId = modalState.reason === "bundle" || recommendBundle ? "contentpaysbundle" : appCfg.planId;
  const livePlan = ctx.plans.find((p) => p.id === targetPlanId);
  const isCheckoutReady = Boolean(livePlan?.checkoutReady);

  const isLimit = modalState.reason === "limit_reached";
  const isFeature = modalState.reason === "premium_feature" && Boolean(modalState.featureName);

  const headline = isFeature
    ? `Unlock ${modalState.featureName}`
    : isLimit
      ? appCfg.limitModalHeadline
      : modalState.reason === "bundle"
        ? "One Membership. Your Entire Creator Business."
        : appCfg.upgradeHeadline;

  const description = isFeature
    ? modalState.featureDescription ||
      `Upgrade to ${appCfg.proPlanName} to unlock ${modalState.featureName} and keep your creator workflow moving.`
    : isLimit
      ? appCfg.limitModalDescription
      : appCfg.primaryOutcome;

  const primaryCta = isFeature
    ? "Unlock This Feature"
    : isLimit
      ? appCfg.limitModalPrimaryCta
      : targetPlanId === "contentpaysbundle"
        ? "Unlock the Full Bundle"
        : appCfg.planId === "threadsworks-pro"
          ? THREADSWORKS_PLAN_CONFIG.pro.ctaLabel
          : appCfg.upgradeButtonLabel;

  const handlePrimaryCheckout = async () => {
    setErrorMsg(null);
    if (!isCheckoutReady) {
      ctx.closeUpgradeModal(false);
      onNavigateToPricing?.(appCfg.appId);
      return;
    }
    setCheckoutBusy(true);
    try {
      await ctx.startCheckoutForPlan({
        planId: targetPlanId,
        billingInterval: "monthly",
        appId: appCfg.appId,
        featureId: modalState.featureId,
        entryPoint: modalState.entryPoint || modalState.reason || "upgrade_modal"
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to start Stripe checkout right now.");
      setCheckoutBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      onClick={() => ctx.closeUpgradeModal(true)}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl max-h-[90dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {targetPlanId === "contentpaysbundle" ? "ContentPaysBundle · $100/month" : `${appCfg.proPlanName} · ${appCfg.monthlyPriceLabel}`}
                </p>
                <h2
                  id="upgrade-modal-title"
                  className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white"
                >
                  {headline}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => ctx.closeUpgradeModal(true)}
              aria-label="Close upgrade modal"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
            {description}
          </p>

          {/* Actual Server-Authoritative Usage Context */}
          {ctx.usage && !ctx.usage.isUnlimited && appCfg.appId === "threadsworks" && (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700 dark:text-zinc-300">
                  Monthly Free Usage
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {ctx.usage.postsUsed} of {ctx.usage.postsLimit} used ({ctx.usage.postsRemaining} remaining)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${ctx.usage.postsRemaining <= 0 ? "bg-rose-500" : "bg-indigo-500"}`}
                  style={{ width: `${ctx.usage.postsPercentage}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Free monthly allowance resets on{" "}
                <strong className="text-slate-700 dark:text-zinc-200">
                  {new Date(ctx.usage.resetDateIso).toLocaleDateString()}
                </strong>
                . Your current draft stays safe while you decide.
              </p>
            </div>
          )}

          {/* Overlap Warning when upgrading to Bundle with active individual plans */}
          {targetPlanId === "contentpaysbundle" && ctx.subscriptions.some((s) => s.active && s.planId !== "contentpaysbundle") && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                You have an existing individual subscription. We never cancel subscriptions automatically—after activating the bundle, review your individual plan in Manage Billing to avoid overlapping charges.
              </span>
            </div>
          )}

          {/* Relevant Premium Benefits */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              What upgrading unlocks
            </p>
            <ul className="space-y-2">
              {appCfg.premiumFeatures.slice(0, 5).map((feat) => (
                <li
                  key={feat}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-200"
                >
                  <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={checkoutBusy}
              onClick={handlePrimaryCheckout}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 px-4 py-3 text-sm font-bold text-white shadow-md cursor-pointer disabled:opacity-50"
            >
              {checkoutBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{primaryCta}</span>
            </button>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => ctx.closeUpgradeModal(true)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer"
              >
                Maybe Later
              </button>
              {onNavigateToPricing && (
                <button
                  type="button"
                  onClick={() => {
                    ctx.closeUpgradeModal(false);
                    onNavigateToPricing(appCfg.appId);
                  }}
                  className="min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Compare All Plans →
                </button>
              )}
            </div>

            {appCfg.planId === "threadsworks-pro" && targetPlanId === "threadsworks-pro" && (
              <p className="text-[11px] text-center text-slate-500 dark:text-zinc-400">
                {THREADSWORKS_PLAN_CONFIG.pro.shortTrialDisclosure}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
