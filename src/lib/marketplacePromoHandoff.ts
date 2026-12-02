import {
  buildPublicListingUrl,
  buildThreadsPromotionBrief,
  type MarketplaceListing,
  type MarketplacePromotionPayload
} from "../types/freeMarketplace";

const STORAGE_KEY = "threadsworks:marketplace-promo-handoff";

export function createPromotionPayloadFromListing(
  listing: Pick<
    MarketplaceListing,
    "id" | "title" | "description" | "targetAudience" | "category" | "creator"
  >,
  origin?: string
): MarketplacePromotionPayload {
  return {
    listingId: listing.id,
    title: listing.title.trim(),
    description: (listing.description || "").trim(),
    targetAudience: (listing.targetAudience || "").trim(),
    category: listing.category || "Guide",
    publicUrl: buildPublicListingUrl(listing.id, origin),
    creatorName: listing.creator?.name || "",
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
      targetAudience: String(parsed.targetAudience || "").trim(),
      category: String(parsed.category || "Guide"),
      publicUrl: parsed.publicUrl.trim(),
      creatorName: String(parsed.creatorName || ""),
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
    "id" | "title" | "description" | "targetAudience" | "category" | "creator"
  >
): void {
  const payload = createPromotionPayloadFromListing(listing);
  savePendingMarketplacePromotion(payload);
  if (typeof window !== "undefined") {
    const targetUrl = `/create?promoteListing=${encodeURIComponent(listing.id)}`;
    window.location.assign(targetUrl);
  }
}

export { buildThreadsPromotionBrief };
