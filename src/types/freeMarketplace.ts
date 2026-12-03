import {
  MAX_BIO_CHARS,
  MAX_CREATOR_NAME_CHARS,
  MAX_FULL_DESCRIPTION_CHARS,
  MAX_SHORT_DESCRIPTION_CHARS,
  MAX_TARGET_AUDIENCE_CHARS,
  MAX_TITLE_CHARS,
  buildDeterministicShortDescription,
  extractBenefitsFromDescription,
  extractPlainTextFromRichText
} from "../lib/marketplaceText";

export {
  MAX_BIO_CHARS,
  MAX_CREATOR_NAME_CHARS,
  MAX_FULL_DESCRIPTION_CHARS,
  MAX_SHORT_DESCRIPTION_CHARS,
  MAX_TARGET_AUDIENCE_CHARS,
  MAX_TITLE_CHARS
};

export const freebieCategories = [
  "Guide",
  "Workbook",
  "Template",
  "Course",
  "Checklist",
  "Toolkit",
  "Other"
] as const;

export const marketplaceProductTypes = [
  "Guide",
  "Workbook",
  "Template",
  "Course",
  "Checklist",
  "Toolkit",
  "Other"
] as const;

export const freebieFormats = ["pdf", "docx", "zip", "txt", "md", "json"] as const;
export const externalUploadFormats = ["pdf", "docx", "zip", "txt", "md"] as const;
export const productWorksImportFormats = ["pdf", "docx", "markdown", "json"] as const;

export const marketplaceReportReasons = [
  { id: "spam", label: "Spam or promotional abuse" },
  { id: "misleading", label: "Misleading title or description" },
  { id: "copyright", label: "Copyright or ownership concern" },
  { id: "inappropriate", label: "Inappropriate or unsafe content" },
  { id: "broken_download", label: "Broken or corrupted download" }
] as const;

export type MarketplaceCategory = (typeof freebieCategories)[number];
export type MarketplaceProductType = (typeof marketplaceProductTypes)[number];
export type MarketplaceFormat = (typeof freebieFormats)[number];
export type ProductWorksImportFormat = (typeof productWorksImportFormats)[number];
export type MarketplaceListingStatus = "draft" | "published" | "unpublished";
export type MarketplaceSourceType = "productworks" | "upload";
export type MarketplaceSortOption = "newest" | "popular" | "relevance";
export type MarketplaceCoverFitMode = "fill" | "fit";
export type MarketplaceModerationStatus = "active" | "under_review" | "hidden";
export type MarketplaceReportReason = (typeof marketplaceReportReasons)[number]["id"];
export type MarketplaceModerationAction = "dismiss" | "mark_under_review" | "hide" | "restore";

export const maxFreebieBytes = 10 * 1024 * 1024;
export const maxCoverImageBytes = 5 * 1024 * 1024;
export const allowedCoverImageTypes = ["image/png", "image/jpeg", "image/webp"] as const;
export const MARKETPLACE_COVER_WIDTH = 1600;
export const MARKETPLACE_COVER_HEIGHT = 1000;
export const MARKETPLACE_COVER_ASPECT_RATIO = MARKETPLACE_COVER_WIDTH / MARKETPLACE_COVER_HEIGHT;

export interface MarketplaceProfile {
  id: string;
  name: string;
  avatarUrl?: string;
  bio?: string;
  website: string;
  socials: string[];
  profileConfirmed?: boolean;
  accountSyncedAt?: string;
  updatedAt?: string;
  storefrontVisits?: number;
}

export interface MarketplaceProfileResponse extends MarketplaceProfile {
  syncedFromAccount?: boolean;
  hasExistingProfile?: boolean;
  accountDefaults?: {
    name: string;
    avatarUrl: string;
    bio: string;
    website: string;
    socials: string[];
  };
}

export interface MarketplaceListing {
  id: string;
  title: string;
  description: string;
  shortDescription?: string;
  shortDescriptionManuallyEdited?: boolean;
  category: string;
  productType?: string;
  targetAudience?: string;
  format: string;
  bytes: number;
  filename?: string;
  fileSha256?: string | null;
  status: MarketplaceListingStatus;
  sourceType: MarketplaceSourceType;
  sourceProductId?: string | null;
  sourceVersionId?: string | null;
  sourceVersionNumber?: number | null;
  sourceExportFormat?: string | null;
  coverImageUrl?: string | null;
  coverFitMode?: MarketplaceCoverFitMode;
  coverFocalX?: number;
  coverFocalY?: number;
  coverWidth?: number | null;
  coverHeight?: number | null;
  downloadCount: number;
  viewCount?: number;
  shareCount?: number;
  promoHandoffCount?: number;
  moderationStatus?: MarketplaceModerationStatus;
  moderationReason?: string | null;
  isFree: true;
  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string | null;
  publicationConfirmedAt?: string | null;
  creator: MarketplaceProfile;
}

