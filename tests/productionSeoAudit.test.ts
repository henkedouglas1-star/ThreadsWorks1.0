import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DISALLOWED_APP_PATHS,
  LEGACY_PUBLIC_REDIRECTS,
  PUBLIC_MARKETING_ROUTES,
  SITE_ORIGIN,
  buildRobotsTxt,
  buildSitemapXml,
  buildStructuredDataForRoute,
  getCanonicalUrl,
  getPublicMarketingRoute,
  isPathDisallowedInRobots,
  isPathIndexableForSitemap
} from "../src/marketing/marketingRoutes";
import {
  GUIDES_HUB_META,
  PUBLIC_GUIDE_ARTICLES,
  getPublicGuideByPath
} from "../src/marketing/guidesRegistry";
import { ACADEMY_PUBLIC_ROUTES } from "../src/marketing/academyRoutes";
import {
  renderAcademyRouteHtml,
  renderBlogNotFoundHtml,
  renderGuideRouteHtml,
  renderNoIndexAppShellHtml,
  renderPublicRouteHtml
} from "../server/seoPrerender";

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

test("every public marketing, guide, and academy URL renders indexable HTML with self-referencing canonical, H1, and valid JSON-LD", () => {
  const allStaticChecks: Array<{ path: string; html: string }> = [
    ...PUBLIC_MARKETING_ROUTES.map((route) => ({
      path: route.path,
      html: renderPublicRouteHtml(BASE_TEMPLATE, route)
    })),
    { path: GUIDES_HUB_META.path, html: renderGuideRouteHtml(BASE_TEMPLATE, null) },
    ...PUBLIC_GUIDE_ARTICLES.map((article) => ({
      path: article.path,
      html: renderGuideRouteHtml(BASE_TEMPLATE, article)
    })),
    ...ACADEMY_PUBLIC_ROUTES.map((route) => ({
      path: route.path,
      html: renderAcademyRouteHtml(BASE_TEMPLATE, route)
    }))
  ];

  assert.equal(allStaticChecks.length, 41);

  for (const { path: routePath, html } of allStaticChecks) {
    const canonical = getCanonicalUrl(routePath);
    assert.match(
      html,
      /<meta name="robots" content="index, follow" \/>/,
      `${routePath} must include index, follow meta robots`
    );
    assert.ok(
      !/noindex/i.test(html),
      `${routePath} must not contain any unintended noindex directive`
    );
    assert.ok(
      html.includes(`<link rel="canonical" href="${canonical}" />`),
      `${routePath} must have self-referencing canonical ${canonical}`
    );
    const h1Count = (html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || []).length;
    assert.equal(h1Count, 1, `${routePath} must render exactly 1 H1`);

    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(ldMatches.length >= 1, `${routePath} must include JSON-LD structured data`);
    for (const m of ldMatches) {
      const parsed = JSON.parse(m[1]);
      assert.equal(parsed["@context"], "https://schema.org");
    }
  }
});

test("PR #191, #193, #194, and #195 marketing and guide routes are indexable, in sitemap, and have valid internal links", () => {
  const prRoutes = [
    "/30-days-of-threads-posts",
    "/compare/threadsworks-vs-windsor-ai",
    "/guides/how-to-connect-threads-to-chatgpt",
    "/guides/how-to-schedule-threads-posts-with-chatgpt",
    "/guides/how-to-write-threads-posts-in-your-own-voice",
    "/guides/how-to-schedule-posts-on-threads",
    "/threads-scheduler",
    "/threads-content-planner",
    "/compare/threadsworks-vs-buffer",
    "/tools/threads-reply-generator"
  ];

  const sitemap = buildSitemapXml("2026-12-29");
  for (const routePath of prRoutes) {
    const loc = getCanonicalUrl(routePath);
    assert.ok(sitemap.includes(`<loc>${loc}</loc>`), `Sitemap must contain ${loc}`);
    assert.equal(isPathDisallowedInRobots(routePath), false, `${routePath} must not be disallowed in robots.txt`);

    const marketing = getPublicMarketingRoute(routePath);
    const guide = getPublicGuideByPath(routePath);
    assert.ok(marketing || guide, `${routePath} must be registered`);

    const links: string[] = marketing
      ? marketing.relatedLinks.map((l) => l.path)
      : guide
      ? [
          ...guide.recommendedTools.map((t) => t.path),
          ...guide.relatedSlugs.map((slug) => `/guides/${slug}`),
          guide.ctaPath
        ]
      : [];
    for (const linkPath of links) {
      const target = linkPath.split("?")[0].split("#")[0];
      assert.ok(
        getPublicMarketingRoute(target) ||
          getPublicGuideByPath(target) ||
          target === "/guides" ||
          target === "/blog",
        `Broken internal link ${linkPath} on ${routePath}`
      );
      assert.equal(LEGACY_PUBLIC_REDIRECTS[target], undefined, `Link ${linkPath} on ${routePath} should not point to a redirect`);
    }

    if (marketing) {
      assert.ok(buildStructuredDataForRoute(marketing).length >= 2);
    }
  }
});

