import React, { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowUpDown,
  FolderKanban,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X
} from "lucide-react";
import {
  freebieCategories,
  freebieFormats,
  marketplaceProductTypes,
  matchesFreebie,
  sortMarketplaceListings,
  type MarketplaceListing,
  type MarketplaceSortOption
} from "../../types/freeMarketplace";
import { fetchPublicListings } from "../../lib/marketplaceClient";
import { MarketplaceProductCard } from "./MarketplaceProductCard";
import {
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_INPUT,
  MK_OPTION,
  MK_PANEL,
  MK_SELECT
} from "./marketplaceStyles";

interface MarketplaceDiscoveryViewProps {
  user: User | null;
  onNavigate: (path: string) => void;
}

export function MarketplaceDiscoveryView({ user, onNavigate }: MarketplaceDiscoveryViewProps) {
  const [items, setItems] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [productType, setProductType] = useState("");
  const [format, setFormat] = useState("");
  const [sort, setSort] = useState<MarketplaceSortOption>("newest");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetchPublicListings({}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setItems(list);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not load marketplace listings.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadTick]);

  const hasActivityData = useMemo(
    () => items.some((i) => (i.downloadCount || 0) > 0 || (i.viewCount || 0) > 0),
    [items]
  );
  const hasActiveFilters = Boolean(search.trim() || category || productType || format);

  const results = useMemo(() => {
    const filtered = items.filter((item) =>
      matchesFreebie(item, search, category, format, productType)
    );
    return sortMarketplaceListings(filtered, sort, search);
  }, [items, search, category, format, productType, sort]);

  const resetFilters = () => {
    setSearch("");
    setCategory("");
    setProductType("");
    setFormat("");
    setSort("newest");
  };

  return (
    <div className="space-y-6">
      {/* Compact Hero Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-5 sm:p-6 shadow-xs dark:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-surface border border-brand-border px-2.5 py-0.5 text-[11px] font-bold text-brand-text-strong">
              <Sparkles className="h-3 w-3 text-brand-text" aria-hidden="true" />
              <span>StoreWorks Digital Marketplace</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Free digital products by ContentPaysUs creators
            </h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              Discover guides, workbooks, templates, and toolkits you can download right away—or import your finished ProductWorks projects in a few clicks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/publish")}
              className={MK_BTN_PRIMARY}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Publish or Import Product</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("/marketplace/my-products")}
              className={MK_BTN_SECONDARY}
            >
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              <span>My Products</span>
            </button>
          </div>
        </div>
      </section>

      {/* Search, Filter & Sort Controls */}
      <section className={MK_PANEL} aria-label="Search and filter marketplace products">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="md:col-span-5 relative">
            <label htmlFor="mk-search" className="sr-only">
              Search products or creators
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-zinc-500"
              aria-hidden="true"
            />
            <input
              id="mk-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (e.target.value.trim() && sort === "newest") {
                  setSort("relevance");
                }
              }}
              placeholder="Search titles, topics, or creators…"
              className={`${MK_INPUT} pl-10`}
            />
          </div>

          {/* Category */}
          <div className="md:col-span-2">
            <label htmlFor="mk-category" className="sr-only">
              Category
            </label>
            <select
              id="mk-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={MK_SELECT}
            >
              <option className={MK_OPTION} value="">
                All categories
              </option>
              {freebieCategories.map((c) => (
                <option className={MK_OPTION} key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Product Type */}
          <div className="md:col-span-2">
            <label htmlFor="mk-type" className="sr-only">
              Product type
            </label>
            <select
              id="mk-type"
              value={productType}
              onChange={(e) => setProductType(e.target.value)}
              className={MK_SELECT}
            >
              <option className={MK_OPTION} value="">
                All product types
              </option>
              {marketplaceProductTypes.map((t) => (
                <option className={MK_OPTION} key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Format */}
          <div className="md:col-span-1">
            <label htmlFor="mk-format" className="sr-only">
              File format
            </label>
            <select
              id="mk-format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className={MK_SELECT}
            >
              <option className={MK_OPTION} value="">
                Format
              </option>
              {freebieFormats.map((f) => (
                <option className={MK_OPTION} key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div className="md:col-span-2">
            <label htmlFor="mk-sort" className="sr-only">
              Sort products
            </label>
            <select
              id="mk-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as MarketplaceSortOption)}
              className={MK_SELECT}
            >
              <option className={MK_OPTION} value="newest">
                Newest first
              </option>
              {hasActivityData && (
                <option className={MK_OPTION} value="popular">
                  Most popular
                </option>
              )}
              <option className={MK_OPTION} value="relevance">
                Relevance
              </option>
            </select>
          </div>
        </div>

        {/* Category Quick Pills & Result Summary */}
        <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategory("")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                category === ""
                  ? "bg-violet-600 text-white"
                  : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
              }`}
            >
              All
            </button>
            {freebieCategories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(category === c ? "" : c)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  category === c
                    ? "bg-violet-600 text-white"
                    : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 font-medium tabular-nums">
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              {loading
                ? "Loading…"
                : `${results.length} ${results.length === 1 ? "product" : "products"}`}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className={MK_BTN_SECONDARY}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Try again</span>
          </button>
        </div>
      )}

      {/* Loading Skeleton Grid */}
      {loading && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 overflow-hidden animate-pulse"
            >
              <div className="aspect-[16/10] bg-slate-200 dark:bg-zinc-800" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-24 rounded bg-slate-200 dark:bg-zinc-800" />
                <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-zinc-800" />
                <div className="h-4 w-full rounded bg-slate-200 dark:bg-zinc-800" />
                <div className="h-9 w-full rounded-xl bg-slate-200 dark:bg-zinc-800" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty States */}
      {!loading && !error && results.length === 0 && (
        <div className={`${MK_PANEL} text-center py-12 space-y-4`}>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-surface border border-brand-border text-brand-text">
            {hasActiveFilters ? (
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-slate-950 dark:text-white">
              {hasActiveFilters ? "No matching products found" : "Be the first creator on StoreWorks"}
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              {hasActiveFilters
                ? "Try broadening your search terms or clearing one of your active filters."
                : "Import a finished ProductWorks guide or upload a free digital resource to launch your creator storefront."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {hasActiveFilters ? (
              <button type="button" onClick={resetFilters} className={MK_BTN_PRIMARY}>
                Reset filters
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate("/marketplace/publish")}
                  className={MK_BTN_PRIMARY}
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Import from ProductWorks</span>
                </button>
                <a href="/workspace?app=productworks" className={MK_BTN_SECONDARY}>
                  Create a product in ProductWorks
                </a>
              </>
            )}
          </div>
        </div>
      )}

      {/* Responsive Product Grid */}
      {!loading && !error && results.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((item) => (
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
