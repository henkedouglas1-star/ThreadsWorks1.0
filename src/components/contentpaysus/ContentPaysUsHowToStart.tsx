import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  Layers,
  ListChecks,
  Network,
  Sparkles,
  Wrench
} from "lucide-react";
import {
  AVAILABILITY_FILTERS,
  CONTENT_PAYS_US_ACADEMY,
  CONTENT_PAYS_US_APPS,
  ECOSYSTEM_CATEGORY_TABS,
  FIRST_SALE_ENGINE_WORKFLOW,
  getAppsByCategory,
  getAvailabilityDotClass,
  getAvailabilityTextClass,
  getEcosystemAppById,
  type AppAvailabilityStatus,
  type EcosystemApp,
  type EcosystemCategory
} from "../../data/contentPaysUsRegistry";
import { getToolsForApp } from "../../data/ecosystemToolRegistry";
import { MEMBERSHIP_PLANS } from "../../data/membershipCatalog";
import {
  APP_TUTORIAL_GUIDES,
  CREATOR_BUSINESS_JOURNEY,
  FIRST_POST_STEPS,
  FIRST_SALE_ENGINE_HIGHLIGHTS,
  GETTING_STARTED_ITEMS,
  HOW_TO_START_FAQS,
  HOW_TO_START_TOC
} from "../../data/howToStartGuide";
import PageShareButton from "../PageShareButton";

interface ContentPaysUsHowToStartProps {
  onNavigate: (route: string) => void;
  onOpenAuth?: (mode: "signin" | "signup", targetNext?: string | null) => void;
  isAuthenticated?: boolean;
}

const CORE_PLAN_IDS = ["free", "threadsworks-pro", "contentpaysclub", "contentpaysbundle"] as const;

function formatPlanPrice(monthlyCents: number | null, planId: string): string {
  if (monthlyCents === 0) return "$0 / month";
  if (monthlyCents === null) return "TBA";
  const dollars = (monthlyCents / 100).toFixed(0);
  if (planId === "threadsworks-pro") return `$${dollars} / month (or $59 / year)`;
  return `$${dollars} / month`;
}

function getPlanCheckoutLabel(checkout: "free" | "existing" | "gated"): {
  label: string;
  toneClass: string;
  dotClass: string;
} {
  if (checkout === "free") {
    return {
      label: "Available Free",
      toneClass: "text-emerald-700 dark:text-emerald-400",
      dotClass: "bg-emerald-600 dark:bg-emerald-400"
    };
  }
  if (checkout === "existing") {
    return {
      label: "Available Now",
      toneClass: "text-emerald-700 dark:text-emerald-400",
      dotClass: "bg-emerald-600 dark:bg-emerald-400"
    };
  }
  return {
    label: "Gated / Expanding",
    toneClass: "text-indigo-700 dark:text-indigo-400",
    dotClass: "bg-indigo-600 dark:bg-indigo-400"
  };
}

