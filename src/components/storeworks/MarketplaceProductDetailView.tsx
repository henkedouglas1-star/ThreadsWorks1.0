import React, { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  Edit3,
  ExternalLink,
  EyeOff,
  FileText,
  Globe,
  Loader2,
  Megaphone,
  Share2,
  Sparkles,
  UserCircle2
} from "lucide-react";
import {
  buildPublicListingUrl,
  formatBytesCompact,
  type MarketplaceListing
} from "../../types/freeMarketplace";
import {
  copyShareUrl,
  fetchPublicListingById,
  getPublicListingDownloadUrl,
  updateMyListing
} from "../../lib/marketplaceClient";
import { launchThreadsWorksPromotion } from "../../lib/marketplacePromoHandoff";
import {
  CreatorAvatar,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_PANEL,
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
  const [listing, setListing] = useState<MarketplaceListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetchPublicListingById(listingId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setListing(data);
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
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleUnpublish = async () => {
    if (!user || !listing || unpublishing) return;
    if (!window.confirm("Unpublish this product from the public marketplace? You can republish it anytime from My Products.")) {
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

  return (
    <div className="space-y-6">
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
            <MarketplaceCoverImage
              coverUrl={listing.coverImageUrl}
              title={listing.title}
              category={listing.category}
              format={listing.format}
              user={user}
              className="aspect-[16/9]"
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
                  {listing.format} · {formatBytesCompact(listing.bytes)}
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
                {listing.targetAudience && (
                  <p className="text-xs sm:text-sm font-medium text-violet-700 dark:text-violet-300">
                    Best for: {listing.targetAudience}
                  </p>
                )}
              </div>

              {listing.description && (
                <div className="prose-sm max-w-none border-t border-slate-100 dark:border-zinc-800 pt-4">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-2">
                    About this product
                  </h2>
                  <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-zinc-300 leading-relaxed break-words">
                    {listing.description}
                  </p>
                </div>
              )}

              <div className="border-t border-slate-100 dark:border-zinc-800 pt-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{listing.filename || `${listing.format.toUpperCase()} download`}</span>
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
              <span>Download {listing.format.toUpperCase()}</span>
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
                  onClick={() => launchThreadsWorksPromotion(listing)}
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
    </div>
  );
}
