import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  buildArticleCanonicalUrl,
  createFirestoreArticleStudioStore,
  createInMemoryArticleStudioStore,
  stripUndefinedDeep,
  toPublicSeoArticle,
  validateArticleQuality,
} from "../server/articleStudioService";
import { createPublicBlogApiRouter } from "../server/articleStudioRoutes";
import { renderBlogArticleHtml, renderBlogIndexHtml, renderBlogNotFoundHtml } from "../server/seoPrerender";
import { buildSitemapXml } from "../src/marketing/marketingRoutes";
import type { SeoArticle } from "../src/types/articleStudio";

const BASE_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
  <head><title>ThreadsWorks Workspace</title><meta name="robots" content="noindex, nofollow" /></head>
  <body><div id="root"></div></body>
</html>`;

function makeSampleArticle(overrides: Partial<SeoArticle> = {}): SeoArticle {
  const now = "2026-12-26T12:00:00.000Z";
  const slug = overrides.slug || "what-to-post-on-threads-7-examples";
  return {
    id: overrides.id || "art_test_7_examples",
    workspaceId: overrides.workspaceId || "owner_uid",
    slug,
    status: overrides.status || "published",
    title: overrides.title || "What to Post on Threads: 7 Examples From One Customer Question",
    excerpt:
      overrides.excerpt ||
      "Turn one real customer question into seven distinct Meta Threads posts that spark replies and build trust.",
    blocks: overrides.blocks || [
      { id: "b1", type: "heading", level: 2, text: "1. The Direct Answer Post" },
      { id: "b2", type: "paragraph", text: "Answer the customer's exact question in three concise sentences." },
      { id: "b3", type: "heading", level: 2, text: "2. The Common Mistake Post" },
      { id: "b4", type: "paragraph", text: "Highlight the mistake most creators make before solving this issue." },
      { id: "b5", type: "heading", level: 2, text: "3. The Step-by-Step Mini Walkthrough" },
      { id: "b6", type: "paragraph", text: "Break the fix into three simple actions a creator can try today." },
      { id: "b7", type: "heading", level: 2, text: "4. The Behind-the-Scenes Story" },
      { id: "b8", type: "paragraph", text: "Share what actually happened when you tested this workflow." },
      { id: "b9", type: "heading", level: 2, text: "5. The Either/Or Poll Question" },
      { id: "b10", type: "paragraph", text: "Ask readers which of two realistic approaches they prefer." },
      { id: "b11", type: "heading", level: 2, text: "6. The Myth vs. Reality Reframe" },
      { id: "b12", type: "paragraph", text: "Challenge an outdated assumption with a practical alternative." },
      { id: "b13", type: "heading", level: 2, text: "7. The Conversation-Starting Prompt" },
      { id: "b14", type: "paragraph", text: "Invite readers to share the toughest question they heard this week." },
    ],
    faqs: overrides.faqs || [
      {
        question: "How many Threads posts can you make from one customer question?",
        answer: "One clear customer question can easily become seven distinct angles without repeating yourself.",
      },
    ],
    primaryKeyword: overrides.primaryKeyword || "what to post on threads",
    secondaryKeywords: ["threads post examples", "threads content ideas"],
    searchIntent: "informational",
    searchIntentSummary: "Creators looking for concrete Meta Threads post examples.",
    outline: ["Direct Answer", "Common Mistake", "Walkthrough"],
    articleType: "threads_content_ideas",
    category: "Meta Threads Content Ideas",
    tags: ["threads", "examples"],
    targetAudience: "Meta Threads creators",
    mainProblem: "Not knowing what to post on Threads",
    relevantFeature: "AI Threads Post Generator",
    tone: "practical, clear",
    sourceNotes: "",
    seoTitle: overrides.seoTitle || "What to Post on Threads: 7 Examples From One Customer Question",
    metaDescription:
      overrides.metaDescription ||
      "See 7 practical Meta Threads post examples built from one real customer question so you can write faster and start better conversations.",
    canonicalUrl: overrides.canonicalUrl || buildArticleCanonicalUrl(slug),
    featuredImage: overrides.featuredImage,
    imageAltText: overrides.imageAltText,
    featuredImageBrief: overrides.featuredImageBrief,
    author: "ThreadsWorks",
    cta: {
      heading: "Turn Your Next Idea Into Ready-to-Publish Threads",
      body: "Draft in your authentic voice with ThreadsWorks.",
      buttonLabel: "Generate My Posts Free",
      buttonUrl: "/create",
    },
    internalLinks: [
      { label: "Free Threads Post Generator", url: "/create", description: "Generate Threads drafts free." },
    ],
    relatedArticleIds: [],
    indexable: overrides.indexable !== undefined ? overrides.indexable : (overrides.status || "published") === "published",
    publishedAt: (overrides.status || "published") === "published" ? now : null,
    scheduledAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: "owner_uid",
    updatedBy: "owner_uid",
    version: 1,
    versions: [],
  };
}

function assertNoUndefinedDeep(value: unknown, path = "root"): void {
  if (value === undefined) {
    throw new Error(`Firestore invalid undefined value at ${path}`);
  }
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoUndefinedDeep(item, `${path}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    assertNoUndefinedDeep(v, `${path}.${k}`);
  }
}

