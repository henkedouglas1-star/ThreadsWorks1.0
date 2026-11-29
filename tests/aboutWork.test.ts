import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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
  WHY_CONTENTPAYSUS_EXISTS_POINTS
} from "../src/data/aboutWorkContent";
import { ACADEMY_COURSES } from "../src/data/academy";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  isContentPaysUsInfoPath,
  isContentPaysUsPublicPath
} from "../src/lib/authContract";
import {
  buildSitemapXml,
  buildStructuredDataForRoute,
  getCanonicalUrl,
  getPublicMarketingRoute,
  PUBLIC_MARKETING_ROUTES
} from "../src/marketing/marketingRoutes";
import { renderPublicRouteHtml } from "../server/seoPrerender";

const ROOT = process.cwd();
const BASE_TEMPLATE = fs.readFileSync(path.join(ROOT, "index.html"), "utf-8");
const ABOUT_CONTENT_SOURCE = fs.readFileSync(
  path.join(ROOT, "src/data/aboutWorkContent.ts"),
  "utf-8"
);
const ABOUT_COMPONENT_SOURCE = fs.readFileSync(
  path.join(ROOT, "src/components/contentpaysus/ContentPaysUsAbout.tsx"),
  "utf-8"
);
const LAYOUT_SOURCE = fs.readFileSync(
  path.join(ROOT, "src/components/contentpaysus/ContentPaysUsLayout.tsx"),
  "utf-8"
);

