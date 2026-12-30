/**
 * Express Routers for ThreadsWorks Article Generator & Public Blog API
 *
 * Security & Permissions (V1):
 * - Studio API (/api/article-studio/*) requires a verified Firebase Bearer token.
 * - Authenticated users can create, generate, edit, save, duplicate, preview, and repurpose their own drafts.
 * - ONLY verified owner/admin (`hasOwnerEntitlement(uid)`) can publish, schedule, unpublish,
 *   archive, or edit published articles on the main ThreadsWorks domain.
 * - Public API (/api/public/blog*) returns strictly `published` articles sanitized via `toPublicSeoArticle`.
 * - Duplicate concurrent publish requests are prevented via an in-flight article lock.
 */

import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { hasOwnerEntitlement } from "./ownerEntitlement";
import {
  ArticleStudioAccessError,
  ArticleStudioValidationError,
  buildArticleCanonicalUrl,
  buildVersionSnapshot,
  createFirestoreArticleStudioStore,
  createInMemoryArticleStudioStore,
  ensureUniqueSlug,
  generateSeoArticleDraft,
  improveArticleBlockWithAI,
  normalizeArticleType,
  normalizeSearchIntent,
  regenerateArticleMetadataWithAI,
  repurposeArticleToThreadsWithAI,
  runDueArticlePublishingSweep,
  sanitizeArticleBlocks,
  sanitizeArticleFaqs,
  sanitizeArticleSlug,
  sanitizeCta,
  sanitizeInternalLinks,
  sanitizeSafeUrl,
  stripUnsafeHtml,
  toPublicSeoArticle,
  validateArticleQuality,
  type ArticleStudioStore,
  type SectionImproveAction
} from "./articleStudioService";
import type { SeoArticle } from "../src/types/articleStudio";
import type { ArticleToAudioService } from "./articleToAudioService";

export interface ArticleStudioRouterOptions {
  store?: ArticleStudioStore;
  audioService?: ArticleToAudioService;
  verifyToken?: (token: string) => Promise<{ uid: string; email?: string; name?: string } | null>;
  isOwnerAdmin?: (uid: string) => Promise<boolean>;
  generateDraft?: typeof generateSeoArticleDraft;
  improveBlock?: typeof improveArticleBlockWithAI;
  regenerateMetadata?: typeof regenerateArticleMetadataWithAI;
  repurposeToThreads?: typeof repurposeArticleToThreadsWithAI;
}

