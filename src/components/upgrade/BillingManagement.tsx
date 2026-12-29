import React from "react";
import { AlertTriangle, CreditCard, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { ActiveSubscriptionCard } from "../commerce/ActiveSubscriptionCard";
import { PurchaseHistoryList } from "../commerce/PurchaseHistoryList";
import { SubscriptionStatus } from "./SubscriptionStatus";
import { UsageIndicator } from "./UsageIndicator";
import type {
  CommerceEntitlementsSummary,
  CommerceOverlapWarning,
  CommerceUsageSnapshot,
  FreePlanAllowances,
  UserPurchaseRecord,
  UserSubscriptionRecord
} from "../../types/commerce";

export interface BillingManagementProps {
  entitlements?: CommerceEntitlementsSummary | null;
  subscriptions: UserSubscriptionRecord[];
  purchases: UserPurchaseRecord[];
  freeAllowances: FreePlanAllowances;
  usage?: CommerceUsageSnapshot | null;
  overlapWarning?: CommerceOverlapWarning | null;
  hasBillingPortal: boolean;
  loading?: boolean;
  portalLoading?: boolean;
  onManageBilling: () => void;
}

export function BillingManagement({
  entitlements,
  subscriptions,
  purchases,
  freeAllowances,
  usage,
  overlapWarning,
  hasBillingPortal,
  loading = false,
  portalLoading = false,
  onManageBilling
}: BillingManagementProps) {
  const activeMonthlyTotalCents = subscriptions
    .filter((s) => s.active && typeof s.priceCents === "number" && s.priceCents > 0)
    .reduce((acc, s) => {
      if (s.billingInterval === "yearly") return acc + Math.round((s.priceCents || 0) / 12);
      return acc + (s.priceCents || 0);
    }, 0);

  return (
    <div className="space-y-8">
      {/* Membership Dashboard Overview */}
      <section aria-labelledby="section-your-subscriptions" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="section-your-subscriptions"
                className="text-xl font-bold tracking-tight text-slate-950 dark:text-white"
              >
                Your Memberships & Billing
              </h2>
              <SubscriptionStatus entitlements={entitlements} subscriptions={subscriptions} />
            </div>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Verified subscriptions, renewal dates, current usage, and direct Stripe billing management.
            </p>
          </div>

          {hasBillingPortal && (
            <button
              type="button"
              onClick={onManageBilling}
              disabled={portalLoading}
              className="inline-flex items-center gap-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-4 py-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer disabled:opacity-50"
            >
              {portalLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Manage Billing & Invoices</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            </button>
          )}
        </div>

        {overlapWarning && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>{overlapWarning.message}</span>
            </div>
            {hasBillingPortal && (
              <button
                type="button"
                onClick={onManageBilling}
                disabled={portalLoading}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-amber-400 dark:border-amber-600 bg-white dark:bg-zinc-900 text-xs font-bold text-amber-950 dark:text-amber-100 shrink-0 cursor-pointer"
              >
                Review in Manage Billing
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 flex items-center gap-3 text-sm text-slate-600 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
            <span>Loading your subscriptions…</span>
          </div>
        ) : subscriptions.length > 0 ? (
          <div className="space-y-4">
            {activeMonthlyTotalCents > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-slate-600 dark:text-zinc-400">
                  Estimated monthly total across active subscriptions
                </span>
                <span className="font-extrabold text-slate-950 dark:text-white tabular-nums">
                  ${(activeMonthlyTotalCents / 100).toFixed(2)}/month
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {subscriptions.map((sub) => (
                <ActiveSubscriptionCard
                  key={sub.subscriptionId}
                  subscription={sub}
                  portalLoading={portalLoading}
                  onManageBilling={onManageBilling}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <h3 className="text-base font-bold text-slate-950 dark:text-white">Free Membership</h3>
              </div>
              <p className="text-sm text-slate-600 dark:text-zinc-400 tabular-nums">
                Includes {freeAllowances.aiGenerationsPerMonth} generated posts/month,{" "}
                {freeAllowances.scheduledPostsPerDay} scheduled posts/day, and{" "}
                {freeAllowances.productWorksGenerationsPerMonth} monthly ProductWorks generation.
              </p>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <p className="text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums">$0</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">Current Plan</p>
            </div>
          </div>
        )}

        {/* Current Usage Bar for Free Users */}
        {usage && !usage.isUnlimited && (
          <UsageIndicator
            appId="threadsworks"
            label="Monthly Content Generation"
            used={usage.postsUsed}
            limit={usage.postsLimit}
            isUnlimited={usage.isUnlimited}
            resetDateIso={usage.resetDateIso}
            entryPoint="billing_management"
          />
        )}
      </section>

      {/* Verified Purchase History */}
      <section aria-labelledby="section-your-purchases" className="space-y-4">
        <div>
          <h2
            id="section-your-purchases"
            className="text-xl font-bold tracking-tight text-slate-950 dark:text-white"
          >
            Payment & Receipt History
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Verified Stripe billing records and receipts associated with your account.
          </p>
        </div>
        {loading ? (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 flex items-center gap-3 text-sm text-slate-600 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
            <span>Loading purchase history…</span>
          </div>
        ) : (
          <PurchaseHistoryList purchases={purchases} />
        )}
      </section>
    </div>
  );
}
