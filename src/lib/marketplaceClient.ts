import type { User } from "firebase/auth";
import type {
  MarketplaceListing,
  MarketplaceListingStatus,
  MarketplaceProfile,
  MarketplaceProfileResponse,
  MarketplaceSortOption,
  ProductWorksImportCandidate,
  ProductWorksImportFormat
} from "../types/freeMarketplace";

export const MARKETPLACE_API_BASE = "/api/ecosystem/marketplace";

export class MarketplaceApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "MarketplaceApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  user?: User | null
): Promise<T> {
  const headers = new Headers(init.headers);
  if (user) {
    headers.set("Authorization", "Bearer " + (await user.getIdToken()));
  }
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const message =
      typeof body.error === "string" && body.error.trim()
        ? body.error
        : response.status === 404
        ? "This marketplace item is unavailable."
        : response.status === 401
        ? "Sign in to manage your marketplace products."
        : "Could not complete your request. Please try again.";
    throw new MarketplaceApiError(
      message,
      response.status,
      typeof body.code === "string" ? body.code : undefined,
      body
    );
  }
  return response.json() as Promise<T>;
}

export function getPublicListingDownloadUrl(listingId: string): string {
  return `${MARKETPLACE_API_BASE}/listings/${encodeURIComponent(listingId)}/download`;
}

export function getPublicListingCoverUrl(listingId: string): string {
  return `${MARKETPLACE_API_BASE}/listings/${encodeURIComponent(listingId)}/cover`;
}

export async function fetchPublicListings(
  params: {
    creator?: string;
    category?: string;
    productType?: string;
    format?: string;
    q?: string;
    sort?: MarketplaceSortOption;
  } = {},
  signal?: AbortSignal
): Promise<MarketplaceListing[]> {
  const all: MarketplaceListing[] = [];
  let cursor: string | null = null;
  let guard = 0;
  do {
    const qs = new URLSearchParams();
    if (params.creator) qs.set("creator", params.creator);
    if (params.category) qs.set("category", params.category);
    if (params.productType) qs.set("type", params.productType);
    if (params.format) qs.set("format", params.format);
    if (params.q) qs.set("q", params.q);
    if (params.sort) qs.set("sort", params.sort);
    if (cursor) qs.set("after", cursor);
    const page = await apiRequest<{ items: MarketplaceListing[]; next: string | null }>(
      `${MARKETPLACE_API_BASE}/listings${qs.toString() ? `?${qs.toString()}` : ""}`,
      { signal }
    );
    all.push(...(page.items || []));
    cursor = page.next || null;
    guard += 1;
  } while (cursor && guard < 20);
  return all;
}

export async function fetchPublicListingById(
  listingId: string,
  signal?: AbortSignal
): Promise<MarketplaceListing> {
  return apiRequest<MarketplaceListing>(
    `${MARKETPLACE_API_BASE}/listings/${encodeURIComponent(listingId)}`,
    { signal }
  );
}

export async function fetchPublicProfile(
  creatorId: string,
  signal?: AbortSignal
): Promise<MarketplaceProfile> {
  return apiRequest<MarketplaceProfile>(
    `${MARKETPLACE_API_BASE}/profiles/${encodeURIComponent(creatorId)}`,
    { signal }
  );
}

export async function fetchMyMarketplaceProfile(
  user: User,
  options?: { sync?: boolean }
): Promise<MarketplaceProfileResponse> {
  const suffix = options?.sync ? "?sync=1" : "";
  return apiRequest<MarketplaceProfileResponse>(`${MARKETPLACE_API_BASE}/me/profile${suffix}`, {}, user);
}

export async function syncMyMarketplaceProfileFromAccount(
  user: User
): Promise<MarketplaceProfileResponse> {
  return apiRequest<MarketplaceProfileResponse>(
    `${MARKETPLACE_API_BASE}/me/profile/sync`,
    { method: "POST" },
    user
  );
}

export async function saveMyMarketplaceProfile(
  user: User,
  payload: {
    name: string;
    bio?: string;
    avatarUrl?: string;
    website?: string;
    socials: string[];
  }
): Promise<MarketplaceProfile> {
  return apiRequest<MarketplaceProfile>(
    `${MARKETPLACE_API_BASE}/me/profile`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    user
  );
}

export async function uploadMyMarketplaceAvatar(
  user: User,
  file: File
): Promise<{ avatarUrl: string; profile: MarketplaceProfile }> {
  const form = new FormData();
  form.set("avatar", file);
  return apiRequest<{ avatarUrl: string; profile: MarketplaceProfile }>(
    `${MARKETPLACE_API_BASE}/me/profile/avatar`,
    { method: "POST", body: form },
    user
  );
}

export async function fetchMyListings(user: User): Promise<MarketplaceListing[]> {
  const data = await apiRequest<{ items: MarketplaceListing[] }>(
    `${MARKETPLACE_API_BASE}/me/listings`,
    {},
    user
  );
  return data.items || [];
}

export async function fetchMyListingById(user: User, listingId: string): Promise<MarketplaceListing> {
  return apiRequest<MarketplaceListing>(
    `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}`,
    {},
    user
  );
}

export async function fetchEligibleProductWorksProducts(
  user: User
): Promise<ProductWorksImportCandidate[]> {
  const data = await apiRequest<{ products: ProductWorksImportCandidate[] }>(
    `${MARKETPLACE_API_BASE}/me/productworks/eligible`,
    {},
    user
  );
  return data.products || [];
}

export async function importProductWorksListing(
  user: User,
  payload: {
    productId: string;
    exportFormat: ProductWorksImportFormat;
    title?: string;
    description?: string;
    category?: string;
    productType?: string;
    targetAudience?: string;
    mode?: "draft" | "publish";
    publicationConfirmed?: boolean;
    updateExisting?: boolean;
  }
): Promise<{ listing: MarketplaceListing; updatedExisting: boolean }> {
  return apiRequest<{ listing: MarketplaceListing; updatedExisting: boolean }>(
    `${MARKETPLACE_API_BASE}/me/productworks/import`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    user
  );
}

export async function createUploadedListing(
  user: User,
  formData: FormData
): Promise<{ id: string; listing: MarketplaceListing }> {
  return apiRequest<{ id: string; listing: MarketplaceListing }>(
    `${MARKETPLACE_API_BASE}/me/listings`,
    { method: "POST", body: formData },
    user
  );
}

export async function updateMyListing(
  user: User,
  listingId: string,
  payload:
    | FormData
    | {
        title?: string;
        description?: string;
        category?: string;
        productType?: string;
        targetAudience?: string;
        status?: MarketplaceListingStatus;
        publicationConfirmed?: boolean;
      }
): Promise<{ listing: MarketplaceListing }> {
  if (payload instanceof FormData) {
    return apiRequest<{ listing: MarketplaceListing }>(
      `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}`,
      { method: "PATCH", body: payload },
      user
    );
  }
  return apiRequest<{ listing: MarketplaceListing }>(
    `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    user
  );
}

export async function uploadListingCover(
  user: User,
  listingId: string,
  coverFile: File
): Promise<{ listing: MarketplaceListing }> {
  const form = new FormData();
  form.set("cover", coverFile);
  return apiRequest<{ listing: MarketplaceListing }>(
    `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}/cover`,
    { method: "POST", body: form },
    user
  );
}

export async function deleteMyListing(user: User, listingId: string): Promise<{ removed: boolean }> {
  return apiRequest<{ removed: boolean }>(
    `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}`,
    { method: "DELETE" },
    user
  );
}

export async function copyShareUrl(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