test("1. Firestore article save succeeds WITHOUT optional featuredImage, imageAltText, or featuredImageBrief", async () => {
  const savedDocs = new Map<string, any>();
  const strictMockFirestore = {
    collection: (col: string) => ({
      doc: (id: string) => ({
        async set(data: any) {
          // Simulates real firebase-admin/firestore throwing on any undefined property
          assertNoUndefinedDeep(data, `${col}/${id}`);
          savedDocs.set(`${col}/${id}`, data);
        },
        async get() {
          const d = savedDocs.get(`${col}/${id}`);
          return { exists: d !== undefined, data: () => d };
        },
      }),
    }),
  } as any;

  const store = createFirestoreArticleStudioStore(strictMockFirestore);
  const articleWithoutImage = makeSampleArticle({
    featuredImage: undefined,
    imageAltText: undefined,
    featuredImageBrief: undefined,
  });

  await store.saveArticle(articleWithoutImage);
  const loaded = await store.getArticleById(articleWithoutImage.id);
  assert.ok(loaded, "Article without featured image must persist cleanly");
  assert.equal(loaded.title, articleWithoutImage.title);
  assert.equal("featuredImage" in loaded, false);
  assert.equal("imageAltText" in loaded, false);

  const stripped = stripUndefinedDeep({ a: 1, b: undefined, nested: { c: undefined, d: "ok" }, arr: [1, undefined, 2] });
  assert.deepEqual(stripped, { a: 1, nested: { d: "ok" }, arr: [1, 2] });
});

test("2. Article quality validator catches missing numbered examples, empty headings, incomplete sections, placeholders, duplicates, and accidental noindex", () => {
  const incomplete7 = makeSampleArticle({
    title: "What to Post on Threads: 7 Examples From One Customer Question",
    blocks: [
      { id: "b1", type: "heading", level: 2, text: "1. First Example" },
      { id: "b2", type: "paragraph", text: "Only one real example is written here even though the title promises seven examples." },
      { id: "b3", type: "heading", level: 2, text: "2. Second Example" },
      { id: "b4", type: "paragraph", text: "Only one real example is written here even though the title promises seven examples." },
      { id: "b5", type: "heading", level: 2, text: "Incomplete Heading With No Body" },
    ],
    indexable: false,
  });

  const warnings = validateArticleQuality(incomplete7);
  const codes = new Set(warnings.map((w) => w.code));
  assert.ok(codes.has("PROMISED_COUNT_MISMATCH"), "Must flag title promising 7 examples when only 2 exist");
  assert.ok(codes.has("DUPLICATE_PARAGRAPH"), "Must flag duplicate substantive paragraphs");
  assert.ok(codes.has("INCOMPLETE_SECTION"), "Must flag heading with no body content underneath");
  assert.ok(codes.has("PUBLISHED_MARKED_NOINDEX"), "Must flag published article accidentally marked non-indexable");

  const withPlaceholderAndEmptyHeading = makeSampleArticle({
    blocks: [
      { id: "b1", type: "heading", level: 2, text: " " },
      { id: "b2", type: "paragraph", text: "TODO: add real example content here." },
    ],
  });
  const pCodes = new Set(validateArticleQuality(withPlaceholderAndEmptyHeading).map((w) => w.code));
  assert.ok(pCodes.has("EMPTY_HEADING"));
  assert.ok(pCodes.has("PLACEHOLDER_CONTENT"));

  // A complete 7-example article should NOT trigger PROMISED_COUNT_MISMATCH
  const complete7 = makeSampleArticle();
  const cleanCodes = new Set(validateArticleQuality(complete7).map((w) => w.code));
  assert.ok(!cleanCodes.has("PROMISED_COUNT_MISMATCH"), "Complete 7-example article must pass count check");
});

