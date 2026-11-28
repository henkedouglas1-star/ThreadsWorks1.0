import React from "react";
import { BookOpen, Check, ExternalLink } from "lucide-react";
import { LEARN_TOPICS } from "../../data/contentPaysUsLearn";
import { ContentPaysUsAcademyView } from "./ContentPaysUsAcademyView";

interface ContentPaysUsLearnProps {
  courseSlug?: string | null;
  onNavigate: (route: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
  isAuthenticated?: boolean;
  learnerDisplayName?: string;
}

export function ContentPaysUsLearn({
  courseSlug = null,
  onNavigate,
  onOpenAuth,
  isAuthenticated = false,
  learnerDisplayName = "",
}: ContentPaysUsLearnProps) {
  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      {/* Academy Hub Header (hidden on individual course pages which have their own course hero) */}
      {!courseSlug && (
        <header className="max-w-3xl space-y-4">
          <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
            ContentPaysUs Academy · Free Creator Education
          </p>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08]">
            Learn for free. Build with AI. Grow together.
          </h1>

          <p className="text-base sm:text-lg leading-relaxed text-slate-600 dark:text-zinc-400">
            Master audience growth and your first verified sale with two complete, source-faithful interactive courses—complete with visual operating models, auto-saving workbooks, 19 AI Intelligence Accelerators, and downloadable original PDFs.
          </p>
        </header>
      )}

      {/* Interactive Academy Catalog / Course Player */}
      <ContentPaysUsAcademyView
        courseSlug={courseSlug}
        isAuthenticated={isAuthenticated}
        learnerDisplayName={learnerDisplayName}
        onNavigate={onNavigate}
        onOpenAuth={onOpenAuth}
        onLaunchApp={(appId) => {
          if (appId === "threadsworks") {
            onNavigate(isAuthenticated ? "/create" : "/?auth=signup&next=%2Fcreate");
          } else {
            onNavigate(isAuthenticated ? "/workspace" : `/applications/${appId}`);
          }
        }}
      />

      {/* Structured Curriculum Guide (9 Foundational Reference Topics — shown on Academy Hub / Learn) */}
      {!courseSlug && (
        <section className="space-y-8 text-left">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-indigo-700 dark:text-indigo-400">
              Creator Business Reference Guide
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Core principles you can apply today
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 leading-relaxed">
              Nine foundational disciplines that map directly across Create &amp; Sell, Connect &amp; Grow, and Automate &amp; Scale.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {LEARN_TOPICS.map((topic) => (
              <article
                key={topic.id}
                className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-4">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                    {topic.stage}
                  </span>

                  <h3 className="text-lg font-bold text-slate-950 dark:text-white tracking-tight">
                    {topic.title}
                  </h3>

                  <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                    {topic.summary}
                  </p>

                  <div className="space-y-2 pt-2">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                      Key Principles
                    </p>
                    <ul className="space-y-2">
                      {topic.keyPrinciples.map((principle, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-zinc-300"
                        >
                          <Check className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>{principle}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-zinc-800">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-500 mb-1.5">
                    Ecosystem Connection
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
                    {topic.practicalApplication}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Bottom Action Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6 text-left">
        <div className="max-w-xl space-y-2">
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white">
            Start applying these principles today
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
            Use ThreadsWorks today to build consistent Meta Threads momentum, or open all 20 ContentPaysUs applications inside your workspace.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <a
            href="/create"
            onClick={(e) => handleLink(e, "/create")}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
          >
            Launch ThreadsWorks <ExternalLink className="h-4 w-4" />
          </a>
          <a
            href="/applications"
            onClick={(e) => handleLink(e, "/applications")}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
          >
            <BookOpen className="h-4 w-4" />
            Explore 20 Applications
          </a>
        </div>
      </section>
    </div>
  );
}
