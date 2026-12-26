import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  buildArticleCanonicalUrl,
  createInMemoryArticleStudioStore,
  ensureUniqueSlug,
  runDueArticlePublishingSweep,
  sanitizeArticleSlug,
  toPublicSeoArticle,
  validateArticleQuality
} from "../server/articleStudioService";
import {
  createArticleStudioRouter,
  createPublicBlogApiRouter
} from "../server/articleStudioRoutes";
import {
  renderBlogArticleHtml,
  renderBlogIndexHtml,
  renderBlogNotFoundHtml
} from "../server/seoPrerender";
import { buildRobotsTxt, buildSitemapXml } from "../src/marketing/marketingRoutes";
import type { SeoArticle } from "../src/types/articleStudio";

const BASE_TEMPLATE = `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Placeholder</title></head>
  <body><div id="root"></div></body>
</html>`;

// -----------------------------------------------------------------------------
// 1. Unit Tests: Slug Sanitization, Uniqueness, Quality Warnings & Broken Links
// -----------------------------------------------------------------------------
test("sanitizeArticleSlug and ensureUniqueSlug enforce safe, unique slugs and block reserved paths", () => {
  assert.equal(sanitizeArticleSlug("How to Grow on Threads!! (2026)"), "how-to-grow-on-threads-2026");
  assert.equal(sanitizeArticleSlug("admin"), "admin-guide");
  assert.equal(
    ensureUniqueSlug("threads-growth", [
      { id: "a1", slug: "threads-growth" },
      { id: "a2", slug: "threads-growth-2" }
    ]),
    "threads-growth-3"
  );
});

test("validateArticleQuality catches broken internal links, missing alt text, unsupported claims, and draft-marked-indexable without arbitrary scores", () => {
  const now = new Date().toISOString();
  const flawedDraft: SeoArticle = {
    id: "art-1",
    workspaceId: "threadsworks_main",
    slug: "my-draft",
    status: "draft",
    title: "Cross-posting to LinkedIn and Twitter Guide",
    excerpt: "",
    blocks: [
      { id: "b1", type: "paragraph", text: "ThreadsWorks offers cross-posting to LinkedIn and guarantees #1 rankings." },
      { id: "b2", type: "image", url: "https://threadsworks.com/og-image.png", alt: "" }
    ],
    faqs: [],
    primaryKeyword: "",
    secondaryKeywords: [],
    searchIntent: "informational",
    articleType: "evergreen_guide",
    category: "Guides",
    tags: [],
    seoTitle: "Short",
    metaDescription: "",
    canonicalUrl: buildArticleCanonicalUrl("my-draft"),
    featuredImage: "https://threadsworks.com/og-image.png",
    imageAltText: "",
    author: "Douglas",
    cta: { heading: "", body: "", buttonLabel: "", buttonUrl: "/nonexistent-broken-page" },
    internalLinks: [{ label: "Broken Link", url: "/does-not-exist-anywhere" }],
    relatedArticleIds: [],
    indexable: true, // Illegal for draft!
    createdAt: now,
    updatedAt: now,
    version: 1,
    createdBy: "owner-uid",
    updatedBy: "owner-uid"
  };

  const warnings = validateArticleQuality(flawedDraft, []);
  const codes = new Set(warnings.map((w) => w.code));
  assert.ok(codes.has("MISSING_PRIMARY_KEYWORD"));
  assert.ok(codes.has("MISSING_META_DESCRIPTION"));
  assert.ok(codes.has("MISSING_IMAGE_ALT"));
  assert.ok(codes.has("BROKEN_INTERNAL_LINKS"));
  assert.ok(codes.has("UNSUPPORTED_PRODUCT_CLAIMS"));
  assert.ok(codes.has("DRAFT_MARKED_INDEXABLE"));
});