// Exhaustive Section 19 banned vocabulary / hype / AI-cliche / shaming phrases
const BANNED_LANGUAGE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Game-changer", regex: /\bgame[- ]changer\b/i },
  { label: "Revolutionary", regex: /\brevolutionary\b/i },
  { label: "Groundbreaking", regex: /\bgroundbreaking\b/i },
  { label: "Disruptive", regex: /\bdisruptive\b/i },
  { label: "Next-level", regex: /\bnext[- ]level\b/i },
  { label: "Cutting-edge", regex: /\bcutting[- ]edge\b/i },
  { label: "State-of-the-art", regex: /\bstate[- ]of[- ]the[- ]art\b/i },
  { label: "Unlock", regex: /\bunlock(?:ing|ed|s)?\b/i },
  { label: "Unleash", regex: /\bunleash(?:ing|ed|es)?\b/i },
  { label: "Empower", regex: /\bempower(?:ing|ed|s|ment)?\b/i },
  { label: "Elevate", regex: /\belevat(?:e|ing|ed|es)\b/i },
  { label: "Transform your life", regex: /\btransform your life\b/i },
  { label: "Change your life", regex: /\bchange your life\b/i },
  { label: "Level up", regex: /\blevel(?:ing)? up\b/i },
  { label: "Supercharge", regex: /\bsupercharg(?:e|ing|ed|es)\b/i },
  { label: "Skyrocket", regex: /\bskyrocket(?:ing|ed|s)?\b/i },
  { label: "Explode your growth", regex: /\bexplode your growth\b/i },
  { label: "10x your results", regex: /\b10x your results\b/i },
  { label: "Crush it", regex: /\bcrush it\b/i },
  { label: "Dominate", regex: /\bdominat(?:e|ing|ed|es)\b/i },
  { label: "Hustle harder", regex: /\bhustle harder\b/i },
  { label: "Grind", regex: /\bgrind(?:ing)?\b/i },
  { label: "Mind-blowing", regex: /\bmind[- ]blowing\b/i },
  { label: "Insane results", regex: /\binsane results\b/i },
  { label: "Effortless", regex: /\beffortless(?:ly)?\b/i },
  { label: "Overnight success", regex: /\bovernight success\b/i },
  { label: "Secret formula", regex: /\bsecret formula\b/i },
  { label: "Magic bullet", regex: /\bmagic bullet\b/i },
  { label: "Blueprint to millions", regex: /\bblueprint to millions\b/i },
  { label: "Guaranteed income", regex: /\bguaranteed income\b/i },
  { label: "Passive income while you sleep", regex: /\bpassive income while you sleep\b/i },
  { label: "Financial freedom overnight", regex: /\bfinancial freedom overnight\b/i },
  { label: "Quit your job tomorrow", regex: /\bquit your job tomorrow\b/i },
  { label: "Escape the matrix", regex: /\bescape the matrix\b/i },
  { label: "Delve", regex: /\bdelve(?:s|d|ing)?\b/i },
  { label: "Tapestry", regex: /\btapestry\b/i },
  { label: "In today's fast-paced world", regex: /\bin today['’]s fast[- ]paced world\b/i },
  { label: "In an ever-evolving landscape", regex: /\bin an ever[- ]evolving landscape\b/i },
  { label: "At the end of the day", regex: /\bat the end of the day\b/i },
  { label: "It's not just about", regex: /\bit['’]s not just about\b/i },
  { label: "Here's the truth", regex: /\bhere['’]s the truth\b/i },
  { label: "Let's dive in", regex: /\blet['’]s dive in\b/i },
  { label: "Without further ado", regex: /\bwithout further ado\b/i },
  { label: "Seamlessly integrate", regex: /\bseamlessly integrat(?:e|es|ed|ing)\b/i },
  { label: "Harness the power of", regex: /\bharness the power of\b/i },
  { label: "Leverage the power of", regex: /\bleverage the power of\b/i },
  { label: "Synergy", regex: /\bsynergy\b/i },
  { label: "Paradigm shift", regex: /\bparadigm shift\b/i },
  { label: "Thought leader", regex: /\bthought leader\b/i },
  { label: "Value-packed", regex: /\bvalue[- ]packed\b/i },
  { label: "Actionable insights", regex: /\bactionable insights\b/i },
  { label: "Holistic approach", regex: /\bholistic approach\b/i },
  { label: "Bespoke", regex: /\bbespoke\b/i },
  { label: "Curated experience", regex: /\bcurated experience\b/i },
  { label: "Broke", regex: /\bbroke\b/i },
  { label: "Struggling creators", regex: /\bstruggling creators\b/i },
  { label: "Desperate", regex: /\bdesperate\b/i },
  { label: "Failure", regex: /\bfailure\b/i },
  { label: "Loser", regex: /\bloser\b/i },
  { label: "Stuck in a dead-end job", regex: /\bstuck in a dead[- ]end job\b/i },
  { label: "Wage slave", regex: /\bwage slave\b/i },
  { label: "Rat race", regex: /\brat race\b/i },
  { label: "9-to-5 prison", regex: /\b9[- ]to[- ]5 prison\b/i },
  { label: "Stop trading time for money", regex: /\bstop trading time for money\b/i },
  { label: "Most people will never make it", regex: /\bmost people will never make it\b/i },
  { label: "If you don't do this you'll stay poor", regex: /\bif you don['’]t do this you['’]ll stay poor\b/i },
  { label: "No excuses", regex: /\bno excuses\b/i },
  { label: "Work smarter not harder", regex: /\bwork smarter not harder\b/i },
  { label: "Period.", regex: /\bPeriod\./ },
  { label: "Read that again", regex: /\bread that again\b/i },
  { label: "Let that sink in", regex: /\blet that sink in\b/i },
  { label: "Most people aren't ready for this conversation", regex: /\bmost people aren['’]t ready for this conversation\b/i },
  { label: "Unpopular opinion", regex: /\bunpopular opinion\b/i },
  { label: "Hot take", regex: /\bhot take\b/i },
  { label: "Hard pill to swallow", regex: /\bhard pill to swallow\b/i },
  { label: "Nobody talks about this", regex: /\bnobody talks about this\b/i },
  { label: "This changed everything", regex: /\bthis changed everything\b/i },
  { label: "Consistency is key", regex: /\bconsistency is key\b/i },
  { label: "Trust the process", regex: /\btrust the process\b/i },
  { label: "Just show up", regex: /\bjust show up\b/i }
];

const COMPETITOR_PATTERNS: RegExp[] = [
  /beacons\.ai/i,
  /\bbeacons\b/i,
  /kajabi\.com/i,
  /\bkajabi\b/i,
  /systeme\.io/i,
  /\bsysteme\b/i
];

test("AboutWork uses canonical /about route with branded nav label and zero duplicate about routes", () => {
  const aboutRoutes = PUBLIC_MARKETING_ROUTES.filter(
    (route) => route.path.includes("about") || route.navLabel.toLowerCase().includes("about")
  );
  assert.equal(aboutRoutes.length, 1, "Must enhance existing /about route instead of creating a duplicate");
  assert.equal(aboutRoutes[0].path, "/about");
  assert.equal(aboutRoutes[0].navLabel, "AboutWork");

  assert.equal(isContentPaysUsInfoPath("/about"), true);
  assert.equal(isContentPaysUsPublicPath("/about"), true);

  assert.match(LAYOUT_SOURCE, /\{\s*name:\s*"AboutWork",\s*path:\s*"\/about"\s*\}/);
  assert.doesNotMatch(LAYOUT_SOURCE, /\{\s*name:\s*"About",\s*path:\s*"\/about"\s*\}/);
});

test("AboutWork SEO metadata, sitemap entry, Open Graph, Twitter, and Person + Organization JSON-LD", () => {
  const route = getPublicMarketingRoute("/about");
  assert.ok(route, "/about route must exist");

  assert.equal(
    route.title,
    "AboutWork | The Story Behind ContentPaysUs & ThreadsWorks"
  );
  assert.equal(
    route.description,
    "Meet the creator and AI developer behind ContentPaysUs and ThreadsWorks. Discover our story, philosophy, and mission to help 1,000 creators earn their first sale."
  );
  assert.equal(getCanonicalUrl(route.path), "https://threadsworks.com/about");

  const sitemap = buildSitemapXml("2026-11-28");
  assert.ok(sitemap.includes("<loc>https://threadsworks.com/about</loc>"));

  const schemas = buildStructuredDataForRoute(route);
  const types = schemas.map((s) => s["@type"]);
  assert.ok(types.includes("WebPage"), "/about must include WebPage JSON-LD");
  assert.ok(types.includes("Person"), "/about must include Person JSON-LD");
  assert.ok(types.includes("Organization"), "/about must include Organization JSON-LD");

  const person = schemas.find((s) => s["@type"] === "Person");
  assert.ok(person);
  assert.equal(person.name, "Doug Key");
  assert.equal(person.alternateName, "ContentPaysYou");
  assert.deepEqual(person.sameAs, ["https://www.threads.com/@contentpaysyou"]);

  const html = renderPublicRouteHtml(BASE_TEMPLATE, route);
  assert.match(html, /<link rel="canonical" href="https:\/\/threadsworks\.com\/about"/);
  assert.match(html, /property="og:title" content="AboutWork \| The Story Behind ContentPaysUs &amp; ThreadsWorks"/);
  assert.match(html, /name="twitter:title" content="AboutWork \| The Story Behind ContentPaysUs &amp; ThreadsWorks"/);
  assert.match(html, /<h1[^>]*>It Started With a Thread\.<\/h1>/);
});

test("AboutWork structured founder content covers all 12 chapters, 5 frameworks, live ecosystem & Academy sync", () => {
  assert.equal(FOUNDER_PROFILE.name, "Doug Key");
  assert.equal(FOUNDER_PROFILE.personalBrand, "ContentPaysYou");
  assert.equal(FOUNDER_PROFILE.threadsUrl, "https://www.threads.com/@contentpaysyou");
  assert.equal(FOUNDER_PROFILE.positioning, "Working at a job. Building my own future. AI Developer.");
  assert.equal(ABOUTWORK_HERO.heading, "It Started With a Thread.");

  assert.equal(ABOUTWORK_CHAPTERS.length, 14);
  assert.equal(CHAPTER_ONE_CHALLENGES.length, 8);
  assert.equal(VERIFIED_THREADSWORKS_CAPABILITIES.length, 6);
  assert.equal(FOUNDER_DIFFERENTIATORS.length, 6);
  assert.equal(PHILOSOPHY_FRAMEWORKS.length, 5);
  assert.equal(AI_ACCELERATES.length, 7);
  assert.equal(HUMAN_CONTRIBUTES.length, 7);
  assert.equal(INTENDED_AUDIENCE_GROUPS.length, 10);
  assert.equal(FIRST_SALE_JOURNEY_STAGES.length, 8);
  assert.deepEqual(
    FIRST_SALE_JOURNEY_STAGES.map((s) => s.stage),
    ["Learn", "Identify", "Build", "Attract", "Connect", "Sell", "Deliver", "Grow"]
  );
  assert.equal(WHY_CONTENTPAYSUS_EXISTS_POINTS.length, 8);
  assert.equal(FOUNDER_TIMELINE.length, 10);
  assert.equal(ABOUTWORK_CLOSING.heading, "Turn What You Know Into What You Earn.");
  assert.equal(ABOUTWORK_CLOSING.brandStatement, "Learn for free. Build with AI. Grow together.");

  // Live data synchronization
  assert.equal(CONTENT_PAYS_US_APPS.length, 21);
  assert.equal(ACADEMY_COURSES.length, 2);
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("ACADEMY_COURSES"));
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("CONTENT_PAYS_US_APPS"));
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("PageShareButton"));
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("scaleX("));
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("1,000 Creators. 1,000 First Sales."));
  assert.ok(ABOUT_COMPONENT_SOURCE.includes("FOUNDER_PROFILE.threadsUrl"));
});

test("AboutWork copy, component, and prerendered /about HTML contain zero banned language and zero competitor promotions", () => {
  const route = getPublicMarketingRoute("/about");
  assert.ok(route);
  const prerenderedAboutHtml = renderPublicRouteHtml(BASE_TEMPLATE, route);

  // Extract string literals / copy surfaces cleanly so we inspect all visible copy
  const targets: Array<{ name: string; content: string }> = [
    { name: "src/data/aboutWorkContent.ts", content: ABOUT_CONTENT_SOURCE },
    { name: "src/components/contentpaysus/ContentPaysUsAbout.tsx", content: ABOUT_COMPONENT_SOURCE },
    { name: "prerendered /about HTML", content: prerenderedAboutHtml }
  ];

  for (const target of targets) {
    for (const banned of BANNED_LANGUAGE_PATTERNS) {
      const match = target.content.match(banned.regex);
      assert.equal(
        match,
        null,
        `Banned phrase "${banned.label}" found in ${target.name}: matched "${match?.[0]}"`
      );
    }

    for (const compRegex of COMPETITOR_PATTERNS) {
      const match = target.content.match(compRegex);
      assert.equal(
        match,
        null,
        `Competitor reference "${match?.[0]}" must not appear publicly in ${target.name}`
      );
    }
  }
});