export function ContentPaysUsHowToStart({
  onNavigate,
  onOpenAuth,
  isAuthenticated = false
}: ContentPaysUsHowToStartProps) {
  const [selectedCategory, setSelectedCategory] = useState<"All" | EcosystemCategory>("All");
  const [selectedAvailability, setSelectedAvailability] = useState<"All" | AppAvailabilityStatus>("All");
  const [expandedAppIds, setExpandedAppIds] = useState<Set<string>>(() => new Set(["threadsworks"]));
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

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

  const coreMembershipPlans = useMemo(
    () =>
      CORE_PLAN_IDS.map((id) => MEMBERSHIP_PLANS.find((plan) => plan.id === id)).filter(
        (plan): plan is NonNullable<typeof plan> => Boolean(plan)
      ),
    []
  );

  const visibleCategoryGroups = useMemo(() => {
    const categoriesToShow =
      selectedCategory === "All"
        ? ECOSYSTEM_CATEGORY_TABS
        : ECOSYSTEM_CATEGORY_TABS.filter((tab) => tab.id === selectedCategory);

    return categoriesToShow
      .map((tab) => {
        const apps = getAppsByCategory(tab.id).filter(
          (app) => selectedAvailability === "All" || app.availability === selectedAvailability
        );
        return { tab, apps };
      })
      .filter((group) => group.apps.length > 0);
  }, [selectedCategory, selectedAvailability]);

  const visibleAppIds = useMemo(
    () => visibleCategoryGroups.flatMap((group) => group.apps.map((app) => app.id)),
    [visibleCategoryGroups]
  );

  const allVisibleExpanded =
    visibleAppIds.length > 0 && visibleAppIds.every((id) => expandedAppIds.has(id));

  const toggleAppExpanded = (appId: string) => {
    setExpandedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
      }
      return next;
    });
  };

  const handleToggleExpandAll = () => {
    setExpandedAppIds((prev) => {
      if (allVisibleExpanded) {
        const next = new Set(prev);
        for (const id of visibleAppIds) next.delete(id);
        return next;
      }
      const next = new Set(prev);
      for (const id of visibleAppIds) next.add(id);
      return next;
    });
  };

  const jumpToSection = (sectionId: string) => {
    setMobileTocOpen(false);
    if (typeof document === "undefined") return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const jumpToAppTutorial = (appId: string) => {
    setSelectedCategory("All");
    setSelectedAvailability("All");
    setExpandedAppIds((prev) => {
      const next = new Set(prev);
      next.add(appId);
      return next;
    });
    window.setTimeout(() => {
      const el = document.getElementById(`app-${appId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  };

  const handleRouteLink = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetPath: string,
    requiresAuth = false
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (targetPath === "/?auth=signup" || targetPath === "/?auth=signin") {
      if (isAuthenticated) {
        onNavigate("/workspace");
        return;
      }
      const mode = targetPath.includes("signin") ? "signin" : "signup";
      if (onOpenAuth) {
        onOpenAuth(mode);
      } else {
        onNavigate(targetPath);
      }
      return;
    }
    if (requiresAuth && !isAuthenticated) {
      if (onOpenAuth) {
        onOpenAuth("signup", targetPath);
      } else {
        onNavigate(`/?auth=signup&next=${encodeURIComponent(targetPath)}`);
      }
      return;
    }
    onNavigate(targetPath);
  };

  const renderAppTutorialCard = (app: EcosystemApp) => {
    const isExpanded = expandedAppIds.has(app.id);
    const guide = APP_TUTORIAL_GUIDES[app.id];
    const registeredTools = getToolsForApp(app.id);
    const availableTools = registeredTools.filter((tool) => tool.availability === "Available");
    const gatedTools = registeredTools.filter((tool) => tool.availability !== "Available");
    const connectedApps = app.connectedAppIds
      .map((id) => getEcosystemAppById(id))
      .filter((item): item is EcosystemApp => Boolean(item));

    const destinationPath = guide?.directDestinationPath || app.externalLink || `/workspace?app=${app.id}`;
    const destinationLabel = guide?.directDestinationLabel || `Open ${app.name}`;
    const isProtectedDestination =
      destinationPath.startsWith("/workspace") ||
      destinationPath === "/create" ||
      destinationPath === "/calendar" ||
      destinationPath === "/analytics" ||
      destinationPath === "/profile";

    return (
      <article
        key={app.id}
        id={`app-${app.id}`}
        className="scroll-mt-24 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] transition-colors hover:border-slate-300 dark:hover:border-zinc-700"
      >
        <button
          type="button"
          onClick={() => toggleAppExpanded(app.id)}
          aria-expanded={isExpanded}
          aria-controls={`app-panel-${app.id}`}
          className="w-full text-left p-5 sm:p-6 flex items-start justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xl"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${getAvailabilityTextClass(app.availability)}`}>
                <span
                  className={`h-2 w-2 rounded-full ${getAvailabilityDotClass(app.availability)}`}
                  aria-hidden="true"
                />
                {app.availability}
              </span>
              <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                {app.category}
              </span>
              <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Stage: {app.journeyStage}
              </span>
            </div>

            <h4 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
              {app.name}
            </h4>
            <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              {app.headline}
            </p>
          </div>

          <span
            className="shrink-0 mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400"
            aria-hidden="true"
          >
            <span className="hidden sm:inline">{isExpanded ? "Hide Guide" : "Open Guide"}</span>
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {isExpanded && (
          <div
            id={`app-panel-${app.id}`}
            className="px-5 pb-6 sm:px-6 sm:pb-7 pt-1 border-t border-slate-100 dark:border-zinc-800/80 space-y-6"
          >
            {/* Honest Availability Status Callout */}
            <div className="mt-4 rounded-lg border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] px-4 py-3 text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
              <span className={`font-semibold ${getAvailabilityTextClass(app.availability)}`}>
                Status ({app.availability}):{" "}
              </span>
              {app.availabilityNote}
            </div>

            {/* What it does & What problem it solves */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  What It Does
                </h5>
                <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {app.shortDescription}
                </p>
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-1">
                  {app.purpose}
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    What Problem It Solves
                  </h5>
                  <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                    {app.problemSolved}
                  </p>
                </div>

                {guide?.whenToUse && (
                  <div className="space-y-1.5">
                    <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      When To Use It
                    </h5>
                    <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                      {guide.whenToUse}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* How to use its currently available tools */}
            {guide && guide.howToUseSteps.length > 0 && (
              <div className="space-y-3">
                <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                  How To Use Currently Available Tools
                </h5>
                <ol className="space-y-2.5">
                  {guide.howToUseSteps.map((stepText, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 text-sm text-slate-700 dark:text-zinc-300 leading-relaxed"
                    >
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400 pt-0.5 shrink-0">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span>{stepText}</span>
                    </li>
                  ))}
                </ol>

                {/* Live tool inventory from ecosystemToolRegistry.ts (suppressed for apps whose whole workflow is In Development like ProductWorks) */}
                {app.id !== "productworks" && registeredTools.length > 0 && (
                  <div className="pt-2 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                      Registered Workspace Tools ({availableTools.length} Available
                      {gatedTools.length > 0 ? ` · ${gatedTools.length} In Development` : ""})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {registeredTools.map((tool) => (
                        <div
                          key={tool.toolId}
                          className="rounded-lg border border-slate-200/80 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] px-3 py-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-zinc-100">
                              {tool.name}
                            </span>
                            <span
                              className={`shrink-0 inline-flex items-center gap-1 font-medium ${getAvailabilityTextClass(
                                tool.availability
                              )}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${getAvailabilityDotClass(
                                  tool.availability
                                )}`}
                                aria-hidden="true"
                              />
                              {tool.availability}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-zinc-400 leading-relaxed">
                            {tool.availability !== "Available" && tool.availabilityNote
                              ? tool.availabilityNote
                              : tool.intent}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Outputs & Ecosystem Connections */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-100 dark:border-zinc-800/80">
              <div className="space-y-2">
                <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  What Outputs It Creates
                </h5>
                <ul className="space-y-1.5">
                  {app.intendedOutputs.map((output) => (
                    <li
                      key={output}
                      className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300"
                    >
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{output}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h5 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  How It Connects Across ContentPaysUs
                </h5>
                <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {app.ecosystemRelationship}
                </p>
                {connectedApps.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs">
                    <span className="text-slate-500 dark:text-zinc-400 font-medium">
                      Connected apps:
                    </span>
                    {connectedApps.map((connected) => (
                      <button
                        key={connected.id}
                        type="button"
                        onClick={() => jumpToAppTutorial(connected.id)}
                        className="font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {connected.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Direct Destination Links */}
            <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 flex flex-wrap items-center gap-3">
              <a
                href={destinationPath}
                onClick={(e) => handleRouteLink(e, destinationPath, isProtectedDestination)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
              >
                {destinationLabel}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href={`/applications/${app.id}`}
                onClick={(e) => handleRouteLink(e, `/applications/${app.id}`)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                App Overview Page
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
      {/* Hero Header */}
      <header className="space-y-6 pb-8 border-b border-slate-200 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
            ContentPaysUs · Complete Platform Tutorial
          </p>
          <PageShareButton
            url="/how-to-start"
            title="How To Start — ContentPaysUs Platform Tutorial"
            description="Everything you need to know about building, growing, and monetizing your creator business with ContentPaysUs."
            label="Share Guide"
          />
        </div>

        <div className="max-w-3xl space-y-4">
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08]">
            How To Start
          </h1>
          <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-300 leading-relaxed">
            Everything you need to know about building, growing, and monetizing your creator business with ContentPaysUs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {isAuthenticated ? (
            <a
              href="/create"
              onClick={(e) => handleRouteLink(e, "/create", true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
            >
              Open ThreadsWorks Writer
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : (
            <a
              href="/?auth=signup"
              onClick={(e) => handleRouteLink(e, "/?auth=signup")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
            >
              Get Started Free
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={() => jumpToSection("create-your-first-post")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Jump to First Post Guide
          </button>
          <button
            type="button"
            onClick={() => jumpToSection("application-directory")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Browse All {CONTENT_PAYS_US_APPS.length} Applications
          </button>
        </div>

        {/* Live Registry Status Summary */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Total Applications
            </dt>
            <dd className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">
              {CONTENT_PAYS_US_APPS.length}
            </dd>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Across {ECOSYSTEM_CATEGORY_TABS.length} permanent categories
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Available Today
            </dt>
            <dd className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">
              {availabilityCounts.Available}
            </dd>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Live tools ready in Workspace
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              In Development
            </dt>
            <dd className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">
              {availabilityCounts["In Development"]}
            </dd>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Honestly gated where external APIs or workflows are pending
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Free Starter Allowance
            </dt>
            <dd className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-white">
              15 Posts
            </dd>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              15 free generated posts/mo · 5 scheduled/day
            </p>
          </div>
        </dl>
      </header>

      {/* Mobile Collapsible Table of Contents */}
      <div className="lg:hidden rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
        <button
          type="button"
          onClick={() => setMobileTocOpen((prev) => !prev)}
          aria-expanded={mobileTocOpen}
          className="w-full px-4 py-3.5 flex items-center justify-between text-sm font-semibold text-slate-950 dark:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            Table of Contents
          </span>
          {mobileTocOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {mobileTocOpen && (
          <nav
            aria-label="Tutorial table of contents"
            className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-zinc-800 space-y-1"
          >
            {HOW_TO_START_TOC.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  jumpToSection(item.id);
                }}
                className="flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors"
              >
                <span className="font-mono text-xs text-indigo-700 dark:text-indigo-400 font-semibold">
                  {item.number}
                </span>
                <span>{item.label}</span>
              </a>
            ))}
          </nav>
        )}
      </div>

      {/* Main Two-Column Layout: Sticky Desktop TOC + Tutorial Body */}
      <div className="lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-12 items-start">
        <aside className="hidden lg:block sticky top-24 space-y-6">
          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              On This Page
            </p>
            <nav aria-label="Tutorial sections" className="space-y-1 border-l border-slate-200 dark:border-zinc-800">
              {HOW_TO_START_TOC.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jumpToSection(item.id);
                  }}
                  className="flex items-center gap-2.5 pl-3.5 pr-2 py-2 -ml-px border-l-2 border-transparent hover:border-indigo-600 dark:hover:border-indigo-400 text-sm text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  <span className="font-mono text-[11px] text-indigo-700 dark:text-indigo-400 font-semibold">
                    {item.number}
                  </span>
                  <span className="leading-snug">{item.label}</span>
                </a>
              ))}
            </nav>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Quick Destinations
            </p>
            <div className="space-y-2 text-xs font-semibold">
              <a
                href="/create"
                onClick={(e) => handleRouteLink(e, "/create", true)}
                className="flex items-center justify-between text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors"
              >
                <span>ThreadsWorks Writer</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/workspace"
                onClick={(e) => handleRouteLink(e, "/workspace", true)}
                className="flex items-center justify-between text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors"
              >
                <span>Unified Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/learn"
                onClick={(e) => handleRouteLink(e, "/learn")}
                className="flex items-center justify-between text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors"
              >
                <span>ContentPaysUs Academy</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/pricing"
                onClick={(e) => handleRouteLink(e, "/pricing")}
                className="flex items-center justify-between text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors"
              >
                <span>Plans &amp; Pricing</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </aside>

        {/* Tutorial Content Sections */}
        <div className="space-y-16 min-w-0">
          {/* SECTION 01: GETTING STARTED */}
          <section id="getting-started" className="scroll-mt-24 space-y-8">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Section 01
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Getting Started
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                Complete these six setup fundamentals once so ThreadsWorks and every connected ContentPaysUs application understand your identity, links, and publishing goals.
              </p>
            </div>

            <ol className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {GETTING_STARTED_ITEMS.map((item) => {
                const isProtected = Boolean(
                  item.actionPath &&
                    (item.actionPath === "/profile" ||
                      item.actionPath === "/workspace" ||
                      item.actionPath === "/calendar" ||
                      item.actionPath === "/create")
                );
                return (
                  <li
                    key={item.step}
                    className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400">
                          STEP {item.step}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                        {item.summary}
                      </p>
                      <ul className="space-y-2 pt-1">
                        {item.details.map((detail, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed"
                          >
                            <CheckCircle2
                              className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{detail}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {item.actionPath && item.actionLabel && (
                      <div className="pt-3 border-t border-slate-100 dark:border-zinc-800/80">
                        <a
                          href={item.actionPath}
                          onClick={(e) => handleRouteLink(e, item.actionPath!, isProtected)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline"
                        >
                          {item.actionLabel}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Membership Catalog Reference (Single Source of Truth from membershipCatalog.ts) */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-950 dark:text-white">
                    Membership Tiers at a Glance
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                    Current plans and checkout availability synchronized directly with the ContentPaysUs membership catalog.
                  </p>
                </div>
                <a
                  href="/pricing"
                  onClick={(e) => handleRouteLink(e, "/pricing")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:underline"
                >
                  Full Pricing Details
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {coreMembershipPlans.map((plan) => {
                  const statusMeta = getPlanCheckoutLabel(plan.checkout);
                  return (
                    <div
                      key={plan.id}
                      className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-950 dark:text-white">
                          {plan.name}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.toneClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} aria-hidden="true" />
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="font-mono text-xs font-semibold text-slate-800 dark:text-zinc-200">
                        {formatPlanPrice(plan.monthlyCents, plan.id)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                        {plan.value}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* SECTION 02: CREATE YOUR FIRST POST */}
          <section id="create-your-first-post" className="scroll-mt-24 space-y-8 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Section 02
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Create Your First Post
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                Follow these exact step-by-step instructions to go from a rough idea in ThreadsWorks to a polished, scheduled Meta Threads post and real synced performance metrics.
              </p>
            </div>

            <ol className="space-y-4">
              {FIRST_POST_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 sm:p-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <div className="font-mono text-sm font-extrabold text-indigo-700 dark:text-indigo-400 shrink-0 w-9">
                      {item.step}
                    </div>
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                          {item.title}
                        </h3>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          {item.uiPath}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                        {item.instruction}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed border-l-2 border-indigo-500/60 pl-3 py-0.5">
                        <strong className="font-semibold text-slate-800 dark:text-zinc-200">Tip: </strong>
                        {item.tip}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>

            {/* Direct workflow links */}
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/create"
                onClick={(e) => handleRouteLink(e, "/create", true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
              >
                Open Create Content (/create)
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/calendar"
                onClick={(e) => handleRouteLink(e, "/calendar", true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Open Content Calendar (/calendar)
              </a>
              <a
                href="/analytics"
                onClick={(e) => handleRouteLink(e, "/analytics", true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Open Analytics (/analytics)
              </a>
            </div>
          </section>

          {/* SECTION 03: BUILD YOUR CREATOR BUSINESS */}
          <section id="build-your-creator-business" className="scroll-mt-24 space-y-8 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                Section 03
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Build Your Creator Business
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                ContentPaysUs connects your content to offers, customer conversations, delivery, and real revenue tracking—guided by the {FIRST_SALE_ENGINE_WORKFLOW.name} and Shared Intelligence.
              </p>
            </div>

            {/* First Sale Engine Callout */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${getAvailabilityTextClass(FIRST_SALE_ENGINE_WORKFLOW.availability)}`}>
                      <span
                        className={`h-2 w-2 rounded-full ${getAvailabilityDotClass(FIRST_SALE_ENGINE_WORKFLOW.availability)}`}
                        aria-hidden="true"
                      />
                      {FIRST_SALE_ENGINE_WORKFLOW.availability}
                    </span>
                    <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      {FIRST_SALE_ENGINE_WORKFLOW.type}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                    {FIRST_SALE_ENGINE_WORKFLOW.name}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {FIRST_SALE_ENGINE_WORKFLOW.description}
                  </p>
                </div>

                <a
                  href={FIRST_SALE_ENGINE_WORKFLOW.path}
                  onClick={(e) => handleRouteLink(e, FIRST_SALE_ENGINE_WORKFLOW.path, true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors shrink-0"
                >
                  Open First Sale Engine
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                {FIRST_SALE_ENGINE_HIGHLIGHTS.map((card) => (
                  <div
                    key={card.title}
                    className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] p-4 space-y-1.5"
                  >
                    <h4 className="text-sm font-bold text-slate-950 dark:text-white">
                      {card.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {card.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* 8-Stage Connected Journey */}
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                  The 8-Stage Creator Journey
                </h3>
                <p className="text-sm text-slate-600 dark:text-zinc-400">
                  Learn → Identify → Build → Attract → Connect → Sell → Deliver → Grow. Select any application below to jump directly to its tutorial.
                </p>
              </div>

              <ol className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CREATOR_BUSINESS_JOURNEY.map((item) => {
                  const stageApps = item.appIds
                    .map((id) => getEcosystemAppById(id))
                    .filter((app): app is EcosystemApp => Boolean(app));

                  return (
                    <li
                      key={item.stage}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400">
                          STAGE {item.step}
                        </span>
                        <span className="text-sm font-extrabold text-slate-950 dark:text-white">
                          {item.stage}
                        </span>
                      </div>

                      <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
                        {item.goal}
                      </p>

                      <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed border-l-2 border-slate-300 dark:border-zinc-700 pl-3">
                        <strong className="font-semibold text-slate-800 dark:text-zinc-200">
                          How data moves:{" "}
                        </strong>
                        {item.dataHandoff}
                      </p>

                      <div className="pt-2 border-t border-slate-100 dark:border-zinc-800/80 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                        {item.includesAcademy && (
                          <a
                            href={CONTENT_PAYS_US_ACADEMY.path}
                            onClick={(e) => handleRouteLink(e, CONTENT_PAYS_US_ACADEMY.path)}
                            className="font-semibold text-indigo-700 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                          >
                            {CONTENT_PAYS_US_ACADEMY.name}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {stageApps.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => jumpToAppTutorial(app.id)}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${getAvailabilityDotClass(app.availability)}`}
                              aria-hidden="true"
                            />
                            {app.name}
                          </button>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          {/* SECTION 04: COMPLETE APPLICATION DIRECTORY */}
          <section id="application-directory" className="scroll-mt-24 space-y-8 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                Section 04
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Complete Application Directory
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                Expand any of the {CONTENT_PAYS_US_APPS.length} specialized ContentPaysUs applications below to inspect what it does, what problem it solves, when to use it, its live vs. in-development tools, outputs, and cross-app connections.
              </p>
            </div>

            {/* Category & Availability Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter applications by category">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("All")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      selectedCategory === "All"
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-zinc-700"
                    }`}
                  >
                    All Categories ({CONTENT_PAYS_US_APPS.length})
                  </button>
                  {ECOSYSTEM_CATEGORY_TABS.map((tab) => {
                    const count = getAppsByCategory(tab.id).length;
                    const active = selectedCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedCategory(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-indigo-600 text-white"
                            : "border border-slate-200 dark:border-zinc-800 bg-[#fafaf9] dark:bg-[#0c0c10] text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-zinc-700"
                        }`}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                  {allVisibleExpanded ? "Collapse All" : "Expand All"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800/80" role="group" aria-label="Filter applications by availability">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 mr-1">
                  Availability:
                </span>
                {AVAILABILITY_FILTERS.map((status) => {
                  const active = selectedAvailability === status;
                  const count =
                    status === "All"
                      ? CONTENT_PAYS_US_APPS.length
                      : availabilityCounts[status];
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setSelectedAvailability(status)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-950"
                          : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900"
                      }`}
                    >
                      {status !== "All" && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${getAvailabilityDotClass(status)}`}
                          aria-hidden="true"
                        />
                      )}
                      {status} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category Groups & Expandable App Tutorial Cards */}
            {visibleCategoryGroups.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No applications match the current filter combination.
                </p>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Every application is currently classified as Available ({availabilityCounts.Available}) or In Development ({availabilityCounts["In Development"]}) with {availabilityCounts.Planned} Planned.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("All");
                    setSelectedAvailability("All");
                  }}
                  className="inline-flex items-center px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="space-y-10">
                {visibleCategoryGroups.map(({ tab, apps }) => (
                  <div key={tab.id} className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-200 dark:border-zinc-800">
                      <div className="space-y-0.5">
                        <h3 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white inline-flex items-center gap-2">
                          <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                          {tab.label}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {tab.tagline}
                        </p>
                      </div>
                      <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                        {apps.length} {apps.length === 1 ? "Application" : "Applications"}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {apps.map((app) => renderAppTutorialCard(app))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* SECTION 05: ACADEMY */}
          <section id="academy" className="scroll-mt-24 space-y-6 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                Section 05
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                {CONTENT_PAYS_US_ACADEMY.name}
              </h2>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-semibold ${getAvailabilityTextClass(CONTENT_PAYS_US_ACADEMY.availability)}`}>
                  <span
                    className={`h-2 w-2 rounded-full ${getAvailabilityDotClass(CONTENT_PAYS_US_ACADEMY.availability)}`}
                    aria-hidden="true"
                  />
                  {CONTENT_PAYS_US_ACADEMY.availability} Free
                </span>
                <span className="text-slate-300 dark:text-zinc-700" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  {CONTENT_PAYS_US_ACADEMY.type}
                </span>
              </div>

              <div className="space-y-3 max-w-2xl">
                <h3 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">
                  {CONTENT_PAYS_US_ACADEMY.headline}
                </h3>
                <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-300 leading-relaxed">
                  {CONTENT_PAYS_US_ACADEMY.description}
                </p>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                  ContentPaysUs Academy pairs structured lessons, practical exercises, and downloadable worksheets with the tools inside ThreadsWorks.com so you can study a concept and apply it immediately inside your workspace.
                </p>
              </div>

              <div className="pt-2">
                <a
                  href={CONTENT_PAYS_US_ACADEMY.path}
                  onClick={(e) => handleRouteLink(e, CONTENT_PAYS_US_ACADEMY.path)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
                >
                  Open ContentPaysUs Academy (/learn)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          {/* SECTION 06: FREQUENTLY ASKED QUESTIONS */}
          <section id="faq" className="scroll-mt-24 space-y-6 pt-10 border-t border-slate-200 dark:border-zinc-800">
            <div className="space-y-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-2">
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Section 06
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Frequently Asked Questions
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                Straight answers grounded strictly in current ThreadsWorks and ContentPaysUs functionality.
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
              {HOW_TO_START_FAQS.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={faq.question}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-5 sm:px-6 py-4 sm:py-5 text-left flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <span className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                        {faq.question}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-5 sm:px-6 pb-5 text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Bottom Action Banner */}
          <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                Ready to put this guide into action?
              </h2>
              <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
                Configure your Creator Context, draft your first Meta Threads post, and track real milestones inside the ContentPaysUs workspace.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {isAuthenticated ? (
                <a
                  href="/workspace"
                  onClick={(e) => handleRouteLink(e, "/workspace", true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
                >
                  Open Workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href="/?auth=signup"
                  onClick={(e) => handleRouteLink(e, "/?auth=signup")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white transition-colors"
                >
                  Get Started Free
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
              <a
                href="/learn"
                onClick={(e) => handleRouteLink(e, "/learn")}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Visit Academy
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
