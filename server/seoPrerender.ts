/**
 * Shared HTML Pre-Rendering & SEO Head Injection Utility
 *
 * Used by:
 * 1. scripts/prerender-marketing.ts during `npm run build` (static pre-render into dist/)
 * 2. server.ts in development mode (so dev preview serves identical pre-rendered HTML)
 */

import React from "react";
import { renderToString } from "react-dom/server";
import PublicMarketingPage from "../src/components/PublicMarketingPage";
import PublicGuidePage from "../src/components/PublicGuidePage";
import PublicBlogArticlePage from "../src/components/PublicBlogArticlePage";
import type { PublicSeoArticle } from "../src/types/articleStudio";
import {
  DEFAULT_OG_IMAGE,
  PublicMarketingRoute,
  SITE_NAME,
  SITE_ORIGIN,
  buildStructuredDataForRoute,
  getCanonicalUrl
} from "../src/marketing/marketingRoutes";
import {
  GUIDES_HUB_META,
  PublicGuideArticle,
  buildGuideStructuredData,
  buildGuidesHubStructuredData
} from "../src/marketing/guidesRegistry";
import {
  AcademyPublicRouteMeta,
  buildAcademyStructuredData
} from "../src/marketing/academyRoutes";
import { ACADEMY_COURSES, getCourseLessonsFlat } from "../src/data/academy";

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Safely serializes JSON-LD so closing </script> sequences can never break HTML parsing.
 */
function serializeJsonLd(data: Record<string, any>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

function stripExistingSeoTags(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, "")
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*>\s*/gi, "")
    .replace(/<meta\s+[^>]*name=["']robots["'][^>]*>\s*/gi, "")
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>\s*/gi, "")
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>\s*/gi, "")
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*>\s*/gi, "")
    .replace(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, "");
}

function injectHeadTags(template: string, headBlock: string): string {
  const cleaned = stripExistingSeoTags(template);
  if (cleaned.includes("</head>")) {
    return cleaned.replace("</head>", `${headBlock}\n  </head>`);
  }
  return cleaned;
}

function injectRootContent(html: string, innerHtml: string): string {
  return html.replace(/<div\s+id=["']root["'][^>]*>[\s\S]*?<\/div>/i, `<div id="root">${innerHtml}</div>`);
}

/**
 * Renders a complete, crawlable static HTML document for a public marketing route,
 * preserving all Vite-bundled script and stylesheet assets from the base template.
 */
export function renderPublicRouteHtml(templateHtml: string, route: PublicMarketingRoute): string {
  const canonical = getCanonicalUrl(route.path);
  const structuredDataList = buildStructuredDataForRoute(route);
  const jsonLdTags = structuredDataList
    .map(
      (obj, idx) =>
        `    <script type="application/ld+json" id="threadsworks-ld-${idx}">${serializeJsonLd(obj)}</script>`
    )
    .join("\n");

  const seoHeadBlock = `    <title>${escapeHtmlText(route.title)}</title>
    ${route.path === "/" ? '<meta name="msvalidate.01" content="F0437A8697473CC31A1B1AD4988B5BD9" />' : ""}
    <meta name="description" content="${escapeHtmlAttr(route.description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtmlAttr(route.title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(route.description)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonical)}" />
    <meta property="og:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(route.title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(route.description)}" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonical)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
${jsonLdTags}`;

  const renderedMarkup = renderToString(React.createElement(PublicMarketingPage, { route }));
  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, renderedMarkup);
}

/**
 * Renders crawlable public HTML for /academy and individual course landing pages
 * (/academy/first-1000-followers, /academy/first-sale). Contains strictly public
 * curriculum metadata and NEVER private learner progress or workbook answers.
 */
export function renderAcademyRouteHtml(
  templateHtml: string,
  meta: AcademyPublicRouteMeta
): string {
  const structuredDataList = buildAcademyStructuredData(meta);
  const jsonLdTags = structuredDataList
    .map(
      (obj, idx) =>
        `    <script type="application/ld+json" id="threadsworks-ld-${idx}">${serializeJsonLd(obj)}</script>`
    )
    .join("\n");

  const seoHeadBlock = `    <title>${escapeHtmlText(meta.title)}</title>
    <meta name="description" content="${escapeHtmlAttr(meta.description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />
    <meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />
    <meta name="twitter:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
${jsonLdTags}`;

  let bodyHtml = "";
  if (meta.course) {
    const c = meta.course;
    const flat = getCourseLessonsFlat(c);
    const modulesList = c.modules
      .map(
        (m) =>
          `<li><strong>${escapeHtmlText(m.code)}: ${escapeHtmlText(m.title)}</strong> (${m.lessons.length} lessons)</li>`
      )
      .join("");
    const objectivesList = c.learningObjectives
      .map((o) => `<li>${escapeHtmlText(o)}</li>`)
      .join("");
    bodyHtml = `<main style="max-width:960px;margin:0 auto;padding:48px 24px;font-family:system-ui,sans-serif;">
      <p><a href="/academy">ContentPaysUs Academy</a></p>
      <h1>${escapeHtmlText(c.title)}</h1>
      <p>${escapeHtmlText(c.subtitle)}</p>
      <p>${escapeHtmlText(c.description)}</p>
      <p>Difficulty: ${escapeHtmlText(c.difficulty)} · ${c.modules.length} Modules · ${flat.length} Lessons · ${c.totalSourcePages} Source Pages · Author: ${escapeHtmlText(c.author)}</p>
      <h2>Learning Objectives</h2>
      <ul>${objectivesList}</ul>
      <h2>Course Curriculum</h2>
      <ol>${modulesList}</ol>
      <p><a href="${escapeHtmlAttr(c.sourcePdfUrl)}">Download ${escapeHtmlText(c.sourcePdfTitle)}</a></p>
      <p><small>${escapeHtmlText(c.educationalDisclaimer)}</small></p>
    </main>`;
  } else {
    const courseCards = ACADEMY_COURSES.map(
      (c) =>
        `<article><h2><a href="${escapeHtmlAttr(c.publicPath)}">${escapeHtmlText(c.title)}</a></h2><p>${escapeHtmlText(c.subtitle)}</p><p>${escapeHtmlText(c.description)}</p><p>Difficulty: ${escapeHtmlText(c.difficulty)} · ${c.modules.length} Modules · ${c.totalSourcePages} Source Pages</p></article>`
    ).join("");
    bodyHtml = `<main style="max-width:960px;margin:0 auto;padding:48px 24px;font-family:system-ui,sans-serif;">
      <h1>ContentPaysUs Academy</h1>
      <p>${escapeHtmlText(meta.description)}</p>
      ${courseCards}
    </main>`;
  }

  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, bodyHtml);
}

