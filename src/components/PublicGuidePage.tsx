import React from "react";
import {
  GUIDES_HUB_META,
  PUBLIC_GUIDE_ARTICLES,
  PublicGuideArticle
} from "../marketing/guidesRegistry";
import {
  HEADER_NAV_ROUTES,
  LEGAL_OPERATOR_STATEMENT
} from "../marketing/marketingRoutes";

export interface PublicGuidePageProps {
  /** When null/undefined, renders the /guides Educational Resource Center hub */
  article?: PublicGuideArticle | null;
  onNavigate?: (path: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
}

export default function PublicGuidePage({
  article,
  onNavigate,
  onOpenAuth
}: PublicGuidePageProps) {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!onNavigate) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleAuth = (e: React.MouseEvent<HTMLAnchorElement>, mode: "signin" | "signup") => {
    if (!onOpenAuth) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onOpenAuth(mode);
  };

  const relatedArticles = article
    ? article.relatedSlugs
        .map((slug) => PUBLIC_GUIDE_ARTICLES.find((a) => a.slug === slug))
        .filter((a): a is PublicGuideArticle => Boolean(a))
    : [];

  return (
    <div
      data-theme="dark"
      className="dark min-h-screen bg-[#06050b] text-zinc-100 font-sans antialiased selection:bg-purple-500/30"
    >
      {/* Shared Public Header */}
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
              aria-current="page"
              className="text-sm font-semibold text-white"
            >
              Guides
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

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        {!article ? (
          <>
            <p className="text-xs font-bold uppercase tracking-widest text-purple-400">
              ThreadsWorks Educational Resource Center
            </p>
            <h1 className="mt-3 text-3xl sm:text-5xl font-black tracking-tight text-white">
              {GUIDES_HUB_META.h1}
            </h1>
            <p className="mt-4 text-base sm:text-lg text-zinc-300 leading-relaxed max-w-2xl">
              {GUIDES_HUB_META.lead}
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="/create"
                onClick={(e) => handleLink(e, "/create")}
                className="inline-flex items-center rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500"
              >
                Generate My Posts Free
              </a>
              <a
                href="/tools"
                onClick={(e) => handleLink(e, "/tools")}
                className="inline-flex items-center rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-bold text-zinc-100 hover:bg-zinc-800"
              >
                Browse All Free Tools
              </a>
            </div>

            <section className="mt-12 grid gap-5 sm:grid-cols-2" aria-label="Threads Guides">
              {PUBLIC_GUIDE_ARTICLES.map((item) => (
                <article
                  key={item.slug}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 hover:border-purple-500/40 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span className="font-bold text-purple-300">{item.category}</span>
                      <span>{item.readTimeMinutes} min read</span>
                    </div>
                    <h2 className="mt-2 text-lg font-extrabold text-white leading-snug">
                      <a
                        href={item.path}
                        onClick={(e) => handleLink(e, item.path)}
                        className="hover:text-purple-300 transition-colors"
                      >
                        {item.h1}
                      </a>
                    </h2>
                    <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{item.description}</p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                    <span className="text-zinc-500">Updated {item.dateModified}</span>
                    <a
                      href={item.path}
                      onClick={(e) => handleLink(e, item.path)}
                      className="font-bold text-purple-300 hover:text-purple-200"
                    >
                      Read guide →
                    </a>
                  </div>
                </article>
              ))}
            </section>
          </>
        ) : (
          <article>
            {/* Breadcrumb */}
            <nav aria-label="Breadcrumb" className="text-xs text-zinc-400 flex items-center gap-2">
              <a href="/" onClick={(e) => handleLink(e, "/")} className="hover:text-white">
                Home
              </a>
              <span>/</span>
              <a href="/guides" onClick={(e) => handleLink(e, "/guides")} className="hover:text-white">
                Guides
              </a>
              <span>/</span>
              <span className="text-zinc-200">{article.category}</span>
            </nav>

            <h1 className="mt-4 text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
              {article.h1}
            </h1>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
              <span className="rounded-md bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 font-bold text-purple-300">
                {article.category}
              </span>
              <span>{article.readTimeMinutes} min read</span>
              <span>Published {article.datePublished}</span>
              <span>Updated {article.dateModified}</span>
            </div>

            {/* Direct Answer Box */}
            <section className="mt-8 rounded-2xl border border-purple-500/30 bg-purple-950/20 p-5 sm:p-6">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-purple-300">
                Direct Answer
              </h2>
              <p className="mt-2 text-sm sm:text-base text-zinc-100 leading-relaxed">
                {article.directAnswer}
              </p>
            </section>

            {/* Step-by-step Instructions */}
            <section className="mt-10">
              <h2 className="text-2xl font-extrabold text-white">{article.stepsHeading}</h2>
              <div className="mt-5 space-y-4">
                {article.steps.map((step, idx) => (
                  <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                    <h3 className="text-base font-bold text-white">{step.title}</h3>
                    <p className="mt-2 text-sm text-zinc-300 leading-relaxed">{step.body}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Original Examples */}
            <section className="mt-10">
              <h2 className="text-2xl font-extrabold text-white">{article.examplesHeading}</h2>
              <div className="mt-5 space-y-4">
                {article.examples.map((ex, idx) => (
                  <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
                    <div className="text-xs font-bold uppercase tracking-wider text-purple-300 mb-2">
                      {ex.label}
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-zinc-200 leading-relaxed">
                      {ex.content}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {article.setupLinks?.length ? (
              <section className="mt-8">
                <h2 className="text-xl font-bold text-white">Setup instructions from each provider</h2>
                <ul className="mt-3 space-y-3">
                  {article.setupLinks.map(link => (
                    <li key={link.url}>
                      <a href={link.url} target="_blank" rel="noopener noreferrer"
                        className="text-purple-200 underline underline-offset-4 hover:text-white">
                        {link.label} (opens in a new tab)
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* Platform Facts & Honest Limitations */}
            <section className="mt-10 grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
                <h2 className="text-base font-extrabold text-white">Verified Platform Notes</h2>
                <ul className="mt-3 space-y-2 text-sm text-zinc-300 list-disc pl-5">
                  {article.platformNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
                <h2 className="text-base font-extrabold text-white">Honest Limitations</h2>
                <ul className="mt-3 space-y-2 text-sm text-zinc-300 list-disc pl-5">
                  {article.honestLimitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Recommended Working Tools */}
            <section className="mt-10">
              <h2 className="text-xl font-extrabold text-white">Try These Free Threads Tools</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {article.recommendedTools.map((tool) => (
                  <a
                    key={tool.path}
                    href={tool.path}
                    onClick={(e) => handleLink(e, tool.path)}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 hover:border-purple-500/40 transition-colors"
                  >
                    <div className="text-sm font-bold text-white">{tool.label}</div>
                    <p className="mt-1 text-xs text-zinc-400">{tool.description}</p>
                  </a>
                ))}
              </div>
            </section>

            {/* Contextual CTA */}
            <section className="mt-10 rounded-3xl border border-purple-500/35 bg-purple-950/25 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-extrabold text-white">{article.ctaHeading}</h2>
                <p className="mt-1.5 text-sm text-zinc-300">{article.ctaBody}</p>
              </div>
              <a
                href={article.ctaPath}
                onClick={(e) => handleLink(e, article.ctaPath)}
                className="shrink-0 inline-flex items-center justify-center rounded-xl bg-purple-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-purple-500"
              >
                {article.ctaLabel}
              </a>
            </section>

            {/* Related Guides */}
            {relatedArticles.length > 0 && (
              <section className="mt-12 border-t border-zinc-800 pt-8">
                <h2 className="text-lg font-extrabold text-white">Related Meta Threads Guides</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  {relatedArticles.map((rel) => (
                    <a
                      key={rel.slug}
                      href={rel.path}
                      onClick={(e) => handleLink(e, rel.path)}
                      className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 hover:border-purple-500/40"
                    >
                      <div className="text-xs font-bold text-purple-300">{rel.category}</div>
                      <div className="mt-1 text-sm font-bold text-white">{rel.h1}</div>
                    </a>
                  ))}
                </div>
              </section>
            )}
          </article>
        )}
      </main>

      <footer className="border-t border-zinc-900 py-10 text-center text-xs text-zinc-500">
        <div className="mx-auto max-w-6xl px-4 space-y-3">
          <div className="flex flex-wrap justify-center gap-4 text-zinc-400">
            <a href="/" onClick={(e) => handleLink(e, "/")} className="hover:text-white">Home</a>
            <a href="/create" onClick={(e) => handleLink(e, "/create")} className="hover:text-white">Free Post Generator</a>
            <a href="/tools" onClick={(e) => handleLink(e, "/tools")} className="hover:text-white">Free Tools</a>
            <a href="/threads-scheduler" onClick={(e) => handleLink(e, "/threads-scheduler")} className="hover:text-white">Scheduler</a>
            <a href="/guides" onClick={(e) => handleLink(e, "/guides")} className="hover:text-white">Guides</a>
            <a href="/compare/threadsworks-vs-buffer" onClick={(e) => handleLink(e, "/compare/threadsworks-vs-buffer")} className="hover:text-white">Compare</a>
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
