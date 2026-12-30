/**
 * Shared Data Model for ThreadsWorks Article Generator & SEO Content Studio
 *
 * Used across:
 * - Authenticated Article Generator app (/article-generator, /dashboard/content)
 * - Server-side persistence, AI generation, SEO quality validation & scheduling
 * - Dynamic public article pages (/blog, /blog/:slug)
 * - Dynamic sitemap.xml & metadata generation
 * - Repurpose-to-Threads handoff
 */

export type ArticleStatus =
  | "draft"
  | "review"
  | "scheduled"
  | "published"
  | "unpublished"
  | "archived";

export type ArticleType =
  | "evergreen_guide"
  | "how_to"
  | "product_solution"
  | "feature_education"
  | "threads_growth_guide"
  | "threads_content_ideas"
  | "use_case";

export type ArticleSearchIntent =
  | "informational"
  | "commercial"
  | "transactional"
  | "navigational";

export type ArticleBlockType =
  | "heading"
  | "paragraph"
  | "list"
  | "quote"
  | "image"
  | "cta"
  | "link_callout";

export interface ArticleContentBlock {
  id: string;
  type: ArticleBlockType;
  /** Used when type === "heading" */
  level?: 2 | 3;
  /** Text for heading, paragraph, quote, cta body, or link description */
  text?: string;
  /** Used when type === "list" */
  ordered?: boolean;
  items?: string[];
  /** Used when type === "quote" */
  attribution?: string;
  /** Used when type === "image" */
  url?: string;
  alt?: string;
  caption?: string;
  /** Used when type === "cta" or "link_callout" */
  heading?: string;
  buttonLabel?: string;
  buttonUrl?: string;
}

export interface ArticleFaqItem {
  question: string;
  answer: string;
}

export interface ArticleCta {
  heading: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
}

export interface ArticleInternalLink {
  label: string;
  url: string;
  description?: string;
}

export interface ArticleVersionSnapshot {
  version: number;
  title: string;
  excerpt: string;
  seoTitle: string;
  metaDescription: string;
  blocks: ArticleContentBlock[];
  faqs: ArticleFaqItem[];
  savedAt: string;
  savedBy: string;
}

export interface SeoArticle {
  id: string;
  /** Designed so workspace-specific publishing can be added in Phase 2 */
  workspaceId: string;
  slug: string;
  status: ArticleStatus;
  title: string;
  excerpt: string;
  blocks: ArticleContentBlock[];
  faqs: ArticleFaqItem[];
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: ArticleSearchIntent;
  searchIntentSummary?: string;
  outline?: string[];
  articleType: ArticleType;
  category: string;
  tags: string[];
  targetAudience?: string;
  mainProblem?: string;
  relevantFeature?: string;
  tone?: string;
  sourceNotes?: string;
  seoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  featuredImage?: string;
  imageAltText?: string;
  featuredImageBrief?: string;
  author: string;
  cta: ArticleCta;
  internalLinks: ArticleInternalLink[];
  relatedArticleIds: string[];
  /** Enforced server-side: only published articles may be indexable */
  indexable: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  unpublishedAt?: string | null;
  archivedAt?: string | null;
  scheduledAt?: string | null;
  version: number;
  versions?: ArticleVersionSnapshot[];
  createdBy: string;
  updatedBy: string;
  /** Optional owner-attached audio recording for "Listen to This Article" on published posts */
  attachedAudio?: ArticleAttachedAudio | null;
}

export interface ArticleAttachedAudio {
  episodeId: string;
  title: string;
  showName?: string;
  durationSeconds: number;
  format: "mp3" | "wav";
  publicAudioUrl: string;
  publishedAt: string;
}

export interface PublicSeoArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  blocks: ArticleContentBlock[];
  faqs: ArticleFaqItem[];
  primaryKeyword: string;
  articleType: ArticleType;
  category: string;
  tags: string[];
  seoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  featuredImage?: string;
  imageAltText?: string;
  author: string;
  cta: ArticleCta;
  internalLinks: ArticleInternalLink[];
  relatedArticleIds: string[];
  publishedAt: string;
  updatedAt: string;
  attachedAudio?: ArticleAttachedAudio | null;
}

export interface ArticleQualityWarning {
  code: string;
  severity: "error" | "warning";
  message: string;
  field?: string;
}

export interface ArticleGenerationBrief {
  primaryKeyword: string;
  workingTitle?: string;
  searchIntent: ArticleSearchIntent;
  articleType: ArticleType;
  targetAudience?: string;
  mainProblem?: string;
  desiredCta?: string;
  relevantFeature?: string;
  relatedInternalPages?: string[];
  sourceNotes?: string;
  tone?: string;
}

export interface ArticleRepurposeOutput {
  threadSeries: string[];
  promotionalPost: string;
  conversationStarter: string;
  weeklyPlan: Array<{
    day: string;
    angle: string;
    draft: string;
  }>;
}
