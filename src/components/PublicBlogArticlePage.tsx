import React, { useEffect, useState } from "react";
import {
  HEADER_NAV_ROUTES,
  LEGAL_OPERATOR_STATEMENT
} from "../marketing/marketingRoutes";
import type { PublicSeoArticle, SeoArticle } from "../types/articleStudio";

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
  article: initialArticle = null,
  relatedArticles: initialRelated = [],
  indexArticles: initialIndexArticles = [],
  slug,
  embeddedPreview = false,
  onNavigate,
  onOpenAuth
}: PublicBlogArticlePageProps) {
  const [article, setArticle] = useState<PublicSeoArticle | SeoArticle | null>(initialArticle);
  const [related, setRelated] = useState<PublicSeoArticle[]>(initialRelated);
  const [indexList, setIndexList] = useState<PublicSeoArticle[]>(initialIndexArticles);
  const [notFound, setNotFound] = useState<boolean>(mode === "not_found");
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    setArticle(initialArticle);
    setRelated(initialRelated);
    setIndexList(initialIndexArticles);
    setNotFound(mode === "not_found");
  }, [initialArticle, initialRelated, initialIndexArticles, mode]);

  // Client-side fetch when navigating via SPA to /blog or /blog/:slug without preloaded data
  useEffect(() => {
    if (embeddedPreview) return;
    if (mode === "index" && indexList.length === 0) {
      setLoading(true);
      fetch("/api/public/blog")
        .then((r) => (r.ok ? r.json() : { articles: [] }))
        .then((data) => setIndexList(Array.isArray(data?.articles) ? data.articles : []))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else if (mode === "article" && slug && (!article || article.slug !== slug)) {
      setLoading(true);
      fetch(`/api/public/blog/${encodeURIComponent(slug)}`)
        .then(async (r) => {
          if (r.status === 404) {
            setNotFound(true);
            setArticle(null);
            return;
          }
          const data = await r.json();
          if (data?.article) {
            setArticle(data.article);
            setRelated(Array.isArray(data.relatedArticles) ? data.relatedArticles : []);
            setNotFound(false);
          } else {
            setNotFound(true);
          }
        })
        .catch(() => setNotFound(true))
        .finally(() => setLoading(false));
    }
  }, [mode, slug, embeddedPreview]);

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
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

      {!loading && notFound && (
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

      {!loading && !notFound && mode === "index" && (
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

          {indexList.length === 0 ? (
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
              {indexList.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 hover:border-purple-500/40 transition-colors"
                >
                  <div>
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
                  <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500">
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

      {!loading && !notFound && mode === "article" && article && (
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
            <span className="text-zinc-200">{article.category || "Article"}</span>
          </nav>

          <h1 className="mt-4 text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="mt-4 text-base sm:text-lg text-zinc-300 leading-relaxed">
              {article.excerpt}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
            <span className="rounded-md bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 font-bold text-purple-300">
              {article.category || "Meta Threads"}
            </span>
            <span>By {article.author || "ThreadsWorks"}</span>
            {article.publishedAt && <span>Published {formatReadableDate(article.publishedAt)}</span>}
            {article.updatedAt && <span>Updated {formatReadableDate(article.updatedAt)}</span>}
          </div>

          {article.featuredImage && (
            <figure className="mt-8 overflow-hidden rounded-2xl border border-zinc-800">
              <img
                src={article.featuredImage}
                alt={article.imageAltText || article.title}
                className="w-full h-auto object-cover"
              />
            </figure>
          )}

          {/* Structured Safe Content Blocks */}
          <div className="mt-8 space-y-5">
            {(article.blocks || []).map((blk) => {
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
                    onClick={(e) => handleLink(e, blk.buttonUrl!)}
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
          {article.faqs && article.faqs.length > 0 && (
            <section className="mt-12 border-t border-zinc-800 pt-8">
              <h2 className="text-2xl font-extrabold text-white">Frequently Asked Questions</h2>
              <div className="mt-4 space-y-3">
                {article.faqs.map((faq, idx) => (
                  <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                    <h3 className="text-base font-bold text-white">{faq.question}</h3>
                    <p className="mt-2 text-sm text-zinc-300 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Internal Links */}
          {article.internalLinks && article.internalLinks.length > 0 && (
            <section className="mt-10">
              <h2 className="text-xl font-extrabold text-white">Recommended ThreadsWorks Tools &amp; Resources</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {article.internalLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    onClick={(e) => handleLink(e, link.url)}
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
          {article.cta?.heading && (
            <section className="mt-10 rounded-3xl border border-purple-500/35 bg-purple-950/25 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-white">{article.cta.heading}</h2>
                {article.cta.body && <p className="mt-1.5 text-sm text-zinc-300">{article.cta.body}</p>}
              </div>
              <a
                href={article.cta.buttonUrl || "/create"}
                onClick={(e) => handleLink(e, article.cta.buttonUrl || "/create")}
                className="shrink-0 inline-flex items-center justify-center rounded-xl bg-purple-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-purple-500"
              >
                {article.cta.buttonLabel || "Generate My Posts Free"}
              </a>
            </section>
          )}

          {/* Related Articles */}
          {related.length > 0 && (
            <section className="mt-12 border-t border-zinc-800 pt-8">
              <h2 className="text-lg font-extrabold text-white">Related Articles</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {related.map((rel) => (
                  <a
                    key={rel.id}
                    href={`/blog/${rel.slug}`}
                    onClick={(e) => handleLink(e, `/blog/${rel.slug}`)}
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
