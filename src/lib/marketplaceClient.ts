import type { User } from "firebase/auth";
import type {
  MarketplaceAnalyticsSummary,
  MarketplaceCoverFitMode,
  MarketplaceListing,
  MarketplaceListingDetailResponse,
  MarketplaceListingStatus,
  MarketplaceModerationAction,
  MarketplaceProfile,
  MarketplaceProfileResponse,
  MarketplaceReportReason,
  MarketplaceReportRecord,
  MarketplaceSortOption,
  ProductWorksImportCandidate,
  ProductWorksImportFormat,
  StagedUploadResponse
} from "../types/freeMarketplace";
import type { MarketplaceFieldErrors } from "./marketplaceText";

export const MARKETPLACE_API_BASE = "/api/ecosystem/marketplace";

export class MarketplaceApiError extends Error {
  status: number;
  code?: string;
  fieldErrors?: MarketplaceFieldErrors;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "MarketplaceApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors =
      details?.fieldErrors && typeof details.fieldErrors === "object"
        ? (details.fieldErrors as MarketplaceFieldErrors)
        : undefined;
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
        : response.status === 413
        ? "Your upload exceeds the maximum allowed file size."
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
): Promise<MarketplaceListingDetailResponse> {
  return apiRequest<MarketplaceListingDetailResponse>(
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

export async function trackPublicListingEvent(
  listingId: string,
  type: "view" | "share"
): Promise<void> {
  try {
    await fetch(`${MARKETPLACE_API_BASE}/listings/${encodeURIComponent(listingId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type })
    });
  } catch {
    // Best-effort non-blocking telemetry
  }
}

export async function trackStorefrontVisit(creatorId: string): Promise<void> {
  try {
    await fetch(`${MARKETPLACE_API_BASE}/profiles/${encodeURIComponent(creatorId)}/visit`, {
      method: "POST"
    });
  } catch {
    // Best-effort non-blocking telemetry
  }
}

export async function trackListingPromoHandoff(user: User, listingId: string): Promise<void> {
  try {
    await apiRequest(
      `${MARKETPLACE_API_BASE}/me/listings/${encodeURIComponent(listingId)}/promo-handoff`,
      { method: "POST" },
      user
    );
  } catch {
    // Best-effort non-blocking telemetry
  }
}

export async function submitListingReport(
  listingId: string,
  payload: { reason: MarketplaceReportReason; details?: string },
  user?: User | null
): Promise<{ reportId: string; status: string; message: string }> {
  return apiRequest<{ reportId: string; status: string; message: string }>(
    `${MARKETPLACE_API_BASE}/listings/${encodeURIComponent(listingId)}/report`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    user
  );
}

export async function fetchMyMarketplaceProfile(
  user: User,
  options?: { sync?: boolean }
): Promise<MarketplaceProfileResponse> {
  const suffix = options?.sync ? "?sync=1" : "";
  return apiRequest<MarketplaceProfileResponse>(
    `${MARKETPLACE_API_BASE}/me/profile${suffix}`,
    {},
    user
  );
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

/**
 * Stages a digital product file or cover image with real upload progress via XHR,
 * returning a persistent server-validated upload reference so retries never re-upload.
 */
export async function stageMarketplaceUpload(
  user: User,
  kind: "file" | "cover",
  file: File,
  onProgress?: (percent: number) => void
): Promise<StagedUploadResponse> {
  const token = await user.getIdToken();
  const form = new FormData();
  form.set("kind", kind);
  form.set(kind, file, file.name);

  if (typeof XMLHttpRequest === "undefined") {
    onProgress?.(50);
    const res = await apiRequest<StagedUploadResponse>(
      `${MARKETPLACE_API_BASE}/me/uploads`,
      { method: "POST", body: form },
      user
    );
    onProgress?.(100);
    return res;
  }

  return new Promise<StagedUploadResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${MARKETPLACE_API_BASE}/me/uploads`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(xhr.responseText || "{}");
      } catch {
        body = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(body as unknown as StagedUploadResponse);
      } else {
        const message =
          typeof body.error === "string" && body.error.trim()
            ? body.error
            : xhr.status === 413
            ? "This file exceeds the maximum allowed upload size."
            : "Upload failed. Please check the file and try again.";
        reject(
          new MarketplaceApiError(
            message,
            xhr.status,
            typeof body.code === "string" ? body.code : undefined,
            body
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new MarketplaceApiError("Network error while uploading file. Please retry.", 0));
    };

    xhr.send(form);
  });
}

export async function generateShortDescriptionFromFull(
  user: User,
  payload: {
    title: string;
    description: string;
    category?: string;
    targetAudience?: string;
  }
): Promise<{ shortDescription: string; source: "ai" | "deterministic_fallback" }> {
  return apiRequest<{ shortDescription: string; source: "ai" | "deterministic_fallback" }>(
    `${MARKETPLACE_API_BASE}/me/short-description`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    user
  );
}

export async function fetchMyMarketplaceAnalytics(
  user: User
): Promise<MarketplaceAnalyticsSummary> {
  return apiRequest<MarketplaceAnalyticsSummary>(
    `${MARKETPLACE_API_BASE}/me/analytics`,
    {},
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

export async function fetchMyListingById(
  user: User,
  listingId: string
): Promise<MarketplaceListing> {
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
    shortDescription?: string;
    shortDescriptionManuallyEdited?: boolean;
    category?: string;
    productType?: string;
    targetAudience?: string;
    mode?: "draft" | "publish";
    publicationConfirmed?: boolean;
    updateExisting?: boolean;
    stagedCoverId?: string;
    coverFitMode?: MarketplaceCoverFitMode;
    coverFocalX?: number;
    coverFocalY?: number;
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
  payload: FormData | Record<string, unknown>
): Promise<{ id: string; listing: MarketplaceListing }> {
  if (payload instanceof FormData) {
    return apiRequest<{ id: string; listing: MarketplaceListing }>(
      `${MARKETPLACE_API_BASE}/me/listings`,
      { method: "POST", body: payload },
      user
    );
  }
  return apiRequest<{ id: string; listing: MarketplaceListing }>(
    `${MARKETPLACE_API_BASE}/me/listings`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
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
        shortDescription?: string;
        shortDescriptionManuallyEdited?: boolean;
        category?: string;
        productType?: string;
        targetAudience?: string;
        status?: MarketplaceListingStatus;
        publicationConfirmed?: boolean;
        stagedFileId?: string;
        stagedCoverId?: string;
        removeCover?: boolean;
        coverFitMode?: MarketplaceCoverFitMode;
        coverFocalX?: number;
        coverFocalY?: number;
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
  coverFile: File,
  options?: {
    coverFitMode?: MarketplaceCoverFitMode;
    coverFocalX?: number;
    coverFocalY?: number;
  }
): Promise<{ listing: MarketplaceListing }> {
  const form = new FormData();
  form.set("cover", coverFile);
  if (options?.coverFitMode) form.set("coverFitMode", options.coverFitMode);
  if (options?.coverFocalX !== undefined) form.set("coverFocalX", String(options.coverFocalX));
  if (options?.coverFocalY !== undefined) form.set("coverFocalY", String(options.coverFocalY));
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

export async function fetchModerationAccess(user: User): Promise<{ isAdmin: boolean }> {
  return apiRequest<{ isAdmin: boolean }>(`${MARKETPLACE_API_BASE}/me/moderation/access`, {}, user);
}

export async function fetchModerationReports(
  user: User
): Promise<{ reports: MarketplaceReportRecord[] }> {
  return apiRequest<{ reports: MarketplaceReportRecord[] }>(
    `${MARKETPLACE_API_BASE}/me/moderation/reports`,
    {},
    user
  );
}

export async function submitModerationDecision(
  user: User,
  listingId: string,
  payload: {
    action: MarketplaceModerationAction;
    reason?: string;
    reportId?: string;
  }
): Promise<{ listingId: string; moderationStatus: string }> {
  return apiRequest<{ listingId: string; moderationStatus: string }>(
    `${MARKETPLACE_API_BASE}/me/moderation/listings/${encodeURIComponent(listingId)}/decision`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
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
