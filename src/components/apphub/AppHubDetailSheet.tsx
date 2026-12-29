import React from "react";
import { ArrowRight, Check, CheckCircle2, Clock, CreditCard, Lock, Sparkles, Star, X } from "lucide-react";
import {
  getAppHubEntryById,
  type AppHubEntry,
  type AppHubMembershipState
} from "../../data/appHubRegistry";
import {
  getMetadataForAppHubEntry,
  getShareableUrlForEntry
} from "../../lib/appHubRouting";
import {
  getAppUpgradeConfig,
  getRecommendedActionForApp,
  resolveAppAccessState
} from "../../config/upgradeRegistry";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";
import PageShareButton from "../PageShareButton";
import { APP_HUB_ICON_MAP, getAccentContainerClass } from "./AppHubIconTile";

interface AppHubDetailSheetProps {
  entry: AppHubEntry | null;
  membershipState: AppHubMembershipState;
  isFavorite: boolean;
  onClose: () => void;
  onLaunch: (entry: AppHubEntry) => void;
  onToggleFavorite: (entryId: string) => void;
  onOpenMemberships: () => void;
}

export function AppHubDetailSheet({
  entry,
  membershipState,
  isFavorite,
  onClose,
  onLaunch,
  onToggleFavorite,
  onOpenMemberships
}: AppHubDetailSheetProps) {
  const entitlementCtx = useOptionalAppEntitlements();

  if (!entry) return null;
  const Icon = APP_HUB_ICON_MAP[entry.icon] || Sparkles;
  const upgradeCfg = getAppUpgradeConfig(entry.id, entitlementCtx?.plans);
  const accessState = resolveAppAccessState(
    entry.id,
    entitlementCtx?.entitlements,
    entitlementCtx?.usage
  );
  const recommendedAction = getRecommendedActionForApp(accessState);
  const userOwnsAccess = accessState === "Pro" || accessState === "Included in Bundle";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apphub-detail-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-2xl space-y-5 max-h-[88dvh] overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl ${getAccentContainerClass(entry.accent)}`}
            >
              <Icon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="apphub-detail-title"
                className="text-lg font-bold text-slate-950 dark:text-white truncate"
              >
                {entry.name}
              </h2>
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">
                {entry.tagline}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close application details"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Accurate Access & Status Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              userOwnsAccess || accessState === "Free" || accessState === "Free Access Remaining"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-700/40 text-emerald-800 dark:text-emerald-300"
                : accessState === "Coming Soon" || membershipState === "In Development"
                  ? "bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-700/40 text-indigo-800 dark:text-indigo-300"
                  : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-700/40 text-amber-800 dark:text-amber-300"
            }`}
          >
            {userOwnsAccess ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : accessState === "Coming Soon" || membershipState === "In Development" ? (
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {accessState}
          </span>
          <span className="rounded-full bg-slate-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-zinc-300 capitalize">
            {entry.section.replace(/-/g, " ")}
          </span>
        </div>

        {/* Description & Details */}
        <div className="space-y-3 text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
          <p>{entry.description}</p>

          {entry.availabilityNote && (
            <p className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-3 text-xs text-slate-600 dark:text-zinc-400">
              {entry.availabilityNote}
            </p>
          )}

          {/* In-Hub Verified Benefits & Pricing Preview (hidden if user already owns full access) */}
          {!userOwnsAccess && accessState !== "Coming Soon" && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                  {upgradeCfg.proPlanName}
                </span>
                <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {upgradeCfg.monthlyPriceLabel}
                </span>
              </div>
              <ul className="space-y-1">
                {upgradeCfg.premiumFeatures.slice(0, 3).map((feat) => (
                  <li key={feat} className="flex items-start gap-2 text-xs text-slate-700 dark:text-zinc-300">
                    <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {entry.intendedOutputs && entry.intendedOutputs.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                What you can create
              </p>
              <ul className="space-y-1 text-xs text-slate-700 dark:text-zinc-300 list-disc pl-4">
                {entry.intendedOutputs.map((out) => (
                  <li key={out}>{out}</li>
                ))}
              </ul>
            </div>
          )}

          {entry.connectedAppIds && entry.connectedAppIds.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Connected apps
              </p>
              <div className="flex flex-wrap gap-1.5">
                {entry.connectedAppIds.map((cid) => {
                  const target = getAppHubEntryById(cid);
                  if (!target) return null;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => {
                        onClose();
                        onLaunch(target);
                      }}
                      className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-violet-400 transition cursor-pointer"
                    >
                      {target.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleFavorite(entry.id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
            >
              <Star
                className={`h-3.5 w-3.5 ${
                  isFavorite ? "fill-amber-400 text-amber-500" : "text-slate-500 dark:text-zinc-400"
                }`}
                aria-hidden="true"
              />
              <span>{isFavorite ? "Favorited" : "Favorite"}</span>
            </button>
            <PageShareButton
              url={getShareableUrlForEntry(entry)}
              title={getMetadataForAppHubEntry(entry).shareTitle}
              description={getMetadataForAppHubEntry(entry).shareDescription}
              label="Share"
              ariaLabel={`Share ${entry.name}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-2">
            {userOwnsAccess ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMemberships();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manage Subscription</span>
              </button>
            ) : (
              accessState !== "Coming Soon" && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (entitlementCtx) {
                      entitlementCtx.openUpgradeModal({
                        appId: entry.id,
                        reason: accessState === "Limit Reached" ? "limit_reached" : "voluntary",
                        entryPoint: "apphub_detail_sheet"
                      });
                    } else {
                      onOpenMemberships();
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-violet-300 dark:border-violet-600/50 bg-brand-surface px-3.5 py-2 text-xs font-bold text-brand-text-strong cursor-pointer"
                >
                  <span>{recommendedAction === "Upgrade" ? "Upgrade" : "View Benefits"}</span>
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunch(entry);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs cursor-pointer"
            >
              <span>Open {entry.shortName}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
