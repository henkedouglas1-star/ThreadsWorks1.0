import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Crown,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  X
} from "lucide-react";
import { getClientConsolidationFlags } from "../../config/featureFlags";
import { getUnifiedHubAppFromSearch, getUnifiedHubPath, getUnifiedPlatformEntries } from "../../lib/unifiedHubNavigation";
import { UnifiedHubCards, UnifiedGroupWorkspace } from "../unified/UnifiedHubView";
import { searchUnifiedCapabilities, type UnifiedAppId } from "../../../shared/unifiedAppsRegistry";
import ThreadsWorksLogo from "../ThreadsWorksLogo";
import { useOptionalTheme } from "../../context/ThemeContext";
import { useOptionalThreadsConnection } from "../../context/ThreadsConnectionContext";
import { useOptionalAppEntitlements } from "../../context/AppEntitlementContext";
import { resolveAppAccessState } from "../../config/upgradeRegistry";
import {
  APP_HUB_FIRST_SALE_FEATURE,
  APP_HUB_SECTIONS,
  getAppHubEntriesBySection,
  getAppHubEntryById,
  getAppHubInventoryStats,
  getMembershipSummaryLabel,
  resolveAppHubMembershipState,
  searchAppHubEntries,
  type AppHubEntry,
  type AppHubSectionId
} from "../../data/appHubRegistry";
import type { AppHubUserPreferences } from "../../lib/appHubPreferences";
import type { CommerceEntitlementsSummary } from "../../types/commerce";
import { AppHubIconTile } from "./AppHubIconTile";
import { AppHubDetailSheet } from "./AppHubDetailSheet";
import {
  ResponsiveBrandHeader,
  useResponsiveViewportPlaceholder
} from "../shared/ResponsiveBrandHeader";

interface AppHubLauncherProps {
  entitlements: CommerceEntitlementsSummary | null;
  subscriptionStatus: string;
  activeProjectsCount: number;
  preferences: AppHubUserPreferences;
  onLaunchEntry: (entry: AppHubEntry) => void;
  onOpenFirstSaleEngine: () => void;
  onOpenMemberships: () => void;
  onOpenSettings: () => void;
  onToggleFavorite: (entryId: string) => void;
  onToggleSection: (sectionId: AppHubSectionId) => void;
}

