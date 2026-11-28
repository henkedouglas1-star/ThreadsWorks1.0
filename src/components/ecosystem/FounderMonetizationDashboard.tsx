import React, { useState, useEffect } from "react";

export function FounderMonetizationDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        const res = await fetch("/api/billing/founder-stats");
        const data = await res.json();
        if (data.success) {
          setStats(data.stats);
        }
      } catch (err) {
        console.error("Failed to load founder stats:", err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading monetization analytics...</div>;
  }

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Founder Monetization Dashboard</h1>
          <p className="text-slate-600 dark:text-zinc-400 mt-1">
            Real-time revenue metrics, MRR growth, and subscription distribution across the 20 ContentPaysUs applications.
          </p>
        </div>
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 px-4 py-2 rounded-xl text-sm font-semibold">
          Ecosystem Status: Live
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
          <p className="text-sm font-medium text-slate-500 dark:text-zinc-400">Monthly Recurring Revenue (MRR)</p>
          <p className="text-4xl font-extrabold text-slate-900 dark:text-white mt-2">
            ${stats?.mrrDollars?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || "0.00"}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-2 font-medium">↑ Verified active Stripe subscriptions</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
          <p className="text-sm font-medium text-slate-500 dark:text-zinc-400">Active Subscriptions</p>
          <p className="text-4xl font-extrabold text-slate-900 dark:text-white mt-2">
            {stats?.activeSubscriptionsCount || 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">Across bundle, club, & apps</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
          <p className="text-sm font-medium text-slate-500 dark:text-zinc-400">ContentPaysBundle Subscribers</p>
          <p className="text-4xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-2">
            {stats?.bundleSubCount || 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">$100/mo ecosystem tier</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
          <p className="text-sm font-medium text-slate-500 dark:text-zinc-400">ContentPaysClub Members</p>
          <p className="text-4xl font-extrabold text-slate-900 dark:text-white mt-2">
            {stats?.clubSubCount || 0}
          </p>
          <p className="text-xs text-slate-500 mt-2">$29/mo education tier</p>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-4">Individual App Subscription Breakdown</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Object.entries(stats?.appSubCounts || {}).map(([appId, count]) => (
            <div key={appId} className="bg-slate-50 dark:bg-zinc-800/50 p-4 rounded-xl border border-slate-100 dark:border-zinc-800 flex justify-between items-center">
              <span className="font-medium text-sm text-slate-700 dark:text-zinc-300 capitalize">{appId}</span>
              <span className="bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold px-3 py-1 rounded-lg text-xs">
                {String(count)} subs
              </span>
            </div>
          ))}
          {Object.keys(stats?.appSubCounts || {}).length === 0 && (
            <p className="text-sm text-slate-500 col-span-full py-4 text-center">No individual app subscriptions active yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