export interface MarketplaceListingDetailResponse extends MarketplaceListing {
  relatedListings?: MarketplaceListing[];
  moreFromCreator?: MarketplaceListing[];
}

export interface MarketplaceAnalyticsSummary {
  measurementBasis: "measured";
  totalProducts: number;
  publishedCount: number;
  draftCount: number;
  unpublishedCount: number;
  totalViews: number;
  totalDownloads: number;
  totalShares: number;
  promoHandoffs: number;
  storefrontVisits: number;
  publicationsCount: number;
  updatesCount: number;
  updatedAt?: string;
  listings: Array<{
    listingId: string;
    title: string;
    status: MarketplaceListingStatus;
    views: number;
    downloads: number;
    shares: number;
    promoHandoffs: number;
  }>;
}

export interface MarketplaceReportRecord {
  id: string;
  listingId: string;
  listingTitle: string;
  listingCreatorId: string;
  listingModerationStatus: MarketplaceModerationStatus;
  reason: MarketplaceReportReason;
  details: string;
  status: "open" | "reviewed" | "dismissed" | "actioned";
  createdAt: string;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  auditTrail?: Array<{
    action: string;
    actorId: string;
    reason?: string;
    timestamp: string;
  }>;
}

export interface StagedUploadResponse {
  stagedUploadId: string;
  kind: "file" | "cover";
  filename: string;
  format?: string;
  mimeType?: string;
  bytes: number;
  width?: number | null;
  height?: number | null;
  sha256: string;
}

/** Backward-compatible alias preserved for existing imports/tests */
export type Freebie = Pick<
  MarketplaceListing,
  "id" | "title" | "description" | "category" | "format" | "bytes" | "creator"
> &
  Partial<
    Omit<
      MarketplaceListing,
      "id" | "title" | "description" | "category" | "format" | "bytes" | "creator"
    >
  >;

export interface ProductWorksImportCandidate {
  productId: string;
  projectId: string;
  title: string;
  subtitle: string;
  description: string;
  shortDescription?: string;
  category: MarketplaceCategory;
  productType: MarketplaceProductType;
  targetAudience: string;
  promisedOutcome: string;
  format: string;
  formatLabel: string;
  currentVersion: number;
  totalWordCount: number;
  completedSections: number;
  totalSections: number;
  updatedAt: string;
  availableExportFormats: Array<{
    id: ProductWorksImportFormat;
    label: string;
    extension: string;
    detail: string;
  }>;
  existingListingId: string | null;
  existingListingStatus: MarketplaceListingStatus | null;
  existingListingVersionNumber: number | null;
}

export interface MarketplacePromotionPayload {
  listingId: string;
  title: string;
  description: string;
  shortDescription?: string;
  targetAudience: string;
  benefits?: string[];
  category: string;
  productType?: string;
  format?: string;
  offerSummary?: string;
  publicUrl: string;
  creatorName: string;
  creatorBio?: string;
  creatorWebsite?: string;
  creatorStorefrontUrl?: string;
  createdAt: string;
}

export function webLink(input: unknown): string {
  if (typeof input !== "string" || input.length > 1000) {
    throw new Error("Enter a valid website or social link.");
  }
  const value = input.trim();
  if (!value) return "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Use a full link starting with https://.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Use a public HTTP or HTTPS link.");
  }
  return url.href;
}

export function safeAvatarUrl(input: unknown): string {
  if (input === undefined || input === null || input === "") return "";
  if (typeof input !== "string" || input.length > 1000) {
    throw new Error("Enter a valid public profile image link.");
  }
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/api/ecosystem/marketplace/profiles/") && trimmed.endsWith("/avatar")) {
    return trimmed;
  }
  return webLink(trimmed);
}

export function normalizeListingStatus(raw: unknown): MarketplaceListingStatus {
  if (raw === "draft" || raw === "published" || raw === "unpublished") {
    return raw;
  }
  // Legacy marketplace_freebies documents without a status field were publicly listed.
  return "published";
}

export function normalizeModerationStatus(raw: unknown): MarketplaceModerationStatus {
  if (raw === "under_review" || raw === "hidden") return raw;
  return "active";
}

export function normalizeCoverFitMode(raw: unknown): MarketplaceCoverFitMode {
  return raw === "fit" ? "fit" : "fill";
}

