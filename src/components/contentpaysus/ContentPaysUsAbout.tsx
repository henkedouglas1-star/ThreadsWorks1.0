import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GraduationCap,
  Lock
} from "lucide-react";
import {
  CONTENT_PAYS_US_APPS,
  ECOSYSTEM_CATEGORY_TABS,
  FIRST_SALE_ENGINE_WORKFLOW,
  getAppsByCategory,
  getAvailabilityDotClass,
  getAvailabilityTextClass,
  type AppAvailabilityStatus
} from "../../data/contentPaysUsRegistry";
import { ACADEMY_COURSES, getCourseLessonsFlat } from "../../data/academy";
import {
  ABOUTWORK_CHAPTERS,
  ABOUTWORK_CLOSING,
  ABOUTWORK_HERO,
  AI_ACCELERATES,
  CHAPTER_ONE_CHALLENGES,
  FIRST_SALE_JOURNEY_STAGES,
  FOUNDER_DIFFERENTIATORS,
  FOUNDER_PROFILE,
  FOUNDER_TIMELINE,
  HUMAN_CONTRIBUTES,
  INTENDED_AUDIENCE_GROUPS,
  PHILOSOPHY_FRAMEWORKS,
  VERIFIED_THREADSWORKS_CAPABILITIES,
  WHY_CONTENTPAYSUS_EXISTS_POINTS,
  type AboutWorkFramework
} from "../../data/aboutWorkContent";
import PageShareButton from "../PageShareButton";

interface ContentPaysUsAboutProps {
  onNavigate: (route: string) => void;
  onOpenAuth?: (mode: "signin" | "signup", targetNext?: string | null) => void;
  isAuthenticated?: boolean;
}

