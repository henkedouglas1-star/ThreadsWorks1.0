import React, { useState } from "react";
import {
  AtSign,
  CheckCircle2,
  CreditCard,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  User
} from "lucide-react";
import { signOut } from "firebase/auth";
import { auth } from "../../firebase";
import { useOptionalTheme } from "../../context/ThemeContext";
import { useOptionalThreadsConnection } from "../../context/ThreadsConnectionContext";
import { clearThreadsLocalConnection } from "../../utils/threadsApi";
import ThreadsConnectButton from "../ThreadsConnectButton";
import { CONTENT_PAYS_US_APPS } from "../../data/contentPaysUsRegistry";
import { getMembershipSummaryLabel } from "../../data/appHubRegistry";
import type { CommerceEntitlementsSummary } from "../../types/commerce";

interface AppHubSettingsPanelProps {
  user: { uid?: string; email?: string | null } | null;
  profile: any;
  subscriptionStatus: string;
  entitlements: CommerceEntitlementsSummary | null;
  onNavigateToProfile: () => void;
  onOpenMemberships: () => void;
}

export function AppHubSettingsPanel({
  user,
  profile,
  subscriptionStatus,
  entitlements,
  onNavigateToProfile,
  onOpenMemberships
}: AppHubSettingsPanelProps) {
  const { theme, setTheme } = useOptionalTheme();
  const {
    connected,
    username,
    hasInsightsPermission,
    hasPublishPermission,
    lastError: threadsConnError,
    connectThreads,
    tryAnotherThreadsAccount,
    refreshConnection,
    disconnectThreads
  } = useOptionalThreadsConnection();
  const [expectedThreadsHandle, setExpectedThreadsHandle] = useState("");
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const membership = getMembershipSummaryLabel(entitlements, subscriptionStatus);

  const handleSignOut = async () => {
    setLogoutError(null);
    try {
      const currentUid = auth.currentUser?.uid;
      clearThreadsLocalConnection(currentUid);
      window.dispatchEvent(new CustomEvent("threadsworks-user-signout"));
      await signOut(auth);
    } catch (err: any) {
      setLogoutError(err?.message || "Could not sign out right now.");
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white tracking-tight">
          Settings
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-0.5">
          Manage your account, connected social accounts, global appearance, and membership across all {CONTENT_PAYS_US_APPS.length} ContentPaysUs applications.
        </p>
      </div>

      {/* 1. Account & Identity */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <User className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">Account &amp; Creator Profile</h3>
          </div>
          <button
            type="button"
            onClick={onNavigateToProfile}
            className="min-h-[36px] rounded-xl bg-violet-600 hover:bg-violet-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer transition"
          >
            Edit Profile &amp; Voice
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
              {profile?.email || user?.email || "Signed-in account"}
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              One unified identity shared across ThreadsWorks, ProductWorks, StoreWorks, and all ContentPaysUs apps.
            </p>
          </div>
          <span className="rounded-full bg-brand-surface border border-brand-border px-3 py-1 text-xs font-bold text-brand-text-strong shrink-0">
            {membership.label}
          </span>
        </div>
      </section>

      {/* 2. Global Appearance (Light & Dark Mode) */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          {theme === "dark" ? (
            <Moon className="h-4 w-4 text-violet-400" aria-hidden="true" />
          ) : (
            <Sun className="h-4 w-4 text-violet-600" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">Appearance</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Synchronizes instantly across App Hub, ThreadsWorks, ProductWorks, and StoreWorks Marketplace.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`min-h-[48px] rounded-xl border p-3 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              theme === "light"
                ? "border-violet-500 bg-brand-surface text-brand-text-strong ring-2 ring-violet-500/20"
                : "border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:border-violet-300"
            }`}
          >
            <Sun className="h-4 w-4" aria-hidden="true" />
            <span>Light Mode</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`min-h-[48px] rounded-xl border p-3 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              theme === "dark"
                ? "border-violet-500 bg-brand-surface text-brand-text-strong ring-2 ring-violet-500/20"
                : "border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:border-violet-300"
            }`}
          >
            <Moon className="h-4 w-4" aria-hidden="true" />
            <span>Dark Mode</span>
          </button>
        </div>
      </section>

      {/* 3. Connected Social Accounts (Meta Threads) */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <AtSign className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                Connected Meta Threads Account
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Powers direct scheduling, analytics sync, and automatic StoreWorks social profile linking.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refreshConnection()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verify</span>
          </button>
        </div>

        {threadsConnError && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-200 space-y-2">
            <p className="font-semibold">{threadsConnError}</p>
            <button
              type="button"
              onClick={() => tryAnotherThreadsAccount("/workspace", expectedThreadsHandle)}
              className="min-h-[30px] rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-200 cursor-pointer"
            >
              Try another Threads account
            </button>
          </div>
        )}

        {connected ? (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-700/40 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Connected as @{username}</span>
              </div>
              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Publish: {hasPublishPermission ? "Ready" : "Pending"} · Insights: {hasInsightsPermission ? "Ready" : "Pending"}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={expectedThreadsHandle}
                onChange={(e) => setExpectedThreadsHandle(e.target.value)}
                placeholder="Optional expected @handle"
                className="min-w-[180px] flex-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => tryAnotherThreadsAccount("/workspace", expectedThreadsHandle)}
                  className="min-h-[34px] rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
                >
                  Try another Threads account
                </button>
                <button
                  type="button"
                  onClick={() => connectThreads("/workspace", { replaceConnection: true, expectedUsername: expectedThreadsHandle })}
                  className="min-h-[34px] rounded-lg border border-brand-border bg-brand-surface px-3 py-1 text-xs font-semibold text-brand-text-strong cursor-pointer"
                >
                  Reconnect
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const result = await disconnectThreads();
                    if (!result.success) window.alert(result.error);
                  }}
                  className="min-h-[34px] rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-3 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Connect Meta Threads to schedule posts automatically and track live analytics. Confirm you are signed into the intended account on threads.com before authorizing.
              </p>
              <ThreadsConnectButton returnTo="/workspace" expectedUsername={expectedThreadsHandle} />
            </div>
            <input
              type="text"
              value={expectedThreadsHandle}
              onChange={(e) => setExpectedThreadsHandle(e.target.value)}
              placeholder="Optional: expected Threads @handle (e.g. @yourhandle)"
              className="w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
            />
          </div>
        )}
      </section>

      {/* 4. Membership Management */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          {membership.isOwner ? (
            <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <CreditCard className="h-5 w-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-sm font-bold text-slate-950 dark:text-white">
              Membership &amp; Subscriptions
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              {membership.isOwner
                ? "Complimentary Founder Access active across the ContentPaysUs ecosystem."
                : membership.isPremium
                ? `Active plan: ${membership.label}. Manage billing, invoices, or connected app plans.`
                : "View ThreadsWorks Pro, ProductWorks Pro, ContentPaysClub, and ContentPaysBundle options."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenMemberships}
          className="min-h-[40px] rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-100 shrink-0 cursor-pointer"
        >
          Manage Membership
        </button>
      </section>

      {/* 5. Sign Out */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {logoutError && (
          <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
            {logoutError}
          </p>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="ml-auto inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 transition cursor-pointer"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
