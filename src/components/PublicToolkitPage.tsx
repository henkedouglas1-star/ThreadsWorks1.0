import React, { useEffect, useMemo, useState } from "react";
import {
  TOOLKIT_ITEM_TYPES,
  type PublicToolkitPayload,
} from "../types/creatorToolkit";

interface PublicToolkitPageProps {
  handle: string;
  onNavigate?: (path: string) => void;
}

export default function PublicToolkitPage({ handle, onNavigate }: PublicToolkitPageProps) {
  const [toolkit, setToolkit] = useState<PublicToolkitPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    fetch(`/api/public/toolkit/${encodeURIComponent(handle)}`, { cache: "no-store" })
      .then(async res => {
        if (!res.ok) {
          if (active) setNotFound(true);
          return;
        }
        const data = (await res.json()) as { toolkit?: PublicToolkitPayload };
        if (active && data.toolkit) {
          setToolkit(data.toolkit);
          document.title = `${data.toolkit.title || data.toolkit.creatorName} | ThreadsWorks`;
        } else if (active) {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [handle]);

  const featuredItem = useMemo(
    () => toolkit?.items.find(i => i.featured) || null,
    [toolkit]
  );

  const groupedByCategory = useMemo(() => {
    if (!toolkit) return [];
    const map = new Map<string, PublicToolkitPayload["items"]>();
    for (const item of toolkit.items) {
      if (featuredItem && item.id === featuredItem.id) continue;
      const cat = item.category || "Recommended";
      const list = map.get(cat) || [];
      list.push(item);
      map.set(cat, list);
    }
    return Array.from(map.entries());
  }, [toolkit, featuredItem]);

  const attribution = useMemo(() => {
    if (typeof window === "undefined") return { source: "toolkit_page", postId: "" };
    const params = new URLSearchParams(window.location.search);
    const rawSource = params.get("source") || "toolkit_page";
    const allowed = new Set(["toolkit_page", "first_reply", "post", "profile", "direct"]);
    return {
      source: allowed.has(rawSource) ? rawSource : "toolkit_page",
      postId: (params.get("postId") || "").slice(0, 120),
    };
  }, []);

  const trackClick = (item: PublicToolkitPayload["items"][number]) => {
    if (!toolkit) return;
    const payload = JSON.stringify({
      itemId: item.id,
      source: attribution.source,
      ...(attribution.postId ? { sourcePostId: attribution.postId } : {}),
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        `/api/public/toolkit/${encodeURIComponent(toolkit.handle)}/click`,
        new Blob([payload], { type: "application/json" })
      );
    } else {
      fetch(`/api/public/toolkit/${encodeURIComponent(toolkit.handle)}/click`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  };

  const resolveItemHref = (item: PublicToolkitPayload["items"][number]) => {
    if (!toolkit) return item.destinationUrl;
    if (item.trackingMode === "tracked") {
      const qs = new URLSearchParams({ source: attribution.source });
      if (attribution.postId) qs.set("postId", attribution.postId);
      return `/api/public/toolkit/${encodeURIComponent(toolkit.handle)}/go/${encodeURIComponent(item.publicSlug)}?${qs.toString()}`;
    }
    return item.destinationUrl;
  };

  const typeLabel = (typeId: string) =>
    TOOLKIT_ITEM_TYPES.find(t => t.id === typeId)?.label || "Resource";

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-bg-primary text-text-primary">
        <p role="status" className="text-sm text-text-secondary">Loading Creator Toolkit…</p>
      </main>
    );
  }

  if (notFound || !toolkit) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-bg-primary text-text-primary space-y-4">
        <h1 className="text-2xl font-bold">Creator Toolkit Not Found</h1>
        <p className="text-sm text-text-secondary max-w-md">
          This toolkit may still be in draft or the handle may have changed.
        </p>
        <a
          href="/"
          onClick={e => {
            if (onNavigate) {
              e.preventDefault();
              onNavigate("/");
            }
          }}
          className="rounded-xl bg-brand-primary text-white px-4 py-2 text-sm font-semibold"
        >
          Explore ThreadsWorks
        </a>
      </main>
    );
  }

  const themeClass =
    toolkit.theme === "dark"
      ? "bg-slate-950 text-slate-50"
      : toolkit.theme === "brand"
        ? "bg-gradient-to-b from-indigo-950 via-slate-950 to-slate-900 text-white"
        : "bg-slate-50 text-slate-900";

  const cardClass =
    toolkit.theme === "light"
      ? "bg-white border-slate-200 text-slate-900"
      : "bg-slate-900/80 border-slate-800 text-slate-50";

  const hasAffiliateItems = toolkit.items.some(i => i.affiliateDisclosureRequired);

  return (
    <main className={`min-h-screen py-10 px-4 sm:px-6 ${themeClass}`}>
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Creator Header */}
        <header className="text-center space-y-3">
          {toolkit.avatarUrl && (
            <img
              src={toolkit.avatarUrl}
              alt={toolkit.creatorName}
              className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-indigo-500/40 shadow"
            />
          )}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider opacity-75">
              {toolkit.creatorName}
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold mt-1">{toolkit.title}</h1>
            {toolkit.subtitle && <p className="text-base opacity-85 mt-2">{toolkit.subtitle}</p>}
          </div>
          {toolkit.bio && <p className="text-sm opacity-80 max-w-xl mx-auto">{toolkit.bio}</p>}

          {toolkit.threadsHandle && (
            <div className="pt-1">
              <a
                href={`https://www.threads.net/@${encodeURIComponent(toolkit.threadsHandle)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-current/20 px-4 py-1.5 text-xs font-semibold hover:opacity-80"
              >
                Follow @{toolkit.threadsHandle} on Threads →
              </a>
            </div>
          )}
        </header>

        {/* Mandatory Top Disclosure Banner when Affiliate Links Present */}
        {hasAffiliateItems && (
          <div className={`rounded-2xl border p-3.5 text-xs opacity-90 ${cardClass}`}>
            <strong>Affiliate Disclosure:</strong> {toolkit.defaultDisclosure}
          </div>
        )}

        {/* Featured Recommendation */}
        {featuredItem && (
          <section aria-label="Featured recommendation" className={`rounded-2xl border-2 border-indigo-500/60 p-5 sm:p-6 space-y-3 shadow-sm ${cardClass}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-semibold">Featured</span>
              <span className="px-2.5 py-0.5 rounded-full border border-current/20">{typeLabel(featuredItem.type)}</span>
              {featuredItem.affiliateDisclosureRequired && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-semibold">Affiliate Link</span>
              )}
              {featuredItem.confirmedPersonalUse && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">Personally Used</span>
              )}
            </div>
            <div className="flex items-start gap-4">
              {featuredItem.imageUrl && (
                <img src={featuredItem.imageUrl} alt={featuredItem.title} className="w-14 h-14 rounded-xl object-cover shrink-0 border border-current/10" />
              )}
              <div className="space-y-1.5 flex-1">
                <h2 className="text-xl font-bold">{featuredItem.title}</h2>
                {featuredItem.shortDescription && <p className="text-sm opacity-85">{featuredItem.shortDescription}</p>}
                {featuredItem.whyIRecommend && (
                  <p className="text-xs opacity-80 italic">“{featuredItem.whyIRecommend}”</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <a
                href={resolveItemHref(featuredItem)}
                target="_blank"
                rel={featuredItem.affiliateDisclosureRequired ? "noopener noreferrer sponsored" : "noopener noreferrer"}
                onClick={() => {
                  if (featuredItem.trackingMode === "direct") trackClick(featuredItem);
                }}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 text-sm font-semibold"
              >
                {featuredItem.ctaLabel || "Check It Out"} →
              </a>
              {featuredItem.affiliateDisclosureRequired && (
                <span className="text-[11px] opacity-75">{featuredItem.disclosureText}</span>
              )}
            </div>
          </section>
        )}

        {/* Category Sections */}
        {groupedByCategory.map(([category, catItems]) => (
          <section key={category} className="space-y-3">
            <h2 className="text-lg font-bold tracking-tight">{category}</h2>
            <div className="grid grid-cols-1 gap-3.5">
              {catItems.map(item => (
                <article key={item.id} className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardClass}`}>
                  <div className="flex items-start gap-3.5">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt={item.title} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-current/10" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-full border border-current/20">{typeLabel(item.type)}</span>
                        {item.affiliateDisclosureRequired && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-semibold">Affiliate</span>
                        )}
                        {item.confirmedPersonalUse && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">I use this</span>
                        )}
                      </div>
                      <h3 className="text-base font-bold">{item.title}</h3>
                      {item.shortDescription && <p className="text-sm opacity-85">{item.shortDescription}</p>}
                      {item.whyIRecommend && (
                        <p className="text-xs opacity-75 pt-1">
                          <strong>Why I recommend it:</strong> {item.whyIRecommend}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/10">
                    <a
                      href={resolveItemHref(item)}
                      target="_blank"
                      rel={item.affiliateDisclosureRequired ? "noopener noreferrer sponsored" : "noopener noreferrer"}
                      onClick={() => {
                        if (item.trackingMode === "direct") trackClick(item);
                      }}
                      className="rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 text-xs font-semibold"
                    >
                      {item.ctaLabel || "Check It Out"} →
                    </a>
                    {item.affiliateDisclosureRequired && (
                      <span className="text-[11px] opacity-70">{item.disclosureText}</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}

        {toolkit.items.length === 0 && (
          <div className={`rounded-2xl border p-8 text-center text-sm opacity-75 ${cardClass}`}>
            Recommendations are coming soon.
          </div>
        )}

        {/* Optional ThreadsWorks CTA */}
        {toolkit.showThreadsWorksCta && (
          <footer className="pt-6 border-t border-current/10 text-center text-xs opacity-75 space-y-2">
            <p>Built with ThreadsWorks Creator Toolkit</p>
            <a href="/" className="underline font-semibold">
              Create your own free Creator Toolkit →
            </a>
          </footer>
        )}
      </div>
    </main>
  );
}
