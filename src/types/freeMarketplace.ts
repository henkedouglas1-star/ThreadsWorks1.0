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

export type MarketplaceCategory = (typeof freebieCategories)[number];
export type MarketplaceProductType = (typeof marketplaceProductTypes)[number];
export type MarketplaceFormat = (typeof freebieFormats)[number];
export type ProductWorksImportFormat = (typeof productWorksImportFormats)[number];
export type MarketplaceListingStatus = "draft" | "published" | "unpublished";
export type MarketplaceSourceType = "productworks" | "upload";
export type MarketplaceSortOption = "newest" | "popular" | "relevance";

export const maxFreebieBytes = 10 * 1024 * 1024;
export const maxCoverImageBytes = 5 * 1024 * 1024;
export const allowedCoverImageTypes = ["image/png", "image/jpeg", "image/webp"] as const;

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
  category: string;
  productType?: string;
  targetAudience?: string;
  format: string;
  bytes: number;
  filename?: string;
  status: MarketplaceListingStatus;
  sourceType: MarketplaceSourceType;
  sourceProductId?: string | null;
  sourceVersionId?: string | null;
  sourceVersionNumber?: number | null;
  sourceExportFormat?: string | null;
  coverImageUrl?: string | null;
  downloadCount: number;
  isFree: true;
  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string | null;
  publicationConfirmedAt?: string | null;
  creator: MarketplaceProfile;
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
  targetAudience: string;
  category: string;
  publicUrl: string;
  creatorName: string;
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
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
    item.description,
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
  const desc = (item.description || "").toLowerCase();
  const creator = (item.creator?.name || "").toLowerCase();
  const category = (item.category || "").toLowerCase();
  let score = 0;
  if (title.includes(q)) score += 30;
  for (const w of words) {
    if (title.includes(w)) score += 12;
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

  if (sort === "popular") {
    return copy.sort((a, b) => downloadsOf(b) - downloadsOf(a) || dateOf(b) - dateOf(a));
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
  const audienceLine = payload.targetAudience
    ? `Target audience: ${payload.targetAudience}.`
    : "Target audience: creators and readers who want a practical free resource.";
  const descLine = payload.description
    ? `What it delivers: ${payload.description.slice(0, 500)}`
    : `A free ${payload.category.toLowerCase()} available now on StoreWorks.`;
  const rawThought = [
    `Promote my free ${payload.category.toLowerCase()} "${payload.title}" on StoreWorks Marketplace.`,
    descLine,
    audienceLine,
    `Public listing link: ${payload.publicUrl}`,
    "Focus on the tangible value inside, who benefits most, and invite readers to grab the free download at the link without hype or exaggerated claims."
  ].join("\n\n");

  return {
    rawThought,
    ideaTitle: `Promote: ${payload.title}`.slice(0, 120),
    ideaSummary: (payload.description || `Free ${payload.category} on StoreWorks`).slice(0, 280),
    ctaMessage: `Grab "${payload.title}" free here: ${payload.publicUrl}`,
    ctaLinkUrl: payload.publicUrl
  };
}
