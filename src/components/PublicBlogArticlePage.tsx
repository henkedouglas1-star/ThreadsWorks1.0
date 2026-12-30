import React, { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_OG_IMAGE,
  HEADER_NAV_ROUTES,
  LEGAL_OPERATOR_STATEMENT,
  SITE_NAME,
  SITE_ORIGIN,
  getCanonicalUrl
} from "../marketing/marketingRoutes";
import type { PublicSeoArticle, SeoArticle } from "../types/articleStudio";

const EMPTY_ARTICLES: PublicSeoArticle[] = [];

interface EmbeddedBlogState {
  mode?: "index" | "article" | "not_found";
  slug?: string;
  article?: PublicSeoArticle | null;
  relatedArticles?: PublicSeoArticle[];
  indexArticles?: PublicSeoArticle[];
}

function readEmbeddedBlogState(): EmbeddedBlogState | null {
  if (typeof document === "undefined") return null;
  try {
    const el = document.getElementById("threadsworks-blog-state");
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent);
    return parsed && typeof parsed === "object" ? (parsed as EmbeddedBlogState) : null;
  } catch {
    return null;
  }
}

function upsertBlogMetaTag(attr: "name" | "property", key: string, content: string) {
  if (typeof document === "undefined") return;
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

function removeBlogMetaTag(attr: "name" | "property", key: string) {
  if (typeof document === "undefined") return;
  const tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (tag) tag.remove();
}

function upsertBlogCanonical(href: string | null) {
  if (typeof document === "undefined") return;
  const existing = document.querySelectorAll('link[rel="canonical"]');
  if (!href) {
    existing.forEach((node) => node.remove());
    return;
  }
  if (existing.length > 1) {
    existing.forEach((node, idx) => {
      if (idx > 0) node.remove();
    });
  }
  let link = existing[0] as HTMLLinkElement | undefined;
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

function replaceBlogJsonLd(schemas: Record<string, any>[]) {
  if (typeof document === "undefined") return;
  document.querySelectorAll('script[type="application/ld+json"]').forEach((node) => node.remove());
  schemas.forEach((schema, idx) => {
    const script = document.createElement("script");
    script.setAttribute("type", "application/ld+json");
    script.setAttribute("id", `threadsworks-ld-${idx}`);
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  });
}

export interface PublicBlogArticlePageProps {
  /** When mode === "index", lists published articles; when "article", renders a single article; when "not_found", renders clean 404 */
  mode?: "index" | "article" | "not_found";
  /** Preloaded article (SSR or inline Studio preview) */
  article?: PublicSeoArticle | SeoArticle | null;
  /** Preloaded related articles (SSR or inline Studio preview) */
  relatedArticles?: PublicSeoArticle[];
  /** Preloaded list of published articles for /blog index */
  indexArticles?: PublicSeoArticle[];
  /** Slug to fetch client-side if navigated via SPA without SSR payload */
  slug?: string;
  /** True when embedded inside Article Generator Stage 5 Preview (hides sticky outer header/footer) */
  embeddedPreview?: boolean;
  onArticleClick?: (slug: string, kind: "related" | "cta" | "resource") => void;
  onNavigate?: (path: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
}

function formatReadableDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export default function PublicBlogArticlePage({
  mode = "article",
  article: initialArticle,
  relatedArticles: initialRelated = EMPTY_ARTICLES,
  indexArticles: initialIndexArticles = EMPTY_ARTICLES,
  slug,
  embeddedPreview = false,
  onArticleClick,
  onNavigate,
  onOpenAuth
}: PublicBlogArticlePageProps) {
  const [article, setArticle] = useState<PublicSeoArticle | SeoArticle | null>(() => {
    if (initialArticle) return initialArticle;
    if (embeddedPreview || mode !== "article") return null;
    const embedded = readEmbeddedBlogState();
    if (embedded?.mode === "article" && embedded.article && (!slug || embedded.article.slug === slug)) {
      return embedded.article;
    }
    return null;
  });

  const [related, setRelated] = useState<PublicSeoArticle[]>(() => {
    if (initialRelated.length > 0) return initialRelated;
    if (embeddedPreview || mode !== "article") return EMPTY_ARTICLES;
    const embedded = readEmbeddedBlogState();
    if (embedded?.mode === "article" && Array.isArray(embedded.relatedArticles) && (!slug || embedded.slug === slug)) {
      return embedded.relatedArticles;
    }
    return EMPTY_ARTICLES;
  });

  const [indexList, setIndexList] = useState<PublicSeoArticle[]>(() => {
    if (initialIndexArticles.length > 0) return initialIndexArticles;
    if (embeddedPreview || mode !== "index") return EMPTY_ARTICLES;
    const embedded = readEmbeddedBlogState();
    if (embedded?.mode === "index" && Array.isArray(embedded.indexArticles)) {
      return embedded.indexArticles;
    }
    return EMPTY_ARTICLES;
  });

  const [hasLoadedIndex, setHasLoadedIndex] = useState<boolean>(() => {
    if (initialIndexArticles.length > 0) return true;
    if (embeddedPreview || mode !== "index") return false;
    const embedded = readEmbeddedBlogState();
    return Boolean(embedded?.mode === "index" && Array.isArray(embedded.indexArticles));
  });

  const [notFound, setNotFound] = useState<boolean>(mode === "not_found");
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState<number>(0);

  // When embedded inside Article Generator Stage 5 Preview, render directly from live props.
  const activeArticle = embeddedPreview ? (initialArticle ?? null) : article;
  const activeRelated = embeddedPreview ? initialRelated : related;
  const activeIndexList = embeddedPreview ? initialIndexArticles : indexList;

  const handleRetry = useCallback(() => {
    setLoadError(null);
    setRetryTick((t) => t + 1);
  }, []);

  // Client-side fetch ONLY when navigating via SPA or retrying without matching preloaded/SSR data
  useEffect(() => {
    if (embeddedPreview) return;

    if (mode === "not_found") {
      setNotFound(true);
      setLoading(false);
      setLoadError(null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    if (mode === "index") {
      setNotFound(false);
      // If we already hydrated SSR index articles and this isn't an explicit retry, keep them immediately
      if (hasLoadedIndex && retryTick === 0) {
        return () => {
          cancelled = true;
          controller.abort();
        };
      }
      setLoading(true);
      setLoadError(null);
      fetch("/api/public/blog", { signal: controller.signal, cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) {
            throw new Error(`HTTP ${r.status}`);
          }
          const data = await r.json();
          if (cancelled) return;
          setIndexList(Array.isArray(data?.articles) ? data.articles : EMPTY_ARTICLES);
          setHasLoadedIndex(true);
          setLoadError(null);
        })
        .catch((err) => {
          if (cancelled || err?.name === "AbortError") return;
          setLoadError("Could not load published articles right now. Please try again.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else if (mode === "article" && slug) {
      // Preserve SSR-hydrated or already-loaded article for the same slug unless retrying
      if (article && article.slug === slug && retryTick === 0) {
        setNotFound(false);
        setLoading(false);
        setLoadError(null);
        return () => {
          cancelled = true;
          controller.abort();
        };
      }

      setLoading(true);
      setLoadError(null);
      setNotFound(false);
      fetch(`/api/public/blog/${encodeURIComponent(slug)}`, { signal: controller.signal, cache: "no-store" })
        .then(async (r) => {
          if (cancelled) return;
          if (r.status === 404) {
            setNotFound(true);
            setArticle(null);
            setRelated(EMPTY_ARTICLES);
            return;
          }
          if (!r.ok) {
            throw new Error(`HTTP ${r.status}`);
          }
          const data = await r.json();
          if (cancelled) return;
          if (data?.article) {
            setArticle(data.article);
            setRelated(Array.isArray(data.relatedArticles) ? data.relatedArticles : EMPTY_ARTICLES);
            setNotFound(false);
            setLoadError(null);
          } else {
            setNotFound(true);
            setArticle(null);
          }
        })
        .catch((err) => {
          if (cancelled || err?.name === "AbortError") return;
          setLoadError("Could not load this article right now. Please try again.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [mode, slug, embeddedPreview, retryTick]);

  // Synchronize document SEO metadata and Google-compatible JSON-LD cleanly on public blog routes
  useEffect(() => {
    if (embeddedPreview || typeof document === "undefined") return;

    if (notFound) {
      document.title = "Article Not Found | ThreadsWorks";
      upsertBlogMetaTag("name", "description", "This article could not be found.");
      upsertBlogMetaTag("name", "robots", "noindex, nofollow");
      upsertBlogCanonical(null);
      replaceBlogJsonLd([]);
      return;
    }

    if (mode === "index") {
      const title = "Meta Threads Articles & Playbooks | ThreadsWorks Blog";
      const description =
        "Practical, creator-first articles on writing better Meta Threads posts, scheduling consistently, and growing your audience with ThreadsWorks.";
      const canonicalUrl = getCanonicalUrl("/blog");
      document.title = title;
      upsertBlogMetaTag("name", "description", description);
      upsertBlogMetaTag("name", "robots", "index, follow");
      upsertBlogCanonical(canonicalUrl);
      upsertBlogMetaTag("property", "og:type", "website");
      upsertBlogMetaTag("property", "og:site_name", SITE_NAME);
      upsertBlogMetaTag("property", "og:title", title);
      upsertBlogMetaTag("property", "og:description", description);
      upsertBlogMetaTag("property", "og:url", canonicalUrl);
      upsertBlogMetaTag("property", "og:image", DEFAULT_OG_IMAGE);
      removeBlogMetaTag("property", "article:published_time");
      removeBlogMetaTag("property", "article:modified_time");
      removeBlogMetaTag("property", "article:author");
      upsertBlogMetaTag("name", "twitter:card", "summary_large_image");
      upsertBlogMetaTag("name", "twitter:title", title);
      upsertBlogMetaTag("name", "twitter:description", description);
      upsertBlogMetaTag("name", "twitter:url", canonicalUrl);
      upsertBlogMetaTag("name", "twitter:image", DEFAULT_OG_IMAGE);

      replaceBlogJsonLd([
        {
          "@context": "https://schema.org",
          "@type": "Blog",
          "@id": `${canonicalUrl}#blog`,
          name: title,
          description,
          url: canonicalUrl,
          publisher: {
            "@type": "Organization",
            "@id": `${SITE_ORIGIN}/#organization`,
            name: "ContentPaysUs & ThreadsWorks",
            url: `${SITE_ORIGIN}/`
          },
          blogPost: activeIndexList.map((a) => ({
            "@type": "BlogPosting",
            headline: a.title,
            description: a.metaDescription || a.excerpt,
            url: a.canonicalUrl || getCanonicalUrl(`/blog/${a.slug}`),
            ...(a.publishedAt ? { datePublished: a.publishedAt } : {}),
            ...(a.updatedAt ? { dateModified: a.updatedAt } : {}),
            ...(a.featuredImage ? { image: a.featuredImage } : {}),
            author: { "@type": "Person", name: a.author || "ThreadsWorks" }
          }))
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: "Blog", item: canonicalUrl }
          ]
        }
      ]);
      return;
    }

    if (mode === "article" && activeArticle) {
      const title = activeArticle.seoTitle || activeArticle.title;
      const description = activeArticle.metaDescription || activeArticle.excerpt;
      const canonicalUrl = activeArticle.canonicalUrl || getCanonicalUrl(`/blog/${activeArticle.slug}`);
      const ogImage = activeArticle.featuredImage || DEFAULT_OG_IMAGE;

      document.title = title;
      upsertBlogMetaTag("name", "description", description);
      upsertBlogMetaTag("name", "robots", "index, follow");
      upsertBlogCanonical(canonicalUrl);
      upsertBlogMetaTag("property", "og:type", "article");
      upsertBlogMetaTag("property", "og:site_name", SITE_NAME);
      upsertBlogMetaTag("property", "og:title", title);
      upsertBlogMetaTag("property", "og:description", description);
      upsertBlogMetaTag("property", "og:url", canonicalUrl);
      upsertBlogMetaTag("property", "og:image", ogImage);
      if (activeArticle.publishedAt) {
        upsertBlogMetaTag("property", "article:published_time", activeArticle.publishedAt);
      }
      if (activeArticle.updatedAt) {
        upsertBlogMetaTag("property", "article:modified_time", activeArticle.updatedAt);
      }
      upsertBlogMetaTag("property", "article:author", activeArticle.author || "ThreadsWorks");
      upsertBlogMetaTag("name", "twitter:card", "summary_large_image");
      upsertBlogMetaTag("name", "twitter:title", title);
      upsertBlogMetaTag("name", "twitter:description", description);
      upsertBlogMetaTag("name", "twitter:url", canonicalUrl);
      upsertBlogMetaTag("name", "twitter:image", ogImage);

      const schemas: Record<string, any>[] = [
        {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          "@id": `${canonicalUrl}#article`,
          headline: activeArticle.title,
          name: title,
          description,
          url: canonicalUrl,
          ...(activeArticle.featuredImage ? { image: activeArticle.featuredImage } : {}),
          ...(activeArticle.publishedAt ? { datePublished: activeArticle.publishedAt } : {}),
          ...(activeArticle.updatedAt ? { dateModified: activeArticle.updatedAt } : {}),
          ...(activeArticle.category ? { articleSection: activeArticle.category } : {}),
          author: {
            "@type": "Person",
            name: activeArticle.author || "ThreadsWorks"
          },
          publisher: {
            "@type": "Organization",
            "@id": `${SITE_ORIGIN}/#organization`,
            name: "ContentPaysUs & ThreadsWorks",
            url: `${SITE_ORIGIN}/`
          },
          mainEntityOfPage: {
            "@type": "WebPage",
            "@id": canonicalUrl
          }
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
            { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_ORIGIN}/blog` },
            { "@type": "ListItem", position: 3, name: activeArticle.title, item: canonicalUrl }
          ]
        }
      ];

      if (activeArticle.faqs && activeArticle.faqs.length > 0) {
        schemas.push({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          "@id": `${canonicalUrl}#faq`,
          mainEntity: activeArticle.faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: faq.answer
            }
          }))
        });
      }

      replaceBlogJsonLd(schemas);
    }
  }, [embeddedPreview, mode, notFound, activeArticle, activeIndexList]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string, kind?: "related" | "cta" | "resource") => {
    if (kind && activeArticle && !embeddedPreview) {
      onArticleClick?.(activeArticle.slug, kind);
    }
    if (!onNavigate || !path.startsWith("/")) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleAuth = (e: React.MouseEvent<HTMLAnchorElement>, authMode: "signin" | "signup") => {
    if (!onOpenAuth) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpenAuth(authMode);
  };

  const bodyContent = (
    <main id="main-content" className={embeddedPreview ? "px-4 py-6 sm:px-6" : "mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8"}>
      {loading && (
        <div className="py-16 text-center text-sm text-zinc-400">Loading article...</div>
      )}

      {!loading && loadError && (
        <section className="py-16 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-rose-400">Temporary Loading Error</p>
          <h1 className="text-2xl sm:text-3xl font-black text-white">Unable to Load Content</h1>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">{loadError}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500 cursor-pointer"
          >
            Try Again
          </button>
        </section>
      )}

      {!loading && !loadError && notFound && (
        <section className="py-16 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-purple-400">404 · Not Found</p>
          <h1 className="text-3xl sm:text-4xl font-black text-white">Article Not Found</h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-md mx-auto">
            This article does not exist or is no longer published. Explore our Meta Threads guides or try the free post generator.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <a
              href="/blog"
              onClick={(e) => handleLink(e, "/blog")}
              className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-zinc-800"
            >
              Browse All Articles
            </a>
            <a
              href="/create"
              onClick={(e) => handleLink(e, "/create")}
              className="rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500"
            >
              Free Threads Post Generator
            </a>
          </div>
        </section>
      )}

      {!loading && !loadError && !notFound && mode === "index" && (
        <>
          <p className="text-xs font-bold uppercase tracking-widest text-purple-400">
            ThreadsWorks Editorial Library
          </p>
          <h1 className="mt-3 text-3xl sm:text-5xl font-black tracking-tight text-white">
            Meta Threads Articles &amp; Playbooks
          </h1>
          <p className="mt-4 text-base text-zinc-300 max-w-2xl leading-relaxed">
            Practical, creator-first articles on writing better Meta Threads posts, scheduling consistently, and turning conversations into sustainable growth.
          </p>

          {hasLoadedIndex && activeIndexList.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 text-center">
              <p className="text-sm text-zinc-300">
                No blog articles have been published yet. Explore our 10 foundational step-by-step guides in the meantime.
              </p>
              <a
                href="/guides"
                onClick={(e) => handleLink(e, "/guides")}
                className="mt-4 inline-flex items-center rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500"
              >
                Explore Meta Threads Guides
              </a>
            </div>
          ) : (
            <section className="mt-10 grid gap-5 sm:grid-cols-2" aria-label="Published Articles">
              {activeIndexList.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 hover:border-purple-500/40 transition-colors"
                >
                  <div>
                    {item.featuredImage && (
                      <a href={`/blog/${item.slug}`} onClick={(e) => handleLink(e, `/blog/${item.slug}`)}>
                        <img
                          src={item.featuredImage}
                          alt={item.imageAltText || item.title}
                          className="w-full h-44 object-cover border-b border-zinc-800"
                          loading="lazy"
                        />
                      </a>
                    )}
                    <div className="p-6 pb-0">
                      <span className="text-xs font-bold text-purple-300">{item.category}</span>
                      <h2 className="mt-2 text-lg font-extrabold text-white leading-snug">
                        <a
                          href={`/blog/${item.slug}`}
                          onClick={(e) => handleLink(e, `/blog/${item.slug}`)}
                          className="hover:text-purple-300 transition-colors"
                        >
                          {item.title}
                        </a>
                      </h2>
                      <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{item.excerpt}</p>
                    </div>
                  </div>
                  <div className="p-6 pt-4 mt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500">
                    <span>Published {formatReadableDate(item.publishedAt)}</span>
                    <a
                      href={`/blog/${item.slug}`}
                      onClick={(e) => handleLink(e, `/blog/${item.slug}`)}
                      className="font-bold text-purple-300 hover:text-purple-200"
                    >
                      Read article →
                    </a>
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      {!loading && !loadError && !notFound && mode === "article" && activeArticle && (
        <article>
          {/* Breadcrumbs */}
          <nav aria-label="Breadcrumb" className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
            <a href="/" onClick={(e) => handleLink(e, "/")} className="hover:text-white">
              Home
            </a>
            <span>/</span>
            <a href="/blog" onClick={(e) => handleLink(e, "/blog")} className="hover:text-white">
              Blog
            </a>
            <span>/</span>
            <span className="text-zinc-200">{activeArticle.category || "Article"}</span>
          </nav>

          <h1 className="mt-4 text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
            {activeArticle.title}
          </h1>

          {activeArticle.excerpt && (
            <p className="mt-4 text-base sm:text-lg text-zinc-300 leading-relaxed">
              {activeArticle.excerpt}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            <span className="rounded-md bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 font-bold text-purple-300">
              {activeArticle.category || "Meta Threads"}
            </span>
            <span>By {activeArticle.author || "ThreadsWorks"}</span>
            {activeArticle.publishedAt && <span>Published {formatReadableDate(activeArticle.publishedAt)}</span>}
            {activeArticle.updatedAt && <span>Updated {formatReadableDate(activeArticle.updatedAt)}</span>}
          </div>

          {activeArticle.featuredImage && (
            <figure className="mt-8 overflow-hidden rounded-2xl border border-zinc-800">
              <img
                src={activeArticle.featuredImage}
                alt={activeArticle.imageAltText || activeArticle.title}
                className="w-full h-auto object-cover"
              />
            </figure>
          )}

          {activeArticle.attachedAudio?.publicAudioUrl && (
            <section
              aria-label="Listen to This Article"
              className="mt-6 rounded-2xl border border-indigo-500/30 bg-zinc-900/90 p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <span aria-hidden="true">🎧</span>
                  <span>Listen to This Article</span>
                </div>
                <span className="text-xs text-zinc-400">
                  {activeArticle.attachedAudio.showName ? `${activeArticle.attachedAudio.showName} · ` : ""}
                  {Math.max(1, Math.round((activeArticle.attachedAudio.durationSeconds || 0) / 60))} min listen
                </span>
              </div>
              <audio
                controls
                preload="metadata"
                src={activeArticle.attachedAudio.publicAudioUrl}
                className="w-full h-11"
                aria-label={`Audio version of ${activeArticle.title}`}
              >
                Your browser does not support embedded audio playback.
              </audio>
            </section>
          )}

          {/* Structured Safe Content Blocks */}
          <div className="mt-8 space-y-5">
            {(activeArticle.blocks || []).map((blk) => {
              if (blk.type === "heading") {
                return blk.level === 3 ? (
                  <h3 key={blk.id} className="pt-3 text-xl font-bold text-white">
                    {blk.text}
                  </h3>
                ) : (
                  <h2 key={blk.id} className="pt-4 text-2xl font-extrabold text-white">
                    {blk.text}
                  </h2>
                );
              }
              if (blk.type === "paragraph") {
                return (
                  <p key={blk.id} className="text-sm sm:text-base text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {blk.text}
                  </p>
                );
              }
              if (blk.type === "list") {
                const Tag = blk.ordered ? "ol" : "ul";
                return (
                  <Tag
                    key={blk.id}
                    className={`space-y-2 pl-6 text-sm sm:text-base text-zinc-200 leading-relaxed ${
                      blk.ordered ? "list-decimal" : "list-disc"
                    }`}
                  >
                    {(blk.items || []).map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </Tag>
                );
              }
              if (blk.type === "quote") {
                return (
                  <blockquote
                    key={blk.id}
                    className="rounded-r-2xl border-l-4 border-purple-500 bg-zinc-900/70 px-5 py-4 text-sm sm:text-base italic text-zinc-200"
                  >
                    <p>{blk.text}</p>
                    {blk.attribution && (
                      <footer className="mt-2 text-xs not-italic text-zinc-400">— {blk.attribution}</footer>
                    )}
                  </blockquote>
                );
              }
              if (blk.type === "image" && blk.url) {
                return (
                  <figure key={blk.id} className="my-6 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
                    <img src={blk.url} alt={blk.alt || ""} className="w-full h-auto object-cover" />
                    {blk.caption && (
                      <figcaption className="px-4 py-2 text-xs text-zinc-400">{blk.caption}</figcaption>
                    )}
                  </figure>
                );
              }
              if (blk.type === "cta") {
                return (
                  <div
                    key={blk.id}
                    className="my-6 rounded-2xl border border-purple-500/35 bg-purple-950/25 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      {blk.heading && <div className="text-base font-extrabold text-white">{blk.heading}</div>}
                      {blk.text && <p className="mt-1 text-sm text-zinc-300">{blk.text}</p>}
                    </div>
                    <a
                      href={blk.buttonUrl || "/create"}
                      onClick={(e) => handleLink(e, blk.buttonUrl || "/create")}
                      className="shrink-0 inline-flex items-center justify-center rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-purple-500"
                    >
                      {blk.buttonLabel || "Try ThreadsWorks Free"}
                    </a>
                  </div>
                );
              }
              if (blk.type === "link_callout" && blk.buttonUrl) {
                return (
                  <a
                    key={blk.id}
                    href={blk.buttonUrl}
                    onClick={(e) => handleLink(e, blk.buttonUrl!, "cta")}
                    className="block rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 hover:border-purple-500/40 transition-colors"
                  >
                    <div className="text-sm font-bold text-purple-300">{blk.heading} →</div>
                    {blk.text && <p className="mt-1 text-xs text-zinc-400">{blk.text}</p>}
                  </a>
                );
              }
              return null;
            })}
          </div>

          {/* FAQ Section */}
          {activeArticle.faqs && activeArticle.faqs.length > 0 && (
            <section className="mt-12 border-t border-zinc-800 pt-8">
              <h2 className="text-2xl font-extrabold text-white">Frequently Asked Questions</h2>
              <div className="mt-4 space-y-3">
                {activeArticle.faqs.map((faq, idx) => (
                  <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                    <h3 className="text-base font-bold text-white">{faq.question}</h3>
                    <p className="mt-2 text-sm text-zinc-300 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Internal Links */}
          {activeArticle.internalLinks && activeArticle.internalLinks.length > 0 && (
            <section className="mt-10">
              <h2 className="text-xl font-extrabold text-white">Recommended ThreadsWorks Tools &amp; Resources</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {activeArticle.internalLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    onClick={(e) => handleLink(e, link.url, "resource")}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 hover:border-purple-500/40 transition-colors"
                  >
                    <div className="text-sm font-bold text-white">{link.label}</div>
                    {link.description && <p className="mt-1 text-xs text-zinc-400">{link.description}</p>}
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Primary Article CTA */}
          {activeArticle.cta?.heading && (
            <section className="mt-10 rounded-3xl border border-purple-500/35 bg-purple-950/25 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-white">{activeArticle.cta.heading}</h2>
                {activeArticle.cta.body && <p className="mt-1.5 text-sm text-zinc-300">{activeArticle.cta.body}</p>}
              </div>
              <a
                href={activeArticle.cta.buttonUrl || "/create"}
                onClick={(e) => handleLink(e, activeArticle.cta.buttonUrl || "/create", "cta")}
                className="shrink-0 inline-flex items-center justify-center rounded-xl bg-purple-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-purple-500"
              >
                {activeArticle.cta.buttonLabel || "Generate My Posts Free"}
              </a>
            </section>
          )}

          {/* Related Articles */}
          {activeRelated.length > 0 && (
            <section className="mt-12 border-t border-zinc-800 pt-8">
              <h2 className="text-lg font-extrabold text-white">Related Articles</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {activeRelated.map((rel) => (
                  <a
                    key={rel.id}
                    href={`/blog/${rel.slug}`}
                    onClick={(e) => handleLink(e, `/blog/${rel.slug}`, "related")}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 hover:border-purple-500/40"
                  >
                    <div className="text-xs font-bold text-purple-300">{rel.category}</div>
                    <div className="mt-1 text-sm font-bold text-white">{rel.title}</div>
                  </a>
                ))}
              </div>
            </section>
          )}
        </article>
      )}
    </main>
  );

  if (embeddedPreview) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-[#06050b] text-zinc-100">
        {bodyContent}
      </div>
    );
  }

  return (
    <div
      data-theme="dark"
      className="dark min-h-screen bg-[#06050b] text-zinc-100 font-sans antialiased selection:bg-purple-500/30"
    >
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#06050b]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <a
            href="/"
            onClick={(e) => handleLink(e, "/")}
            className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-white hover:opacity-90"
            aria-label="ThreadsWorks Home"
          >
            <img src="/threadsworks-logo.svg" alt="ThreadsWorks logo" width={28} height={28} className="h-7 w-7 rounded-lg" />
            <span>
              Threads<span className="text-purple-400">Works</span>
            </span>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-5">
            {HEADER_NAV_ROUTES.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => handleLink(e, item.path)}
                className="text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
              >
                {item.navLabel}
              </a>
            ))}
            <a
              href="/guides"
              onClick={(e) => handleLink(e, "/guides")}
              className="text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              Guides
            </a>
            <a
              href="/blog"
              onClick={(e) => handleLink(e, "/blog")}
              aria-current="page"
              className="text-sm font-semibold text-white"
            >
              Blog
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="/create?auth=signin"
              onClick={(e) => handleAuth(e, "signin")}
              className="text-sm font-medium text-zinc-300 hover:text-white px-2 py-1.5"
            >
              Sign In
            </a>
            <a
              href="/create"
              onClick={(e) => handleLink(e, "/create")}
              className="inline-flex items-center justify-center rounded-xl bg-purple-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-purple-500 transition-colors"
            >
              Free Post Generator
            </a>
          </div>
        </div>
      </header>

      {bodyContent}

      <footer className="border-t border-zinc-900 py-10 text-center text-xs text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 space-y-3">
          <div className="flex flex-wrap justify-center gap-4 text-zinc-400">
            <a href="/" onClick={(e) => handleLink(e, "/")} className="hover:text-white">Home</a>
            <a href="/create" onClick={(e) => handleLink(e, "/create")} className="hover:text-white">Free Post Generator</a>
            <a href="/tools" onClick={(e) => handleLink(e, "/tools")} className="hover:text-white">Free Tools</a>
            <a href="/threads-scheduler" onClick={(e) => handleLink(e, "/threads-scheduler")} className="hover:text-white">Scheduler</a>
            <a href="/guides" onClick={(e) => handleLink(e, "/guides")} className="hover:text-white">Guides</a>
            <a href="/blog" onClick={(e) => handleLink(e, "/blog")} className="hover:text-white">Blog</a>
            <a href="/pricing" onClick={(e) => handleLink(e, "/pricing")} className="hover:text-white">Pricing</a>
            <a href="/privacy" onClick={(e) => handleLink(e, "/privacy")} className="hover:text-white">Privacy</a>
            <a href="/terms" onClick={(e) => handleLink(e, "/terms")} className="hover:text-white">Terms</a>
          </div>
          <p>{LEGAL_OPERATOR_STATEMENT}</p>
        </div>
      </footer>
    </div>
  );
}