export function createArticleStudioRouter(
  db: Firestore | null,
  auth: Auth | null,
  options: ArticleStudioRouterOptions = {}
) {
  const router = express.Router();
  const store: ArticleStudioStore =
    options.store || (db ? createFirestoreArticleStudioStore(db) : createInMemoryArticleStudioStore());

  const verifyTokenFn =
    options.verifyToken ||
    (async (token: string) => {
      if (!auth) return null;
      try {
        const decoded = await auth.verifyIdToken(token);
        return { uid: decoded.uid, email: decoded.email, name: decoded.name };
      } catch {
        return null;
      }
    });

  const isOwnerFn = options.isOwnerAdmin || ((uid: string) => hasOwnerEntitlement(uid));
  const generateDraftFn = options.generateDraft || generateSeoArticleDraft;
  const improveBlockFn = options.improveBlock || improveArticleBlockWithAI;
  const regenerateMetadataFn = options.regenerateMetadata || regenerateArticleMetadataWithAI;
  const repurposeFn = options.repurposeToThreads || repurposeArticleToThreadsWithAI;

  const publishingInFlight = new Set<string>();

  async function requireAuth(req: Request, res: Response) {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      res.status(401).json({ error: "Authentication required." });
      return null;
    }
    const decoded = await verifyTokenFn(token);
    if (!decoded?.uid) {
      res.status(401).json({ error: "Invalid or expired authentication token." });
      return null;
    }
    const isOwner = await isOwnerFn(decoded.uid);
    return { ...decoded, isOwner };
  }

  function assertCanAccessArticle(article: SeoArticle, user: { uid: string; isOwner: boolean }) {
    if (user.isOwner) return;
    if (article.createdBy !== user.uid) {
      throw new ArticleStudioAccessError("You do not have permission to access this article.");
    }
  }

  function handleRouteError(res: Response, err: any, fallbackMessage: string) {
    if (err instanceof ArticleStudioAccessError) {
      return res.status(403).json({ error: err.message });
    }
    if (err instanceof ArticleStudioValidationError) {
      return res.status(400).json({ error: err.message });
    }
    console.warn("[ArticleStudio Route Error]:", err?.message || err);
    return res.status(500).json({ error: fallbackMessage });
  }

  // GET /api/article-studio/articles
  router.get("/articles", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      await runDueArticlePublishingSweep(store);
      const all = await store.listArticles();
      const visible = user.isOwner ? all : all.filter((a) => a.createdBy === user.uid);

      const statusFilter = String(req.query.status || "all").toLowerCase();
      const search = String(req.query.q || "").trim().toLowerCase();
      const sort = String(req.query.sort || "updatedAt");

      let filtered = visible;
      if (statusFilter && statusFilter !== "all") {
        filtered = filtered.filter((a) => a.status === statusFilter);
      }
      if (search) {
        filtered = filtered.filter(
          (a) =>
            a.title.toLowerCase().includes(search) ||
            a.primaryKeyword.toLowerCase().includes(search) ||
            a.slug.toLowerCase().includes(search) ||
            a.category.toLowerCase().includes(search)
        );
      }

      filtered.sort((a, b) => {
        if (sort === "createdAt") return (b.createdAt || "").localeCompare(a.createdAt || "");
        if (sort === "publishedAt") return (b.publishedAt || "").localeCompare(a.publishedAt || "");
        return (b.updatedAt || "").localeCompare(a.updatedAt || "");
      });

      return res.json({
        articles: filtered,
        canPublish: user.isOwner
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not load article library.");
    }
  });

  // POST /api/article-studio/articles — Create a new draft
  router.post("/articles", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const body = req.body || {};
      const existing = await store.listArticles();
      const title = stripUnsafeHtml(body.title || body.workingTitle || body.primaryKeyword || "Untitled SEO Article", 160);
      const primaryKeyword = stripUnsafeHtml(body.primaryKeyword || "", 120);
      const slug = ensureUniqueSlug(body.slug || title, existing);
      const now = new Date().toISOString();

      const article: SeoArticle = {
        id: `art_${crypto.randomUUID().slice(0, 12)}`,
        workspaceId: "threadsworks_main",
        slug,
        status: "draft",
        title,
        excerpt: stripUnsafeHtml(body.excerpt || "", 360),
        blocks: sanitizeArticleBlocks(body.blocks),
        faqs: sanitizeArticleFaqs(body.faqs),
        primaryKeyword,
        secondaryKeywords: Array.isArray(body.secondaryKeywords)
          ? body.secondaryKeywords.map((k: unknown) => stripUnsafeHtml(k, 60)).filter(Boolean).slice(0, 10)
          : [],
        searchIntent: normalizeSearchIntent(body.searchIntent),
        searchIntentSummary: stripUnsafeHtml(body.searchIntentSummary || "", 400),
        outline: Array.isArray(body.outline)
          ? body.outline.map((x: unknown) => stripUnsafeHtml(x, 160)).filter(Boolean).slice(0, 12)
          : [],
        articleType: normalizeArticleType(body.articleType),
        category: stripUnsafeHtml(body.category || "Meta Threads Guides", 60),
        tags: Array.isArray(body.tags)
          ? body.tags.map((t: unknown) => stripUnsafeHtml(t, 40)).filter(Boolean).slice(0, 10)
          : [],
        targetAudience: stripUnsafeHtml(body.targetAudience || "", 200),
        mainProblem: stripUnsafeHtml(body.mainProblem || "", 300),
        relevantFeature: stripUnsafeHtml(body.relevantFeature || "/create", 120),
        tone: stripUnsafeHtml(body.tone || "Practical, direct, human", 140),
        sourceNotes: stripUnsafeHtml(body.sourceNotes || "", 2000),
        seoTitle: stripUnsafeHtml(body.seoTitle || title, 68),
        metaDescription: stripUnsafeHtml(body.metaDescription || body.excerpt || "", 165),
        canonicalUrl: buildArticleCanonicalUrl(slug),
        featuredImage: sanitizeSafeUrl(body.featuredImage) || undefined,
        imageAltText: stripUnsafeHtml(body.imageAltText || "", 220) || undefined,
        featuredImageBrief: stripUnsafeHtml(body.featuredImageBrief || "", 400) || undefined,
        author: stripUnsafeHtml(body.author || user.name || "Douglas Cecil Henke", 80),
        cta: sanitizeCta(
          body.cta || {
            heading: "Turn one idea into a week of Threads posts",
            body: "Try the Free Threads Post Generator on ThreadsWorks—no signup required.",
            buttonLabel: "Generate My Posts Free",
            buttonUrl: "/create"
          }
        ),
        internalLinks: sanitizeInternalLinks(body.internalLinks),
        relatedArticleIds: Array.isArray(body.relatedArticleIds)
          ? body.relatedArticleIds.map((id: unknown) => String(id)).slice(0, 6)
          : [],
        indexable: false,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
        unpublishedAt: null,
        archivedAt: null,
        scheduledAt: null,
        version: 1,
        versions: [],
        createdBy: user.uid,
        updatedBy: user.uid
      };

      await store.saveArticle(article);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: article.id,
        slug: article.slug,
        action: "create",
        actorUid: user.uid,
        timestamp: now
      });

      const warnings = validateArticleQuality(article, existing);
      return res.status(201).json({ article, warnings, canPublish: user.isOwner });
    } catch (err) {
      return handleRouteError(res, err, "Could not create article draft.");
    }
  });

  // GET /api/article-studio/articles/:id
  router.get("/articles/:id", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      await runDueArticlePublishingSweep(store);
      const article = await store.getArticleById(req.params.id);
      if (!article) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(article, user);

      const all = await store.listArticles();
      const warnings = validateArticleQuality(article, all);
      return res.json({ article, warnings, canPublish: user.isOwner });
    } catch (err) {
      return handleRouteError(res, err, "Could not load article.");
    }
  });

  // PUT /api/article-studio/articles/:id — Save / autosave edits
  router.put("/articles/:id", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      if (existing.status === "published" && !user.isOwner) {
        throw new ArticleStudioAccessError("Only owners/admins can update a published article.");
      }

      const body = req.body || {};
      const all = await store.listArticles();

      let nextSlug = existing.slug;
      if (typeof body.slug === "string" && body.slug.trim()) {
        const sanitized = sanitizeArticleSlug(body.slug);
        if (!sanitized) {
          throw new ArticleStudioValidationError("Slug must contain letters or numbers.");
        }
        const collision = all.find((a) => a.id !== existing.id && a.slug === sanitized);
        if (collision) {
          throw new ArticleStudioValidationError(`Slug "${sanitized}" is already in use.`);
        }
        nextSlug = sanitized;
      }

      const now = new Date().toISOString();
      const createSnapshot = body.createVersionSnapshot !== false;
      const nextVersions = createSnapshot
        ? [buildVersionSnapshot(existing, user.uid), ...(existing.versions || [])].slice(0, 10)
        : existing.versions || [];

      // Non-owner can only keep status in draft or review
      let nextStatus = existing.status;
      if (body.status === "draft" || body.status === "review") {
        if (existing.status !== "published") nextStatus = body.status;
      }

      // Optional publication date update for owner on published articles
      let nextPublishedAt = existing.publishedAt ?? null;
      if (user.isOwner && typeof body.publishedAt === "string" && body.publishedAt.trim()) {
        const parsedDate = new Date(body.publishedAt);
        if (Number.isFinite(parsedDate.getTime())) {
          nextPublishedAt = parsedDate.toISOString();
        }
      }

      const updated: SeoArticle = {
        ...existing,
        slug: nextSlug,
        status: nextStatus,
        title: body.title !== undefined ? stripUnsafeHtml(body.title, 160) : existing.title,
        excerpt: body.excerpt !== undefined ? stripUnsafeHtml(body.excerpt, 360) : existing.excerpt,
        blocks: body.blocks !== undefined ? sanitizeArticleBlocks(body.blocks) : existing.blocks,
        faqs: body.faqs !== undefined ? sanitizeArticleFaqs(body.faqs) : existing.faqs,
        primaryKeyword: body.primaryKeyword !== undefined ? stripUnsafeHtml(body.primaryKeyword, 120) : existing.primaryKeyword,
        secondaryKeywords:
          body.secondaryKeywords !== undefined
            ? (Array.isArray(body.secondaryKeywords) ? body.secondaryKeywords : [])
                .map((k: unknown) => stripUnsafeHtml(k, 60))
                .filter(Boolean)
                .slice(0, 10)
            : existing.secondaryKeywords,
        searchIntent: body.searchIntent !== undefined ? normalizeSearchIntent(body.searchIntent) : existing.searchIntent,
        searchIntentSummary:
          body.searchIntentSummary !== undefined
            ? stripUnsafeHtml(body.searchIntentSummary, 400)
            : existing.searchIntentSummary,
        outline:
          body.outline !== undefined
            ? (Array.isArray(body.outline) ? body.outline : [])
                .map((x: unknown) => stripUnsafeHtml(x, 160))
                .filter(Boolean)
                .slice(0, 12)
            : existing.outline,
        articleType: body.articleType !== undefined ? normalizeArticleType(body.articleType) : existing.articleType,
        category: body.category !== undefined ? stripUnsafeHtml(body.category, 60) : existing.category,
        tags:
          body.tags !== undefined
            ? (Array.isArray(body.tags) ? body.tags : [])
                .map((t: unknown) => stripUnsafeHtml(t, 40))
                .filter(Boolean)
                .slice(0, 10)
            : existing.tags,
        targetAudience: body.targetAudience !== undefined ? stripUnsafeHtml(body.targetAudience, 200) : existing.targetAudience,
        mainProblem: body.mainProblem !== undefined ? stripUnsafeHtml(body.mainProblem, 300) : existing.mainProblem,
        relevantFeature: body.relevantFeature !== undefined ? stripUnsafeHtml(body.relevantFeature, 120) : existing.relevantFeature,
        tone: body.tone !== undefined ? stripUnsafeHtml(body.tone, 140) : existing.tone,
        sourceNotes: body.sourceNotes !== undefined ? stripUnsafeHtml(body.sourceNotes, 2000) : existing.sourceNotes,
        seoTitle: body.seoTitle !== undefined ? stripUnsafeHtml(body.seoTitle, 70) : existing.seoTitle,
        metaDescription: body.metaDescription !== undefined ? stripUnsafeHtml(body.metaDescription, 170) : existing.metaDescription,
        canonicalUrl:
          body.canonicalUrl !== undefined
            ? sanitizeSafeUrl(body.canonicalUrl) || buildArticleCanonicalUrl(nextSlug)
            : buildArticleCanonicalUrl(nextSlug),
        featuredImage: body.featuredImage !== undefined ? sanitizeSafeUrl(body.featuredImage) || undefined : existing.featuredImage,
        imageAltText: body.imageAltText !== undefined ? stripUnsafeHtml(body.imageAltText, 220) || undefined : existing.imageAltText,
        featuredImageBrief:
          body.featuredImageBrief !== undefined
            ? stripUnsafeHtml(body.featuredImageBrief, 400) || undefined
            : existing.featuredImageBrief,
        author: body.author !== undefined ? stripUnsafeHtml(body.author, 80) : existing.author,
        cta: body.cta !== undefined ? sanitizeCta(body.cta) : existing.cta,
        internalLinks: body.internalLinks !== undefined ? sanitizeInternalLinks(body.internalLinks) : existing.internalLinks,
        relatedArticleIds:
          body.relatedArticleIds !== undefined
            ? (Array.isArray(body.relatedArticleIds) ? body.relatedArticleIds : []).map((x: unknown) => String(x)).slice(0, 6)
            : existing.relatedArticleIds,
        // Strictly prevent drafts from becoming indexable
        indexable: nextStatus === "published",
        publishedAt: nextPublishedAt,
        updatedAt: now,
        updatedBy: user.uid,
        version: existing.version + (createSnapshot ? 1 : 0),
        versions: nextVersions
      };

      await store.saveArticle(updated);
      if (createSnapshot) {
        await store.logEvent({
          id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
          articleId: updated.id,
          slug: updated.slug,
          action: "update",
          actorUid: user.uid,
          timestamp: now,
          details: { version: updated.version, status: updated.status }
        });
      }

      const warnings = validateArticleQuality(updated, all);
      return res.json({ article: updated, warnings });
    } catch (err) {
      return handleRouteError(res, err, "Could not save article changes.");
    }
  });

  // POST /api/article-studio/generate — Generate full AI draft (preserves existing draft on failure!)
  router.post("/generate", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const body = req.body || {};
      const primaryKeyword = stripUnsafeHtml(body.primaryKeyword || "", 120);
      if (primaryKeyword.length < 3) {
        throw new ArticleStudioValidationError("Enter a target keyword or topic (at least 3 characters).");
      }

      const existingArticle = body.articleId ? await store.getArticleById(String(body.articleId)) : null;
      if (existingArticle) {
        assertCanAccessArticle(existingArticle, user);
      }

      const generated = await generateDraftFn({
        primaryKeyword,
        workingTitle: stripUnsafeHtml(body.workingTitle || "", 160),
        searchIntent: normalizeSearchIntent(body.searchIntent),
        articleType: normalizeArticleType(body.articleType),
        targetAudience: stripUnsafeHtml(body.targetAudience || "", 200),
        mainProblem: stripUnsafeHtml(body.mainProblem || "", 300),
        desiredCta: stripUnsafeHtml(body.desiredCta || "", 200),
        relevantFeature: stripUnsafeHtml(body.relevantFeature || "/create", 120),
        relatedInternalPages: Array.isArray(body.relatedInternalPages) ? body.relatedInternalPages : [],
        sourceNotes: stripUnsafeHtml(body.sourceNotes || "", 2000),
        tone: stripUnsafeHtml(body.tone || "", 140)
      });

      const all = await store.listArticles();
      const now = new Date().toISOString();
      const uniqueSlug = ensureUniqueSlug(generated.slug || generated.title, all, existingArticle?.id);

      const saved: SeoArticle = existingArticle
        ? {
            ...existingArticle,
            title: generated.title,
            slug: existingArticle.status === "published" ? existingArticle.slug : uniqueSlug,
            excerpt: generated.excerpt,
            seoTitle: generated.seoTitle,
            metaDescription: generated.metaDescription,
            canonicalUrl: buildArticleCanonicalUrl(
              existingArticle.status === "published" ? existingArticle.slug : uniqueSlug
            ),
            primaryKeyword,
            secondaryKeywords: generated.secondaryKeywords,
            searchIntent: normalizeSearchIntent(body.searchIntent),
            searchIntentSummary: generated.searchIntentSummary,
            outline: generated.outline,
            articleType: normalizeArticleType(body.articleType),
            blocks: generated.blocks,
            faqs: generated.faqs,
            internalLinks: generated.internalLinks,
            cta: generated.cta,
            featuredImageBrief: generated.featuredImageBrief,
            targetAudience: stripUnsafeHtml(body.targetAudience || "", 200),
            mainProblem: stripUnsafeHtml(body.mainProblem || "", 300),
            relevantFeature: stripUnsafeHtml(body.relevantFeature || "/create", 120),
            tone: stripUnsafeHtml(body.tone || "", 140),
            sourceNotes: stripUnsafeHtml(body.sourceNotes || "", 2000),
            updatedAt: now,
            updatedBy: user.uid,
            version: existingArticle.version + 1,
            versions: [buildVersionSnapshot(existingArticle, user.uid), ...(existingArticle.versions || [])].slice(0, 10)
          }
        : {
            id: `art_${crypto.randomUUID().slice(0, 12)}`,
            workspaceId: "threadsworks_main",
            slug: uniqueSlug,
            status: "draft",
            title: generated.title,
            excerpt: generated.excerpt,
            blocks: generated.blocks,
            faqs: generated.faqs,
            primaryKeyword,
            secondaryKeywords: generated.secondaryKeywords,
            searchIntent: normalizeSearchIntent(body.searchIntent),
            searchIntentSummary: generated.searchIntentSummary,
            outline: generated.outline,
            articleType: normalizeArticleType(body.articleType),
            category: stripUnsafeHtml(body.category || "Meta Threads Guides", 60),
            tags: generated.secondaryKeywords.slice(0, 5),
            targetAudience: stripUnsafeHtml(body.targetAudience || "", 200),
            mainProblem: stripUnsafeHtml(body.mainProblem || "", 300),
            relevantFeature: stripUnsafeHtml(body.relevantFeature || "/create", 120),
            tone: stripUnsafeHtml(body.tone || "", 140),
            sourceNotes: stripUnsafeHtml(body.sourceNotes || "", 2000),
            seoTitle: generated.seoTitle,
            metaDescription: generated.metaDescription,
            canonicalUrl: buildArticleCanonicalUrl(uniqueSlug),
            featuredImageBrief: generated.featuredImageBrief,
            author: stripUnsafeHtml(body.author || user.name || "Douglas Cecil Henke", 80),
            cta: generated.cta,
            internalLinks: generated.internalLinks,
            relatedArticleIds: [],
            indexable: false,
            createdAt: now,
            updatedAt: now,
            publishedAt: null,
            unpublishedAt: null,
            archivedAt: null,
            scheduledAt: null,
            version: 1,
            versions: [],
            createdBy: user.uid,
            updatedBy: user.uid
          };

      await store.saveArticle(saved);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: saved.id,
        slug: saved.slug,
        action: "generate",
        actorUid: user.uid,
        timestamp: now,
        details: { primaryKeyword }
      });

      const warnings = validateArticleQuality(saved, all);
      return res.json({ article: saved, warnings });
    } catch (err: any) {
      if (err instanceof ArticleStudioValidationError || err instanceof ArticleStudioAccessError) {
        return handleRouteError(res, err, err.message);
      }
      console.warn("[ArticleStudio Generate Error]:", err?.message || err);
      return res.status(503).json({
        error: "AI article generation is temporarily busy. Your existing draft has been preserved—please retry in a few seconds.",
        retryable: true
      });
    }
  });

  // POST /api/article-studio/articles/:id/improve-section
  router.post("/articles/:id/improve-section", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      const blockIndex = Number(req.body?.blockIndex);
      const action = String(req.body?.action || "regenerate") as SectionImproveAction;
      if (!Number.isInteger(blockIndex) || blockIndex < 0 || blockIndex >= existing.blocks.length) {
        throw new ArticleStudioValidationError("Invalid section index.");
      }

      const improvedBlock = await improveBlockFn({
        articleTitle: existing.title,
        primaryKeyword: existing.primaryKeyword,
        tone: existing.tone,
        block: existing.blocks[blockIndex],
        action,
        customInstruction: stripUnsafeHtml(req.body?.customInstruction || "", 200)
      });

      const nextBlocks = [...existing.blocks];
      nextBlocks[blockIndex] = improvedBlock;
      const now = new Date().toISOString();
      const updated: SeoArticle = {
        ...existing,
        blocks: nextBlocks,
        updatedAt: now,
        updatedBy: user.uid,
        version: existing.version + 1,
        versions: [buildVersionSnapshot(existing, user.uid), ...(existing.versions || [])].slice(0, 10)
      };

      await store.saveArticle(updated);
      const all = await store.listArticles();
      return res.json({ article: updated, warnings: validateArticleQuality(updated, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not improve section right now. Your draft is preserved.");
    }
  });

  // POST /api/article-studio/articles/:id/regenerate-metadata
  router.post("/articles/:id/regenerate-metadata", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      const meta = await regenerateMetadataFn(existing);
      const all = await store.listArticles();
      const nextSlug =
        existing.status === "published"
          ? existing.slug
          : ensureUniqueSlug(meta.slug || existing.slug, all, existing.id);

      const updated: SeoArticle = {
        ...existing,
        seoTitle: meta.seoTitle,
        metaDescription: meta.metaDescription,
        excerpt: meta.excerpt,
        slug: nextSlug,
        canonicalUrl: buildArticleCanonicalUrl(nextSlug),
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid
      };
      await store.saveArticle(updated);
      return res.json({ article: updated, warnings: validateArticleQuality(updated, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not regenerate SEO metadata right now.");
    }
  });

  // POST /api/article-studio/articles/:id/duplicate
  router.post("/articles/:id/duplicate", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const source = await store.getArticleById(req.params.id);
      if (!source) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(source, user);

      const all = await store.listArticles();
      const now = new Date().toISOString();
      const newSlug = ensureUniqueSlug(`${source.slug}-copy`, all);
      const copy: SeoArticle = {
        ...source,
        id: `art_${crypto.randomUUID().slice(0, 12)}`,
        slug: newSlug,
        status: "draft",
        title: `${source.title} (Copy)`,
        canonicalUrl: buildArticleCanonicalUrl(newSlug),
        indexable: false,
        publishedAt: null,
        unpublishedAt: null,
        archivedAt: null,
        scheduledAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        updatedBy: user.uid,
        version: 1,
        versions: []
      };

      await store.saveArticle(copy);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: copy.id,
        slug: copy.slug,
        action: "duplicate",
        actorUid: user.uid,
        timestamp: now,
        details: { sourceId: source.id }
      });

      return res.status(201).json({ article: copy, warnings: validateArticleQuality(copy, [...all, copy]) });
    } catch (err) {
      return handleRouteError(res, err, "Could not duplicate article.");
    }
  });

  // POST /api/article-studio/articles/:id/restore-version
  router.post("/articles/:id/restore-version", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      const targetVersion = Number(req.body?.version);
      const snap = (existing.versions || []).find((v) => v.version === targetVersion);
      if (!snap) return res.status(404).json({ error: "Requested version snapshot not found." });

      const now = new Date().toISOString();
      const restored: SeoArticle = {
        ...existing,
        title: snap.title,
        excerpt: snap.excerpt,
        seoTitle: snap.seoTitle,
        metaDescription: snap.metaDescription,
        blocks: snap.blocks,
        faqs: snap.faqs,
        updatedAt: now,
        updatedBy: user.uid,
        version: existing.version + 1,
        versions: [buildVersionSnapshot(existing, user.uid), ...(existing.versions || [])].slice(0, 10)
      };

      await store.saveArticle(restored);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: restored.id,
        slug: restored.slug,
        action: "restore_version",
        actorUid: user.uid,
        timestamp: now,
        details: { restoredVersion: targetVersion }
      });

      const all = await store.listArticles();
      return res.json({ article: restored, warnings: validateArticleQuality(restored, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not restore previous version.");
    }
  });

  // POST /api/article-studio/articles/:id/publish — OWNER/ADMIN ONLY
  router.post("/articles/:id/publish", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    if (!user.isOwner) {
      return res.status(403).json({ error: "Only the ThreadsWorks owner/admin can publish articles to the main domain." });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: "Explicit confirmation is required before publishing." });
    }

    const articleId = req.params.id;
    if (publishingInFlight.has(articleId)) {
      return res.status(409).json({ error: "Publish request already in progress for this article." });
    }
    publishingInFlight.add(articleId);

    try {
      const existing = await store.getArticleById(articleId);
      if (!existing) return res.status(404).json({ error: "Article not found." });

      const all = await store.listArticles();
      const warnings = validateArticleQuality(
        { ...existing, status: "published", indexable: true },
        all
      );
      const blockingErrors = warnings.filter(
        (w) =>
          w.severity === "error" &&
          ["MISSING_TITLE", "INVALID_SLUG", "DUPLICATE_SLUG", "EMPTY_BODY", "UNSUPPORTED_PRODUCT_CLAIMS"].includes(
            w.code
          )
      );
      if (blockingErrors.length > 0) {
        return res.status(400).json({
          error: blockingErrors[0].message,
          warnings
        });
      }

      const now = new Date().toISOString();
      const published: SeoArticle = {
        ...existing,
        status: "published",
        indexable: true,
        canonicalUrl: buildArticleCanonicalUrl(existing.slug),
        publishedAt: existing.publishedAt || now,
        scheduledAt: null,
        unpublishedAt: null,
        archivedAt: null,
        updatedAt: now,
        updatedBy: user.uid
      };

      await store.saveArticle(published);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: published.id,
        slug: published.slug,
        action: "publish",
        actorUid: user.uid,
        timestamp: now
      });

      return res.json({
        article: published,
        publicUrl: `/blog/${published.slug}`,
        warnings: validateArticleQuality(published, all)
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not publish article.");
    } finally {
      publishingInFlight.delete(articleId);
    }
  });

  // POST /api/article-studio/articles/:id/schedule — OWNER/ADMIN ONLY
  router.post("/articles/:id/schedule", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    if (!user.isOwner) {
      return res.status(403).json({ error: "Only the ThreadsWorks owner/admin can schedule articles for publication." });
    }
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });

      const rawScheduled = String(req.body?.scheduledAt || "").trim();
      const parsed = new Date(rawScheduled);
      if (!rawScheduled || !Number.isFinite(parsed.getTime())) {
        throw new ArticleStudioValidationError("Provide a valid scheduled publication date and time.");
      }

      const now = new Date().toISOString();
      const scheduled: SeoArticle = {
        ...existing,
        status: "scheduled",
        indexable: false,
        scheduledAt: parsed.toISOString(),
        updatedAt: now,
        updatedBy: user.uid
      };

      await store.saveArticle(scheduled);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: scheduled.id,
        slug: scheduled.slug,
        action: "schedule",
        actorUid: user.uid,
        timestamp: now,
        details: { scheduledAt: scheduled.scheduledAt }
      });

      const all = await store.listArticles();
      return res.json({ article: scheduled, warnings: validateArticleQuality(scheduled, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not schedule article.");
    }
  });

  // POST /api/article-studio/articles/:id/unpublish — OWNER/ADMIN ONLY
  router.post("/articles/:id/unpublish", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    if (!user.isOwner) {
      return res.status(403).json({ error: "Only the ThreadsWorks owner/admin can unpublish articles." });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: "Explicit confirmation is required before unpublishing." });
    }
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });

      const now = new Date().toISOString();
      const updated: SeoArticle = {
        ...existing,
        status: "unpublished",
        indexable: false,
        scheduledAt: null,
        unpublishedAt: now,
        updatedAt: now,
        updatedBy: user.uid
      };
      await store.saveArticle(updated);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: updated.id,
        slug: updated.slug,
        action: "unpublish",
        actorUid: user.uid,
        timestamp: now
      });

      const all = await store.listArticles();
      return res.json({ article: updated, warnings: validateArticleQuality(updated, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not unpublish article.");
    }
  });

  // POST /api/article-studio/articles/:id/archive — OWNER/ADMIN ONLY
  router.post("/articles/:id/archive", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    if (!user.isOwner) {
      return res.status(403).json({ error: "Only the ThreadsWorks owner/admin can archive articles." });
    }
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: "Explicit confirmation is required before archiving." });
    }
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });

      const now = new Date().toISOString();
      const updated: SeoArticle = {
        ...existing,
        status: "archived",
        indexable: false,
        scheduledAt: null,
        archivedAt: now,
        updatedAt: now,
        updatedBy: user.uid
      };
      await store.saveArticle(updated);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: updated.id,
        slug: updated.slug,
        action: "archive",
        actorUid: user.uid,
        timestamp: now
      });

      const all = await store.listArticles();
      return res.json({ article: updated, warnings: validateArticleQuality(updated, all) });
    } catch (err) {
      return handleRouteError(res, err, "Could not archive article.");
    }
  });

  // POST /api/article-studio/articles/:id/repurpose — Repurpose to Threads
  router.post("/articles/:id/repurpose", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      const repurposed = await repurposeFn(existing);
      await store.logEvent({
        id: `aevt_${crypto.randomUUID().slice(0, 12)}`,
        articleId: existing.id,
        slug: existing.slug,
        action: "repurpose",
        actorUid: user.uid,
        timestamp: new Date().toISOString()
      });

      return res.json({ repurposed });
    } catch (err) {
      return handleRouteError(res, err, "Could not repurpose article to Threads right now.");
    }
  });

  // POST /api/article-studio/articles/:id/attach-audio — Explicitly attach a completed audio episode ("Listen to This Article")
  router.post("/articles/:id/attach-audio", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      if (!options.audioService) {
        return res.status(503).json({ error: "Article to Audio service is not configured." });
      }
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      const episodeId = String(req.body?.episodeId || "").trim();
      if (!episodeId) {
        return res.status(400).json({ error: "episodeId is required." });
      }

      const episode = await options.audioService.markEpisodePublicOnArticle(
        user.uid,
        episodeId,
        existing.id
      );

      const now = new Date().toISOString();
      const updated: SeoArticle = {
        ...existing,
        attachedAudio: {
          episodeId: episode.id,
          title: episode.title,
          ...(episode.showName ? { showName: episode.showName } : {}),
          durationSeconds: episode.durationSeconds,
          format: "mp3",
          publicAudioUrl: `/api/public/blog/${encodeURIComponent(existing.slug)}/audio`,
          publishedAt: now
        },
        updatedAt: now,
        updatedBy: user.uid
      };
      await store.saveArticle(updated);
      return res.json({ article: updated });
    } catch (err) {
      return handleRouteError(res, err, "Could not attach audio recording to article.");
    }
  });

  // DELETE /api/article-studio/articles/:id/attach-audio — Detach audio recording from article
  router.delete("/articles/:id/attach-audio", async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    try {
      const existing = await store.getArticleById(req.params.id);
      if (!existing) return res.status(404).json({ error: "Article not found." });
      assertCanAccessArticle(existing, user);

      if (existing.attachedAudio?.episodeId && options.audioService) {
        await options.audioService
          .markEpisodePublicOnArticle(user.uid, existing.attachedAudio.episodeId, null)
          .catch(() => {});
      }

      const now = new Date().toISOString();
      const updated: SeoArticle = {
        ...existing,
        attachedAudio: null,
        updatedAt: now,
        updatedBy: user.uid
      };
      await store.saveArticle(updated);
      return res.json({ article: updated });
    } catch (err) {
      return handleRouteError(res, err, "Could not detach audio recording from article.");
    }
  });

  return router;
}