export function clampCoverFocal(raw: unknown, fallback = 50): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function mapProductWorksFormatToCategory(format: string): MarketplaceCategory {
  const f = String(format || "").toLowerCase();
  if (f === "workbook" || f === "worksheet_pack") return "Workbook";
  if (f === "template_pack" || f === "script_pack" || f === "swipe_file") return "Template";
  if (f === "mini_course" || f === "course_curriculum") return "Course";
  if (f === "checklist") return "Checklist";
  if (f === "toolkit" || f === "resource_bundle" || f === "framework") return "Toolkit";
  if (f === "ebook" || f === "guide" || f === "playbook" || f === "lead_magnet") return "Guide";
  return "Guide";
}

export function mapExportFormatToExtension(format: ProductWorksImportFormat): MarketplaceFormat {
  if (format === "markdown") return "md";
  return format;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")} MB`;
}

/**
 * Formats file metadata for cards/details without displaying misleading "0 KB".
 * Returns null when byte size is unknown (e.g. pending ProductWorks export preview).
 */
export function formatFileMetadataBadge(format: string, bytes: number, pendingLabel?: string): string {
  const fmt = String(format || "file").toUpperCase();
  if (Number.isFinite(bytes) && bytes > 0) {
    return `${fmt} · ${formatBytesCompact(bytes)}`;
  }
  return pendingLabel ? `${fmt} · ${pendingLabel}` : fmt;
}

export function getListingCardSummary(item: Pick<Freebie, "title" | "description" | "shortDescription" | "category">): string {
  if (typeof item.shortDescription === "string" && item.shortDescription.trim()) {
    return item.shortDescription.trim();
  }
  return buildDeterministicShortDescription(item.description || "", item.title, item.category);
}

export function matchesFreebie(
  item: Freebie,
  search: string,
  category: string,
  format: string,
  productType = ""
): boolean {
  const words = search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const searchable = [
    item.title,
    item.shortDescription || "",
    extractPlainTextFromRichText(item.description || ""),
    item.targetAudience || "",
    item.category,
    item.productType || "",
    item.creator?.name || ""
  ]
    .join(" ")
    .toLowerCase();
  const itemType = item.productType || item.category;
  return (
    (!category || item.category === category) &&
    (!productType || itemType === productType) &&
    (!format || item.format.toLowerCase() === format.toLowerCase()) &&
    words.every((word) => searchable.includes(word))
  );
}

function relevanceScore(item: Freebie, search: string): number {
  const q = search.trim().toLowerCase();
  if (!q) return 0;
  const words = q.split(/\s+/).filter(Boolean);
  const title = item.title.toLowerCase();
  const shortDesc = (item.shortDescription || "").toLowerCase();
  const desc = extractPlainTextFromRichText(item.description || "").toLowerCase();
  const creator = (item.creator?.name || "").toLowerCase();
  const category = (item.category || "").toLowerCase();
  let score = 0;
  if (title.includes(q)) score += 30;
  if (shortDesc.includes(q)) score += 10;
  for (const w of words) {
    if (title.includes(w)) score += 12;
    if (shortDesc.includes(w)) score += 7;
    if (category.includes(w)) score += 6;
    if (creator.includes(w)) score += 5;
    if (desc.includes(w)) score += 3;
  }
  return score;
}

export function sortMarketplaceListings<T extends Freebie>(
  items: T[],
  sort: MarketplaceSortOption,
  search = ""
): T[] {
  const copy = [...items];
  const dateOf = (item: T) =>
    Date.parse(item.publishedAt || item.updatedAt || item.createdAt || "") || 0;
  const downloadsOf = (item: T) =>
    typeof item.downloadCount === "number" && Number.isFinite(item.downloadCount)
      ? item.downloadCount
      : 0;
  const viewsOf = (item: T) =>
    typeof item.viewCount === "number" && Number.isFinite(item.viewCount)
      ? item.viewCount
      : 0;

  if (sort === "popular") {
    return copy.sort(
      (a, b) =>
        downloadsOf(b) - downloadsOf(a) ||
        viewsOf(b) - viewsOf(a) ||
        dateOf(b) - dateOf(a)
    );
  }
  if (sort === "relevance" && search.trim()) {
    return copy.sort(
      (a, b) =>
        relevanceScore(b, search) - relevanceScore(a, search) ||
        downloadsOf(b) - downloadsOf(a) ||
        dateOf(b) - dateOf(a)
    );
  }
  return copy.sort((a, b) => dateOf(b) - dateOf(a));
}

function tokenizeDiscoveryWords(text: string): Set<string> {
  const stopWords = new Set([
    "the", "and", "for", "with", "your", "that", "this", "from", "into", "free", "guide", "how"
  ]);
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9\u00C0-\u024F]+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return new Set(words);
}

/**
 * Deterministic related-product recommendations using real published listings only.
 * Scores by category/productType match, shared title/summary keywords, and real downloads.
 */
