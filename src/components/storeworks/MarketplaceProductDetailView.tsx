import React, { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  EyeOff,
  FileText,
  Flag,
  Globe,
  Loader2,
  Megaphone,
  Share2,
  Sparkles,
  UserCircle2,
  X
} from "lucide-react";
import {
  buildPublicListingUrl,
  formatFileMetadataBadge,
  marketplaceReportReasons,
  type MarketplaceListingDetailResponse,
  type MarketplaceReportReason
} from "../../types/freeMarketplace";
import {
  copyShareUrl,
  fetchPublicListingById,
  getPublicListingDownloadUrl,
  submitListingReport,
  trackListingPromoHandoff,
  trackPublicListingEvent,
  updateMyListing
} from "../../lib/marketplaceClient";
import { launchThreadsWorksPromotion } from "../../lib/marketplacePromoHandoff";
import { SafeRichText } from "./SafeRichText";
import { MarketplaceProductCard } from "./MarketplaceProductCard";
import {
  CreatorAvatar,
  MK_BTN_GHOST,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_INPUT,
  MK_LABEL,
  MK_OPTION,
  MK_PANEL,
  MK_SELECT,
  MarketplaceCoverImage
} from "./marketplaceStyles";

interface MarketplaceProductDetailViewProps {
  listingId: string;
  user: User | null;
  myCreatorId?: string;
  onNavigate: (path: string) => void;
}

