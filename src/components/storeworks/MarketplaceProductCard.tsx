import React, { useState } from "react";
import type { User } from "firebase/auth";
import { Check, Download, Share2, Sparkles } from "lucide-react";
import {
  buildPublicListingUrl,
  formatFileMetadataBadge,
  getListingCardSummary,
  type MarketplaceListing
} from "../../types/freeMarketplace";
import {
  copyShareUrl,
  getPublicListingDownloadUrl,
  trackPublicListingEvent
} from "../../lib/marketplaceClient";
import {
  CreatorAvatar,
  MK_BTN_GHOST,
  MK_BTN_PRIMARY,
  MK_CARD,
  MarketplaceCoverImage
} from "./marketplaceStyles";

interface MarketplaceProductCardProps {
  listing: MarketplaceListing;
  user?: User | null;
  previewOnly?: boolean;
  pendingFileSizeLabel?: string;
  onOpenDetail?: (listingId: string) => void;
  onOpenCreator?: (creatorId: string) => void;
}

export function MarketplaceProductCard({
  listing,
  user,
  previewOnly = false,
  pendingFileSizeLabel,
  onOpenDetail,
  onOpenCreator
}: MarketplaceProductCardProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyShareUrl(buildPublicListingUrl(listing.id));
    if (ok) {
      setCopied(true);
      if (!previewOnly) {
        void trackPublicListingEvent(listing.id, "share");
      }
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const detailHref = `/marketplace/products/${encodeURIComponent(listing.id)}`;
  const creatorHref = `/marketplace/creators/${encodeURIComponent(listing.creator.id)}`;
  const cardSummary = getListingCardSummary(listing);
  const fileBadge = formatFileMetadataBadge(
    listing.format,
    listing.bytes,
    previewOnly ? pendingFileSizeLabel : undefined
  );

  return (
    <article
      className={`${MK_CARD} overflow-hidden flex flex-col transition-all hover:border-violet-400/70 dark:hover:border-violet-500/50 hover:shadow-md dark:hover:shadow-none`}
    >
      {/* Clean 16:10 Cover Artwork — zero badges embedded or overlaid on uploaded artwork */}
      <a
        href={previewOnly ? undefined : detailHref}
        onClick={(e) => {
          if (previewOnly) {
            e.preventDefault();
            return;
          }
          if (onOpenDetail && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
            e.preventDefault();
            onOpenDetail(listing.id);
          }
        }}
        className="block relative group focus:outline-none"
      >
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
      </a>

      {/* Body */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
        {/* Clean Metadata Badges Row (separated from cover artwork) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[11px] font-bold">
            Free
          </span>
          <span className="rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 border border-slate-200/80 dark:border-zinc-700/80 px-2.5 py-0.5 text-[11px] font-semibold">
            {listing.category}
          </span>
          {listing.sourceType === "productworks" && (
            <span
              title="Created in ProductWorks"
              className="inline-flex items-center gap-1 rounded-full bg-brand-surface border border-brand-border text-brand-text-strong px-2 py-0.5 text-[10px] font-semibold"
            >
              <Sparkles className="h-3 w-3 text-brand-text" aria-hidden="true" />
              <span>ProductWorks</span>
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            <span className="uppercase tracking-wide font-semibold text-violet-700 dark:text-violet-400">
              {fileBadge}
            </span>
            {listing.downloadCount > 0 && (
              <span className="tabular-nums">
                {listing.downloadCount.toLocaleString()}{" "}
                {listing.downloadCount === 1 ? "download" : "downloads"}
              </span>
            )}
          </div>

          <h3 className="text-base font-bold text-slate-950 dark:text-white leading-snug line-clamp-2 break-words">
            {previewOnly ? (
              listing.title || "Untitled product"
            ) : (
              <a
                href={detailHref}
                onClick={(e) => {
                  if (onOpenDetail && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                    e.preventDefault();
                    onOpenDetail(listing.id);
                  }
                }}
                className="hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
              >
                {listing.title}
              </a>
            )}
          </h3>

          {cardSummary && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 line-clamp-3 leading-relaxed break-words">
              {cardSummary}
            </p>
          )}
        </div>

        {/* Creator Identity */}
        <div className="mt-auto pt-3 border-t border-slate-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
          <a
            href={previewOnly ? undefined : creatorHref}
            onClick={(e) => {
              if (previewOnly) {
                e.preventDefault();
                return;
              }
              if (onOpenCreator && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                e.preventDefault();
                onOpenCreator(listing.creator.id);
              }
            }}
            className="inline-flex items-center gap-2 min-w-0 group"
          >
            <CreatorAvatar
              name={listing.creator.name || "Creator"}
              avatarUrl={listing.creator.avatarUrl}
              size="xs"
            />
            <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200 truncate group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors">
              {listing.creator.name || "Creator"}
            </span>
          </a>

          {!previewOnly && (
            <button
              type="button"
              onClick={handleShare}
              aria-label={`Copy share link for ${listing.title}`}
              className={MK_BTN_GHOST}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Share</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Action Row */}
        {!previewOnly && (
          <div className="flex items-center gap-2">
            <a
              href={detailHref}
              onClick={(e) => {
                if (onOpenDetail && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  onOpenDetail(listing.id);
                }
              }}
              className="flex-1 inline-flex min-h-[38px] items-center justify-center rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 transition"
            >
              View Details
            </a>
            <a
              href={getPublicListingDownloadUrl(listing.id)}
              className={`${MK_BTN_PRIMARY} flex-1 min-h-[38px] px-3 py-1.5 text-xs`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </a>
          </div>
        )}
      </div>
    </article>
  );
}