/**
 * Renders crawlable static HTML for the Educational Resource Center (/guides)
 * and individual guide articles (/guides/*) with Article + BreadcrumbList JSON-LD.
 */
export function renderGuideRouteHtml(
  templateHtml: string,
  article: PublicGuideArticle | null
): string {
  const title = article ? article.title : GUIDES_HUB_META.title;
  const description = article ? article.description : GUIDES_HUB_META.description;
  const canonicalUrl = getCanonicalUrl(article ? article.path : GUIDES_HUB_META.path);
  const ogType = article ? "article" : "website";
  const structuredDataList = article
    ? buildGuideStructuredData(article, SITE_ORIGIN)
    : buildGuidesHubStructuredData(SITE_ORIGIN);

  const jsonLdTags = structuredDataList
    .map(
      (obj, idx) =>
        `    <script type="application/ld+json" id="threadsworks-ld-${idx}">${serializeJsonLd(obj)}</script>`
    )
    .join("\n");

  const seoHeadBlock = `    <title>${escapeHtmlText(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
${jsonLdTags}`;

  const renderedMarkup = renderToString(React.createElement(PublicGuidePage, { article }));
  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, renderedMarkup);
}

/**
 * Renders crawlable dynamic HTML for /blog index from published database articles.
 */
export function renderBlogIndexHtml(
  templateHtml: string,
  articles: PublicSeoArticle[]
): string {
  const title = "Meta Threads Articles & Playbooks | ThreadsWorks Blog";
  const description =
    "Practical, creator-first articles on writing better Meta Threads posts, scheduling consistently, and growing your audience with ThreadsWorks.";
  const canonicalUrl = getCanonicalUrl("/blog");
  const jsonLd = [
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
      blogPost: articles.map((a) => ({
        "@type": "BlogPosting",
        headline: a.title,
        description: a.metaDescription || a.excerpt,
        url: a.canonicalUrl || getCanonicalUrl(`/blog/${a.slug}`),
        ...(a.publishedAt ? { datePublished: a.publishedAt } : {}),
        ...(a.updatedAt ? { dateModified: a.updatedAt } : {}),
        ...(a.featuredImage ? { image: a.featuredImage } : {}),
        author: {
          "@type": "Person",
          name: a.author || "ThreadsWorks"
        }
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
  ];
  const jsonLdTags = jsonLd
    .map((obj, idx) => `    <script type="application/ld+json" id="threadsworks-ld-${idx}">${serializeJsonLd(obj)}</script>`)
    .join("\n");
  const stateTag = `    <script type="application/json" id="threadsworks-blog-state">${serializeJsonLd({
    mode: "index",
    indexArticles: articles
  })}</script>`;

  const seoHeadBlock = `    <title>${escapeHtmlText(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(DEFAULT_OG_IMAGE)}" />
${jsonLdTags}
${stateTag}`;

  const renderedMarkup = renderToString(
    React.createElement(PublicBlogArticlePage, { mode: "index", indexArticles: articles })
  );
  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, renderedMarkup);
}

/**
 * Renders crawlable dynamic HTML for a published /blog/:slug article with unique metadata,
 * Open Graph, Twitter cards, BlogPosting + BreadcrumbList (+ optional FAQPage) JSON-LD.
 */
export function renderBlogArticleHtml(
  templateHtml: string,
  article: PublicSeoArticle,
  relatedArticles: PublicSeoArticle[] = []
): string {
  const title = article.seoTitle || article.title;
  const description = article.metaDescription || article.excerpt;
  const canonicalUrl = article.canonicalUrl || getCanonicalUrl(`/blog/${article.slug}`);
  const ogImage = article.featuredImage || DEFAULT_OG_IMAGE;

  const schemas: Record<string, any>[] = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "@id": `${canonicalUrl}#article`,
      headline: article.title,
      name: title,
      description,
      url: canonicalUrl,
      ...(article.featuredImage ? { image: article.featuredImage } : {}),
      ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
      ...(article.updatedAt ? { dateModified: article.updatedAt } : {}),
      ...(article.category ? { articleSection: article.category } : {}),
      author: {
        "@type": "Person",
        name: article.author || "ThreadsWorks"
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
        { "@type": "ListItem", position: 3, name: article.title, item: canonicalUrl }
      ]
    }
  ];

  if (article.faqs && article.faqs.length > 0) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "@id": `${canonicalUrl}#faq`,
      mainEntity: article.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer
        }
      }))
    });
  }

  const jsonLdTags = schemas
    .map((obj, idx) => `    <script type="application/ld+json" id="threadsworks-ld-${idx}">${serializeJsonLd(obj)}</script>`)
    .join("\n");
  const stateTag = `    <script type="application/json" id="threadsworks-blog-state">${serializeJsonLd({
    mode: "article",
    slug: article.slug,
    article,
    relatedArticles
  })}</script>`;

  const articleMetaTags = [
    article.publishedAt
      ? `    <meta property="article:published_time" content="${escapeHtmlAttr(article.publishedAt)}" />`
      : "",
    article.updatedAt
      ? `    <meta property="article:modified_time" content="${escapeHtmlAttr(article.updatedAt)}" />`
      : "",
    `    <meta property="article:author" content="${escapeHtmlAttr(article.author || "ThreadsWorks")}" />`
  ]
    .filter(Boolean)
    .join("\n");

  const seoHeadBlock = `    <title>${escapeHtmlText(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_NAME)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />
${articleMetaTags}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />
${jsonLdTags}
${stateTag}`;

  const renderedMarkup = renderToString(
    React.createElement(PublicBlogArticlePage, {
      mode: "article",
      article,
      relatedArticles
    })
  );
  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, renderedMarkup);
}

/**
 * Renders a proper non-indexable 404 HTML page for missing, draft, unpublished, or archived /blog/:slug URLs.
 */
export function renderBlogNotFoundHtml(templateHtml: string): string {
  const seoHeadBlock = `    <title>Article Not Found | ThreadsWorks</title>
    <meta name="description" content="This article could not be found." />
    <meta name="robots" content="noindex, nofollow" />`;

  const renderedMarkup = renderToString(
    React.createElement(PublicBlogArticlePage, { mode: "not_found" })
  );
  const withHead = injectHeadTags(templateHtml, seoHeadBlock);
  return injectRootContent(withHead, renderedMarkup);
}

/**
 * Renders the clean, non-indexed SPA shell (`dist/app.html`) for authenticated and
 * internal application routes so private dashboards never serve duplicate marketing HTML.
 */
export function renderNoIndexAppShellHtml(templateHtml: string): string {
  const appHeadBlock = `    <title>ThreadsWorks Workspace</title>
    <meta name="description" content="Sign in to your private ThreadsWorks creator workspace." />
    <meta name="robots" content="noindex, nofollow" />`;

  const withHead = injectHeadTags(templateHtml, appHeadBlock);
  return injectRootContent(withHead, "");
}