export function getRelatedMarketplaceListings<T extends Freebie>(
  target: T,
  candidates: T[],
  limit = 4
): T[] {
  const targetTokens = tokenizeDiscoveryWords(
    `${target.title} ${target.shortDescription || ""} ${target.targetAudience || ""}`
  );
  const scored = candidates
    .filter((item) => item.id !== target.id && item.creator?.id !== target.creator?.id)
    .map((item) => {
      let score = 0;
      if (item.category === target.category) score += 10;
      if (item.productType && target.productType && item.productType === target.productType) score += 5;
      if (item.format === target.format) score += 2;
      const itemTokens = tokenizeDiscoveryWords(
        `${item.title} ${item.shortDescription || ""} ${item.targetAudience || ""}`
      );
      for (const tok of itemTokens) {
        if (targetTokens.has(tok)) score += 3;
      }
      const downloads = typeof item.downloadCount === "number" ? item.downloadCount : 0;
      const date = Date.parse(item.publishedAt || item.updatedAt || item.createdAt || "") || 0;
      return { item, score, downloads, date };
    })
    .filter((entry) => entry.score > 0 || candidates.length <= limit + 2)
    .sort((a, b) => b.score - a.score || b.downloads - a.downloads || b.date - a.date);

  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Returns other real published products from the same creator.
 */
export function getMoreFromCreatorListings<T extends Freebie>(
  target: T,
  candidates: T[],
  limit = 4
): T[] {
  return sortMarketplaceListings(
    candidates.filter((item) => item.id !== target.id && item.creator?.id === target.creator?.id),
    "newest"
  ).slice(0, limit);
}

export function buildPublicListingUrl(listingId: string, origin?: string): string {
  const baseOrigin =
    origin || (typeof window !== "undefined" ? window.location.origin : "https://threadsworks.com");
  return `${baseOrigin.replace(/\/$/, "")}/marketplace/products/${encodeURIComponent(listingId)}`;
}

export function buildPublicCreatorUrl(creatorId: string, origin?: string): string {
  const baseOrigin =
    origin || (typeof window !== "undefined" ? window.location.origin : "https://threadsworks.com");
  return `${baseOrigin.replace(/\/$/, "")}/marketplace/creators/${encodeURIComponent(creatorId)}`;
}

export function buildThreadsPromotionBrief(payload: MarketplacePromotionPayload): {
  rawThought: string;
  ideaTitle: string;
  ideaSummary: string;
  ctaMessage: string;
  ctaLinkUrl: string;
} {
  const plainDescription = extractPlainTextFromRichText(payload.description || "");
  const conciseSummary =
    (payload.shortDescription || "").trim() ||
    buildDeterministicShortDescription(payload.description || "", payload.title, payload.category);
  const benefits =
    Array.isArray(payload.benefits) && payload.benefits.length > 0
      ? payload.benefits
      : extractBenefitsFromDescription(payload.description || "", 4);

  const audienceLine = payload.targetAudience
    ? `Target audience: ${payload.targetAudience}.`
    : "Target audience: creators and readers who want a practical free resource.";
  const descLine = plainDescription
    ? `What it delivers: ${plainDescription.slice(0, 700)}`
    : `A free ${payload.category.toLowerCase()} available now on StoreWorks.`;
  const benefitsBlock =
    benefits.length > 0
      ? `Key takeaways / benefits:\n${benefits.map((b) => `- ${b}`).join("\n")}`
      : "";
  const offerLine =
    payload.offerSummary ||
    `Offer: Free ${payload.format ? `${payload.format.toUpperCase()} ` : ""}${payload.category.toLowerCase()} with instant direct download on StoreWorks Marketplace (no paywall).`;
  const creatorContextParts = [
    payload.creatorName ? `Creator: ${payload.creatorName}` : "",
    payload.creatorBio ? `Creator background: ${payload.creatorBio.slice(0, 220)}` : "",
    payload.creatorStorefrontUrl ? `Creator storefront: ${payload.creatorStorefrontUrl}` : ""
  ].filter(Boolean);

  const rawThought = [
    `Promote my free ${payload.category.toLowerCase()} "${payload.title}" on StoreWorks Marketplace.`,
    descLine,
    benefitsBlock,
    audienceLine,
    offerLine,
    creatorContextParts.length > 0 ? creatorContextParts.join(" · ") : "",
    `Public listing link: ${payload.publicUrl}`,
    "Focus on the tangible value inside, who benefits most, and invite readers to grab the free download at the link without hype or exaggerated claims."
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    rawThought,
    ideaTitle: `Promote: ${payload.title}`.slice(0, 120),
    ideaSummary: (conciseSummary || `Free ${payload.category} on StoreWorks`).slice(0, 280),
    ctaMessage: `Grab "${payload.title}" free here: ${payload.publicUrl}`,
    ctaLinkUrl: payload.publicUrl
  };
}
