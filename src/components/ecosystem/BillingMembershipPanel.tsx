import React, { useState, useEffect } from "react";
import { auth } from "../../firebase";
import { CONTENT_PAYS_US_APPS } from "../../data/contentPaysUsRegistry";

interface BillingPlan {
  id: string;
  name: string;
  type: string;
  appId?: string;
  monthlyCents: number;
  description: string;
}

export function BillingMembershipPanel() {
  const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
  useEffect(() => {
    return auth.onAuthStateChanged((u) => setCurrentUser(u));
  }, []);
  const user = currentUser;
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [entitlements, setEntitlements] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    async function loadBillingData() {
      try {
        const configRes = await fetch("/api/billing/config");
        const configData = await configRes.json();
        if (configData.success) {
          setPlans(configData.plans);
        }

        if (user?.uid) {
          const entRes = await fetch(`/api/billing/entitlements?userId=${user.uid}`);
          const entData = await entRes.json();
          if (entData.success) {
            setEntitlements(entData.entitlements);
          }
        }
      } catch (err) {
        console.error("Failed to load billing data:", err);
      } finally {
        setLoading(false);
      }
    }
    loadBillingData();
  }, [user]);

  async function handleCheckout(planId: string) {
    if (!user?.uid) {
      alert("Please sign in to subscribe.");
      return;
    }
    setActionLoading(planId);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.uid,
          userEmail: user.email || "creator@contentpaysus.com",
          planId
        })
      });
      const data = await res.json();
      if (data.success && data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Failed to initiate checkout.");
      }
    } catch (err: any) {
      alert(err.message || "Network error during checkout.");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleCustomerPortal() {
    if (!user?.uid) return;
    setActionLoading("portal");
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.uid })
      });
      const data = await res.json();
      if (data.success && data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error || "Failed to open customer portal. You may not have an active billing profile yet.");
      }
    } catch (err: any) {
      alert(err.message || "Network error.");
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading memberships & billing...</div>;
  }

  const bundlePlan = plans.find(p => p.id === "contentpaysbundle");
  const clubPlan = plans.find(p => p.id === "contentpaysclub");
  const appPlans = plans.filter(p => p.type === "app_subscription" || p.type === "pro");

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-8 rounded-2xl shadow-xl">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">ContentPaysUs Memberships & Billing</h1>
            <p className="text-slate-300 mt-2 max-w-2xl">
              Unlock unlimited creator tools across all 20 specialized ContentPaysUs applications or get ContentPaysBundle for total ecosystem access.
            </p>
          </div>
          {entitlements?.activePlanIds?.length > 0 && (
            <button
              onClick={handleCustomerPortal}
              disabled={actionLoading === "portal"}
              className="px-5 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl font-medium text-sm transition-colors"
            >
              {actionLoading === "portal" ? "Opening Portal..." : "Manage Subscription"}
            </button>
          )}
        </div>
      </div>

      {/* Featured Bundle & Club */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {bundlePlan && (
          <div className="bg-white dark:bg-zinc-900 border-2 border-indigo-500 rounded-2xl p-8 shadow-lg flex flex-col justify-between relative overflow-hidden">
            <div className="absolute top-4 right-4 bg-indigo-500 text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
              All 20 Apps Included
            </div>
            <div>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{bundlePlan.name}</h3>
              <p className="text-slate-600 dark:text-zinc-400 mt-2 text-sm">{bundlePlan.description}</p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold text-slate-900 dark:text-white">${bundlePlan.monthlyCents / 100}</span>
                <span className="text-slate-500 text-sm">/ month</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-zinc-300">
                <li className="flex items-center gap-2">✓ Full access to all 20 ContentPaysUs applications</li>
                <li className="flex items-center gap-2">✓ ContentPaysClub weekly courses & masterclasses</li>
                <li className="flex items-center gap-2">✓ Shared Intelligence synchronization across apps</li>
                <li className="flex items-center gap-2">✓ Priority AI generation & zero rate limits</li>
              </ul>
            </div>
            <div className="mt-8">
              {entitlements?.activePlanIds?.includes(bundlePlan.id) ? (
                <div className="w-full py-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-semibold rounded-xl text-center border border-emerald-200 dark:border-emerald-800">
                  Active Subscription
                </div>
              ) : (
                <button
                  onClick={() => handleCheckout(bundlePlan.id)}
                  disabled={actionLoading === bundlePlan.id}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-colors shadow-md"
                >
                  {actionLoading === bundlePlan.id ? "Redirecting to Checkout..." : "Get ContentPaysBundle"}
                </button>
              )}
            </div>
          </div>
        )}

        {clubPlan && (
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-8 shadow-lg flex flex-col justify-between">
            <div>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{clubPlan.name}</h3>
              <p className="text-slate-600 dark:text-zinc-400 mt-2 text-sm">{clubPlan.description}</p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-4xl font-extrabold text-slate-900 dark:text-white">${clubPlan.monthlyCents / 100}</span>
                <span className="text-slate-500 text-sm">/ month</span>
              </div>
              <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-zinc-300">
                <li className="flex items-center gap-2">✓ Weekly practical business & creator courses</li>
                <li className="flex items-center gap-2">✓ Step-by-step monetization frameworks</li>
                <li className="flex items-center gap-2">✓ Community member access & discussions</li>
              </ul>
            </div>
            <div className="mt-8">
              {entitlements?.activePlanIds?.includes(clubPlan.id) ? (
                <div className="w-full py-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-semibold rounded-xl text-center border border-emerald-200 dark:border-emerald-800">
                  Active Membership
                </div>
              ) : (
                <button
                  onClick={() => handleCheckout(clubPlan.id)}
                  disabled={actionLoading === clubPlan.id}
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-white font-semibold rounded-xl transition-colors shadow-md"
                >
                  {actionLoading === clubPlan.id ? "Redirecting to Checkout..." : "Join ContentPaysClub"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Individual App Subscriptions */}
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Individual Application Pro Subscriptions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {appPlans.map(plan => {
            const isAcquired = entitlements?.activePlanIds?.includes(plan.id) || entitlements?.isBundleSubscriber;
            return (
              <div key={plan.id} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-lg text-slate-900 dark:text-white">{plan.name}</h4>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 line-clamp-2">{plan.description}</p>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-slate-900 dark:text-white">${plan.monthlyCents / 100}</span>
                    <span className="text-xs text-slate-500">/ mo</span>
                  </div>
                </div>
                <div className="mt-6">
                  {isAcquired ? (
                    <div className="w-full py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-xs font-semibold rounded-lg text-center border border-emerald-200 dark:border-emerald-800">
                      Active
                    </div>
                  ) : (
                    <button
                      onClick={() => handleCheckout(plan.id)}
                      disabled={actionLoading === plan.id}
                      className="w-full py-2 bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-900 dark:text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      {actionLoading === plan.id ? "Loading..." : "Subscribe"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