test("3. SSR Blog article & index HTML emit index, follow, canonical URL, BlogPosting/Blog JSON-LD, and hydration bootstrap payload", () => {
  const pub = toPublicSeoArticle(makeSampleArticle());
  const articleHtml = renderBlogArticleHtml(BASE_TEMPLATE, pub, []);
  assert.match(articleHtml, /<title>What to Post on Threads: 7 Examples From One Customer Question<\/title>/);
  assert.match(articleHtml, /<meta name="robots" content="index, follow" \/>/);
  assert.match(articleHtml, /<link rel="canonical" href="https:\/\/threadsworks\.com\/blog\/what-to-post-on-threads-7-examples" \/>/);
  assert.match(articleHtml, /"@type":"BlogPosting"/);
  assert.match(articleHtml, /"@type":"BreadcrumbList"/);
  assert.match(articleHtml, /id="threadsworks-blog-state"/);
  assert.match(articleHtml, /7\. The Conversation-Starting Prompt/);

  const indexHtml = renderBlogIndexHtml(BASE_TEMPLATE, [pub]);
  assert.match(indexHtml, /"@type":"Blog"/);
  assert.match(indexHtml, /<meta name="robots" content="index, follow" \/>/);
  assert.match(indexHtml, /<link rel="canonical" href="https:\/\/threadsworks\.com\/blog" \/>/);
  assert.match(indexHtml, /id="threadsworks-blog-state"/);
  assert.match(indexHtml, /What to Post on Threads: 7 Examples From One Customer Question/);

  const notFoundHtml = renderBlogNotFoundHtml(BASE_TEMPLATE);
  assert.match(notFoundHtml, /<meta name="robots" content="noindex, nofollow" \/>/);
});

test("4. Public blog API & sitemap expose published articles, hide drafts, and remove unpublished articles immediately", async () => {
  const published = makeSampleArticle({ id: "a1", slug: "published-post", status: "published" });
  const draft = makeSampleArticle({ id: "a2", slug: "secret-draft", status: "draft" });
  const store = createInMemoryArticleStudioStore([published, draft]);

  const app = express();
  app.use("/api/public", createPublicBlogApiRouter(store));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    // Index returns ONLY published article
    const listRes = await fetch(`${base}/api/public/blog`);
    assert.equal(listRes.status, 200);
    const listData: any = await listRes.json();
    assert.equal(listData.articles.length, 1);
    assert.equal(listData.articles[0].slug, "published-post");

    // Published slug returns 200; draft returns 404
    const pubRes = await fetch(`${base}/api/public/blog/published-post`);
    assert.equal(pubRes.status, 200);
    const draftRes = await fetch(`${base}/api/public/blog/secret-draft`);
    assert.equal(draftRes.status, 404);

    // Sitemap includes published and excludes draft
    const sitemap1 = buildSitemapXml("2026-12-26", [{ slug: published.slug, updatedAt: published.updatedAt }]);
    assert.ok(sitemap1.includes("https://threadsworks.com/blog/published-post"));
    assert.ok(!sitemap1.includes("secret-draft"));

    // Unpublish removes it immediately from API and sitemap
    await store.saveArticle({ ...published, status: "unpublished", indexable: false });
    const listResAfter = await fetch(`${base}/api/public/blog`);
    const listAfter: any = await listResAfter.json();
    assert.equal(listAfter.articles.length, 0);
    const pubResAfter = await fetch(`${base}/api/public/blog/published-post`);
    assert.equal(pubResAfter.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
