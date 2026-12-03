import React, { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  FolderKanban,
  Globe,
  Loader2,
  PlusCircle,
  Share2,
  Sparkles
} from "lucide-react";
import {
  buildPublicCreatorUrl,
  type MarketplaceListing,
  type MarketplaceProfile
} from "../../types/freeMarketplace";
import {
  copyShareUrl,
  fetchPublicListings,
  fetchPublicProfile,
  trackStorefrontVisit
} from "../../lib/marketplaceClient";
import { MarketplaceProductCard } from "./MarketplaceProductCard";
import {
  CreatorAvatar,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_PANEL
} from "./marketplaceStyles";

interface CreatorStorefrontViewProps {
  creatorId: string;
  user: User | null;
  myCreatorId?: string;
  onNavigate: (path: string) => void;
}

export function CreatorStorefrontView({
  creatorId,
  user,
  myCreatorId,
  onNavigate
}: CreatorStorefrontViewProps) {
  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [items, setItems] = useState<MarketplaceListing[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const isOwnStorefront = Boolean(myCreatorId && myCreatorId === creatorId);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setSelectedCategory("");
    Promise.all([
      fetchPublicProfile(creatorId, controller.signal),
      fetchPublicListings({ creator: creatorId }, controller.signal)
    ])
      .then(([prof, listings]) => {
        if (!controller.signal.aborted) {
          setProfile(prof);
          setItems(listings);
          void trackStorefrontVisit(creatorId);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "This creator storefront could not be found."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [creatorId]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  const totalDownloads = useMemo(
    () => items.reduce((sum, item) => sum + (item.downloadCount || 0), 0),
    [items]
  );

  const visibleItems = useMemo(
    () => (selectedCategory ? items.filter((i) => i.category === selectedCategory) : items),
    [items, selectedCategory]
  );

  const handleShareStorefront = async () => {
    const ok = await copyShareUrl(buildPublicCreatorUrl(creatorId));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600 dark:text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <span>Loading creator storefront…</span>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className={`${MK_PANEL} max-w-xl mx-auto text-center py-12 space-y-4`}>
        <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" aria-hidden="true" />
        <h1 className="text-xl font-bold text-slate-950 dark:text-white">Storefront unavailable</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          {error || "This creator storefront has not been published yet."}
        </p>
        <button type="button" onClick={() => onNavigate("/marketplace")} className={MK_BTN_PRIMARY}>
          Browse Marketplace
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => onNavigate("/marketplace")}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-300 transition cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>All StoreWorks Products</span>
      </button>

      {/* Public Creator Profile Header */}
      <section className={MK_PANEL}>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
            <CreatorAvatar
              name={profile.name || "Creator"}
              avatarUrl={profile.avatarUrl}
              size="lg"
            />
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white break-words">
                  {profile.name || "Creator Storefront"}
                </h1>
                <span className="rounded-full bg-brand-surface border border-brand-border px-2.5 py-0.5 text-[11px] font-bold text-brand-text-strong tabular-nums">
                  {items.length} {items.length === 1 ? "published product" : "published products"}
                </span>
                {totalDownloads > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-700/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                    <Download className="h-3 w-3" aria-hidden="true" />
                    {totalDownloads.toLocaleString()}{" "}
                    {totalDownloads === 1 ? "download" : "downloads"}
                  </span>
                )}
              </div>

              {profile.bio && (
                <p className="text-sm text-slate-600 dark:text-zinc-300 max-w-2xl leading-relaxed break-words">
                  {profile.bio}
                </p>
              )}

              {(profile.website || profile.socials.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {profile.website && (
                    <a
                      href={profile.website}
                      target="_blank"
                      rel="ugc noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-violet-400 transition"
                    >
                      <Globe className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                      <span>Website</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  {profile.socials.map((link) => {
                    let host = "Social";
                    try {
                      host = new URL(link).hostname.replace(/^www\./, "");
                    } catch {
                      host = "Social";
                    }
                    return (
                      <a
                        key={link}
                        href={link}
                        target="_blank"
                        rel="ugc noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:border-violet-400 transition"
                      >
                        <span>{host}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={handleShareStorefront} className={MK_BTN_SECONDARY}>
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Storefront link copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Share Storefront</span>
                </>
              )}
            </button>
            {isOwnStorefront && (
              <button
                type="button"
                onClick={() => onNavigate("/marketplace/my-products")}
                className={MK_BTN_PRIMARY}
              >
                <FolderKanban className="h-4 w-4" aria-hidden="true" />
                <span>Manage Products</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Storefront Category Filter Pills */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filter storefront categories">
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              selectedCategory === ""
                ? "bg-violet-600 text-white"
                : "border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
            }`}
          >
            All ({items.length})
          </button>
          {categories.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(selectedCategory === cat ? "" : cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                selectedCategory === cat
                  ? "bg-violet-600 text-white"
                  : "border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
              }`}
            >
              {cat} ({count})
            </button>
          ))}
        </div>
      )}

      {/* Published Products Grid */}
      {visibleItems.length === 0 ? (
        <div className={`${MK_PANEL} text-center py-12 space-y-3`}>
          <Sparkles className="h-7 w-7 text-violet-600 dark:text-violet-400 mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-bold text-slate-950 dark:text-white">
            No published products yet
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto">
            {isOwnStorefront
              ? "Your unpublished drafts stay private until you review and publish them."
              : "Check back soon for free guides, workbooks, and templates from this creator."}
          </p>
          {isOwnStorefront && (
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/publish")}
              className={MK_BTN_PRIMARY}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Publish your first product</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
            <MarketplaceProductCard
              key={item.id}
              listing={item}
              user={user}
              onOpenDetail={(id) => onNavigate(`/marketplace/products/${encodeURIComponent(id)}`)}
              onOpenCreator={(cid) => onNavigate(`/marketplace/creators/${encodeURIComponent(cid)}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
