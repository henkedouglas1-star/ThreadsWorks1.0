import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { auth } from "../firebase";
import {
  fetchCommerceSummary,
  fetchPublicCommerceCatalog,
  openBillingPortal,
  startPlanCheckout
} from "../services/commerceClient";
import {
  getAppUpgradeConfig,
  userHasAppEntitlement,
  type AppUpgradeConfig
} from "../config/upgradeRegistry";
import { THREADSWORKS_PLAN_CONFIG } from "../config/threadsWorksPlans";
import {
  detectDeviceCategory,
  trackAddPaymentInfo,
  trackBeginCheckout,
  trackEvent
} from "../utils/analytics";
import type {
  CommerceAccountSnapshot,
  CommerceEntitlementsSummary,
  CommerceOverlapWarning,
  CommercePlanDefinition,
  CommerceUsageSnapshot,
  FreePlanAllowances,
  UserPurchaseRecord,
  UserSubscriptionRecord
} from "../types/commerce";

export const UPGRADE_RETURN_CONTEXT_KEY = "tw_upgrade_return_ctx_v1";

export interface UpgradeReturnContext {
  returnPath: string;
  appId: string;
  featureId?: string;
  planId: string;
  startedAt: string;
}

export interface UpgradeModalTrigger {
  appId?: string;
  featureId?: string;
  featureName?: string;
  featureDescription?: string;
  reason?: "limit_reached" | "premium_feature" | "voluntary" | "bundle";
  entryPoint?: string;
}

export interface AppEntitlementContextValue {
  summary: CommerceAccountSnapshot | null;
  plans: CommercePlanDefinition[];
  subscriptions: UserSubscriptionRecord[];
  purchases: UserPurchaseRecord[];
  entitlements: CommerceEntitlementsSummary | null;
  freeAllowances: FreePlanAllowances;
  overlapWarning: CommerceOverlapWarning | null;
  hasBillingPortal: boolean;
  usage: CommerceUsageSnapshot | null;
  loading: boolean;
  error: string | null;
  refresh: (silent?: boolean) => Promise<void>;
  hasAccess: (appIdOrTab: string) => boolean;
  getAppConfig: (appIdOrTab?: string | null) => AppUpgradeConfig;
  modalState: UpgradeModalTrigger | null;
  openUpgradeModal: (trigger?: UpgradeModalTrigger) => void;
  closeUpgradeModal: (dismissedByUser?: boolean) => void;
  startCheckoutForPlan: (params: {
    planId: string;
    billingInterval?: "monthly" | "yearly" | "one_time";
    appId?: string;
    featureId?: string;
    entryPoint?: string;
    returnPath?: string;
  }) => Promise<void>;
  openManageBilling: (returnPath?: string) => Promise<void>;
}

const DEFAULT_FREE_ALLOWANCES: FreePlanAllowances = {
  aiGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
  scheduledPostsPerDay: THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay,
  productWorksGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth
};

const AppEntitlementContext = createContext<AppEntitlementContextValue | null>(null);