/**
 * Public Read-Only Blog API (/api/public/blog and /api/public/blog/:slug)
 * Strictly returns ONLY published articles with zero private/admin fields.
 */
export function createPublicBlogApiRouter(store: ArticleStudioStore) {
  const router = express.Router();

  router.get("/blog", async (_req, res) => {
    try {
      await runDueArticlePublishingSweep(store);
      const all = await store.listArticles();
      const published = all
        .filter((a) => a.status === "published")
        .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""))
        .map(toPublicSeoArticle);
      return res.json({ articles: published });
    } catch (err: any) {
      console.warn("[PublicBlogApi] Failed to list articles:", err?.message || err);
      return res.status(500).json({ error: "Could not load published articles." });
    }
  });

  router.get("/blog/:slug", async (req, res) => {
    try {
      await runDueArticlePublishingSweep(store);
      const cleanSlug = sanitizeArticleSlug(req.params.slug);
      if (!cleanSlug) return res.status(404).json({ error: "Article not found." });

      const found = await store.getArticleBySlug(cleanSlug);
      if (!found || found.status !== "published") {
        return res.status(404).json({ error: "Article not found." });
      }

      const all = await store.listArticles();
      const publishedOthers = all.filter((a) => a.status === "published" && a.id !== found.id);
      const related = (
        found.relatedArticleIds?.length
          ? publishedOthers.filter((a) => found.relatedArticleIds.includes(a.id))
          : publishedOthers.filter((a) => a.category === found.category)
      )
        .slice(0, 3)
        .map(toPublicSeoArticle);

      return res.json({
        article: toPublicSeoArticle(found),
        relatedArticles: related
      });
    } catch (err: any) {
      console.warn("[PublicBlogApi] Failed to fetch article:", err?.message || err);
      return res.status(500).json({ error: "Could not load article." });
    }
  });

  return router;
}
