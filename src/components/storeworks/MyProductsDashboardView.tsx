import React, { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Check,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Megaphone,
  PlusCircle,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users
} from "lucide-react";
import {
  buildPublicCreatorUrl,
  buildPublicListingUrl,
  formatFileMetadataBadge,
  getListingCardSummary,
  type MarketplaceAnalyticsSummary,
  type MarketplaceListing,
  type MarketplaceModerationAction,
  type MarketplaceProfileResponse,
  type MarketplaceReportRecord
} from "../../types/freeMarketplace";
import {
  copyShareUrl,
  deleteMyListing,
  fetchModerationAccess,
  fetchModerationReports,
  fetchMyListings,
  fetchMyMarketplaceAnalytics,
  fetchMyMarketplaceProfile,
  submitModerationDecision,
  trackListingPromoHandoff,
  updateMyListing
} from "../../lib/marketplaceClient";
import { launchThreadsWorksPromotion } from "../../lib/marketplacePromoHandoff";
import {
  MK_BTN_DANGER,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_CARD,
  MK_PANEL,
  MarketplaceCoverImage
} from "./marketplaceStyles";

type DashboardFilter =
  | "all"
  | "published"
  | "draft"
  | "unpublished"
  | "productworks"
  | "upload"
  | "moderation";

interface MyProductsDashboardViewProps {
  user: User;
  onNavigate: (path: string) => void;
  onProfileLoaded?: (profile: MarketplaceProfileResponse) => void;
}

function StatusBadge({ status }: { status: MarketplaceListing["status"] }) {
  if (status === "published") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-700/50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Published
      </span>
    );
  }
  if (status === "unpublished") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
        Unpublished
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:text-zinc-300">
      Draft
    </span>
  );
}

