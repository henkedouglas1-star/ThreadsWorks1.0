import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Crown, ShieldCheck, Sparkles } from "lucide-react";
import type {
  CommerceEntitlementsSummary,
  UserSubscriptionRecord
} from "../../types/commerce";

export interface SubscriptionStatusProps {
  entitlements?: CommerceEntitlementsSummary | null;
  subscriptions?: readonly UserSubscriptionRecord[];
  compact?: boolean;
}

export function resolveSubscriptionBadgeState(
  entitlements?: CommerceEntitlementsSummary | null,
  subscriptions: readonly UserSubscriptionRecord[] = []
): {
  label: string;
  tone: "free" | "pro" | "trial" | "bundle" | "founder" | "warning";
  detail?: string;
} {
  if (entitlements?.isOwner) {
    return { label: "Founder Access", tone: "founder", detail: "Full ecosystem access" };
  }

  const pastDue = subscriptions.find((s) =>
    ["past_due", "unpaid", "incomplete"].includes((s.status || "").toLowerCase())
  );
  if (pastDue) {
    return {
      label: "Payment Attention Needed",
      tone: "warning",
      detail: `${pastDue.name} payment failed — update in Manage Billing`
    };
  }

  const pendingCancel = subscriptions.find((s) => s.active && s.cancelAtPeriodEnd);
  if (pendingCancel) {
    const endDate = pendingCancel.currentPeriodEnd
      ? new Date(pendingCancel.currentPeriodEnd).toLocaleDateString()
      : "period end";
    return {
      label: "Canceling Soon",
      tone: "warning",
      detail: `${pendingCancel.name} active until ${endDate}`
    };
  }

  if (entitlements?.isBundleSubscriber) {
    return { label: "ContentPaysBundle", tone: "bundle", detail: "Full ecosystem membership" };
  }

  const trialing = subscriptions.find((s) => s.active && (s.status || "").toLowerCase() === "trialing");
  if (trialing) {
    return { label: `${trialing.name} (Trial)`, tone: "trial", detail: "7-day free trial active" };
  }

  if (entitlements?.isProSubscriber || (entitlements?.activePlanIds?.length || 0) > 0) {
    const primary = subscriptions.find((s) => s.active);
    return {
      label: primary?.name || "Pro Member",
      tone: "pro",
      detail: "Active subscription"
    };
  }

  return { label: "Free Plan", tone: "free", detail: "Starter access" };
}

export function SubscriptionStatus({
  entitlements,
  subscriptions = [],
  compact = false
}: SubscriptionStatusProps) {
  const state = resolveSubscriptionBadgeState(entitlements, subscriptions);

  const toneClasses: Record<typeof state.tone, string> = {
    free: "border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-200",
    pro: "border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300",
    trial: "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300",
    bundle: "border-purple-300 dark:border-purple-500/40 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300",
    founder: "border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300",
    warning: "border-amber-400 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200"
  };

  const Icon =
    state.tone === "warning"
      ? AlertTriangle
      : state.tone === "bundle" || state.tone === "founder"
        ? Crown
        : state.tone === "trial"
          ? Clock
          : state.tone === "pro"
            ? CheckCircle2
            : state.tone === "free"
              ? ShieldCheck
              : Sparkles;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${
        compact ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      } ${toneClasses[state.tone]}`}
      title={state.detail}
    >
      <Icon className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} aria-hidden="true" />
      <span>{state.label}</span>
    </span>
  );
}
