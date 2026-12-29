import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  DISALLOWED_APP_PATHS,
  LEGACY_PUBLIC_REDIRECTS,
  PUBLIC_MARKETING_ROUTES,
  SITE_ORIGIN,
  buildRobotsTxt,
  buildSitemapXml,
  getCanonicalUrl,
  getLegacyPublicRedirect,
  getPublicMarketingRoute
} from "../src/marketing/marketingRoutes";
import {
  GUIDES_HUB_META,
  PUBLIC_GUIDE_ARTICLES,
  getPublicGuideByPath,
  isGuidesHubPath
} from "../src/marketing/guidesRegistry";
import { renderGuideRouteHtml, renderPublicRouteHtml } from "../server/seoPrerender";
import { createPublicGuestGeneratorRouter } from "../server/publicGuestGeneratorRoutes";
import {
  THREADS_MAX_CHARS,
  analyzeThreadsCharacters,
  buildThreadsContentPlan,
  formatThreadsPost,
  splitIntoThreadsParts
} from "../src/utils/threadsToolUtils";
import {
  GTM_CONTAINER_ID,
  PRODUCTION_MEASUREMENT_ID,
  isDuplicateEvent,
  resetAnalyticsDedupeForTests,
  sanitizeAnalyticsParams,
  trackEvent
} from "../src/utils/analytics";

const BASE_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Placeholder</title>
    <meta name="description" content="Placeholder" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;

