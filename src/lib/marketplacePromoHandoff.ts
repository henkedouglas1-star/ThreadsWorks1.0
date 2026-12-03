import {
  buildPublicCreatorUrl,
  buildPublicListingUrl,
  buildThreadsPromotionBrief,
  getListingCardSummary,
  type MarketplaceListing,
  type MarketplacePromotionPayload
} from "../types/freeMarketplace";
import { extractBenefitsFromDescription } from "./marketplaceText";

const STORAGE_KEY = "threadsworks:marketplace-promo-handoff";

export function createPromotionPayloadFromListing(
  listing: Pick<
    MarketplaceListing,
    | "id"
    | "title"
    | "description"
    | "shortDescription"
    | "targetAudience"
    | "category"
    | "productType"
    | "format"
    | "creator"
  >,
  origin?: string
): MarketplacePromotionPayload {
  const shortDescription = getListingCardSummary(listing);
  const benefits = extractBenefitsFromDescription(listing.description || "", 4);
  const creatorStorefrontUrl = listing.creator?.id
    ? buildPublicCreatorUrl(listing.creator.id, origin)
    : undefined;

  return {
    listingId: listing.id,
    title: listing.title.trim(),
    description: (listing.description || "").trim(),
    shortDescription,
    targetAudience: (listing.targetAudience || "").trim(),
    benefits,
    category: listing.category || "Guide",
    productType: listing.productType || listing.category || "Guide",
    format: listing.format || "pdf",
    offerSummary: `Free ${(listing.format || "digital").toUpperCase()} ${(listing.category || "resource").toLowerCase()} with instant direct download on StoreWorks Marketplace.`,
    publicUrl: buildPublicListingUrl(listing.id, origin),
    creatorName: listing.creator?.name || "",
    creatorBio: listing.creator?.bio || "",
    creatorWebsite: listing.creator?.website || "",
    creatorStorefrontUrl,
    createdAt: new Date().toISOString()
  };
}

export function savePendingMarketplacePromotion(payload: MarketplacePromotionPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota failures; URL parameter still identifies listing.
  }
}

export function readPendingMarketplacePromotion(): MarketplacePromotionPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketplacePromotionPayload>;
    if (!parsed || typeof parsed.title !== "string" || !parsed.title.trim()) return null;
    if (typeof parsed.publicUrl !== "string" || !parsed.publicUrl.trim()) return null;
    return {
      listingId: String(parsed.listingId || ""),
      title: parsed.title.trim(),
      description: String(parsed.description || "").trim(),
      shortDescription: typeof parsed.shortDescription === "string" ? parsed.shortDescription.trim() : undefined,
      targetAudience: String(parsed.targetAudience || "").trim(),
      benefits: Array.isArray(parsed.benefits)
        ? parsed.benefits.filter((b): b is string => typeof b === "string" && Boolean(b.trim())).slice(0, 6)
        : undefined,
      category: String(parsed.category || "Guide"),
      productType: typeof parsed.productType === "string" ? parsed.productType : undefined,
      format: typeof parsed.format === "string" ? parsed.format : undefined,
      offerSummary: typeof parsed.offerSummary === "string" ? parsed.offerSummary : undefined,
      publicUrl: parsed.publicUrl.trim(),
      creatorName: String(parsed.creatorName || ""),
      creatorBio: typeof parsed.creatorBio === "string" ? parsed.creatorBio : undefined,
      creatorWebsite: typeof parsed.creatorWebsite === "string" ? parsed.creatorWebsite : undefined,
      creatorStorefrontUrl: typeof parsed.creatorStorefrontUrl === "string" ? parsed.creatorStorefrontUrl : undefined,
      createdAt: String(parsed.createdAt || new Date().toISOString())
    };
  } catch {
    return null;
  }
}

export function clearPendingMarketplacePromotion(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function launchThreadsWorksPromotion(
  listing: Pick<
    MarketplaceListing,
    | "id"
    | "title"
    | "description"
    | "shortDescription"
    | "targetAudience"
    | "category"
    | "productType"
    | "format"
    | "creator"
  >,
  options?: {
    onTrackHandoff?: () => Promise<unknown> | void;
  }
): void {
  const payload = createPromotionPayloadFromListing(listing);
  savePendingMarketplacePromotion(payload);
  if (options?.onTrackHandoff) {
    try {
      void options.onTrackHandoff();
    } catch {
      // Never block navigation on telemetry
    }
  }
  if (typeof window !== "undefined") {
    const targetUrl = `/create?promoteListing=${encodeURIComponent(listing.id)}`;
    window.location.assign(targetUrl);
  }
}

export { buildThreadsPromotionBrief };