test("sitemap excludes non-indexable blog articles, disallowed routes, legacy redirects, and duplicates", () => {
  const xml = buildSitemapXml("2026-12-29", [
    { slug: "indexable-article", updatedAt: "2026-12-28T00:00:00Z", indexable: true },
    { slug: "non-indexable-article", updatedAt: "2026-12-28T00:00:00Z", indexable: false }
  ]);

  assert.ok(xml.includes(`<loc>${SITE_ORIGIN}/blog/indexable-article</loc>`));
  assert.ok(!xml.includes("non-indexable-article"), "Non-indexable blog articles must be excluded from sitemap");

  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, new Set(locs).size, "Sitemap must not contain duplicate URLs");

  for (const loc of locs) {
    const pathname = new URL(loc).pathname;
    assert.equal(isPathIndexableForSitemap(pathname), true, `Non-indexable URL leaked into sitemap: ${loc}`);
    assert.equal(isPathDisallowedInRobots(pathname), false, `Disallowed URL leaked into sitemap: ${loc}`);
    assert.equal(LEGACY_PUBLIC_REDIRECTS[pathname], undefined, `Redirect URL leaked into sitemap: ${loc}`);
  }
});

test("private dashboards, auth, and admin pages preserve noindex in HTML, X-Robots-Tag in server.ts, and Disallow in robots.txt", () => {
  const appShell = renderNoIndexAppShellHtml(BASE_TEMPLATE);
  assert.match(appShell, /<meta name="robots" content="noindex, nofollow" \/>/);

  const notFound = renderBlogNotFoundHtml(BASE_TEMPLATE);
  assert.match(notFound, /<meta name="robots" content="noindex, nofollow" \/>/);

  const robots = buildRobotsTxt();
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \//m);
  assert.match(robots, new RegExp(`^Sitemap: ${SITE_ORIGIN}/sitemap\\.xml$`, "m"));

  for (const priv of [
    "/workspace",
    "/dashboard",
    "/dashboard/content",
    "/admin",
    "/login",
    "/signup",
    "/auth",
    "/settings",
    "/calendar",
    "/analytics",
    "/article-generator",
    "/apps"
  ]) {
    assert.ok(DISALLOWED_APP_PATHS.includes(priv), `${priv} must be in DISALLOWED_APP_PATHS`);
    assert.ok(robots.includes(`Disallow: ${priv}`), `robots.txt must disallow ${priv}`);
    assert.equal(isPathDisallowedInRobots(priv), true);
  }

  // Verify Googlebot, Bingbot, and OAI-SearchBot are not blocked by any User-agent disallow block
  assert.ok(!/User-agent:\s*(Googlebot|Bingbot|OAI-SearchBot)/i.test(robots));

  // Verify server.ts sends X-Robots-Tag: noindex, nofollow on private fallback & 404 responses
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf8");
  assert.ok(
    serverSource.includes('res.setHeader("X-Robots-Tag", "noindex, nofollow")'),
    "server.ts must send X-Robots-Tag: noindex, nofollow on private/404 responses"
  );
  assert.ok(
    serverSource.includes('a.status === "published" && a.indexable !== false'),
    "server.ts /sitemap.xml must exclude non-indexable blog articles"
  );
});

test("committed public/sitemap.xml and public/robots.txt stay synchronized with route registries", () => {
  const publicSitemap = fs.readFileSync(path.resolve(process.cwd(), "public/sitemap.xml"), "utf8");
  const publicRobots = fs.readFileSync(path.resolve(process.cwd(), "public/robots.txt"), "utf8");

  assert.equal(publicRobots, buildRobotsTxt(), "public/robots.txt must match buildRobotsTxt()");

  const publicLocs = [...publicSitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  const expectedLocs = [...buildSitemapXml("2026-12-29").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(publicLocs, expectedLocs, "public/sitemap.xml URLs must match buildSitemapXml()");
});
