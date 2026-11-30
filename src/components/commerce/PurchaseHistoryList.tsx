import React from "react";
import { Receipt, ExternalLink, CheckCircle2, Clock, AlertCircle, RotateCcw } from "lucide-react";
import type { UserPurchaseRecord } from "../../types/commerce";

export interface PurchaseHistoryListProps {
  purchases: UserPurchaseRecord[];
}

function formatMoney(cents: number, currency: string): string {
  const code = (currency || "usd").toUpperCase();
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function renderStatus(status: UserPurchaseRecord["status"]) {
  switch (status) {
    case "paid":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Paid
        </span>
      );
    case "pending":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Pending
        </span>
      );
    case "refunded":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-secondary">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Refunded
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Failed
        </span>
      );
  }
}

export const PurchaseHistoryList: React.FC<PurchaseHistoryListProps> = ({ purchases }) => {
  if (purchases.length === 0) {
    return (
      <div className="rounded-2xl border border-border-primary bg-bg-card p-6 text-sm text-text-secondary flex items-start gap-3">
        <Receipt className="h-5 w-5 text-text-muted shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold text-text-primary">No purchases yet</p>
          <p className="mt-1 text-text-secondary">
            Verified subscription renewals and one-time purchases on your account will appear here along with receipts and entitlements.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border-primary bg-bg-card overflow-hidden">
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border-primary bg-bg-app/60 text-xs font-semibold text-text-muted uppercase tracking-wider">
              <th className="py-3 px-4">Product / Membership</th>
              <th className="py-3 px-4">Application & Entitlement</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Amount</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Receipt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-primary/70 text-sm">
            {purchases.map((item) => (
              <tr key={item.id} className="hover:bg-bg-card-hover/50 transition-colors">
                <td className="py-3.5 px-4 font-semibold text-text-primary">
                  {item.productName}
                </td>
                <td className="py-3.5 px-4 text-text-secondary">
                  <div className="font-medium text-text-primary">{item.associatedApplication}</div>
                  <div className="text-xs text-text-muted">{item.associatedEntitlement}</div>
                </td>
                <td className="py-3.5 px-4 text-text-secondary tabular-nums whitespace-nowrap">
                  {formatDate(item.purchaseDate)}
                </td>
                <td className="py-3.5 px-4 font-semibold text-text-primary tabular-nums whitespace-nowrap">
                  {formatMoney(item.amountPaidCents, item.currency)}
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">{renderStatus(item.status)}</td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  {item.receiptUrl ? (
                    <a
                      href={item.receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 dark:text-purple-400 hover:underline"
                    >
                      <span>View Receipt</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-xs text-text-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="md:hidden divide-y divide-border-primary/70">
        {purchases.map((item) => (
          <div key={item.id} className="p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-sm text-text-primary">{item.productName}</p>
                <p className="text-xs text-text-muted">
                  {item.associatedApplication} · {item.associatedEntitlement}
                </p>
              </div>
              <p className="font-bold text-sm text-text-primary tabular-nums shrink-0">
                {formatMoney(item.amountPaidCents, item.currency)}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="text-text-secondary tabular-nums">{formatDate(item.purchaseDate)}</span>
                {renderStatus(item.status)}
              </div>
              {item.receiptUrl && (
                <a
                  href={item.receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-purple-700 dark:text-purple-400 hover:underline"
                >
                  <span>Receipt</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
