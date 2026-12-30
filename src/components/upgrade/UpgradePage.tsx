import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { auth } from "../../firebase";
import { THREADSWORKS_PLAN_CONFIG } from "../../config/threadsWorksPlans";
import {
  getAppUpgradeConfig,
  getBundleEcosystemGroups,
  shouldRecommendBundle
} from "../../config/upgradeRegistry";
import {
  CommerceClientError,
  fetchCheckoutSessionStatus,
  fetchCommerceSummary,
  fetchPublicCommerceCatalog,
  openBillingPortal,
  startPlanCheckout
} from "../../services/commerceClient";
import {
  detectDeviceCategory,
  trackAddPaymentInfo,
  trackBeginCheckout,
  trackEvent,
  trackTrialEvent,
  trackVerifiedPurchase
} from "../../utils/analytics";
import { PricingCard } from "./PricingCard";
import { PlanComparison } from "./PlanComparison";
import { UpgradeSuccess } from "./UpgradeSuccess";
import { BillingManagement } from "./BillingManagement";
import { SubscriptionStatus } from "./SubscriptionStatus";
import type {
  CommerceAccountSnapshot,
  CommercePlanDefinition
} from "../../types/commerce";

export interface UpgradePageProps {
  /** Optional focused application ID (e.g. "threadsworks", "productworks") */
  contextAppId?: string | null;
  subscriptionStatus?: string;
  onContinueToPath?: (path: string) => void;
  sectionCopy?: {
    managementHeading?: string;
    managementDescription?: string;
    sections?: {
      subscriptions?: string;
      plans?: string;
      purchases?: string;
    };
  };
}