export function MyProductsDashboardView({
  user,
  onNavigate,
  onProfileLoaded
}: MyProductsDashboardViewProps) {
  const [items, setItems] = useState<MarketplaceListing[]>([]);
  const [profile, setProfile] = useState<MarketplaceProfileResponse | null>(null);
  const [analytics, setAnalytics] = useState<MarketplaceAnalyticsSummary | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [reports, setReports] = useState<MarketplaceReportRecord[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<DashboardFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmPublishItem, setConfirmPublishItem] = useState<MarketplaceListing | null>(null);
  const [publishConsentChecked, setPublishConsentChecked] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      fetchMyListings(user),
      fetchMyMarketplaceProfile(user),
      fetchMyMarketplaceAnalytics(user).catch(() => null),
      fetchModerationAccess(user).catch(() => ({ isAdmin: false }))
    ])
      .then(([list, prof, stats, modAccess]) => {
        if (!active) return;
        setItems(list);
        setProfile(prof);
        setAnalytics(stats);
        setIsAdmin(Boolean(modAccess?.isAdmin));
        onProfileLoaded?.(prof);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load your products.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!isAdmin || filter !== "moderation") return;
    let active = true;
    setReportsLoading(true);
    fetchModerationReports(user)
      .then((res) => {
        if (active) setReports(res.reports || []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load moderation queue.");
      })
      .finally(() => {
        if (active) setReportsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, filter, user]);

  const counts = useMemo(() => {
    const published = items.filter((i) => i.status === "published").length;
    const draft = items.filter((i) => i.status === "draft").length;
    const unpublished = items.filter((i) => i.status === "unpublished").length;
    const productworks = items.filter((i) => i.sourceType === "productworks").length;
    const upload = items.filter((i) => i.sourceType === "upload").length;
    const downloads = items.reduce((sum, i) => sum + (i.downloadCount || 0), 0);
    const views = items.reduce((sum, i) => sum + (i.viewCount || 0), 0);
    const shares = items.reduce((sum, i) => sum + (i.shareCount || 0), 0);
    const promoHandoffs = items.reduce((sum, i) => sum + (i.promoHandoffCount || 0), 0);
    return {
      total: items.length,
      published,
      draft,
      unpublished,
      productworks,
      upload,
      downloads,
      views,
      shares,
      promoHandoffs
    };
  }, [items]);

  const filtered = useMemo(() => {
    switch (filter) {
      case "published":
        return items.filter((i) => i.status === "published");
      case "draft":
        return items.filter((i) => i.status === "draft");
      case "unpublished":
        return items.filter((i) => i.status === "unpublished");
      case "productworks":
        return items.filter((i) => i.sourceType === "productworks");
      case "upload":
        return items.filter((i) => i.sourceType === "upload");
      default:
        return items;
    }
  }, [items, filter]);

  const handlePublishConfirm = async () => {
    if (!confirmPublishItem || !publishConsentChecked) return;
    setBusyId(confirmPublishItem.id);
    setError("");
    setNotice("");
    try {
      const { listing } = await updateMyListing(user, confirmPublishItem.id, {
        status: "published",
        publicationConfirmed: true
      });
      setItems((prev) => prev.map((i) => (i.id === listing.id ? listing : i)));
      setNotice(`"${listing.title}" is now published on StoreWorks Marketplace.`);
      setConfirmPublishItem(null);
      setPublishConsentChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish product.");
    } finally {
      setBusyId(null);
    }
  };

  const handleUnpublish = async (item: MarketplaceListing) => {
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const { listing } = await updateMyListing(user, item.id, { status: "unpublished" });
      setItems((prev) => prev.map((i) => (i.id === listing.id ? listing : i)));
      setNotice(`"${listing.title}" was unpublished and hidden from the public marketplace.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unpublish product.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: MarketplaceListing) => {
    if (
      !window.confirm(
        `Delete "${item.title}" from StoreWorks? Your original ProductWorks project (if imported) will NOT be deleted.`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      await deleteMyListing(user, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setNotice(`Removed "${item.title}" from StoreWorks.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove listing.");
    } finally {
      setBusyId(null);
    }
  };

  const handleModerationAction = async (
    report: MarketplaceReportRecord,
    action: MarketplaceModerationAction
  ) => {
    setBusyId(report.id);
    setError("");
    setNotice("");
    try {
      await submitModerationDecision(user, report.listingId, {
        action,
        reportId: report.id
      });
      const fresh = await fetchModerationReports(user);
      setReports(fresh.reports || []);
      setNotice(`Moderation action "${action.replace(/_/g, " ")}" recorded for "${report.listingTitle}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record moderation decision.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (id: string, url: string) => {
    const ok = await copyShareUrl(url);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    }
  };

  const openReportsCount = reports.filter((r) => r.status === "open").length;

  const filterTabs: Array<{ id: DashboardFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.total },
    { id: "published", label: "Published", count: counts.published },
    { id: "draft", label: "Drafts", count: counts.draft },
    { id: "unpublished", label: "Unpublished", count: counts.unpublished },
    { id: "productworks", label: "ProductWorks", count: counts.productworks },
    { id: "upload", label: "Uploads", count: counts.upload },
    ...(isAdmin ? [{ id: "moderation" as const, label: "Moderation", count: openReportsCount }] : [])
  ];

  const totalViews = analytics?.totalViews ?? counts.views;
  const totalDownloads = analytics?.totalDownloads ?? counts.downloads;
  const storefrontVisits = analytics?.storefrontVisits ?? profile?.storefrontVisits ?? 0;
  const totalShares = analytics?.totalShares ?? counts.shares;
  const totalPromos = analytics?.promoHandoffs ?? counts.promoHandoffs;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className={MK_PANEL}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              My Products
            </h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Manage your published products, private drafts, real marketplace analytics, and ThreadsWorks promotions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/publish?source=productworks")}
              className={MK_BTN_PRIMARY}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Import from ProductWorks</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/publish?source=upload")}
              className={MK_BTN_SECONDARY}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload External File</span>
            </button>
            {profile?.id && (
              <button
                type="button"
                onClick={() => handleCopy("storefront", buildPublicCreatorUrl(profile.id))}
                className={MK_BTN_SECONDARY}
              >
                {copiedId === "storefront" ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Storefront Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>Share Storefront</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Measured Marketplace Outcome Analytics */}
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-zinc-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              <BarChart3 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <span>Measured Marketplace Outcomes</span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-zinc-400">
              Real deduplicated events only · zero estimates
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Published</p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {counts.published}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Product Views</p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {totalViews.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Downloads</p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {totalDownloads.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 inline-flex items-center gap-1">
                <Users className="h-3 w-3" aria-hidden="true" />
                Storefront Visits
              </p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {storefrontVisits.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Link Shares</p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {totalShares.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 p-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Threads Promos</p>
              <p className="text-xl font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
                {totalPromos.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === tab.id
                ? "bg-violet-600 text-white shadow-xs"
                : "border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
            }`}
          >
            {tab.id === "moderation" && <Shield className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                filter === tab.id
                  ? "bg-white/20 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Admin Moderation Queue (Server-Authorized Administrators Only) */}
      {filter === "moderation" && isAdmin ? (
        <section className={`${MK_PANEL} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                Marketplace Safety &amp; Moderation Queue
              </h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Review reported listings and record audited visibility decisions. Listings are never auto-removed without administrator verification.
              </p>
            </div>
          </div>

          {reportsLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-600 dark:text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-violet-600" aria-hidden="true" />
              <span>Loading moderation reports…</span>
            </div>
          ) : reports.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-zinc-400 py-6 text-center">
              No listing reports in the queue.
            </p>
          ) : (
            <div className="space-y-3">
              {reports.map((report) => {
                const isBusy = busyId === report.id;
                return (
                  <div
                    key={report.id}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-950 dark:text-white">
                          {report.listingTitle}
                        </span>
                        <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-600/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                          Reason: {report.reason.replace(/_/g, " ")}
                        </span>
                        <span className="rounded-full bg-slate-200 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                          Listing: {report.listingModerationStatus}
                        </span>
                        <span className="rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                          Report: {report.status}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {report.createdAt ? new Date(report.createdAt).toLocaleString() : ""}
                      </span>
                    </div>

                    {report.details && (
                      <p className="text-xs text-slate-700 dark:text-zinc-300 break-words">
                        {report.details}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleModerationAction(report, "dismiss")}
                        className={`${MK_BTN_SECONDARY} min-h-[34px] px-3 py-1 text-xs`}
                      >
                        Dismiss Report
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleModerationAction(report, "mark_under_review")}
                        className={`${MK_BTN_SECONDARY} min-h-[34px] px-3 py-1 text-xs`}
                      >
                        Mark Under Review
                      </button>
                      {report.listingModerationStatus !== "hidden" ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleModerationAction(report, "hide")}
                          className={`${MK_BTN_DANGER} min-h-[34px] px-3 py-1 text-xs`}
                        >
                          Hide Listing
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleModerationAction(report, "restore")}
                          className={`${MK_BTN_PRIMARY} min-h-[34px] px-3 py-1 text-xs`}
                        >
                          Restore Listing
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <span>Loading your StoreWorks products…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className={`${MK_PANEL} text-center py-12 space-y-4`}>
          <Sparkles className="h-7 w-7 text-violet-600 dark:text-violet-400 mx-auto" aria-hidden="true" />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-slate-950 dark:text-white">
              {items.length === 0 ? "Your StoreWorks library is empty" : "No products in this filter"}
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              {items.length === 0
                ? "Import a completed ProductWorks product without downloading or re-uploading, or upload an external free resource."
                : "Switch tabs above or add a new product to your library."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/publish?source=productworks")}
              className={MK_BTN_PRIMARY}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Import from ProductWorks</span>
            </button>
            <a href="/apps/productworks" className={MK_BTN_SECONDARY}>
              Open ProductWorks
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isBusy = busyId === item.id;
            const isPublished = item.status === "published";
            const fileBadge = formatFileMetadataBadge(item.format, item.bytes);
            const summary = getListingCardSummary(item);

            return (
              <article
                key={item.id}
                className={`${MK_CARD} p-4 sm:p-5 flex flex-col lg:flex-row gap-4 lg:items-center`}
              >
                {/* Thumbnail */}
                <div className="w-full lg:w-44 shrink-0 rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800">
                  <MarketplaceCoverImage
                    coverUrl={item.coverImageUrl}
                    title={item.title}
                    category={item.category}
                    format={item.format}
                    fitMode={item.coverFitMode}
                    focalX={item.coverFocalX}
                    focalY={item.coverFocalY}
                    user={user}
                    className="aspect-[16/10]"
                  />
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={item.status} />
                    {item.moderationStatus === "hidden" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-600/50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-200">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Hidden by Moderator
                      </span>
                    )}
                    {item.moderationStatus === "under_review" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-600/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                        Under Review
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                      {item.category}
                    </span>
                    <span className="rounded-full bg-slate-100 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 uppercase">
                      {fileBadge}
                    </span>
                    {item.sourceType === "productworks" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-surface border border-brand-border px-2.5 py-0.5 text-[11px] font-semibold text-brand-text-strong">
                        <Sparkles className="h-3 w-3 text-brand-text" aria-hidden="true" />
                        <span>
                          ProductWorks
                          {item.sourceVersionNumber ? ` v${item.sourceVersionNumber}` : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-200 dark:border-zinc-700 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                        External Upload
                      </span>
                    )}
                  </div>

                  <h2 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white break-words">
                    {item.title}
                  </h2>

                  {item.moderationReason && (
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                      Moderation note: {item.moderationReason}
                    </p>
                  )}

                  {summary && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 line-clamp-2 break-words">
                      {summary}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-zinc-200">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      {(item.viewCount || 0).toLocaleString()} views
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-zinc-200">
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.downloadCount.toLocaleString()}{" "}
                      {item.downloadCount === 1 ? "download" : "downloads"}
                    </span>
                    {(item.shareCount || 0) > 0 && (
                      <span>{(item.shareCount || 0).toLocaleString()} shares</span>
                    )}
                    {item.updatedAt && (
                      <span>Updated {new Date(item.updatedAt).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap lg:flex-col gap-2 shrink-0 lg:w-48">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onNavigate(`/marketplace/edit/${encodeURIComponent(item.id)}`)}
                      className={`${MK_BTN_SECONDARY} flex-1 min-h-[36px] text-xs px-3`}
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {isPublished ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUnpublish(item)}
                        className={`${MK_BTN_SECONDARY} flex-1 min-h-[36px] text-xs px-3`}
                      >
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Unpublish</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setPublishConsentChecked(false);
                          setConfirmPublishItem(item);
                        }}
                        className={`${MK_BTN_PRIMARY} flex-1 min-h-[36px] text-xs px-3`}
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Publish</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      launchThreadsWorksPromotion(item, {
                        onTrackHandoff: () => trackListingPromoHandoff(user, item.id)
                      })
                    }
                    className="w-full inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl bg-brand-surface hover:bg-brand-surface-hover border border-brand-border px-3 py-1.5 text-xs font-bold text-brand-text-strong transition cursor-pointer"
                  >
                    <Megaphone className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
                    <span>Promote in ThreadsWorks</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {isPublished && item.moderationStatus !== "hidden" && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(`/marketplace/products/${encodeURIComponent(item.id)}`)
                          }
                          className={`${MK_BTN_SECONDARY} flex-1 min-h-[34px] text-xs px-2.5`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Live</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.id, buildPublicListingUrl(item.id))}
                          className={`${MK_BTN_SECONDARY} flex-1 min-h-[34px] text-xs px-2.5`}
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="h-3.5 w-3.5" />
                              <span>Share</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.title}`}
                      className={`${MK_BTN_DANGER} min-h-[34px] px-2.5`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Explicit Public Publication Confirmation Modal */}
      {confirmPublishItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mk-publish-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-xl space-y-4">
            <h2
              id="mk-publish-dialog-title"
              className="text-lg font-bold text-slate-950 dark:text-white"
            >
              Confirm public publication
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              Publishing <strong>{confirmPublishItem.title}</strong> will make its title, description, cover, downloadable file, and your public creator profile visible to anyone on StoreWorks Marketplace.
            </p>

            {!profile?.name && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-600/40 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                Save a public creator display name first before publishing.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmPublishItem(null);
                    onNavigate(`/marketplace/edit/${encodeURIComponent(confirmPublishItem.id)}`);
                  }}
                  className="underline font-semibold cursor-pointer"
                >
                  Review profile &amp; edit listing
                </button>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={publishConsentChecked}
                onChange={(e) => setPublishConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
              <span className="text-xs sm:text-sm text-slate-800 dark:text-zinc-200">
                I have reviewed this listing and confirm I want to publish it publicly as a free digital download on StoreWorks.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmPublishItem(null);
                  setPublishConsentChecked(false);
                }}
                className={MK_BTN_SECONDARY}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!publishConsentChecked || !profile?.name || busyId !== null}
                onClick={handlePublishConfirm}
                className={MK_BTN_PRIMARY}
              >
                {busyId ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Publishing…</span>
                  </>
                ) : (
                  <>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    <span>Publish to Marketplace</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
