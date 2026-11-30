import React from "react";
import { Calendar, CheckCircle2, AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import type { UserSubscriptionRecord } from "../../types/commerce";

export interface ActiveSubscriptionCardProps {
  subscription: UserSubscriptionRecord;
  portalLoading: boolean;
  onManageBilling: () => void;
}

function formatPrice(cents: number | null, interval: string): string {
  if (cents === null || cents === undefined) return "Included";
  if (cents === 0) return "$0";
  const dollars = cents / 100;
  const formatted = Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
  if (interval === "yearly") return `${formatted} / year`;
  if (interval === "one_time") return `${formatted} one-time`;
  return `${formatted} / month`;
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export const ActiveSubscriptionCard: React.FC<ActiveSubscriptionCardProps> = ({
  subscription,
  portalLoading,
  onManageBilling,
}) => {
  const renewalDate = formatDate(subscription.currentPeriodEnd);
  const isPastDue = subscription.status === "past_due";

  return (
    <article className="rounded-2xl border border-border-primary bg-bg-card p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {isPastDue ? (
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              )}
              <h3 className="text-base font-bold text-text-primary">
                {subscription.name}
              </h3>
            </div>
            <p className="mt-1 text-xs font-medium text-text-secondary">
              {isPastDue
                ? "Payment attention required"
                : subscription.cancelAtPeriodEnd
                ? "Cancels at end of billing period"
                : subscription.source === "founder"
                ? "Complimentary Founder Access"
                : "Active subscription"}
            </p>
          </div>

          <div className="text-right">
            <p className="text-base font-bold text-text-primary tabular-nums">
              {subscription.source === "founder"
                ? "Complimentary"
                : formatPrice(subscription.priceCents, subscription.billingInterval)}
            </p>
            {renewalDate && (
              <p className="mt-0.5 text-xs text-text-muted flex items-center justify-end gap-1 tabular-nums">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {subscription.cancelAtPeriodEnd ? `Ends ${renewalDate}` : `Renews ${renewalDate}`}
                </span>
              </p>
            )}
          </div>
        </div>

        {subscription.includedBenefits.length > 0 && (
          <ul className="pt-3 border-t border-border-primary/70 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-text-secondary">
            {subscription.includedBenefits.slice(0, 4).map((benefit, idx) => (
              <li key={idx} className="leading-snug">
                • {benefit}
              </li>
            ))}
          </ul>
        )}
      </div>

      {subscription.canManageBilling && (
        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onManageBilling}
            disabled={portalLoading}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            {portalLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Opening Billing…</span>
              </>
            ) : (
              <>
                <span>Manage Billing</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      )}
    </article>
  );
};