export function UpgradePage({
  contextAppId,
  subscriptionStatus: _subscriptionStatus,
  onContinueToPath,
  sectionCopy
}: UpgradePageProps) {
  const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
  const [summary, setSummary] = useState<CommerceAccountSnapshot | null>(null);
  const [publicPlans, setPublicPlans] = useState<CommercePlanDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkoutPlanId, setCheckoutPlanId] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    status: "pending" | "confirmed" | "failed" | "cancelled";
    planId?: string | null;
    message?: string;
  } | null>(null);

  // Detect optional ?app= query context
  const resolvedAppId = useMemo(() => {
    if (contextAppId) return contextAppId;
    if (typeof window !== "undefined") {
      const fromUrl = new URLSearchParams(window.location.search).get("app");
      if (fromUrl) return fromUrl;
    }
    return "threadsworks";
  }, [contextAppId]);

  useEffect(() => {
    return auth.onAuthStateChanged((u) => setCurrentUser(u));
  }, []);

  // Track upgrade_viewed + pricing_viewed once per mount
  useEffect(() => {
    const props = {
      application_id: resolvedAppId,
      entry_point: "upgrade_page",
      device_category: detectDeviceCategory()
    };
    trackEvent("pricing_viewed", props);
    trackEvent("upgrade_viewed", props);
  }, [resolvedAppId]);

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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to load subscription details. Please refresh and try again."
      );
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

  // Server-verified post-checkout polling (NEVER grants access from URL params alone)
  const checkSessionOnce = useCallback(
    async (sessionId: string, planParam: string | null) => {
      const result = await fetchCheckoutSessionStatus(sessionId);
      if (result.status === "confirmed" && result.active) {
        setCheckoutBanner({
          status: "confirmed",
          planId: result.planId || planParam,
          message: "Your membership has been verified and activated."
        });
        trackEvent("checkout_completed", {
          application_id: resolvedAppId,
          selected_plan: result.planId || planParam || undefined,
          transaction_id: sessionId,
          verified_by_server: true,
          device_category: detectDeviceCategory()
        });
        trackEvent("subscription_activated", {
          application_id: resolvedAppId,
          selected_plan: result.planId || planParam || undefined,
          transaction_id: sessionId,
          verified_by_server: true,
          device_category: detectDeviceCategory()
        });
        if (result.isTrialStart) {
          trackTrialEvent("trial_started", {
            planId: result.planId || planParam || "threadsworks-pro",
            transactionId: sessionId,
            applicationId: resolvedAppId,
            entryPoint: "upgrade_page"
          });
        } else if (typeof result.amountPaidCents === "number" && result.amountPaidCents > 0) {
          trackVerifiedPurchase({
            transactionId: sessionId,
            value: Number((result.amountPaidCents / 100).toFixed(2)),
            currency: result.currency || "USD",
            planId: result.planId || planParam || "threadsworks-pro"
          });
        }
        await loadCommerceData(true);
        return true;
      }

      if (result.status === "failed") {
        setCheckoutBanner({
          status: "failed",
          planId: result.planId || planParam,
          message: result.message
        });
        return true;
      }

      setCheckoutBanner({
        status: "pending",
        planId: result.planId || planParam,
        message: "Confirming Your Membership… Access unlocks automatically once Stripe payment verification completes."
      });
      return false;
    },
    [loadCommerceData, resolvedAppId]
  );

  useEffect(() => {
    if (!currentUser || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get("checkout");
    const sessionId = params.get("session_id");
    const planParam = params.get("plan");

    if (checkoutState === "cancel" || checkoutState === "cancelled") {
      setCheckoutBanner({
        status: "cancelled",
        planId: planParam,
        message: "Checkout was canceled. No charges were made."
      });
      trackEvent("checkout_cancelled", {
        application_id: resolvedAppId,
        selected_plan: planParam || undefined,
        device_category: detectDeviceCategory()
      });
      return;
    }

    if (checkoutState !== "success" || !sessionId) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 8;

    const poll = async () => {
      attempts += 1;
      try {
        const done = await checkSessionOnce(sessionId, planParam);
        if (!cancelled && !done && attempts < maxAttempts) {
          setTimeout(poll, 2500);
        }
      } catch {
        if (!cancelled && attempts < maxAttempts) {
          setTimeout(poll, 3000);
        }
      }
    };

    setCheckoutBanner({
      status: "pending",
      planId: planParam,
      message: "Confirming Your Membership…"
    });
    void poll();
    return () => {
      cancelled = true;
    };
  }, [currentUser, checkSessionOnce, resolvedAppId]);

  const handleCheckout = useCallback(
    async (planId: string, billingInterval: "monthly" | "yearly" | "one_time") => {
      setErrorMsg(null);
      setCheckoutPlanId(planId);
      const props = {
        application_id: resolvedAppId,
        selected_plan: planId,
        plan_id: planId,
        entry_point: "upgrade_page",
        device_category: detectDeviceCategory()
      };
      trackEvent("plan_selected", props);
      if (planId === "contentpaysbundle") {
        trackEvent("bundle_upgrade_selected", props);
      }
      trackEvent("checkout_started", props);
      trackBeginCheckout({ planId, applicationId: resolvedAppId, entryPoint: "upgrade_page" });

      try {
        trackAddPaymentInfo({ planId, applicationId: resolvedAppId, entryPoint: "upgrade_page" });
        await startPlanCheckout({
          planId,
          billingInterval,
          returnPath: "/pricing"
        });
      } catch (err) {
        if (err instanceof CommerceClientError && err.code === "ALREADY_SUBSCRIBED") {
          setCheckoutBanner({
            status: "confirmed",
            planId,
            message: err.message
          });
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Unable to open Stripe Checkout right now. Please try again."
          );
        }
        setCheckoutPlanId(null);
      }
    },
    [resolvedAppId]
  );

  // Preserve ?start_trial=pro&interval=monthly|annual auto-resume after signup/login
  const trialAutoResumeRef = useRef(false);
  useEffect(() => {
    if (!currentUser || loading || trialAutoResumeRef.current) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("start_trial") !== "pro") return;

    trialAutoResumeRef.current = true;
    const rawInterval = (params.get("interval") || "monthly").toLowerCase();
    const billingInterval: "monthly" | "yearly" =
      rawInterval === "annual" || rawInterval === "yearly" ? "yearly" : "monthly";

    params.delete("start_trial");
    params.delete("interval");
    const cleanSearch = params.toString();
    window.history.replaceState(
      null,
      "",
      cleanSearch ? `${window.location.pathname}?${cleanSearch}` : window.location.pathname
    );

    const ent = summary?.entitlements;
    const alreadyPro = Boolean(
      ent?.isProSubscriber ||
        ent?.isBundleSubscriber ||
        ent?.isOwner ||
        (ent?.activePlanIds || []).includes("threadsworks-pro")
    );
    if (alreadyPro) {
      setCheckoutBanner({
        status: "confirmed",
        planId: "threadsworks-pro",
        message: "You already have active ThreadsWorks Pro access. Use Manage Billing below to manage your plan."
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
  const entitlements = summary?.entitlements ?? null;
  const activePlanIds = entitlements?.activePlanIds ?? [];
  const isBundleSubscriber = Boolean(entitlements?.isBundleSubscriber);
  const isOwner = Boolean(entitlements?.isOwner);
  const hasPaidSubscriptions = subscriptions.some((s) => s.active) || activePlanIds.length > 0;
  const hasBillingPortal = Boolean(summary?.hasBillingPortal);
  const usage = summary?.usage ?? null;
  const freeAllowances = summary?.freeAllowances ?? {
    aiGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
    scheduledPostsPerDay: THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay,
    productWorksGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth
  };

  const appConfig = useMemo(() => getAppUpgradeConfig(resolvedAppId, plans), [resolvedAppId, plans]);
  const bundleGroups = useMemo(() => getBundleEcosystemGroups(), []);
  const recommendBundle = shouldRecommendBundle(entitlements);

  const individualPlan = plans.find((p) => p.id === appConfig.planId) || plans.find((p) => p.id === "threadsworks-pro");
  const bundlePlan = plans.find((p) => p.id === "contentpaysbundle");
  const extraIndividualPlans = plans.filter(
    (p) =>
      p.id !== "free" &&
      p.id !== individualPlan?.id &&
      p.id !== "contentpaysbundle"
  );

  const isIndividualActive = Boolean(
    isOwner ||
      (individualPlan && activePlanIds.includes(individualPlan.id)) ||
      (individualPlan?.id === "threadsworks-pro" && entitlements?.isProSubscriber)
  );
  const isIndividualCoveredByBundle = Boolean(
    !isIndividualActive && isBundleSubscriber && individualPlan?.bundleEligible
  );
  const isBundleActive = Boolean(isOwner || isBundleSubscriber || activePlanIds.includes("contentpaysbundle"));

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-24 space-y-10 overflow-x-hidden">
      {/* Hero Header — Brand System V2 Ambient Mesh */}
      <header className="relative overflow-hidden rounded-3xl tw-surface-elevated tw-surface-mesh p-5 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-xs font-bold text-brand-text-strong">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ThreadsWorks & ContentPaysUs Memberships</span>
          </div>

          <div className="flex items-center gap-2">
            <SubscriptionStatus entitlements={entitlements} subscriptions={subscriptions} />
            {currentUser && (
              <button
                type="button"
                onClick={() => void loadCommerceData(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 min-h-[36px] rounded-xl border border-border-primary bg-bg-card px-3 py-1.5 text-xs font-semibold text-text-secondary hover:bg-bg-card-hover cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>

        <div className="max-w-3xl space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-text-primary">
            {resolvedAppId === "threadsworks"
              ? "Unlock More of What You Can Create."
              : appConfig.upgradeHeadline}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary leading-relaxed">
            Create faster, stay consistent, and grow your business with AI-powered tools built for creators.
          </p>
        </div>

        {/* Personalized Real Usage Accomplishment Banner (Zero Fabricated Metrics) */}
        {usage && usage.postsUsed > 0 && !usage.isUnlimited && (
          <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-gradient-to-r from-indigo-50/80 to-violet-50/60 dark:from-indigo-950/35 dark:to-violet-950/25 px-4 py-3 text-xs sm:text-sm text-slate-800 dark:text-zinc-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              You&apos;ve created <strong className="font-bold">{usage.postsUsed}</strong>{" "}
              {usage.postsUsed === 1 ? "post" : "posts"} this month ({usage.postsRemaining} free{" "}
              {usage.postsRemaining === 1 ? "generation" : "generations"} remaining). Upgrade to keep creating without interruption.
            </span>
          </div>
        )}
      </header>

      {/* Post-Checkout Verified Status / Success Banner */}
      {checkoutBanner && (
        <UpgradeSuccess
          status={checkoutBanner.status}
          planId={checkoutBanner.planId}
          message={checkoutBanner.message}
          onContinue={onContinueToPath}
          onRetryCheck={() => {
            const sid = new URLSearchParams(window.location.search).get("session_id");
            if (sid) void checkSessionOnce(sid, checkoutBanner.planId || null);
          }}
        />
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-2.5 text-sm text-rose-900 dark:text-rose-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ====================================================================
          3 PRIMARY SUBSCRIPTION OPTIONS (FREE | INDIVIDUAL PRO | BUNDLE)
         ==================================================================== */}
      <section aria-label="Primary Subscription Plans" className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {/* OPTION 1 — FREE */}
          <PricingCard
            id="free"
            badge="Starter"
            title="Free"
            subtitle="Start creating in your authentic voice with zero credit card required."
            priceMonthlyLabel="$0/month"
            features={[
              usage && !usage.isUnlimited
                ? `${usage.postsRemaining} of ${usage.postsLimit} free generated posts remaining this month`
                : `${freeAllowances.aiGenerationsPerMonth} generated posts per month`,
              `${freeAllowances.scheduledPostsPerDay} scheduled Threads posts per day`,
              `${freeAllowances.productWorksGenerationsPerMonth} free ProductWorks generation per month`,
              "Creator Profile & Shared Intelligence memory",
              "No credit card required"
            ]}
            ctaLabel="Continue for Free"
            isActive={!hasPaidSubscriptions && Boolean(currentUser)}
            onSelect={() => {
              if (onContinueToPath) onContinueToPath("/create");
              else window.location.assign("/create");
            }}
          />

          {/* OPTION 2 — INDIVIDUAL APPLICATION PRO (Primary Recommendation for Single-App Users) */}
          <PricingCard
            id={individualPlan?.id || appConfig.planId}
            badge={recommendBundle ? "Single App" : "Recommended"}
            recommended={!recommendBundle}
            title={individualPlan?.name || appConfig.proPlanName}
            subtitle={appConfig.primaryOutcome}
            priceMonthlyLabel={appConfig.monthlyPriceLabel}
            priceAnnualLabel={appConfig.annualPriceLabel}
            annualSavingsLabel={
              individualPlan?.annualSavingsPercent
                ? `Save ${individualPlan.annualSavingsPercent}% yearly`
                : undefined
            }
            trialBadge={appConfig.trialLabel}
            disclosureText={appConfig.trialDisclosure}
            features={appConfig.premiumFeatures}
            ctaLabel={
              individualPlan?.id === "threadsworks-pro"
                ? THREADSWORKS_PLAN_CONFIG.pro.ctaLabel
                : appConfig.upgradeButtonLabel
            }
            isActive={isIndividualActive}
            isCoveredByBundle={isIndividualCoveredByBundle}
            isLoading={checkoutPlanId === (individualPlan?.id || appConfig.planId) || (isIndividualActive && portalLoading)}
            disabled={Boolean(individualPlan && !individualPlan.checkoutReady)}
            disabledReason={individualPlan?.checkoutUnavailableReason}
            hasBillingPortal={hasBillingPortal}
            onSelect={(interval) =>
              void handleCheckout(individualPlan?.id || appConfig.planId, interval)
            }
            onManageBilling={handleManageBilling}
          />

          {/* OPTION 3 — CONTENTPAYSUS BUNDLE */}
          <PricingCard
            id="contentpaysbundle"
            badge={recommendBundle ? "Best Multi-App Value" : "Full Ecosystem"}
            recommended={recommendBundle}
            title="ContentPaysBundle"
            subtitle="One Membership. Your Entire Creator Business."
            priceMonthlyLabel={
              bundlePlan?.monthlyCents
                ? `$${Math.round(bundlePlan.monthlyCents / 100)}/month`
                : "$100/month"
            }
            features={[
              "Includes ThreadsWorks Pro, ProductWorks Pro & ContentPaysClub",
              "Access to all available ContentPaysUs applications under one bill",
              "Automatic access to new ecosystem apps as they launch",
              "Unified Shared Intelligence across every connected tool"
            ]}
            ctaLabel="Unlock the Full Bundle"
            isActive={isBundleActive}
            isLoading={checkoutPlanId === "contentpaysbundle" || (isBundleActive && portalLoading)}
            disabled={Boolean(bundlePlan && !bundlePlan.checkoutReady)}
            disabledReason={bundlePlan?.checkoutUnavailableReason}
            hasBillingPortal={hasBillingPortal}
            onSelect={() => void handleCheckout("contentpaysbundle", "monthly")}
            onManageBilling={handleManageBilling}
            footerSlot={
              <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Included Ecosystem Applications
                </p>
                <div className="space-y-2">
                  {bundleGroups.map((group) => (
                    <div key={group.category} className="space-y-1">
                      <p className="text-[11px] font-bold text-slate-800 dark:text-zinc-200">
                        {group.category}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {group.apps.map((app) => {
                          const isLive = app.availability === "Available";
                          return (
                            <span
                              key={app.id}
                              title={`${app.name} — ${app.availability}`}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                                isLive
                                  ? "border-emerald-200 dark:border-emerald-700/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                                  : "border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-slate-500 dark:text-zinc-400"
                              }`}
                            >
                              {isLive ? (
                                <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>{app.name} — {app.availability}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                  Available apps can be used today. In Development apps are included as they launch.
                </p>
              </div>
            }
          />
        </div>

        {/* Additional Individual Plans (e.g. ProductWorks Pro $9/mo, ContentPaysClub $29/mo) */}
        {extraIndividualPlans.length > 0 && (
          <div className="space-y-3 pt-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Additional Individual Memberships
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {extraIndividualPlans.map((plan) => {
                const isDirect = activePlanIds.includes(plan.id);
                const covered = !isDirect && isBundleSubscriber && plan.bundleEligible;
                return (
                  <PricingCard
                    key={plan.id}
                    id={plan.id}
                    badge={plan.category === "club" ? "Community & Training" : "Individual App"}
                    title={plan.name}
                    subtitle={plan.description}
                    priceMonthlyLabel={
                      plan.monthlyCents ? `$${Math.round(plan.monthlyCents / 100)}/month` : "$0"
                    }
                    features={plan.features}
                    ctaLabel={plan.ctaLabel || `Upgrade to ${plan.name}`}
                    isActive={isDirect}
                    isCoveredByBundle={covered}
                    isLoading={checkoutPlanId === plan.id || (isDirect && portalLoading)}
                    disabled={!plan.checkoutReady}
                    disabledReason={plan.checkoutUnavailableReason}
                    hasBillingPortal={hasBillingPortal}
                    onSelect={() => void handleCheckout(plan.id, "monthly")}
                    onManageBilling={handleManageBilling}
                  />
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span>
            All payments are processed securely by Stripe. Membership access activates automatically after server-verified payment confirmation.
          </span>
        </div>
      </section>

      {/* Expandable Feature Comparison */}
      <PlanComparison appConfig={appConfig} />

      {/* Centralized Membership Dashboard & Purchase History */}
      {currentUser && (
        <BillingManagement
          entitlements={entitlements}
          subscriptions={subscriptions}
          purchases={purchases}
          freeAllowances={freeAllowances}
          usage={usage}
          overlapWarning={summary?.overlapWarning}
          hasBillingPortal={hasBillingPortal}
          loading={loading}
          portalLoading={portalLoading}
          onManageBilling={handleManageBilling}
        />
      )}
    </div>
  );
}