function FrameworkDiagram({ framework }: { framework: AboutWorkFramework }) {
  if (framework.layout === "chain") {
    return (
      <figure
        aria-label={`${framework.title} diagram`}
        className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#F1F5F9]/60 dark:bg-[#0c0c10] p-5 sm:p-6 space-y-5"
      >
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {framework.nodes.map((node, idx) => (
            <li
              key={node.label}
              className="relative rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-3.5 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                {idx < framework.nodes.length - 1 && (
                  <ArrowRight
                    className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-[#0F172A] dark:text-white">{node.label}</p>
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-snug mt-1">
                  {node.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <figcaption className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-1 border-t border-slate-200/80 dark:border-zinc-800/80">
          {framework.takeaway}
        </figcaption>
      </figure>
    );
  }

  if (framework.layout === "lock") {
    return (
      <figure
        aria-label={`${framework.title} diagram`}
        className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#F1F5F9]/60 dark:bg-[#0c0c10] p-5 sm:p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {framework.nodes.map((node, idx) => (
            <div
              key={node.label}
              className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-4 space-y-2"
            >
              <div className="flex items-center justify-between text-[#8A6914] dark:text-[#D4AF37]">
                <span className="font-mono text-[11px] font-semibold tabular-nums">
                  LOCK {idx + 1}
                </span>
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[#0F172A] dark:text-white leading-snug">
                {node.label}
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                {node.detail}
              </p>
            </div>
          ))}
        </div>
        <figcaption className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-1 border-t border-slate-200/80 dark:border-zinc-800/80">
          {framework.takeaway}
        </figcaption>
      </figure>
    );
  }

  if (framework.layout === "blocks") {
    return (
      <figure
        aria-label={`${framework.title} diagram`}
        className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#F1F5F9]/60 dark:bg-[#0c0c10] p-5 sm:p-6 space-y-5"
      >
        <ol className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {framework.nodes.map((node, idx) => (
            <li
              key={node.label}
              className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  BLOCK {idx + 1}
                </span>
                {idx < framework.nodes.length - 1 && (
                  <ArrowRight
                    className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500 shrink-0 hidden sm:block"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-[#0F172A] dark:text-white">{node.label}</p>
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed mt-1">
                  {node.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <figcaption className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-1 border-t border-slate-200/80 dark:border-zinc-800/80">
          {framework.takeaway}
        </figcaption>
      </figure>
    );
  }

  // Standard 3-node or 4-node progressive flow diagram
  const colClass = framework.nodes.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3";
  return (
    <figure
      aria-label={`${framework.title} diagram`}
      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-[#F1F5F9]/60 dark:bg-[#0c0c10] p-5 sm:p-6 space-y-5"
    >
      <ol className={`grid grid-cols-1 ${colClass} gap-3`}>
        {framework.nodes.map((node, idx) => (
          <li
            key={node.label}
            className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                STEP {String(idx + 1).padStart(2, "0")}
              </span>
              {idx < framework.nodes.length - 1 && (
                <ArrowRight
                  className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500 shrink-0"
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="text-base font-bold text-[#0F172A] dark:text-white">{node.label}</p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              {node.detail}
            </p>
          </li>
        ))}
      </ol>
      <figcaption className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-1 border-t border-slate-200/80 dark:border-zinc-800/80">
        {framework.takeaway}
      </figcaption>
    </figure>
  );
}

export function ContentPaysUsAbout({
  onNavigate,
  onOpenAuth,
  isAuthenticated = false
}: ContentPaysUsAboutProps) {
  const [readProgress, setReadProgress] = useState(0);
  const [activeChapterId, setActiveChapterId] = useState<string>(ABOUTWORK_CHAPTERS[0].id);
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false);

  // Thin compositor-only reading progress bar + active chapter highlight
  useEffect(() => {
    if (typeof window === "undefined") return;
    let rafId = 0;

    const updateProgress = () => {
      rafId = 0;
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      setReadProgress(ratio);

      // Update active chapter based on viewport offset
      let currentId = ABOUTWORK_CHAPTERS[0].id;
      for (const chapter of ABOUTWORK_CHAPTERS) {
        const el = document.getElementById(chapter.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 160) {
            currentId = chapter.id;
          }
        }
      }
      setActiveChapterId(currentId);
    };

    const handleScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  const availabilityCounts = useMemo(() => {
    const counts: Record<AppAvailabilityStatus, number> = {
      Available: 0,
      "In Development": 0,
      Planned: 0
    };
    for (const app of CONTENT_PAYS_US_APPS) {
      counts[app.availability] += 1;
    }
    return counts;
  }, []);

  const handleLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
    requiresAuth = false
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (requiresAuth && !isAuthenticated) {
      if (onOpenAuth) {
        onOpenAuth("signup", path);
      } else {
        onNavigate(`/?auth=signup&next=${encodeURIComponent(path)}`);
      }
      return;
    }
    onNavigate(path);
  };

  const handleGetStarted = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (isAuthenticated) {
      onNavigate("/workspace");
    } else if (onOpenAuth) {
      onOpenAuth("signup");
    } else {
      onNavigate("/?auth=signup");
    }
  };

  const jumpToChapter = (chapterId: string) => {
    setMobileChaptersOpen(false);
    if (typeof document === "undefined") return;
    const el = document.getElementById(chapterId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="relative">
      {/* Subtle Reading Progress Indicator (compositor-only scaleX) */}
      <div
        aria-hidden="true"
        className="fixed top-16 left-0 right-0 z-40 h-[2px] bg-slate-200/70 dark:bg-zinc-800/80 pointer-events-none"
      >
        <div
          className="h-full origin-left bg-[#7C3AED] dark:bg-[#D4AF37] transition-transform duration-100 motion-reduce:transition-none"
          style={{ transform: `scaleX(${readProgress})` }}
        />
      </div>

      <article className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-16">
        {/* ================================================================= */}
        {/* HERO SECTION (Centered Editorial Opening)                         */}
        {/* ================================================================= */}
        <header className="space-y-10 pb-14 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-xs font-semibold tracking-wider text-[#7C3AED] dark:text-[#C084FC]">
              {ABOUTWORK_HERO.eyebrow}
            </p>
            <PageShareButton
              url="/about"
              title="AboutWork | The Story Behind ContentPaysUs & ThreadsWorks"
              description="Meet the creator and AI developer behind ContentPaysUs and ThreadsWorks. Discover our story, philosophy, and mission to help 1,000 creators earn their first sale."
              label="Share Story"
            />
          </div>

          <div className="max-w-3xl mx-auto text-center space-y-6">
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-[#0F172A] dark:text-white leading-[1.06] text-balance">
              {ABOUTWORK_HERO.heading}
            </h1>

            <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-zinc-100 leading-snug text-balance">
              {ABOUTWORK_HERO.supportingStatement}
            </p>

            <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-300 leading-[1.8] max-w-2xl mx-auto">
              {ABOUTWORK_HERO.supportingParagraph}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <a
                id="aboutwork-hero-explore"
                href={ABOUTWORK_HERO.primaryCtaPath}
                onClick={(e) => handleLink(e, ABOUTWORK_HERO.primaryCtaPath)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] text-white transition-colors whitespace-nowrap"
              >
                {ABOUTWORK_HERO.primaryCtaLabel}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>

              <a
                id="aboutwork-hero-follow"
                href={ABOUTWORK_HERO.secondaryCtaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#18181B] text-[#0F172A] dark:text-zinc-100 hover:bg-[#F1F5F9] dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                {ABOUTWORK_HERO.secondaryCtaLabel}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Authentic Editorial Founder Dossier (No fictional generated portrait) */}
          <section
            aria-label="Founder identity"
            className="max-w-4xl mx-auto rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 sm:p-8 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-zinc-800">
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-wider text-[#8A6914] dark:text-[#D4AF37]">
                  Founder · {FOUNDER_PROFILE.company}
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-white mt-1">
                  {FOUNDER_PROFILE.name}
                </h2>
              </div>

              <p className="text-sm font-medium text-slate-700 dark:text-zinc-200 italic">
                “{FOUNDER_PROFILE.positioning}”
              </p>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-sm">
              <div>
                <dt className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  Personal Brand &amp; Threads
                </dt>
                <dd className="mt-1 font-semibold text-[#0F172A] dark:text-white">
                  <a
                    href={FOUNDER_PROFILE.threadsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#7C3AED] dark:text-[#C084FC] hover:underline"
                  >
                    {FOUNDER_PROFILE.personalBrand} ({FOUNDER_PROFILE.threadsHandle})
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </dd>
              </div>

              <div>
                <dt className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  Company &amp; Founding App
                </dt>
                <dd className="mt-1 font-semibold text-[#0F172A] dark:text-white">
                  {FOUNDER_PROFILE.company} · {FOUNDER_PROFILE.foundingApplication}
                </dd>
              </div>

              <div>
                <dt className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  Official Home
                </dt>
                <dd className="mt-1 font-semibold text-[#0F172A] dark:text-white">
                  <a
                    href="/"
                    onClick={(e) => handleLink(e, "/")}
                    className="hover:underline"
                  >
                    threadsworks.com
                  </a>
                </dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-slate-200/80 dark:border-zinc-800 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-zinc-400">
              {FOUNDER_PROFILE.roles.map((role, index) => (
                <React.Fragment key={role}>
                  <span className="font-medium text-slate-700 dark:text-zinc-300">{role}</span>
                  {index < FOUNDER_PROFILE.roles.length - 1 && (
                    <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                      ·
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </section>
        </header>

        {/* Mobile Chapter Index */}
        <div className="lg:hidden rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]">
          <button
            type="button"
            onClick={() => setMobileChaptersOpen((prev) => !prev)}
            aria-expanded={mobileChaptersOpen}
            className="w-full px-4 py-3.5 flex items-center justify-between text-sm font-semibold text-[#0F172A] dark:text-white cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#7C3AED] dark:text-[#C084FC]" aria-hidden="true" />
              Chapters &amp; Story Index
            </span>
            {mobileChaptersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {mobileChaptersOpen && (
            <nav
              aria-label="AboutWork chapter navigation"
              className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-zinc-800 space-y-1"
            >
              {ABOUTWORK_CHAPTERS.map((chapter) => (
                <a
                  key={chapter.id}
                  href={`#${chapter.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jumpToChapter(chapter.id);
                  }}
                  className="flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-zinc-300 hover:bg-[#F1F5F9] dark:hover:bg-zinc-800 transition-colors"
                >
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                    {chapter.number}
                  </span>
                  <span>{chapter.label}</span>
                </a>
              ))}
            </nav>
          )}
        </div>

        {/* ================================================================= */}
        {/* MAIN EDITORIAL READING CANVAS (Sticky Chapter Rail + Story Body)  */}
        {/* ================================================================= */}
        <div className="lg:grid lg:grid-cols-[225px_minmax(0,1fr)] lg:gap-14 items-start">
          <aside className="hidden lg:block sticky top-24 space-y-6">
            <div className="space-y-3">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-slate-500 dark:text-zinc-400">
                Chapters
              </p>
              <nav
                aria-label="AboutWork chapter navigation"
                className="space-y-0.5 border-l border-slate-200 dark:border-zinc-800"
              >
                {ABOUTWORK_CHAPTERS.map((chapter) => {
                  const isActive = activeChapterId === chapter.id;
                  return (
                    <a
                      key={chapter.id}
                      href={`#${chapter.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        jumpToChapter(chapter.id);
                      }}
                      className={`flex items-center gap-2.5 pl-3.5 pr-2 py-1.5 -ml-px border-l text-[13px] transition-colors ${
                        isActive
                          ? "border-[#7C3AED] dark:border-[#D4AF37] text-[#0F172A] dark:text-white font-semibold"
                          : "border-transparent text-slate-600 dark:text-zinc-400 hover:text-[#0F172A] dark:hover:text-white"
                      }`}
                    >
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isActive
                            ? "text-[#7C3AED] dark:text-[#D4AF37]"
                            : "text-slate-400 dark:text-zinc-500"
                        }`}
                      >
                        {chapter.number}
                      </span>
                      <span className="truncate">{chapter.label}</span>
                    </a>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-2.5 text-xs">
              <a
                href={FOUNDER_PROFILE.threadsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:underline"
              >
                <span>Follow {FOUNDER_PROFILE.threadsHandle}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/how-to-start"
                onClick={(e) => handleLink(e, "/how-to-start")}
                className="flex items-center justify-between font-semibold text-slate-700 dark:text-zinc-300 hover:text-[#0F172A] dark:hover:text-white"
              >
                <span>Read How To Start</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </aside>

          {/* CONTINUOUS FOUNDER NARRATIVE */}
          <div className="space-y-20 min-w-0">
            {/* CHAPTER 01: BEFORE THE SOFTWARE */}
            <section id="chapter-1-before-the-software" className="scroll-mt-24 space-y-6">
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 01
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Before the Software
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  Before I wrote a single line of code for ThreadsWorks, I spent my time doing the same work you are doing right now. I sat down after working my regular job, opened a blank screen, and tried to write posts worth reading.
                </p>
                <p>
                  I published thousands of posts. I tested different angles, paid attention to which sentences made people stop and respond, refined repeatable writing frameworks, and studied how real readers behave when someone shares something practical instead of noise.
                </p>
                <p>
                  Every lesson I hold today came from actively participating in the creator economy—not observing it from a conference stage. Along the way, I ran headfirst into the same friction that wears down almost every independent creator:
                </p>
              </div>

              <ul className="max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5 pt-2">
                {CHAPTER_ONE_CHALLENGES.map((challenge) => (
                  <li
                    key={challenge}
                    className="flex items-start gap-2.5 text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-zinc-300"
                  >
                    <span
                      className="font-mono text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC] pt-1 shrink-0"
                      aria-hidden="true"
                    >
                      —
                    </span>
                    <span>{challenge}</span>
                  </li>
                ))}
              </ul>

              <p className="max-w-2xl text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                Working a job while building your own future teaches you quickly what wastes time and what actually moves things forward. You do not have spare afternoons for complicated systems that only work for full-time teams. You need clarity you can act on tonight.
              </p>
            </section>

            {/* CHAPTER 02: MY FIRST SALE */}
            <section
              id="chapter-2-my-first-sale"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#8A6914] dark:text-[#D4AF37]">
                  Chapter 02
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  My First Sale
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  Earning a first sale changes how you see yourself. It represents far more than the dollar amount on a receipt. It is concrete evidence that another human being values what you know, trusts your judgment, and believes your solution can help them move forward.
                </p>
                <p>
                  Working toward that first sale reshaped how I think about content, positioning, trust, communication, and entrepreneurship. Likes and impressions feel encouraging in the moment, yet they do not tell you whether your message actually helped someone solve a real problem. A real customer does.
                </p>
                <p>
                  Through that experience, a simple sequence became unmistakable:
                </p>
              </div>

              {/* Clean editorial callout strip for Attention -> Conversations -> Clarity -> Sales */}
              <div className="rounded-xl border border-[#B99A49]/40 bg-[#F7E7CE]/25 dark:bg-[#D4AF37]/[0.06] px-6 py-5 max-w-3xl">
                <p className="font-mono text-sm sm:text-base font-semibold tracking-tight text-[#0F172A] dark:text-white">
                  Attention <span className="text-[#8A6914] dark:text-[#D4AF37]">→</span> Conversations{" "}
                  <span className="text-[#8A6914] dark:text-[#D4AF37]">→</span> Clarity{" "}
                  <span className="text-[#8A6914] dark:text-[#D4AF37]">→</span> Sales
                </p>
                <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed mt-2">
                  Content opens opportunities, conversations reveal real problems, clarity creates mutual understanding, and genuinely useful solutions create honest opportunities for sales.
                </p>
              </div>

              <p className="max-w-2xl text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                Once you cross from zero to one paying customer, the fog lifts. You stop wondering whether entrepreneurship is reserved for other people, and you begin seeing a repeatable craft. That turning point is the direct reason we set our company mission around helping other everyday creators earn their own first customer.
              </p>
            </section>

            {/* CHAPTER 03: WHY I BUILT THREADSWORKS */}
            <section
              id="chapter-3-why-i-built-threadsworks"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 03
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Why I Built ThreadsWorks
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  I built ThreadsWorks to solve problems I was running into every single week. Publishing thoughtful content regularly takes far more than motivation. You have to capture ideas, shape clear angles, preserve your natural voice, format multi-part threads cleanly, keep drafts organized, schedule ahead, and check what actually resonated.
                </p>
                <p>
                  When those steps live across scattered note apps, generic chat windows, spreadsheets, and manual reminders, friction quietly wins. ThreadsWorks brings those connected workflows into one focused place with one clear purpose:
                </p>
                <p className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                  Help creators turn an idea into Threads content they can organize and publish.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {VERIFIED_THREADSWORKS_CAPABILITIES.map((cap) => (
                  <div
                    key={cap.title}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-5 space-y-1.5"
                  >
                    <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">{cap.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {cap.detail}
                    </p>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <a
                  id="aboutwork-explore-threadsworks"
                  href={isAuthenticated ? "/create" : "/ai-threads-post-generator"}
                  onClick={(e) =>
                    handleLink(e, isAuthenticated ? "/create" : "/ai-threads-post-generator")
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] text-white transition-colors whitespace-nowrap"
                >
                  Explore ThreadsWorks
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="/how-to-start"
                  onClick={(e) => handleLink(e, "/how-to-start")}
                  className="text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:underline"
                >
                  See step-by-step tutorial
                </a>
              </div>
            </section>

            {/* CHAPTER 04: THE BIRTH OF CONTENTPAYSUS */}
            <section
              id="chapter-4-birth-of-contentpaysus"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 04
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  The Birth of ContentPaysUs
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  Building ThreadsWorks made something even clearer: publishing better posts solves an important part of the puzzle, yet content creation alone does not solve every problem a creator business faces.
                </p>
                <p>
                  To earn real customers, you also need to understand your audience deeply, identify genuine buyer demand, shape a clear offer, package digital products, build trusted relationships, manage sales conversations, deliver smoothly, and keep your operations organized.
                </p>
                <p>
                  That realization led to <strong className="font-semibold text-[#0F172A] dark:text-white">ContentPaysUs</strong>—an AI-powered operating system for the creator economy. Instead of starting from zero every time you switch tasks, specialized applications connect through Shared Intelligence so your voice, positioning, audience insights, and project goals carry forward cleanly. ThreadsWorks remains the founding application inside this expanding ecosystem at ThreadsWorks.com.
                </p>
              </div>

              {/* Live Ecosystem Snapshot (Read directly from contentPaysUsRegistry.ts) */}
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 space-y-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-zinc-800">
                  <div>
                    <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                      Current ContentPaysUs Ecosystem ({CONTENT_PAYS_US_APPS.length} Applications)
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 font-mono tabular-nums">
                      {availabilityCounts.Available} Available · {availabilityCounts["In Development"]} In Development · {availabilityCounts.Planned} Planned
                    </p>
                  </div>
                  <a
                    href="/applications"
                    onClick={(e) => handleLink(e, "/applications")}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:underline"
                  >
                    Inspect Full Directory
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {ECOSYSTEM_CATEGORY_TABS.map((category) => {
                    const apps = getAppsByCategory(category.id);
                    return (
                      <div key={category.id} className="space-y-2.5">
                        <div>
                          <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                            {category.label}{" "}
                            <span className="font-mono text-xs font-normal text-slate-500 dark:text-zinc-400 tabular-nums">
                              ({apps.length})
                            </span>
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 leading-snug mt-0.5">
                            {category.tagline}
                          </p>
                        </div>
                        <ul className="space-y-1.5 pt-1">
                          {apps.map((app) => (
                            <li
                              key={app.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <a
                                href={`/applications/${app.id}`}
                                onClick={(e) => handleLink(e, `/applications/${app.id}`)}
                                className="font-medium text-slate-800 dark:text-zinc-200 hover:text-[#7C3AED] dark:hover:text-[#C084FC] truncate"
                              >
                                {app.name}
                              </a>
                              <span
                                className={`inline-flex items-center gap-1 shrink-0 font-mono text-[10px] ${getAvailabilityTextClass(
                                  app.availability
                                )}`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${getAvailabilityDotClass(
                                    app.availability
                                  )}`}
                                  aria-hidden="true"
                                />
                                {app.availability}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* CHAPTER 05: WHAT MAKES ME DIFFERENT (Editorial Narrative, Not Generic Cards) */}
            <section
              id="chapter-5-what-makes-me-different"
              className="scroll-mt-24 space-y-8 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 05
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  What Makes Me Different
                </h2>
                <p className="max-w-2xl text-base text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Six principles that shape how I write, how I engineer software, and how we build ContentPaysUs.
                </p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-zinc-800 border-t border-b border-slate-200 dark:border-zinc-800">
                {FOUNDER_DIFFERENTIATORS.map((item) => (
                  <div
                    key={item.title}
                    className="py-7 sm:py-8 grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-4 md:gap-8"
                  >
                    <div className="space-y-1">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#8A6914] dark:text-[#D4AF37]">
                        {item.number}
                      </span>
                      <h3 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-white">
                        {item.title}
                      </h3>
                    </div>

                    <div className="space-y-2.5 max-w-xl">
                      <p className="text-base font-semibold text-[#0F172A] dark:text-zinc-100 leading-snug">
                        {item.lead}
                      </p>
                      <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-300 leading-[1.75]">
                        {item.body}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* CHAPTER 06: MY PHILOSOPHY (Core Statement + 5 Visual Diagrams) */}
            <section
              id="chapter-6-my-philosophy"
              className="scroll-mt-24 space-y-10 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-4">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#8A6914] dark:text-[#D4AF37]">
                  Chapter 06
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  My Philosophy
                </h2>

                {/* Centerpiece Editorial Philosophy Quote */}
                <blockquote className="py-8 my-2 border-y border-[#B99A49]/40 text-center space-y-3">
                  <p className="font-mono text-xs font-semibold tracking-wider text-[#8A6914] dark:text-[#D4AF37]">
                    Central Communication Philosophy
                  </p>
                  <p className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white text-balance">
                    Build knowledge people can understand, remember, &amp; buy.
                  </p>
                </blockquote>

                <p className="max-w-2xl text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                  Knowledge sitting inside your head helps no one. Knowledge becomes valuable the moment someone else can understand it clearly, remember how it works, apply it to their own life, and recognize the exact problem it solves. Five working frameworks anchor how I communicate and teach:
                </p>
              </div>

              <div className="space-y-10">
                {PHILOSOPHY_FRAMEWORKS.map((framework) => (
                  <div key={framework.id} className="space-y-4">
                    <div className="space-y-1.5 max-w-2xl">
                      <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                        Framework {framework.number}
                      </p>
                      <h3 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                        {framework.title}
                      </h3>
                      <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 leading-relaxed">
                        {framework.summary}
                      </p>
                    </div>
                    <FrameworkDiagram framework={framework} />
                  </div>
                ))}
              </div>
            </section>

            {/* CHAPTER 07: HUMAN INTELLIGENCE & ARTIFICIAL INTELLIGENCE */}
            <section
              id="chapter-7-human-and-ai"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 07
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Human Intelligence &amp; Artificial Intelligence
                </h2>
              </div>

              <p className="max-w-2xl text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                Artificial intelligence is an accelerator of human intelligence, not a replacement for it. Automated drafts without lived judgment sound hollow, while lived expertise without leverage hits a ceiling on time. The strongest creator businesses pair both deliberately—and ContentPaysUs exists to make that pairing practical for everyday builders.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 space-y-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#0E7490] dark:text-[#06B6D4]">
                      Artificial Intelligence Accelerates
                    </p>
                    <h3 className="text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                      Speed, Structure &amp; Scale
                    </h3>
                  </div>
                  <ul className="space-y-2.5 text-sm text-slate-700 dark:text-zinc-300">
                    {AI_ACCELERATES.map((item) => (
                      <li key={item} className="flex items-center gap-2.5">
                        <Check
                          className="h-4 w-4 text-[#0E7490] dark:text-[#06B6D4] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 space-y-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC]">
                      Human Intelligence Contributes
                    </p>
                    <h3 className="text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                      Truth, Taste &amp; Trust
                    </h3>
                  </div>
                  <ul className="space-y-2.5 text-sm text-slate-700 dark:text-zinc-300">
                    {HUMAN_CONTRIBUTES.map((item) => (
                      <li key={item} className="flex items-center gap-2.5">
                        <Check
                          className="h-4 w-4 text-[#7C3AED] dark:text-[#C084FC] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* CHAPTER 08: WHO I AM BUILDING FOR */}
            <section
              id="chapter-8-who-i-am-building-for"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 08
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Who I Am Building For
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  I am building ContentPaysUs for everyday creators and builders—especially active creators who want to grow steadily, publish consistently, and turn their knowledge into real income.
                </p>
                <p>
                  Many people starting out have limited hours after work, careful budgets, modest audience sizes, or little technical background. There is nothing wrong with starting there—it is exactly where I started. ContentPaysUs is designed to strip away unnecessary complexity so you can see your next productive action clearly.
                </p>
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 max-w-3xl">
                {INTENDED_AUDIENCE_GROUPS.map((group) => (
                  <li
                    key={group}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-[#18181B]/60 px-4 py-3 text-sm text-slate-700 dark:text-zinc-300"
                  >
                    <Check
                      className="h-4 w-4 text-[#7C3AED] dark:text-[#C084FC] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{group}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* CHAPTER 09: CONTENTPAYSUS ACADEMY */}
            <section
              id="chapter-9-academy"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 09
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  ContentPaysUs Academy
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  Tools multiply clarity, yet tools cannot substitute for understanding the craft. Free education sits at the center of ContentPaysUs because every creator deserves clear, practical instruction on building an audience and earning a first sale before buying software.
                </p>
                <p>
                  Both foundational courses are live and free inside ContentPaysUs Academy today, complete with interactive lessons, exercises, and structured action plans:
                </p>
              </div>

              {/* Live Course Cards read directly from src/data/academy */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                {ACADEMY_COURSES.map((course) => {
                  const lessonsCount = getCourseLessonsFlat(course).length;
                  return (
                    <div
                      key={course.id}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 flex flex-col justify-between gap-5"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Available Free
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{course.difficulty}</span>
                          <span aria-hidden="true">·</span>
                          <span>{lessonsCount} Lessons</span>
                          <span aria-hidden="true">·</span>
                          <span>{course.totalSourcePages} Source Pages</span>
                        </div>

                        <h3 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                          {course.title}
                        </h3>

                        <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                          {course.description}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-200/80 dark:border-zinc-800 flex items-center justify-between gap-3">
                        <span className="text-xs text-slate-500 dark:text-zinc-400">
                          By {course.author}
                        </span>
                        <a
                          href={course.publicPath}
                          onClick={(e) => handleLink(e, course.publicPath)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:underline"
                        >
                          Open Course
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2">
                <a
                  id="aboutwork-start-learning"
                  href="/learn"
                  onClick={(e) => handleLink(e, "/learn")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] text-white transition-colors whitespace-nowrap"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  Start Learning
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </section>

            {/* CHAPTER 10: THE FIRST SALE ENGINE */}
            <section
              id="chapter-10-first-sale-engine"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 10
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  The First Sale Engine
                </h2>
              </div>

              <div className="max-w-2xl space-y-4 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  {FIRST_SALE_ENGINE_WORKFLOW.description} Education teaches the principles; the First Sale Engine connects those principles to real milestones inside your workspace across eight clear stages:
                </p>
              </div>

              <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2">
                {FIRST_SALE_JOURNEY_STAGES.map((item) => (
                  <li
                    key={item.stage}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-4 space-y-1.5"
                  >
                    <p className="font-mono text-[11px] font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                      STAGE {item.step}
                    </p>
                    <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                      {item.stage}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                  </li>
                ))}
              </ol>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xl leading-relaxed">
                  The First Sale Engine is a practical guided workflow designed to keep your execution focused—not an earnings promise or income guarantee. Real outcomes always depend on serving real customers well.
                </p>
                <a
                  href={FIRST_SALE_ENGINE_WORKFLOW.path}
                  onClick={(e) => handleLink(e, FIRST_SALE_ENGINE_WORKFLOW.path, true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#18181B] text-[#0F172A] dark:text-zinc-100 hover:bg-[#F1F5F9] dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                >
                  Open First Sale Engine
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </section>

            {/* CHAPTER 11: OUR MISSION (Selective Luxury Gold Centerpiece) */}
            <section
              id="chapter-11-our-mission"
              className="scroll-mt-24 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="rounded-2xl border border-[#B99A49]/45 bg-white dark:bg-[#18181B] p-8 sm:p-12 text-center space-y-6">
                <p className="font-mono text-xs font-semibold tracking-wider text-[#8A6914] dark:text-[#D4AF37]">
                  Chapter 11 · Our Mission
                </p>

                <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0F172A] dark:text-white text-balance">
                  1,000 Creators. 1,000 First Sales.
                </h2>

                <p className="text-lg sm:text-xl font-medium text-slate-800 dark:text-zinc-200 max-w-2xl mx-auto leading-relaxed">
                  Our mission is to help everyday people turn what they know into something valuable enough for another person to pay for.
                </p>

                <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl mx-auto leading-[1.8]">
                  We are working to make entrepreneurship more accessible through free education, thoughtful artificial intelligence, practical connected tools, and a community of builders who measure progress by genuine customer value rather than vanity numbers.
                </p>

                <p className="pt-5 border-t border-[#B99A49]/30 text-xs text-slate-500 dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
                  Transparency note: This is our guiding company mission and long-term objective. We never display fabricated progress counters, synthetic revenue claims, or artificial testimonials.
                </p>
              </div>
            </section>

            {/* CHAPTER 12: THE FUTURE */}
            <section
              id="chapter-12-the-future"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Chapter 12
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  The Future
                </h2>
              </div>

              <div className="max-w-2xl space-y-5 text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                <p>
                  We are building toward a future where someone can arrive at ContentPaysUs with a single idea and immediately access the education, applications, shared intelligence, and community needed to build a real business around it.
                </p>
                <p>
                  A place where creators can learn, research, build, publish, connect, sell, deliver, and grow in one coherent home—an ecosystem where knowledge becomes products, content becomes conversations, conversations become opportunities, and opportunities become businesses.
                </p>
              </div>

              {/* Honest Separation: Available Today vs Long-Term Vision */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 space-y-3">
                  <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Available Today
                  </p>
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                    What You Can Use Right Now
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                    ThreadsWorks for Meta Threads writing, scheduling, and synced analytics; free ContentPaysUs Academy courses; Shared Intelligence and Creator Context; the First Sale Engine; and {availabilityCounts.Available} live specialized workspace applications across the ecosystem.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B]/70 p-6 space-y-3">
                  <p className="font-mono text-xs font-semibold text-[#7C3AED] dark:text-[#C084FC]">
                    In Development &amp; Long-Term Vision
                  </p>
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                    What We Are Actively Building Toward
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                    ProductWorks digital product assembly and exports, Stripe Connect creator checkout and payouts, live email broadcasting, live WebRTC meeting rooms, automated market research feeds, and deeper cross-app execution across all {CONTENT_PAYS_US_APPS.length} applications.
                  </p>
                </div>
              </div>
            </section>

            {/* WHY CONTENTPAYSUS EXISTS */}
            <section
              id="why-contentpaysus-exists"
              className="scroll-mt-24 space-y-6 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#7C3AED] dark:text-[#C084FC]">
                  Section 13
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Why ContentPaysUs Exists
                </h2>
              </div>

              <p className="max-w-2xl text-base sm:text-[17px] leading-[1.8] text-slate-700 dark:text-zinc-300">
                Many capable creator platforms already exist for hosting courses, linking bios, or building standalone funnels. Yet everyday creators still end up stitching together five separate subscriptions while trying to figure out what to write, how to validate an offer, and how to win a first customer. ContentPaysUs exists to unite education, voice-aware AI workflows, and connected business systems around one shared creator identity:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 pt-2">
                {WHY_CONTENTPAYSUS_EXISTS_POINTS.map((point) => (
                  <div
                    key={point.title}
                    className="space-y-1.5 pt-4 border-t border-slate-200/80 dark:border-zinc-800/80"
                  >
                    <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                      {point.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {point.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* FOUNDER TIMELINE */}
            <section
              id="founder-timeline"
              className="scroll-mt-24 space-y-8 pt-14 border-t border-slate-200 dark:border-zinc-800"
            >
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold tabular-nums text-[#8A6914] dark:text-[#D4AF37]">
                  Section 14 · Chronological Record
                </p>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white">
                  Founder Timeline
                </h2>
                <p className="max-w-2xl text-sm sm:text-base text-slate-600 dark:text-zinc-400 leading-relaxed">
                  How individual lessons from writing in public grew step by step into ThreadsWorks, ContentPaysUs Academy, and the broader ContentPaysUs ecosystem.
                </p>
              </div>

              <ol className="relative space-y-6 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-zinc-800">
                {FOUNDER_TIMELINE.map((milestone) => (
                  <li key={milestone.phase} className="relative pl-9">
                    <span
                      aria-hidden="true"
                      className="absolute left-[7px] top-1.5 h-[9px] w-[9px] rounded-full border-2 border-[#7C3AED] dark:border-[#D4AF37] bg-[#fafaf9] dark:bg-[#09090b]"
                    />
                    <div className="space-y-1 max-w-2xl">
                      <p className="font-mono text-[11px] font-semibold tabular-nums text-[#8A6914] dark:text-[#D4AF37]">
                        {milestone.phase}
                      </p>
                      <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-white">
                        {milestone.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                        {milestone.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* ================================================================= */}
            {/* CLOSING SECTION                                                   */}
            {/* ================================================================= */}
            <section className="pt-14 border-t border-slate-200 dark:border-zinc-800">
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#18181B] p-8 sm:p-12 text-center space-y-6">
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A] dark:text-white text-balance">
                  {ABOUTWORK_CLOSING.heading}
                </h2>

                <div className="max-w-2xl mx-auto space-y-3 text-base sm:text-lg text-slate-600 dark:text-zinc-300 leading-relaxed">
                  <p>{ABOUTWORK_CLOSING.supportingStatement}</p>
                  <p>{ABOUTWORK_CLOSING.secondLine}</p>
                </div>

                <p className="font-mono text-xs sm:text-sm font-semibold tracking-wide text-[#8A6914] dark:text-[#D4AF37]">
                  {ABOUTWORK_CLOSING.brandStatement}
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <a
                    id="aboutwork-closing-get-started"
                    href={isAuthenticated ? "/workspace" : "/?auth=signup"}
                    onClick={handleGetStarted}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] dark:bg-[#8B5CF6] dark:hover:bg-[#7C3AED] text-white transition-colors whitespace-nowrap"
                  >
                    {isAuthenticated ? "Open Workspace" : ABOUTWORK_CLOSING.primaryButtonLabel}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>

                  <a
                    id="aboutwork-closing-academy"
                    href="/learn"
                    onClick={(e) => handleLink(e, "/learn")}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090B] text-[#0F172A] dark:text-zinc-100 hover:bg-[#F1F5F9] dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  >
                    {ABOUTWORK_CLOSING.secondaryButtonLabel}
                  </a>
                </div>

                <div className="pt-4 border-t border-slate-200/80 dark:border-zinc-800">
                  <a
                    id="aboutwork-closing-follow"
                    href={FOUNDER_PROFILE.threadsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7C3AED] dark:text-[#C084FC] hover:underline"
                  >
                    {ABOUTWORK_CLOSING.founderLinkLabel}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </section>
          </div>
        </div>
      </article>
    </div>
  );
}