test("/create prerenders as authoritative Free Threads Post Generator with exact SEO metadata, FAQ schema, and above-the-fold generator", () => {
  const createRoute = getPublicMarketingRoute("/create");
  assert.ok(createRoute, "/create must be registered in PUBLIC_MARKETING_ROUTES");
  assert.equal(createRoute.title, "Free Threads Post Generator | AI Threads Writer – ThreadsWorks");
  assert.equal(createRoute.h1, "Free Threads Post Generator");
  assert.equal(createRoute.primaryCtaLabel, "Generate My Posts Free");
  assert.equal(createRoute.interactiveToolId, "post-generator");

  const html = renderPublicRouteHtml(BASE_TEMPLATE, createRoute);
  assert.match(html, /<title>Free Threads Post Generator \| AI Threads Writer – ThreadsWorks<\/title>/);
  assert.match(html, /<h1[^>]*>Free Threads Post Generator<\/h1>/);
  assert.match(html, /Turn one idea into a week of personalized Threads content\./);
  assert.match(html, /<meta name="robots" content="index, follow" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/threadsworks\.com\/create" \/>/);
  assert.match(html, /id="free-generator-workspace"/);
  assert.match(html, /"@type":"FAQPage"/);
  assert.ok(!DISALLOWED_APP_PATHS.includes("/create"), "/create must not be disallowed in robots.txt");
});

test("legacy public redirects consolidate Search Console URLs cleanly with zero redirect loops", () => {
  assert.equal(getLegacyPublicRedirect("/home"), "/");
  assert.equal(getLegacyPublicRedirect("/content-engine"), "/create");
  assert.equal(getLegacyPublicRedirect("/ai-threads-writer"), "/create");
  assert.equal(getLegacyPublicRedirect("/idea-creation"), "/content-ideas");

  for (const [fromPath, toPath] of Object.entries(LEGACY_PUBLIC_REDIRECTS)) {
    assert.notEqual(fromPath, toPath);
    assert.equal(getLegacyPublicRedirect(toPath), null, `Redirect chain/loop detected for ${fromPath} -> ${toPath}`);
    assert.ok(getPublicMarketingRoute(toPath), `Redirect target ${toPath} must be a valid canonical public route`);
  }
});

test("Educational Resource Center (/guides + 12 articles) prerenders valid semantic HTML, unique metadata, Article JSON-LD, and appears in sitemap.xml", () => {
  assert.equal(PUBLIC_GUIDE_ARTICLES.length, 12);
  const sitemap = buildSitemapXml("2026-12-24");
  assert.ok(sitemap.includes(`<loc>${getCanonicalUrl(GUIDES_HUB_META.path)}</loc>`));

  const hubHtml = renderGuideRouteHtml(BASE_TEMPLATE, null);
  assert.match(hubHtml, /<h1[^>]*>Meta Threads Guides &amp; Playbooks<\/h1>/);
  assert.match(hubHtml, /"@type":"CollectionPage"/);

  const seenTitles = new Set<string>();
  const seenDescs = new Set<string>();

  for (const article of PUBLIC_GUIDE_ARTICLES) {
    assert.ok(!seenTitles.has(article.title), `Duplicate guide title: ${article.title}`);
    seenTitles.add(article.title);
    assert.ok(!seenDescs.has(article.description), `Duplicate guide description: ${article.path}`);
    seenDescs.add(article.description);

    assert.ok(sitemap.includes(`<loc>${getCanonicalUrl(article.path)}</loc>`), `Guide ${article.path} missing from sitemap`);

    const html = renderGuideRouteHtml(BASE_TEMPLATE, article);
    const h1Count = (html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || []).length;
    assert.equal(h1Count, 1, `Guide ${article.path} must have exactly 1 H1`);
    assert.match(html, /"@type":"Article"/);
    assert.match(html, /"@type":"BreadcrumbList"/);
    assert.match(html, /Direct Answer/);
    assert.match(html, /Honest Limitations/);
  }
});

test("no broken internal links across all public marketing routes and educational guides", () => {
  const isValidPublicTarget = (p: string) =>
    Boolean(getPublicMarketingRoute(p)) ||
    Boolean(getPublicGuideByPath(p)) ||
    isGuidesHubPath(p) ||
    p.startsWith("/academy");

  for (const route of PUBLIC_MARKETING_ROUTES) {
    for (const link of route.relatedLinks) {
      assert.ok(
        isValidPublicTarget(link.path),
        `Broken related link "${link.path}" on route ${route.path}`
      );
    }
  }

  for (const article of PUBLIC_GUIDE_ARTICLES) {
    for (const tool of article.recommendedTools) {
      assert.ok(
        isValidPublicTarget(tool.path),
        `Broken tool link "${tool.path}" on guide ${article.path}`
      );
    }
    assert.ok(isValidPublicTarget(article.ctaPath), `Broken CTA link "${article.ctaPath}" on guide ${article.path}`);
  }

  const robots = buildRobotsTxt();
  for (const priv of ["/workspace", "/dashboard", "/calendar", "/analytics", "/profile", "/settings", "/growth"]) {
    assert.ok(robots.includes(`Disallow: ${priv}`), `robots.txt must disallow ${priv}`);
  }
});

test("deterministic free tools (character counter, formatter, thread splitter, content planner) work locally and respect 500-char limit", () => {
  const shortStats = analyzeThreadsCharacters("Hello Threads!\nSecond line.");
  assert.equal(shortStats.isOverLimit, false);
  assert.equal(shortStats.wordCount, 4);
  assert.equal(shortStats.lineCount, 2);

  const formatted = formatThreadsPost("First sentence is a crisp hook. Second sentence gives detail. Third sentence adds proof. Fourth asks a question?");
  assert.ok(formatted.includes("\n\n"), "Formatter should add mobile-friendly paragraph spacing");

  const longText = Array.from({ length: 16 }, (_, i) => `Sentence number ${i + 1} explains a concrete step for growing on Meta Threads cleanly.`).join(" ");
  const parts = splitIntoThreadsParts(longText, 480);
  assert.ok(parts.length >= 2, "Long text must split into multiple parts");
  for (const part of parts) {
    assert.ok(part.length <= THREADS_MAX_CHARS, `Split part exceeded 500 chars: ${part.length}`);
  }

  const plan = buildThreadsContentPlan({ niche: "Creator Business", audience: "solo founders", postsPerWeek: 5, weeks: 2 });
  assert.equal(plan.length, 10);
  assert.ok(plan.some((s) => s.goal === "Attention"));
  assert.ok(plan.some((s) => s.goal === "Trust"));
  assert.ok(plan.some((s) => s.goal === "Sales"));
});

test("GA4 (G-BJBBTCN5G8) and GTM (GTM-M4X2XPBS) analytics sanitize PII/content, deduplicate events, and block unverified client purchases", () => {
  assert.equal(PRODUCTION_MEASUREMENT_ID, "G-BJBBTCN5G8");
  assert.equal(GTM_CONTAINER_ID, "GTM-M4X2XPBS");

  const sanitized = sanitizeAnalyticsParams({
    page_path: "/create",
    tool_id: "post-generator",
    utm_source: "producthunt",
    email: "secret@example.com",
    prompt: "my private draft prompt",
    content: "private generated text",
    access_token: "secret_oauth_token"
  });

  assert.equal(sanitized.page_path, "/create");
  assert.equal(sanitized.tool_id, "post-generator");
  assert.equal(sanitized.utm_source, "producthunt");
  assert.equal(sanitized.email, undefined);
  assert.equal(sanitized.prompt, undefined);
  assert.equal(sanitized.content, undefined);
  assert.equal(sanitized.access_token, undefined);

  resetAnalyticsDedupeForTests();
  assert.equal(isDuplicateEvent("tool_opened", { tool_id: "post-generator" }, 1000), false);
  assert.equal(isDuplicateEvent("tool_opened", { tool_id: "post-generator" }, 2000), true);
  assert.equal(isDuplicateEvent("tool_opened", { tool_id: "post-generator" }, 6000), false);

  // Unverified client purchase calls MUST be blocked
  assert.equal(trackEvent("purchase", { transaction_id: "cs_test_1234567890", value: 7, currency: "USD" }), false);
});

test("public guest generator API validates inputs, generates structured items, enforces IP rate limits, and isolates prompt injection", async () => {
  const sourceCode = fs.readFileSync(path.resolve(process.cwd(), "server/publicGuestGeneratorRoutes.ts"), "utf8");
  assert.ok(sourceCode.includes("wrapUntrustedUserSource"), "Guest generator must wrap user input with wrapUntrustedUserSource");

  const app = express();
  app.use(express.json());
  app.use(
    "/api/public",
    createPublicGuestGeneratorRouter({
      hourlyLimit: 2,
      dailyLimit: 5,
      generateItems: async ({ mode, topic }) => [
        `[${mode}] Option 1 about ${topic.slice(0, 40)}`,
        `[${mode}] Option 2 about ${topic.slice(0, 40)}`,
        `[${mode}] Option 3 about ${topic.slice(0, 40)}`
      ]
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const endpoint = `http://127.0.0.1:${port}/api/public/guest-generate`;

  try {
    // Reject too-short prompt
    const badRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "post", topic: "hi" })
    });
    assert.equal(badRes.status, 400);

    // First valid generation succeeds
    const ok1 = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "post", topic: "How to batch a week of Threads posts" })
    });
    assert.equal(ok1.status, 200);
    const body1: any = await ok1.json();
    assert.equal(body1.items.length, 3);
    assert.equal(body1.remainingHourly, 1);

    // Second valid generation succeeds
    const ok2 = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "hooks", topic: "Writing sharper opening lines" })
    });
    assert.equal(ok2.status, 200);

    // Third generation hits hourly rate limit (429)
    const limited = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "bio", topic: "Solo creator helping founders" })
    });
    assert.equal(limited.status, 429);
    const limitedBody: any = await limited.json();
    assert.equal(limitedBody.code, "GUEST_RATE_LIMIT");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("ChatGPT guides explain separate account access and manual scheduling", () => {
  const connect = getPublicGuideByPath("/guides/how-to-connect-threads-to-chatgpt");
  const schedule = getPublicGuideByPath("/guides/how-to-schedule-threads-posts-with-chatgpt");
  assert.ok(connect && schedule);
  const setup = renderGuideRouteHtml(BASE_TEMPLATE, connect);
  assert.match(setup, /windsor\.ai\/documentation\/connectors\/threads/);
  assert.match(setup, /help\.openai\.com\/en\/articles/);
  assert.match(setup, /does not currently offer a public ChatGPT connector/);
  const calendar = renderGuideRouteHtml(BASE_TEMPLATE, schedule);
  assert.match(calendar, /copy each approved draft into ThreadsWorks/);
  assert.match(calendar, /href="\/threads-scheduler"/);
  assert.ok(connect.relatedSlugs.includes(schedule.slug));
  assert.ok(schedule.relatedSlugs.includes(connect.slug));
});