export function MarketplaceProductDetailView({
  listingId,
  user,
  myCreatorId,
  onNavigate
}: MarketplaceProductDetailViewProps) {
  const [listing, setListing] = useState<MarketplaceListingDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<MarketplaceReportReason>("broken_download");
  const [reportDetails, setReportDetails] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportSuccess, setReportSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetchPublicListingById(listingId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setListing(data);
          void trackPublicListingEvent(data.id, "view");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "This product is unavailable.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [listingId]);

  const isOwner = Boolean(myCreatorId && listing && listing.creator.id === myCreatorId);

  const handleShare = async () => {
    if (!listing) return;
    const ok = await copyShareUrl(buildPublicListingUrl(listing.id));
    if (ok) {
      setCopied(true);
      void trackPublicListingEvent(listing.id, "share");
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handlePromote = () => {
    if (!listing) return;
    launchThreadsWorksPromotion(listing, {
      onTrackHandoff: user ? () => trackListingPromoHandoff(user, listing.id) : undefined
    });
  };

  const handleUnpublish = async () => {
    if (!user || !listing || unpublishing) return;
    if (
      !window.confirm(
        "Unpublish this product from the public marketplace? You can republish it anytime from My Products."
      )
    ) {
      return;
    }
    setUnpublishing(true);
    try {
      await updateMyListing(user, listing.id, { status: "unpublished" });
      onNavigate("/marketplace/my-products");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unpublish this product.");
      setUnpublishing(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listing || reportBusy) return;
    setReportBusy(true);
    setReportError("");
    setReportSuccess("");
    try {
      const res = await submitListingReport(
        listing.id,
        { reason: reportReason, details: reportDetails.trim() },
        user
      );
      setReportSuccess(res.message);
      setReportDetails("");
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setReportBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600 dark:text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <span>Loading product details…</span>
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className={`${MK_PANEL} max-w-xl mx-auto text-center py-12 space-y-4`}>
        <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" aria-hidden="true" />
        <h1 className="text-xl font-bold text-slate-950 dark:text-white">Product unavailable</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          {error || "This listing may have been unpublished or removed by its creator."}
        </p>
        <button type="button" onClick={() => onNavigate("/marketplace")} className={MK_BTN_PRIMARY}>
          Back to Marketplace
        </button>
      </div>
    );
  }

  const fileBadge = formatFileMetadataBadge(listing.format, listing.bytes);
  const moreFromCreator = listing.moreFromCreator || [];
  const relatedListings = listing.relatedListings || [];

  return (
    <div className="space-y-8">
      {/* Back navigation */}
      <button
        type="button"
        onClick={() => onNavigate("/marketplace")}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-300 transition cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to StoreWorks Marketplace</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 overflow-hidden shadow-xs dark:shadow-none">
            {/* Standardized 16:10 Product Cover Preview */}
            <MarketplaceCoverImage
              coverUrl={listing.coverImageUrl}
              title={listing.title}
              category={listing.category}
              format={listing.format}
              fitMode={listing.coverFitMode}
              focalX={listing.coverFocalX}
              focalY={listing.coverFocalY}
              user={user}
              className="aspect-[16/10]"
            />

            <div className="p-5 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-600 text-white px-3 py-0.5 text-xs font-bold">
                  Free Download
                </span>
                <span className="rounded-full bg-brand-surface border border-brand-border px-3 py-0.5 text-xs font-semibold text-brand-text-strong">
                  {listing.category}
                </span>
                <span className="rounded-full bg-slate-100 dark:bg-zinc-800 px-3 py-0.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 uppercase">
                  {fileBadge}
                </span>
                {listing.sourceType === "productworks" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-700/40 px-2.5 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>Built in ProductWorks</span>
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white break-words">
                  {listing.title}
                </h1>
                {listing.shortDescription && (
                  <p className="text-sm sm:text-base text-slate-700 dark:text-zinc-300 leading-relaxed break-words">
                    {listing.shortDescription}
                  </p>
                )}
                {listing.targetAudience && (
                  <p className="text-xs sm:text-sm font-medium text-violet-700 dark:text-violet-300">
                    Best for: {listing.targetAudience}
                  </p>
                )}
              </div>

              {listing.description && (
                <div className="border-t border-slate-100 dark:border-zinc-800 pt-5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-3">
                    About this product
                  </h2>
                  <SafeRichText content={listing.description} />
                </div>
              )}

              <div className="border-t border-slate-100 dark:border-zinc-800 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-zinc-400">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="break-all">
                      {listing.filename || `${listing.format.toUpperCase()} download`}
                    </span>
                  </span>
                  {listing.downloadCount > 0 && (
                    <span className="tabular-nums font-semibold text-slate-800 dark:text-zinc-200">
                      {listing.downloadCount.toLocaleString()}{" "}
                      {listing.downloadCount === 1 ? "download" : "downloads"}
                    </span>
                  )}
                  {listing.publishedAt && (
                    <span>Published {new Date(listing.publishedAt).toLocaleDateString()}</span>
                  )}
                </div>

                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportOpen(true);
                      setReportError("");
                      setReportSuccess("");
                    }}
                    className={MK_BTN_GHOST}
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Report issue</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar: Download, Share, Owner Controls & Creator Card */}
        <aside className="lg:col-span-4 space-y-5">
          <div className={`${MK_PANEL} space-y-4`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-950 dark:text-white">Free</span>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Instant direct download
              </span>
            </div>

            <a
              href={getPublicListingDownloadUrl(listing.id)}
              className={`${MK_BTN_PRIMARY} w-full min-h-[44px]`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download {fileBadge}</span>
            </a>

            <button
              type="button"
              onClick={handleShare}
              className={`${MK_BTN_SECONDARY} w-full`}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Link copied to clipboard</span>
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Copy shareable link</span>
                </>
              )}
            </button>

            {isOwner && (
              <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Creator Actions
                </p>
                <button
                  type="button"
                  onClick={handlePromote}
                  className="w-full inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-brand-surface hover:bg-brand-surface-hover border border-brand-border px-3.5 py-2 text-xs font-bold text-brand-text-strong transition cursor-pointer"
                >
                  <Megaphone className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
                  <span>Promote in ThreadsWorks</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/marketplace/edit/${encodeURIComponent(listing.id)}`)}
                    className={`${MK_BTN_SECONDARY} min-h-[36px] text-xs px-2.5`}
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={unpublishing}
                    onClick={handleUnpublish}
                    className={`${MK_BTN_SECONDARY} min-h-[36px] text-xs px-2.5`}
                  >
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{unpublishing ? "Working…" : "Unpublish"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Creator Storefront Card */}
          <div className={`${MK_PANEL} space-y-4`}>
            <div className="flex items-center gap-3">
              <CreatorAvatar
                name={listing.creator.name || "Creator"}
                avatarUrl={listing.creator.avatarUrl}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Created by
                </p>
                <h2 className="text-base font-bold text-slate-950 dark:text-white truncate">
                  {listing.creator.name || "Creator"}
                </h2>
              </div>
            </div>

            {listing.creator.bio && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed break-words">
                {listing.creator.bio}
              </p>
            )}

            {(listing.creator.website || listing.creator.socials.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {listing.creator.website && (
                  <a
                    href={listing.creator.website}
                    target="_blank"
                    rel="ugc noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-violet-400 transition"
                  >
                    <Globe className="h-3 w-3" aria-hidden="true" />
                    <span>Website</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {listing.creator.socials.map((link) => {
                  let label = "Social";
                  try {
                    label = new URL(link).hostname.replace(/^www\./, "");
                  } catch {
                    label = "Social";
                  }
                  return (
                    <a
                      key={link}
                      href={link}
                      target="_blank"
                      rel="ugc noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-violet-400 transition"
                    >
                      <span>{label}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                onNavigate(`/marketplace/creators/${encodeURIComponent(listing.creator.id)}`)
              }
              className={`${MK_BTN_SECONDARY} w-full text-xs`}
            >
              <UserCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>View Creator Storefront</span>
            </button>
          </div>
        </aside>
      </div>

      {/* More from the Same Creator */}
      {moreFromCreator.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-bold text-slate-950 dark:text-white">
              More from {listing.creator.name || "this creator"}
            </h2>
            <button
              type="button"
              onClick={() =>
                onNavigate(`/marketplace/creators/${encodeURIComponent(listing.creator.id)}`)
              }
              className="text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline cursor-pointer"
            >
              View full storefront →
            </button>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {moreFromCreator.slice(0, 3).map((item) => (
              <MarketplaceProductCard
                key={item.id}
                listing={item}
                user={user}
                onOpenDetail={(id) => onNavigate(`/marketplace/products/${encodeURIComponent(id)}`)}
                onOpenCreator={(cid) => onNavigate(`/marketplace/creators/${encodeURIComponent(cid)}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Deterministic Related Products */}
      {relatedListings.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-slate-950 dark:text-white">
            Related free products
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {relatedListings.slice(0, 3).map((item) => (
              <MarketplaceProductCard
                key={item.id}
                listing={item}
                user={user}
                onOpenDetail={(id) => onNavigate(`/marketplace/products/${encodeURIComponent(id)}`)}
                onOpenCreator={(cid) => onNavigate(`/marketplace/creators/${encodeURIComponent(cid)}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Report Listing Modal */}
      {reportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mk-report-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="mk-report-title" className="text-lg font-bold text-slate-950 dark:text-white">
                Report this listing
              </h2>
              <button
                type="button"
                aria-label="Close report dialog"
                onClick={() => setReportOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-300 dark:border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{reportSuccess}</span>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className={MK_BTN_PRIMARY}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Reports are reviewed by an authorized StoreWorks administrator. Listings are never automatically removed based solely on unverified reports.
                </p>

                <div>
                  <label htmlFor="mk-report-reason" className={MK_LABEL}>
                    Reason *
                  </label>
                  <select
                    id="mk-report-reason"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as MarketplaceReportReason)}
                    className={MK_SELECT}
                  >
                    {marketplaceReportReasons.map((r) => (
                      <option className={MK_OPTION} key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="mk-report-details" className={MK_LABEL}>
                    Additional details (optional)
                  </label>
                  <textarea
                    id="mk-report-details"
                    rows={3}
                    maxLength={1000}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Share context so an administrator can verify the issue."
                    className={MK_INPUT}
                  />
                </div>

                {reportError && (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    {reportError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className={MK_BTN_SECONDARY}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={reportBusy} className={MK_BTN_PRIMARY}>
                    {reportBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Submitting…</span>
                      </>
                    ) : (
                      <span>Submit Report</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