export function AppHubLauncher({
  entitlements,
  subscriptionStatus,
  activeProjectsCount,
  preferences,
  onLaunchEntry,
  onOpenFirstSaleEngine,
  onOpenMemberships,
  onOpenSettings,
  onToggleFavorite,
  onToggleSection
}: AppHubLauncherProps) {
  const { theme, toggleTheme } = useOptionalTheme();
  const { connected: threadsConnected } = useOptionalThreadsConnection();
  const entitlementCtx = useOptionalAppEntitlements();
  const [searchQuery, setSearchQuery] = useState("");
  const flags = getClientConsolidationFlags();
  const unifiedEnabled = flags.unifiedAppHubV1;
  const [groupId, setGroupId] = useState<UnifiedAppId | null>(() => typeof window === "undefined" ? null : getUnifiedHubAppFromSearch(window.location.search));
  useEffect(() => {
    const onPop = () => setGroupId(getUnifiedHubAppFromSearch(window.location.search));
    const onReset = () => setGroupId(null);
    window.addEventListener("popstate", onPop);
    window.addEventListener("reset-workspace-root", onReset);
    return () => { window.removeEventListener("popstate", onPop); window.removeEventListener("reset-workspace-root", onReset); };
  }, []);
  const selectGroup = (id: UnifiedAppId | null) => {
    setGroupId(id);
    setSearchQuery("");
    const path = getUnifiedHubPath(id);
    if (typeof window !== "undefined" && window.location.pathname + window.location.search !== path) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new CustomEvent("apphub-route-change", { detail: { path } }));
    }
  };
  const [inspectEntry, setInspectEntry] = useState<AppHubEntry | null>(null);
  const searchPlaceholder = useResponsiveViewportPlaceholder(
    "Search apps or goals",
    'Search apps or goals (e.g. "Create a product")',
    1024
  );

  const inventory = useMemo(() => getAppHubInventoryStats(), []);
  const membership = useMemo(
    () => getMembershipSummaryLabel(entitlements, subscriptionStatus),
    [entitlements, subscriptionStatus]
  );

  const searchResult = useMemo(() => searchAppHubEntries(searchQuery), [searchQuery]);
  const isSearching = searchQuery.trim().length > 0;
  const groupMatches = useMemo(() => {
    if (!isSearching || !unifiedEnabled) return [];
    const match = searchUnifiedCapabilities(searchQuery);
    return Array.from(new Set([...match.apps.map(app => app.id), ...(match.studios.length ? ["threadsworks" as const] : [])]));
  }, [isSearching, searchQuery, unifiedEnabled]);
  const visibleSearchEntries = unifiedEnabled && !flags.experimentalAutomationAgents ? searchResult.entries.filter(entry => entry.id !== "projectz") : searchResult.entries;

  const favoriteEntries = useMemo(
    () =>
      preferences.favoriteIds
        .map((id) => getAppHubEntryById(id))
        .filter((e): e is AppHubEntry => Boolean(e)),
    [preferences.favoriteIds]
  );

  const recentEntries = useMemo(
    () =>
      preferences.recentIds
        .map((id) => getAppHubEntryById(id))
        .filter((e): e is AppHubEntry => Boolean(e)),
    [preferences.recentIds]
  );

  const renderTile = (entry: AppHubEntry) => {
    const customAriaLabel =
      entry.id === "projects"
        ? `Navigate to Projects (${activeProjectsCount})`
        : undefined;
    const badgeText =
      entry.id === "projects" && activeProjectsCount > 0
        ? String(activeProjectsCount)
        : undefined;

    return (
      <AppHubIconTile
        key={entry.id}
        entry={entry}
        membershipState={resolveAppHubMembershipState(entry, entitlements)}
        accessState={resolveAppAccessState(entry.id, entitlements ?? entitlementCtx?.entitlements, entitlementCtx?.usage)}
        isFavorite={preferences.favoriteIds.includes(entry.id)}
        customAriaLabel={customAriaLabel}
        badgeText={badgeText}
        onLaunch={onLaunchEntry}
        onToggleFavorite={onToggleFavorite}
        onInspect={setInspectEntry}
      />
    );
  };

  return (
    <div className="space-y-6 text-left max-w-full overflow-x-hidden">
      {/* Compact Creator OS Header (Two-Row Mobile / Single-Row Desktop) */}
      <header className="rounded-2xl tw-surface-elevated tw-texture-dots p-3.5 sm:p-5 space-y-4 min-w-0 max-w-full">
        <ResponsiveBrandHeader
          testId="apphub-header"
          brand={<ThreadsWorksLogo variant="full" size="sm" showTagline={false} />}
          brandAccessory={
            <span className="rounded-full bg-brand-surface border border-brand-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-text-strong whitespace-nowrap">
              Creator OS
            </span>
          }
          badges={
            <>
              {/* Mobile-visible Creator OS pill sits cleanly on Row 2 with membership badges */}
              <span className="md:hidden inline-flex min-h-[30px] items-center rounded-full bg-brand-surface border border-brand-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-text-strong whitespace-nowrap">
                Creator OS
              </span>

              {/* Compact Membership Status Shortcut (Row 2 on mobile, inline before controls on desktop) */}
              <button
                type="button"
                id="apphub-membership-badge"
                onClick={onOpenMemberships}
                aria-label="Open Memberships"
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  membership.isPremium
                    ? "border-brand-border bg-brand-surface text-brand-text-strong"
                    : "border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 hover:border-violet-400"
                }`}
              >
                {membership.isOwner ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Crown className="h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                )}
                <span>{membership.label}</span>
              </button>

              {/* Compact Meta Connection Status */}
              <button
                type="button"
                onClick={onOpenSettings}
                title={threadsConnected ? "Meta Threads connected" : "Connect Meta Threads in Settings"}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 hover:border-violet-400/60 whitespace-nowrap transition cursor-pointer"
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    threadsConnected ? "bg-emerald-500" : "bg-slate-400 dark:bg-zinc-600"
                  }`}
                />
                <span>{threadsConnected ? "Threads Connected" : "Threads Offline"}</span>
              </button>
            </>
          }
          actions={
            <>
              {/* Direct Light / Dark Mode Toggle */}
              <button
                type="button"
                id="apphub-theme-toggle"
                onClick={toggleTheme}
                title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {/* Settings Shortcut */}
              <button
                type="button"
                id="apphub-settings-btn"
                onClick={onOpenSettings}
                title="App Hub Settings"
                aria-label="Open Settings"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <Settings className="h-4 w-4" />
              </button>
            </>
          }
        />

        {/* App Hub Heading + Global Search */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 min-w-0">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                App Hub
              </h1>
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                {unifiedEnabled ? "7 applications" : `${inventory.totalEntries} tools & apps`}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
              Everything you need to build your creator business.
            </p>
          </div>

          <div className="relative w-full md:w-[320px] lg:w-[400px] md:shrink-0 min-w-0">
            <label htmlFor="apphub-search-input" className="sr-only">
              Search applications, tools, or creator outcomes
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              id="apphub-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 pl-9 pr-8 py-2 text-[13px] sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-500 dark:placeholder:text-zinc-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20 transition"
            />
            {isSearching && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Featured First Sale Engine Card (Compact, Visually Distinctive) */}
      {((!isSearching && (!unifiedEnabled || !groupId)) || (isSearching && searchResult.matchesFirstSale)) && (
        <section aria-label="First Sale Engine">
          <button
            type="button"
            id="apphub-first-sale-card"
            onClick={onOpenFirstSaleEngine}
            className="w-full group rounded-2xl border border-violet-300/80 dark:border-violet-500/40 bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 p-4 sm:p-5 text-left text-white shadow-md shadow-violet-600/15 hover:brightness-105 active:scale-[0.995] transition-all cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 border border-white/25 backdrop-blur-xs">
                <Compass className="h-6 w-6 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-violet-100 bg-white/15 rounded-full px-2 py-0.5">
                    Guided Roadmap
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight mt-0.5 truncate">
                  {APP_HUB_FIRST_SALE_FEATURE.name}
                </h2>
                <p className="text-xs sm:text-sm text-violet-100/95">
                  {APP_HUB_FIRST_SALE_FEATURE.tagline}
                </p>
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 group-hover:bg-white/25 transition">
              <ArrowRight className="h-4 w-4 text-white group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
            </div>
          </button>
        </section>
      )}

      {/* Search Results View OR Full Sectioned App Launcher */}
      {isSearching ? (
        <section className="space-y-3" aria-label="Search results">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Search Results ({visibleSearchEntries.length + groupMatches.length})
            </h2>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>

          {groupMatches.length > 0 && <UnifiedHubCards appIds={groupMatches} onSelect={selectGroup} />}
          {visibleSearchEntries.length === 0 && groupMatches.length === 0 && !searchResult.matchesFirstSale ? (
            <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-8 text-center space-y-2">
              <Sparkles className="h-6 w-6 text-violet-600 dark:text-violet-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                No matching applications for &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Try searching by goal like &ldquo;Create a product&rdquo;, &ldquo;Write a post&rdquo;, &ldquo;Find customers&rdquo;, &ldquo;Schedule content&rdquo;, or &ldquo;Affiliate marketing&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
              {visibleSearchEntries.map(renderTile)}
            </div>
          )}
        </section>
      ) : unifiedEnabled && groupId ? (
        <UnifiedGroupWorkspace key={groupId} appId={groupId} experimental={flags.experimentalAutomationAgents} studiosEnabled={flags.unifiedStudiosV1} onBack={() => selectGroup(null)} renderTile={renderTile} />
      ) : unifiedEnabled ? (
        <div className="space-y-5">
          <UnifiedHubCards onSelect={selectGroup} />
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border-primary bg-bg-card p-3">
            <span className="text-sm font-semibold text-text-primary">Shared creator projects</span>
            <button type="button" aria-label={`Navigate to Projects (${activeProjectsCount})`} onClick={() => { const entry = getAppHubEntryById("projects"); if (entry) onLaunchEntry(entry); }} className="min-h-10 shrink-0 px-3 rounded-lg border border-border-primary text-xs font-semibold text-brand-text hover:bg-bg-card-hover">Projects ({activeProjectsCount})</button>
          </div>
          <details className="rounded-2xl border border-border-primary bg-bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-text-primary">Quick access, favorites & recent tools</summary>
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {Array.from(new Map([...getUnifiedPlatformEntries(), ...favoriteEntries, ...recentEntries].filter(e => e.id !== "projects" && (flags.experimentalAutomationAgents || e.id !== "projectz")).map(e => [e.id,e])).values()).map(renderTile)}
            </div>
          </details>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Favorites Strip (when present) */}
          {favoriteEntries.length > 0 && (
            <section className="space-y-2.5" aria-label="Favorite applications">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                  <span>Favorites</span>
                  <span className="text-slate-400 dark:text-zinc-500 font-medium tabular-nums">
                    ({favoriteEntries.length})
                  </span>
                </h2>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {favoriteEntries.map(renderTile)}
              </div>
            </section>
          )}

          {/* Recently Used Strip (when present) */}
          {recentEntries.length > 0 && (
            <section className="space-y-2.5" aria-label="Recently used applications">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <span>Recently Used</span>
                  <span className="text-slate-400 dark:text-zinc-500 font-medium tabular-nums">
                    ({recentEntries.length})
                  </span>
                </h2>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {recentEntries.slice(0, 6).map(renderTile)}
              </div>
            </section>
          )}

          {/* Canonical Collapsible Sections */}
          {APP_HUB_SECTIONS.map((section) => {
            const entries = getAppHubEntriesBySection(section.id);
            const collapsed = Boolean(preferences.collapsedSections[section.id]);
            return (
              <section
                key={section.id}
                aria-labelledby={`apphub-section-${section.id}`}
                className="space-y-2.5"
              >
                <button
                  type="button"
                  onClick={() => onToggleSection(section.id)}
                  aria-expanded={!collapsed}
                  className="w-full flex items-center justify-between px-1 py-1 text-left group cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {collapsed ? (
                      <ChevronRight className="h-4 w-4 text-slate-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400 dark:text-zinc-500 shrink-0" aria-hidden="true" />
                    )}
                    <h2
                      id={`apphub-section-${section.id}`}
                      className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200 group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors"
                    >
                      {section.label}
                    </h2>
                    <span className="text-xs font-medium text-slate-500 dark:text-zinc-500 tabular-nums">
                      ({entries.length})
                    </span>
                  </div>
                </button>

                {!collapsed && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                    {entries.map(renderTile)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Detail Panel Sheet */}
      <AppHubDetailSheet
        entry={inspectEntry}
        membershipState={
          inspectEntry
            ? resolveAppHubMembershipState(inspectEntry, entitlements)
            : "Available"
        }
        isFavorite={inspectEntry ? preferences.favoriteIds.includes(inspectEntry.id) : false}
        onClose={() => setInspectEntry(null)}
        onLaunch={onLaunchEntry}
        onToggleFavorite={onToggleFavorite}
        onOpenMemberships={onOpenMemberships}
      />
    </div>
  );
}
