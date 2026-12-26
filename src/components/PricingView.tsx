import React, { useState, useEffect, useCallback, useRef, memo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { auth } from "../firebase";
import { THREADSWORKS_PLAN_CONFIG } from "../config/threadsWorksPlans";
import {
  CommerceClientError,
  fetchCheckoutSessionStatus,
  fetchCommerceSummary,
  fetchPublicCommerceCatalog,
  openBillingPortal,
  startPlanCheckout,
} from "../services/commerceClient";
import { PlanCard } from "./commerce/PlanCard";
import { ActiveSubscriptionCard } from "./commerce/ActiveSubscriptionCard";
import { PurchaseHistoryList } from "./commerce/PurchaseHistoryList";
import type {
  CommerceAccountSnapshot,
  CommercePlanDefinition,
} from "../types/commerce";

interface PricingViewProps {
  subscriptionStatus?: string;
}

const PricingView = memo(function PricingView({ subscriptionStatus }: PricingViewProps) {
  const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
  const [summary, setSummary] = useState<CommerceAccountSnapshot | null>(null);
  const [publicPlans, setPublicPlans] = useState<CommercePlanDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkoutPlanId, setCheckoutPlanId] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "success" | "warning";
    message: string;
    confirmingPlanId?: string | null;
  } | null>(null);

  useEffect(() => {
    return auth.onAuthStateChanged((u) => setCurrentUser(u));
  }, []);

  const loadCommerceData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);

    try {
      if (auth.currentUser) {
        const data = await fetchCommerceSummary();
        setSummary(data);
        setPublicPlans(data.plans);
      } else {
        const catalog = await fetchPublicCommerceCatalog();
        setPublicPlans(catalog.plans);
        setSummary(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to load subscription details. Please refresh and try again.";
      setErrorMsg(msg);
      // Still attempt public catalog fallback so available plans remain visible
      try {
        const catalog = await fetchPublicCommerceCatalog();
        setPublicPlans(catalog.plans);
      } catch {
        // Keep primary error visible
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCommerceData(false);
  }, [currentUser, loadCommerceData]);

  // Handle return from Stripe Checkout — NEVER grant access from URL params alone.
  // Poll server-verified checkout session status until webhook confirmation completes.
  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get("checkout");
    const sessionId = params.get("session_id");
    const planParam = params.get("plan");

    if (checkoutState === "cancel" || checkoutState === "cancelled") {
      setStatusNotice({
        tone: "info",
        message: "Checkout was canceled. No charges were made.",
      });
      return;
    }

    if (checkoutState !== "success" || !sessionId) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 8;

    const pollStatus = async () => {
      attempts += 1;
      try {
        const result = await fetchCheckoutSessionStatus(sessionId);
        if (cancelled) return;

        if (result.status === "confirmed" && result.active) {
          setStatusNotice({
            tone: "success",
            message: "Your membership has been verified and activated.",
            confirmingPlanId: null,
          });
          await loadCommerceData(true);
          return;
        }

        if (result.status === "failed") {
          setStatusNotice({
            tone: "warning",
            message: result.message,
            confirmingPlanId: null,
          });
          return;
        }

        setStatusNotice({
          tone: "info",
          message: "Confirming Your Membership… Access unlocks automatically once Stripe payment verification completes.",
          confirmingPlanId: result.planId || planParam,
        });

        if (attempts < maxAttempts) {
          setTimeout(pollStatus, 2500);
        }
      } catch {
        if (!cancelled && attempts < maxAttempts) {
          setTimeout(pollStatus, 3000);
        }
      }
    };

    setStatusNotice({
      tone: "info",
      message: "Confirming Your Membership…",
      confirmingPlanId: planParam,
    });
    void pollStatus();

    return () => {
      cancelled = true;
    };
  }, [currentUser, loadCommerceData]);

  const trialAutoResumeRef = useRef(false);

  const handleCheckout = useCallback(async (
    planId: string,
    billingInterval: "monthly" | "yearly" | "one_time"
  ) => {
    setErrorMsg(null);
    setCheckoutPlanId(planId);
    try {
      await startPlanCheckout({
        planId,
        billingInterval,
        returnPath: "/pricing",
      });
    } catch (err) {
      if (err instanceof CommerceClientError && err.code === "ALREADY_SUBSCRIBED") {
        setStatusNotice({ tone: "info", message: err.message });
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Unable to open Stripe Checkout right now. Please try again."
        );
      }
      setCheckoutPlanId(null);
    }
  }, []);

  // Automatically resume intended Pro trial checkout after login/signup for eligible Free users
  useEffect(() => {
    if (!currentUser || loading || trialAutoResumeRef.current) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("start_trial") !== "pro") return;

    trialAutoResumeRef.current = true;
    const rawInterval = (params.get("interval") || "monthly").toLowerCase();
    const billingInterval: "monthly" | "yearly" =
      rawInterval === "annual" || rawInterval === "yearly" ? "yearly" : "monthly";

    // Clean start_trial param immediately so refresh never re-triggers checkout
    params.delete("start_trial");
    params.delete("interval");
    const cleanSearch = params.toString();
    window.history.replaceState(null, "", cleanSearch ? `${window.location.pathname}?${cleanSearch}` : window.location.pathname);

    const ent = summary?.entitlements;
    const alreadyPro = Boolean(
      ent?.isProSubscriber ||
      ent?.isBundleSubscriber ||
      ent?.isOwner ||
      (ent?.activePlanIds || []).includes("threadsworks-pro")
    );

    if (alreadyPro) {
      setStatusNotice({
        tone: "info",
        message: "You already have active ThreadsWorks Pro access. Use Manage Subscription below to manage your plan.",
      });
      return;
    }

    const activePlans = summary?.plans?.length ? summary.plans : publicPlans;
    const proPlan = activePlans.find((p) => p.id === "threadsworks-pro");
    if (proPlan?.checkoutReady) {
      void handleCheckout("threadsworks-pro", billingInterval);
    }
  }, [currentUser, loading, summary, publicPlans, handleCheckout]);

  const handleManageBilling = async () => {
    setErrorMsg(null);
    setPortalLoading(true);
    try {
      await openBillingPortal("/pricing");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to open Stripe Billing Portal. Please try again."
      );
      setPortalLoading(false);
    }
  };

  const plans = summary?.plans?.length ? summary.plans : publicPlans;
  const subscriptions = summary?.subscriptions ?? [];
  const purchases = summary?.purchases ?? [];
  const entitlements = summary?.entitlements;
  const activePlanIds = entitlements?.activePlanIds ?? [];
  const isBundleSubscriber = Boolean(entitlements?.isBundleSubscriber);
  const hasPaidSubscriptions = subscriptions.some((s) => s.active) || activePlanIds.length > 0;
  const hasBillingPortal = Boolean(summary?.hasBillingPortal);
  const freeAllowances = summary?.freeAllowances ?? {
    aiGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
    scheduledPostsPerDay: THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay,
    productWorksGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth,
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 space-y-10">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border-primary pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
            Manage Your Subscriptions
          </h1>
          <p className="text-sm sm:text-base text-text-secondary leading-relaxed">
            Manage your memberships, discover available applications, and unlock the tools you need to build your creator business.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasBillingPortal && (
            <button
              type="button"
              onClick={handleManageBilling}
              disabled={portalLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {portalLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Opening Billing…</span>
                </>
              ) : (
                <>
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>Manage Billing</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadCommerceData(true)}
            disabled={refreshing || loading}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-primary text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Checkout confirmation or info notice */}
      {statusNotice && (
        <div
          role="status"
          className={`rounded-2xl border p-4 flex items-start gap-3 text-sm ${
            statusNotice.tone === "success"
              ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
              : statusNotice.tone === "warning"
              ? "border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200"
              : "border-purple-300 dark:border-purple-800 bg-purple-50/60 dark:bg-purple-950/25 text-purple-950 dark:text-purple-200"
          }`}
        >
          {statusNotice.tone === "success" ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : statusNotice.confirmingPlanId ? (
            <Loader2 className="h-5 w-5 shrink-0 mt-0.5 animate-spin text-purple-600 dark:text-purple-400" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-purple-600 dark:text-purple-400" aria-hidden="true" />
          )}
          <p className="leading-snug font-medium">{statusNotice.message}</p>
        </div>
      )}

      {/* Actionable error banner */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30 p-4 flex items-start gap-3 text-sm text-rose-900 dark:text-rose-200"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Billing Action Notice</p>
            <p className="leading-snug">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Overlapping subscription guidance (never auto-cancels) */}
      {summary?.overlapWarning && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950 dark:text-amber-200"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <p className="leading-snug">{summary.overlapWarning.message}</p>
          </div>
          {hasBillingPortal && (
            <button
              type="button"
              onClick={handleManageBilling}
              disabled={portalLoading}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-400 dark:border-amber-700 bg-white dark:bg-zinc-900 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:bg-amber-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Review in Manage Billing
            </button>
          )}
        </div>
      )}

      {/* ================================================================
          SECTION 1: Your Subscriptions
         ================================================================ */}
      <section aria-labelledby="section-your-subscriptions" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="section-your-subscriptions"
              className="text-xl font-bold tracking-tight text-text-primary"
            >
              Your Subscriptions
            </h2>
            <p className="text-sm text-text-secondary">
              Verified memberships and active billing details linked to your account.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-border-primary bg-bg-card p-6 flex items-center gap-3 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-purple-600 dark:text-purple-400" aria-hidden="true" />
            <span>Loading your subscriptions…</span>
          </div>
        ) : subscriptions.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subscriptions.map((sub) => (
              <ActiveSubscriptionCard
                key={sub.subscriptionId}
                subscription={sub}
                portalLoading={portalLoading}
                onManageBilling={handleManageBilling}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-border-primary bg-bg-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-purple-600 dark:text-purple-400" aria-hidden="true" />
                <h3 className="text-base font-bold text-text-primary">
                  {subscriptionStatus === "active" && !summary
                    ? "Active Membership"
                    : "Free Membership"}
                </h3>
              </div>
              <p className="text-sm text-text-secondary tabular-nums">
                Includes {freeAllowances.aiGenerationsPerMonth} AI generations/month,{" "}
                {freeAllowances.scheduledPostsPerDay} scheduled posts/day, and{" "}
                {freeAllowances.productWorksGenerationsPerMonth} monthly ProductWorks generation.
              </p>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <p className="text-2xl font-extrabold text-text-primary tabular-nums">$0</p>
              <p className="text-xs text-text-muted">Current Plan</p>
            </div>
          </div>
        )}
      </section>

      {/* ================================================================
          SECTION 2: Available Plans
         ================================================================ */}
      <section aria-labelledby="section-available-plans" className="space-y-4">
        <div>
          <h2
            id="section-available-plans"
            className="text-xl font-bold tracking-tight text-text-primary"
          >
            Available Plans
          </h2>
          <p className="text-sm text-text-secondary">
            Choose individual applications or upgrade to ContentPaysBundle for unified access.
          </p>
        </div>

        {loading && plans.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 rounded-2xl border border-border-primary bg-bg-card animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {plans.map((plan) => {
              const isDirect = activePlanIds.includes(plan.id);
              const coveredByBundle =
                !isDirect && isBundleSubscriber && plan.bundleEligible && plan.id !== "contentpaysbundle";
              const isConfirming = statusNotice?.confirmingPlanId === plan.id;

              return (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  isCurrentFreePlan={plan.id === "free" && !hasPaidSubscriptions}
                  isActiveDirect={isDirect}
                  isCoveredByBundle={coveredByBundle}
                  isConfirming={isConfirming}
                  isLoading={checkoutPlanId === plan.id || (isDirect && portalLoading)}
                  hasBillingPortal={hasBillingPortal}
                  onCheckout={handleCheckout}
                  onManageBilling={handleManageBilling}
                />
              );
            })}
          </div>
        )}

        <p className="text-xs text-text-muted">
          All payments are processed securely by Stripe. Membership access is activated automatically after server-verified payment confirmation.
        </p>
      </section>

      {/* ================================================================
          SECTION 3: Your Purchases
         ================================================================ */}
      <section aria-labelledby="section-your-purchases" className="space-y-4">
        <div>
          <h2
            id="section-your-purchases"
            className="text-xl font-bold tracking-tight text-text-primary"
          >
            Your Purchases
          </h2>
          <p className="text-sm text-text-secondary">
            Verified billing records, receipts, and entitlements associated with your account.
          </p>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-border-primary bg-bg-card p-6 flex items-center gap-3 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-purple-600 dark:text-purple-400" aria-hidden="true" />
            <span>Loading purchase history…</span>
          </div>
        ) : (
          <PurchaseHistoryList purchases={purchases} />
        )}
      </section>
    </div>
  );
});

export default PricingView;