// -----------------------------------------------------------------------------
// 2. Unit Tests: SSR Metadata, JSON-LD, 404 Not-Found & Dynamic Sitemap
// -----------------------------------------------------------------------------
test("renderBlogArticleHtml, renderBlogIndexHtml, renderBlogNotFoundHtml, and buildSitemapXml produce crawlable SEO HTML and exclude drafts", () => {
  const now = "2026-12-24T18:00:00.000Z";
  const publishedArt: SeoArticle = {
    id: "art-pub",
    workspaceId: "threadsworks_main",
    slug: "threads-daily-routine",
    status: "published",
    title: "A Practical 15-Minute Daily Threads Routine",
    excerpt: "Stay consistent on Meta Threads in 15 minutes a day with batching and focused replies.",
    blocks: [
      { id: "b1", type: "heading", level: 2, text: "Why Short Daily Windows Win" },
      { id: "b2", type: "paragraph", text: "Batch your posts once a week and spend 15 minutes replying daily." }
    ],
    faqs: [{ question: "How many posts per day should I schedule?", answer: "Start with 1 to 2 clear posts per day." }],
    primaryKeyword: "daily threads routine",
    secondaryKeywords: ["threads consistency"],
    searchIntent: "informational",
    articleType: "how_to",
    category: "Meta Threads Guides",
    tags: ["consistency"],
    seoTitle: "15-Minute Daily Meta Threads Routine | ThreadsWorks",
    metaDescription: "Stay consistent on Meta Threads in 15 minutes a day using weekly batching and focused replies.",
    canonicalUrl: "https://threadsworks.com/blog/threads-daily-routine",
    author: "Douglas Cecil Henke",
    cta: {
      heading: "Draft your week in minutes",
      body: "Try the Free Threads Post Generator.",
      buttonLabel: "Generate My Posts Free",
      buttonUrl: "/create"
    },
    internalLinks: [{ label: "Free Post Generator", url: "/create" }],
    relatedArticleIds: [],
    indexable: true,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    version: 1,
    createdBy: "owner-uid",
    updatedBy: "owner-uid",
    sourceNotes: "PRIVATE_INTERNAL_NOTES_NEVER_EXPOSE"
  };

  const pubDto = toPublicSeoArticle(publishedArt);
  assert.equal((pubDto as any).sourceNotes, undefined, "Public DTO must never leak private sourceNotes");
  assert.equal((pubDto as any).createdBy, undefined, "Public DTO must never leak createdBy");

  const html = renderBlogArticleHtml(BASE_TEMPLATE, pubDto, []);
  assert.match(html, /<title>15-Minute Daily Meta Threads Routine \| ThreadsWorks<\/title>/);
  assert.match(html, /<meta name="robots" content="index, follow" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/threadsworks\.com\/blog\/threads-daily-routine" \/>/);
  assert.match(html, /"@type":"BlogPosting"/);
  assert.match(html, /"@type":"BreadcrumbList"/);
  assert.match(html, /"@type":"FAQPage"/);
  assert.ok(!html.includes("PRIVATE_INTERNAL_NOTES_NEVER_EXPOSE"));

  const indexHtml = renderBlogIndexHtml(BASE_TEMPLATE, [pubDto]);
  assert.match(indexHtml, /\/blog\/threads-daily-routine/);

  const notFoundHtml = renderBlogNotFoundHtml(BASE_TEMPLATE);
  assert.match(notFoundHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.match(notFoundHtml, /Article Not Found/);

  const sitemap = buildSitemapXml("2026-12-24", [{ slug: publishedArt.slug, updatedAt: now }]);
  assert.ok(sitemap.includes("<loc>https://threadsworks.com/blog</loc>"));
  assert.ok(sitemap.includes("<loc>https://threadsworks.com/blog/threads-daily-routine</loc>"));
  assert.ok(!sitemap.includes("/article-generator"));
  assert.ok(!sitemap.includes("/dashboard/content"));

  const robots = buildRobotsTxt();
  assert.ok(robots.includes("Disallow: /article-generator"));
  assert.ok(robots.includes("Disallow: /dashboard/content"));
});

// -----------------------------------------------------------------------------
// 3. Integration Tests: Auth, Drafts, Publish/Unpublish, Schedule Sweep, Repurpose, Public 404
// -----------------------------------------------------------------------------
test("Article Studio & Public Blog API integration: creation, draft saving, owner-only publish/unpublish/schedule, 404 for drafts, and Repurpose to Threads", async () => {
  const store = createInMemoryArticleStudioStore();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/article-studio",
    createArticleStudioRouter(null, null, {
      store,
      verifyToken: async (token) => {
        if (token === "owner-token") return { uid: "owner-uid", email: "owner@threadsworks.com", name: "Douglas" };
        if (token === "member-token") return { uid: "member-uid", email: "member@example.com", name: "Alex" };
        return null;
      },
      isOwnerAdmin: async (uid) => uid === "owner-uid",
      generateDraft: async (brief) => ({
        searchIntentSummary: "Readers want a clear repeatable way to write Meta Threads posts.",
        outline: ["Why consistency stalls", "The 3-step batching method", "How to schedule free"],
        title: brief.workingTitle || `Practical Guide to ${brief.primaryKeyword}`,
        slug: sanitizeArticleSlug(brief.primaryKeyword),
        excerpt: "A clear, practical guide built specifically for Meta Threads creators.",
        seoTitle: `Guide to ${brief.primaryKeyword} | ThreadsWorks`,
        metaDescription: "Learn a clear, practical workflow for Meta Threads creators without generic AI filler or complicated tools.",
        secondaryKeywords: ["meta threads", "threads writing"],
        blocks: [
          { id: "b1", type: "heading", level: 2, text: "Start With One Concrete Problem" },
          { id: "b2", type: "paragraph", text: "Pick one question your audience already asks and explain the solution step by step." }
        ],
        faqs: [{ question: "Can I schedule posts free?", answer: "Yes, ThreadsWorks Free includes up to 5 scheduled Threads posts per day." }],
        internalLinks: [{ label: "Free Post Generator", url: "/create", description: "Try the AI post writer free." }],
        cta: {
          heading: "Try the Free Threads Post Generator",
          body: "Turn one idea into ready-to-edit Threads drafts.",
          buttonLabel: "Generate My Posts Free",
          buttonUrl: "/create"
        },
        featuredImageBrief: "Clean minimalist creator workspace with mobile phone showing Threads drafts."
      }),
      repurposeToThreads: async (article) => ({
        threadSeries: [
          `1/3 Here is the core lesson from "${article.title}".`,
          "2/3 Focus on one specific problem per post.",
          "3/3 Schedule ahead so you can spend 10 minutes replying."
        ],
        promotionalPost: `Just published a practical breakdown on ${article.primaryKeyword}. Read it at ${article.canonicalUrl}`,
        conversationStarter: `What is the hardest part of ${article.primaryKeyword} for you right now?`,
        weeklyPlan: [
          { day: "Mon", angle: "Core Lesson", draft: "Start with one clear problem your audience asks about." }
        ]
      })
    })
  );
  app.use("/api/public", createPublicBlogApiRouter(store));

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated studio access rejected (401)
    const unauth = await fetch(`${base}/api/article-studio/articles`);
    assert.equal(unauth.status, 401);

    // 2. Non-owner member can generate & save a draft, but CANNOT publish (403)
    const memberGenRes = await fetch(`${base}/api/article-studio/generate`, {
      method: "POST",
      headers: { Authorization: "Bearer member-token", "Content-Type": "application/json" },
      body: JSON.stringify({ primaryKeyword: "threads writing routine", articleType: "how_to", searchIntent: "informational" })
    });
    assert.equal(memberGenRes.status, 200);
    const memberArt = ((await memberGenRes.json()) as any).article;
    assert.equal(memberArt.status, "draft");
    assert.equal(memberArt.indexable, false);

    // Draft is NOT visible on public blog API (404)
    const publicDraftRes = await fetch(`${base}/api/public/blog/${memberArt.slug}`);
    assert.equal(publicDraftRes.status, 404);

    // Non-owner publish attempt blocked with 403
    const memberPubRes = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer member-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true })
    });
    assert.equal(memberPubRes.status, 403);

    // 3. Owner requires confirmation to publish (400 without confirmed: true)
    const unconfirmedPub = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer owner-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: false })
    });
    assert.equal(unconfirmedPub.status, 400);

    // 4. Owner publishes article -> immediately live on /api/public/blog/:slug
    const ownerPubRes = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/publish`, {
      method: "POST",
      headers: { Authorization: "Bearer owner-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true })
    });
    assert.equal(ownerPubRes.status, 200);
    const pubBody: any = await ownerPubRes.json();
    assert.equal(pubBody.article.status, "published");
    assert.equal(pubBody.article.indexable, true);

    const publicLiveRes = await fetch(`${base}/api/public/blog/${memberArt.slug}`);
    assert.equal(publicLiveRes.status, 200);
    const publicLiveBody: any = await publicLiveRes.json();
    assert.equal(publicLiveBody.article.slug, memberArt.slug);
    assert.equal(publicLiveBody.article.createdBy, undefined);

    // 5. Repurpose to Threads works
    const repurposeRes = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/repurpose`, {
      method: "POST",
      headers: { Authorization: "Bearer owner-token" }
    });
    assert.equal(repurposeRes.status, 200);
    const repurposeBody: any = await repurposeRes.json();
    assert.equal(repurposeBody.repurposed.threadSeries.length, 3);
    assert.ok(repurposeBody.repurposed.promotionalPost.length > 10);
    assert.ok(repurposeBody.repurposed.conversationStarter.length > 10);

    // 6. Owner unpublishes article -> immediately returns 404 publicly
    const unpubRes = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/unpublish`, {
      method: "POST",
      headers: { Authorization: "Bearer owner-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true })
    });
    assert.equal(unpubRes.status, 200);
    const afterUnpubPublic = await fetch(`${base}/api/public/blog/${memberArt.slug}`);
    assert.equal(afterUnpubPublic.status, 404);

    // 7. Scheduled publication promotion sweep promotes due articles automatically
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const schedRes = await fetch(`${base}/api/article-studio/articles/${memberArt.id}/schedule`, {
      method: "POST",
      headers: { Authorization: "Bearer owner-token", "Content-Type": "application/json" },
      body: JSON.stringify({ scheduledAt: pastIso })
    });
    assert.equal(schedRes.status, 200);

    const promoted = await runDueArticlePublishingSweep(store);
    assert.equal(promoted.length, 1);
    assert.equal(promoted[0].status, "published");

    const afterSweepPublic = await fetch(`${base}/api/public/blog/${memberArt.slug}`);
    assert.equal(afterSweepPublic.status, 200);

    // 8. Missing slug returns 404
    const missingRes = await fetch(`${base}/api/public/blog/non-existent-slug-xyz`);
    assert.equal(missingRes.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