export function AppEntitlementProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
  const [summary, setSummary] = useState<CommerceAccountSnapshot | null>(null);
  const [publicPlans, setPublicPlans] = useState<CommercePlanDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<UpgradeModalTrigger | null>(null);

  useEffect(() => {
    return auth.onAuthStateChanged((u) => setCurrentUser(u));
  }, []);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      if (auth.currentUser) {
        const snap = await fetchCommerceSummary();
        setSummary(snap);
        setPublicPlans(snap.plans);
      } else {
        const cat = await fetchPublicCommerceCatalog();
        setPublicPlans(cat.plans);
        setSummary(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load membership details.");
      try {
        const cat = await fetchPublicCommerceCatalog();
        setPublicPlans(cat.plans);
      } catch {
        // Keep primary error
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(false);
  }, [currentUser, refresh]);

  const plans = summary?.plans?.length ? summary.plans : publicPlans;
  const entitlements = summary?.entitlements ?? null;
  const usage = summary?.usage ?? null;

  const currentPlanLabel = useMemo(() => {
    if (entitlements?.isOwner) return "founder";
    if (entitlements?.isBundleSubscriber) return "contentpaysbundle";
    if (entitlements?.activePlanIds?.length) return entitlements.activePlanIds[0];
    if (entitlements?.isProSubscriber) return "threadsworks-pro";
    return "free";
  }, [entitlements]);

  const hasAccess = useCallback(
    (appIdOrTab: string) => userHasAppEntitlement(appIdOrTab, entitlements),
    [entitlements]
  );

  const getAppConfig = useCallback(
    (appIdOrTab?: string | null) => getAppUpgradeConfig(appIdOrTab, plans),
    [plans]
  );

  const openUpgradeModal = useCallback(
    (trigger: UpgradeModalTrigger = {}) => {
      const appId = trigger.appId || "threadsworks";
      const reason = trigger.reason || "voluntary";
      setModalState({ ...trigger, appId, reason });

      const analyticsProps = {
        application_id: appId,
        feature_id: trigger.featureId,
        entry_point: trigger.entryPoint || reason,
        current_plan: currentPlanLabel,
        usage_percentage: usage?.postsPercentage,
        device_category: detectDeviceCategory()
      };

      trackEvent("upgrade_modal_opened", analyticsProps);
      if (reason === "limit_reached") {
        trackEvent("usage_limit_reached", analyticsProps);
      } else if (reason === "premium_feature") {
        trackEvent("premium_feature_attempted", analyticsProps);
      }
    },
    [currentPlanLabel, usage?.postsPercentage]
  );

  const closeUpgradeModal = useCallback(
    (dismissedByUser = true) => {
      if (dismissedByUser && modalState) {
        trackEvent("upgrade_modal_dismissed", {
          application_id: modalState.appId || "threadsworks",
          feature_id: modalState.featureId,
          entry_point: modalState.entryPoint || modalState.reason || "modal",
          current_plan: currentPlanLabel,
          device_category: detectDeviceCategory()
        });
      }
      setModalState(null);
    },
    [modalState, currentPlanLabel]
  );

  const startCheckoutForPlan = useCallback(
    async (params: {
      planId: string;
      billingInterval?: "monthly" | "yearly" | "one_time";
      appId?: string;
      featureId?: string;
      entryPoint?: string;
      returnPath?: string;
    }) => {
      const returnPath =
        params.returnPath ||
        (typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/pricing");

      // Preserve exact workflow destination so post-checkout returns user seamlessly
      try {
        if (typeof sessionStorage !== "undefined") {
          const ctx: UpgradeReturnContext = {
            returnPath,
            appId: params.appId || "threadsworks",
            featureId: params.featureId,
            planId: params.planId,
            startedAt: new Date().toISOString()
          };
          sessionStorage.setItem(UPGRADE_RETURN_CONTEXT_KEY, JSON.stringify(ctx));
        }
      } catch {
        // Non-fatal
      }

      const eventProps = {
        application_id: params.appId || "threadsworks",
        feature_id: params.featureId,
        entry_point: params.entryPoint || "upgrade_page",
        current_plan: currentPlanLabel,
        selected_plan: params.planId,
        plan_id: params.planId,
        usage_percentage: usage?.postsPercentage,
        device_category: detectDeviceCategory()
      };

      trackEvent("plan_selected", eventProps);
      if (params.planId === "contentpaysbundle") {
        trackEvent("bundle_upgrade_selected", eventProps);
      }
      trackEvent("checkout_started", eventProps);
      trackBeginCheckout({
        planId: params.planId,
        applicationId: params.appId || "threadsworks",
        entryPoint: params.entryPoint || "upgrade_page"
      });
      trackAddPaymentInfo({
        planId: params.planId,
        applicationId: params.appId || "threadsworks",
        entryPoint: params.entryPoint || "upgrade_page"
      });

      await startPlanCheckout({
        planId: params.planId,
        billingInterval: params.billingInterval || "monthly",
        returnPath: "/pricing"
      });
    },
    [currentPlanLabel, usage?.postsPercentage]
  );

  const openManageBilling = useCallback(async (returnPath = "/pricing") => {
    await openBillingPortal(returnPath);
  }, []);

  const value = useMemo<AppEntitlementContextValue>(
    () => ({
      summary,
      plans,
      subscriptions: summary?.subscriptions ?? [],
      purchases: summary?.purchases ?? [],
      entitlements,
      freeAllowances: summary?.freeAllowances ?? DEFAULT_FREE_ALLOWANCES,
      overlapWarning: summary?.overlapWarning ?? null,
      hasBillingPortal: Boolean(summary?.hasBillingPortal),
      usage,
      loading,
      error,
      refresh,
      hasAccess,
      getAppConfig,
      modalState,
      openUpgradeModal,
      closeUpgradeModal,
      startCheckoutForPlan,
      openManageBilling
    }),
    [
      summary,
      plans,
      entitlements,
      usage,
      loading,
      error,
      refresh,
      hasAccess,
      getAppConfig,
      modalState,
      openUpgradeModal,
      closeUpgradeModal,
      startCheckoutForPlan,
      openManageBilling
    ]
  );

  return (
    <AppEntitlementContext.Provider value={value}>
      {children}
    </AppEntitlementContext.Provider>
  );
}

export function useAppEntitlements(): AppEntitlementContextValue {
  const ctx = useContext(AppEntitlementContext);
  if (!ctx) {
    throw new Error("useAppEntitlements must be used inside AppEntitlementProvider.");
  }
  return ctx;
}

export function useOptionalAppEntitlements(): AppEntitlementContextValue | null {
  return useContext(AppEntitlementContext);
}
