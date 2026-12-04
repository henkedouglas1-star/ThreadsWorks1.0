import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  HelpCircle,
  Loader2,
  Lock,
  ShieldCheck
} from "lucide-react";
import { ecosystemFetch } from "../../services/ecosystemClient";

const PANEL_CLS =
  "rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] p-4 space-y-3";
const INPUT_CLS =
  "w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder-slate-400 focus:outline-none focus:border-indigo-500";
const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-50 cursor-pointer";
const BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition disabled:opacity-50 cursor-pointer";

function formatMoney(cents: number, currency = "USD") {
  return `${currency.toUpperCase()} $${((cents || 0) / 100).toFixed(2)}`;
}

export function SellerPaidMarketplacePanel() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<any | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ecosystemFetch<any>("/api/ecosystem/store/paid/status");
      setStatus(data);
    } catch (err: any) {
      setError(err?.message || "Could not load paid marketplace readiness.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const acceptDisclosures = async () => {
    if (!status?.disclosures?.version) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await ecosystemFetch<{ connectAccount: any }>(
        "/api/ecosystem/store/paid/disclosures/accept",
        { method: "POST", body: { version: status.disclosures.version } }
      );
      setStatus((prev: any) => ({ ...prev, connectAccount: data.connectAccount }));
      setNotice("Seller disclosures recorded. You may now prepare sandbox Connect onboarding.");
    } catch (err: any) {
      setError(err?.message || "Could not record seller disclosures.");
    } finally {
      setBusy(false);
    }
  };

  const startOnboarding = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await ecosystemFetch<{ connectAccount: any }>(
        "/api/ecosystem/store/paid/onboarding/start",
        { method: "POST", body: { country: "US" } }
      );
      setStatus((prev: any) => ({ ...prev, connectAccount: data.connectAccount }));
      setNotice(
        `Connect onboarding state synced (${data.connectAccount.mode} mode · ${data.connectAccount.onboardingState}).`
      );
    } catch (err: any) {
      setError(err?.message || "Could not start onboarding.");
    } finally {
      setBusy(false);
    }
  };

  const updateFulfillment = async (orderId: string, fulfillmentStatus: string) => {
    try {
      await ecosystemFetch(`/api/ecosystem/store/paid/orders/${orderId}/fulfillment`, {
        method: "PUT",
        body: { fulfillmentStatus }
      });
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not update fulfillment status.");
    }
  };

  if (loading) {
    return (
      <div className={PANEL_CLS}>
        <div className="text-xs text-slate-500 flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading Paid Marketplace & Stripe Connect status...
        </div>
      </div>
    );
  }

  const runtime = status?.runtime;
  const connect = status?.connectAccount;
  const disclosures = status?.disclosures;
  const sellerOrders: any[] = status?.sellerOrders || [];
  const supportCases: any[] = status?.supportCases || [];

  return (
    <div className={PANEL_CLS}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h4 className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white">
            Paid Checkout & Seller Connect Readiness
          </h4>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
            runtime?.canRunLiveCheckout
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
          }`}
        >
          {runtime?.canRunLiveCheckout
            ? "LIVE CHECKOUT ENABLED"
            : runtime?.canRunSandboxCheckout
              ? "SANDBOX ONLY (LIVE BLOCKED)"
              : "PAID CHECKOUT DEFAULT-OFF"}
        </span>
      </div>

      {runtime?.liveBlockedReason && (
        <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 rounded-lg p-2.5">
          {runtime.liveBlockedReason}
        </p>
      )}

      {error && (
        <div className="rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 p-2.5 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {disclosures && (
        <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3 space-y-2">
          <div className="text-[11px] font-bold text-slate-900 dark:text-white">
            Seller Fee, Payout, Refund & Tax Disclosures ({disclosures.version})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(disclosures.sections || []).map((sec: any) => (
              <div key={sec.id} className="text-[11px] text-slate-600 dark:text-zinc-400">
                <span className="font-semibold text-slate-800 dark:text-zinc-200">{sec.title}:</span>{" "}
                {sec.summary}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!connect?.disclosuresAcceptedAt ? (
              <button type="button" disabled={busy} onClick={acceptDisclosures} className={BTN_PRIMARY}>
                Acknowledge Seller Disclosures
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                ✓ Disclosures accepted ({new Date(connect.disclosuresAcceptedAt).toLocaleDateString()})
              </span>
            )}
            <button
              type="button"
              disabled={busy || !connect?.disclosuresAcceptedAt}
              onClick={startOnboarding}
              className={BTN_SECONDARY}
            >
              {connect?.stripeAccountId ? "Sync Connect Capabilities" : "Prepare Sandbox Connect Account"}
            </button>
          </div>
          {connect && (
            <div className="flex flex-wrap gap-2 text-[10px] font-mono text-slate-600 dark:text-zinc-400 pt-1">
              <span>STATE: {connect.onboardingState}</span>
              <span>CARD_PAYMENTS: {connect.capabilities?.card_payments}</span>
              <span>TRANSFERS: {connect.capabilities?.transfers}</span>
              <span>CHARGES: {connect.chargesEnabled ? "ON" : "OFF"}</span>
              <span>PAYOUTS: {connect.payoutsEnabled ? "ON" : "OFF"}</span>
            </div>
          )}
        </div>
      )}

      {sellerOrders.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Seller Fulfillment Orders ({sellerOrders.length})
          </div>
          {sellerOrders.map((order) => (
            <div
              key={order.id}
              className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {order.listingTitle} (v{order.listingVersion}) · {formatMoney(order.amountCents, order.currency)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Order {order.id} · Mode: {order.mode} · Payment: {order.status}
                </div>
              </div>
              <select
                aria-label={`Fulfillment status for ${order.id}`}
                value={order.fulfillmentStatus}
                onChange={(e) => updateFulfillment(order.id, e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs"
              >
                <option value="pending_payment">Pending Payment</option>
                <option value="delivered">Delivered</option>
                <option value="support_open">Support Open</option>
                <option value="refund_requested">Refund Requested</option>
                <option value="refunded">Refunded</option>
                <option value="revoked">Revoked</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {supportCases.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Buyer Support & Refund Requests ({supportCases.length})
          </div>
          {supportCases.map((c) => (
            <div key={c.id} className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 text-xs">
              <div className="font-semibold">
                {c.listingTitle} — {c.kind === "refund_request" ? "Refund Request" : "Support"} ({c.status})
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-400">{c.reason}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BuyerDeliveryLibraryPanel() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [supportOrderId, setSupportOrderId] = useState<string | null>(null);
  const [supportKind, setSupportKind] = useState<"support" | "refund_request">("support");
  const [supportReason, setSupportReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ecosystemFetch<{ purchases: any[] }>("/api/ecosystem/delivery/library");
      setPurchases(data.purchases || []);
    } catch (err: any) {
      setError(err?.message || "Could not load DeliveryWorks purchase library.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const requestExpiringDownload = async (entitlementId: string) => {
    setBusyId(entitlementId);
    setError(null);
    setNotice(null);
    try {
      const link = await ecosystemFetch<{
        downloadPath: string;
        expiresAt: string;
        ttlSeconds: number;
      }>(`/api/ecosystem/delivery/entitlements/${entitlementId}/download-link`, {
        method: "POST",
        body: { ttlSeconds: 300 }
      });
      setNotice(
        `Authorized expiring download link minted (valid ${link.ttlSeconds}s until ${new Date(link.expiresAt).toLocaleTimeString()}): ${link.downloadPath}`
      );
    } catch (err: any) {
      setError(err?.message || "Download link denied.");
    } finally {
      setBusyId(null);
    }
  };

  const submitSupportRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportOrderId || supportReason.trim().length < 5) return;
    setBusyId(supportOrderId);
    setError(null);
    try {
      await ecosystemFetch(`/api/ecosystem/delivery/orders/${supportOrderId}/support`, {
        method: "POST",
        body: { kind: supportKind, reason: supportReason.trim() }
      });
      setNotice("Support / refund request recorded and sent to the seller queue.");
      setSupportOrderId(null);
      setSupportReason("");
      await load();
    } catch (err: any) {
      setError(err?.message || "Could not submit support request.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={PANEL_CLS}>
      <div className="flex items-center gap-2">
        <Lock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        <h4 className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white">
          My DeliveryWorks Purchase Library (Authorized Expiring Access)
        </h4>
      </div>
      <p className="text-[11px] text-slate-600 dark:text-zinc-400">
        Paid files are never exposed at public URLs. Access requires a confirmed purchase entitlement and mints short-lived expiring download tokens.
      </p>

      {error && (
        <div className="rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 p-2.5 text-xs text-indigo-800 dark:text-indigo-200 break-all">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-slate-500 flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading purchase library...
        </div>
      ) : purchases.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 p-4 text-xs text-slate-500">
          No paid marketplace purchases recorded for this account yet. Free marketplace downloads remain accessible directly in StoreWorks.
        </div>
      ) : (
        <div className="space-y-2">
          {purchases.map((p) => (
            <div
              key={p.orderId}
              className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {p.listingTitle} (v{p.listingVersion}) · {formatMoney(p.amountCents, p.currency)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Order: {p.orderStatus} · Entitlement: {p.entitlementStatus} · Downloads: {p.downloadCount}
                  {p.revokedReason ? ` · Revoked: ${p.revokedReason}` : ""}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!p.canDownload || !p.entitlementId || busyId === p.entitlementId}
                  onClick={() => p.entitlementId && requestExpiringDownload(p.entitlementId)}
                  className={BTN_PRIMARY}
                >
                  <Download className="h-3.5 w-3.5" />
                  {p.canDownload ? "Get Expiring Download" : "Access Unavailable"}
                </button>
                <button
                  type="button"
                  onClick={() => setSupportOrderId(supportOrderId === p.orderId ? null : p.orderId)}
                  className={BTN_SECONDARY}
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Support / Refund
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {supportOrderId && (
        <form onSubmit={submitSupportRequest} className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            Support / Refund Request for Order {supportOrderId}
          </div>
          <select
            className={INPUT_CLS}
            value={supportKind}
            onChange={(e) => setSupportKind(e.target.value as "support" | "refund_request")}
          >
            <option value="support">Product Support Question</option>
            <option value="refund_request">Request Refund Review</option>
          </select>
          <textarea
            rows={2}
            className={INPUT_CLS}
            placeholder="Describe your question or refund reason..."
            value={supportReason}
            onChange={(e) => setSupportReason(e.target.value)}
            required
          />
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busyId === supportOrderId} className={BTN_PRIMARY}>
              Submit Request
            </button>
            <button type="button" onClick={() => setSupportOrderId(null)} className={BTN_SECONDARY}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
