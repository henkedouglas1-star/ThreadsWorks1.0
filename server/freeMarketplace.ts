import express from "express";
import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type { Firestore, Query } from "firebase-admin/firestore";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import {
  MAX_BIO_CHARS,
  MAX_CREATOR_NAME_CHARS,
  MAX_FULL_DESCRIPTION_CHARS,
  MAX_SHORT_DESCRIPTION_CHARS,
  MAX_TARGET_AUDIENCE_CHARS,
  MAX_TITLE_CHARS,
  clampCoverFocal,
  externalUploadFormats,
  freebieCategories,
  freebieFormats,
  getListingCardSummary,
  getMoreFromCreatorListings,
  getRelatedMarketplaceListings,
  mapExportFormatToExtension,
  mapProductWorksFormatToCategory,
  marketplaceProductTypes,
  marketplaceReportReasons,
  matchesFreebie,
  maxCoverImageBytes,
  maxFreebieBytes,
  normalizeCoverFitMode,
  normalizeListingStatus,
  normalizeModerationStatus,
  productWorksImportFormats,
  safeAvatarUrl,
  sortMarketplaceListings,
  webLink,
  type MarketplaceAnalyticsSummary,
  type MarketplaceCoverFitMode,
  type MarketplaceListing,
  type MarketplaceListingDetailResponse,
  type MarketplaceListingStatus,
  type MarketplaceModerationAction,
  type MarketplaceModerationStatus,
  type MarketplaceProfile,
  type MarketplaceProfileResponse,
  type MarketplaceReportReason,
  type MarketplaceReportRecord,
  type MarketplaceSortOption,
  type ProductWorksImportCandidate,
  type ProductWorksImportFormat
} from "../src/types/freeMarketplace";
import {
  MAX_REPORT_DETAILS_CHARS,
  buildDeterministicShortDescription,
  countUnicodeCharacters,
  extractPlainTextFromRichText,
  normalizeMarketplaceText,
  sanitizeMarketplaceRichText,
  sliceUnicodeCharacters,
  validateMarketplaceListingFields,
  type MarketplaceFieldErrors
} from "../src/lib/marketplaceText";
import {
  generateMarketplaceShortDescription,
  inspectSafeImageBuffer,
  validateDigitalProductBuffer
} from "./marketplaceMediaAndFiles";
import { hasOwnerEntitlement } from "./ownerEntitlement";
import {
  PRODUCTWORKS_COLLECTIONS,
  ProductWorksAccessError,
  ProductWorksConflictError,
  ProductWorksNotFoundError,
  ProductWorksRateLimitError,
  ProductWorksValidationError,
  createProductExport,
  getProduct
} from "./productworksService";
import { getFormatDefinition, type ProductDocument } from "../src/types/productworks";
import { getRequestId, logStructuredError, logStructuredEvent } from "./structuredLogger";

export interface MarketplaceObjectHandle {
  save(buffer: Buffer, options: { resumable: boolean; contentType: string }): Promise<void>;
  createReadStream(): Readable;
  delete(options?: { ignoreNotFound?: boolean }): Promise<unknown>;
  getMetadata?: () => Promise<[Record<string, any>, ...unknown[]]>;
}

export interface MarketplaceObjectStore {
  file(key: string): MarketplaceObjectHandle;
}

export interface MarketplaceRoutesOptions {
  auth?: Auth;
  storage?: MarketplaceObjectStore;
  disableRateLimit?: boolean;
  disableCache?: boolean;
  isAdmin?: (uid: string) => Promise<boolean> | boolean;
}

const MAX_MULTIPART_BYTES = maxFreebieBytes + maxCoverImageBytes + 131072;
const STAGED_UPLOAD_TTL_MS = 2 * 60 * 60 * 1000;
const PUBLIC_LISTING_CACHE_TTL_MS = 15_000;

export const creatorIdForUid = (uid: string): string =>
  createHash("sha256").update("storeworks-profile/" + uid).digest("hex");

const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

export const safeMarketplaceFilename = (name: string): string => {
  const base =
    String(name || "download")
      .split(/[\\/]/)
      .pop() || "download";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "download").slice(-120);
};

export function detectSafeImageMimeType(
  buffer: Buffer
): "image/png" | "image/jpeg" | "image/webp" | null {
  return inspectSafeImageBuffer(buffer)?.mime ?? null;
}

const rateBuckets = new Map<string, number[]>();
const analyticsDedupe = new Map<string, number>();

interface PublicListingsCacheEntry {
  expiresAt: number;
  items: MarketplaceListing[];
  next: string | null;
}
const publicListingsCache = new Map<string, PublicListingsCacheEntry>();

export function resetMarketplaceRateLimitsForTesting(): void {
  rateBuckets.clear();
  analyticsDedupe.clear();
  publicListingsCache.clear();
}

function invalidatePublicListingCache(): void {
  publicListingsCache.clear();
}

function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    rateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(bucketKey, recent);
  return true;
}

function checkAndMarkAnalyticsDedupe(key: string, windowMs: number): boolean {
  const now = Date.now();
  const prev = analyticsDedupe.get(key);
  if (prev && now - prev < windowMs) {
    return false;
  }
  analyticsDedupe.set(key, now);
  if (analyticsDedupe.size > 5000) {
    for (const [k, ts] of analyticsDedupe.entries()) {
      if (now - ts > 15 * 60_000) analyticsDedupe.delete(k);
    }
  }
  return true;
}

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptimerobot|curl\/|wget\/|python-requests|go-http-client|axios\/|postmanruntime/i;

export function isLikelyAutomatedTraffic(req: express.Request): boolean {
  const ua = String(req.get("User-Agent") || "").trim();
  if (!ua) return false;
  return BOT_UA_REGEX.test(ua);
}

function getVisitorFingerprint(req: express.Request): string {
  const ip = String(req.ip || req.socket?.remoteAddress || "anon");
  const ua = String(req.get("User-Agent") || "").slice(0, 120);
  return createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 24);
}

function cleanText(value: unknown, maxChars: number): string {
  const normalized = normalizeMarketplaceText(value).trim();
  return sliceUnicodeCharacters(normalized, maxChars);
}

function sendValidationError(
  res: express.Response,
  fieldErrors: MarketplaceFieldErrors,
  fallbackMessage = "Please review the highlighted fields and try again."
) {
  const firstError = Object.values(fieldErrors).find((v) => typeof v === "string" && v.trim());
  return res.status(400).json({
    error: firstError || fallbackMessage,
    code: "VALIDATION_ERROR",
    fieldErrors
  });
}

function serializePublicProfile(
  id: string,
  raw?: Record<string, any> | null
): MarketplaceProfile {
  const socials = Array.isArray(raw?.socials)
    ? raw.socials
        .filter((item: unknown): item is string => typeof item === "string" && Boolean(item.trim()))
        .slice(0, 6)
    : [];
  const avatarUrl =
    typeof raw?.avatarObjectKey === "string" && raw.avatarObjectKey
      ? `/api/ecosystem/marketplace/profiles/${encodeURIComponent(id)}/avatar`
      : typeof raw?.avatarUrl === "string"
      ? raw.avatarUrl
      : "";
  return {
    id,
    name: typeof raw?.name === "string" ? raw.name : "",
    avatarUrl,
    bio: typeof raw?.bio === "string" ? raw.bio : "",
    website: typeof raw?.website === "string" ? raw.website : "",
    socials,
    ...(typeof raw?.profileConfirmed === "boolean"
      ? { profileConfirmed: raw.profileConfirmed }
      : {}),
    ...(typeof raw?.accountSyncedAt === "string" ? { accountSyncedAt: raw.accountSyncedAt } : {}),
    ...(typeof raw?.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
    ...(typeof raw?.storefrontVisits === "number" && Number.isFinite(raw.storefrontVisits)
      ? { storefrontVisits: Math.max(0, Math.floor(raw.storefrontVisits)) }
      : {})
  };
}

function isPubliclyVisibleListing(raw: Record<string, any> | undefined): boolean {
  if (!raw) return false;
  return (
    normalizeListingStatus(raw.status) === "published" &&
    normalizeModerationStatus(raw.moderationStatus) !== "hidden"
  );
}

function serializeListing(
  docId: string,
  raw: Record<string, any>,
  creator: MarketplaceProfile,
  options?: { forOwner?: boolean }
): MarketplaceListing {
  const status = normalizeListingStatus(raw.status);
  const moderationStatus = normalizeModerationStatus(raw.moderationStatus);
  const hasCover = typeof raw.coverObjectKey === "string" && raw.coverObjectKey.length > 0;
  const coverVersionTag =
    typeof raw.updatedAt === "string" && raw.updatedAt
      ? `?v=${encodeURIComponent(raw.updatedAt)}`
      : "";
  const coverImageUrl = hasCover
    ? options?.forOwner
      ? `/api/ecosystem/marketplace/me/listings/${encodeURIComponent(docId)}/cover${coverVersionTag}`
      : `/api/ecosystem/marketplace/listings/${encodeURIComponent(docId)}/cover${coverVersionTag}`
    : typeof raw.coverImageUrl === "string" && raw.coverImageUrl
    ? raw.coverImageUrl
    : null;
  const category = freebieCategories.some((c) => c === raw.category) ? raw.category : "Other";
  const productType = marketplaceProductTypes.some((t) => t === raw.productType)
    ? raw.productType
    : category;

  const title = String(raw.title || "");
  const description = String(raw.description || "");
  const storedShort =
    typeof raw.shortDescription === "string" && raw.shortDescription.trim()
      ? raw.shortDescription.trim()
      : buildDeterministicShortDescription(description, title, category);

  const nonNegInt = (val: unknown) =>
    typeof val === "number" && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;

  return {
    id: docId,
    title,
    description,
    shortDescription: storedShort,
    shortDescriptionManuallyEdited: Boolean(raw.shortDescriptionManuallyEdited),
    category,
    productType,
    targetAudience: typeof raw.targetAudience === "string" ? raw.targetAudience : "",
    format: String(raw.format || "pdf").toLowerCase(),
    bytes: typeof raw.bytes === "number" && Number.isFinite(raw.bytes) && raw.bytes > 0 ? Math.floor(raw.bytes) : 0,
    filename: typeof raw.filename === "string" ? raw.filename : undefined,
    fileSha256: typeof raw.sha256 === "string" ? raw.sha256 : null,
    status,
    sourceType: raw.sourceType === "productworks" ? "productworks" : "upload",
    sourceProductId: typeof raw.sourceProductId === "string" ? raw.sourceProductId : null,
    sourceVersionId: typeof raw.sourceVersionId === "string" ? raw.sourceVersionId : null,
    sourceVersionNumber:
      typeof raw.sourceVersionNumber === "number" ? raw.sourceVersionNumber : null,
    sourceExportFormat: typeof raw.sourceExportFormat === "string" ? raw.sourceExportFormat : null,
    coverImageUrl,
    coverFitMode: normalizeCoverFitMode(raw.coverFitMode),
    coverFocalX: clampCoverFocal(raw.coverFocalX, 50),
    coverFocalY: clampCoverFocal(raw.coverFocalY, 50),
    coverWidth: typeof raw.coverWidth === "number" && raw.coverWidth > 0 ? raw.coverWidth : null,
    coverHeight: typeof raw.coverHeight === "number" && raw.coverHeight > 0 ? raw.coverHeight : null,
    downloadCount: nonNegInt(raw.downloadCount),
    viewCount: nonNegInt(raw.viewCount),
    shareCount: nonNegInt(raw.shareCount),
    promoHandoffCount: nonNegInt(raw.promoHandoffCount),
    moderationStatus,
    ...(options?.forOwner && typeof raw.moderationReason === "string"
      ? { moderationReason: raw.moderationReason }
      : {}),
    isFree: true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : typeof raw.createdAt === "string"
        ? raw.createdAt
        : undefined,
    publishedAt:
      typeof raw.publishedAt === "string"
        ? raw.publishedAt
        : status === "published" && typeof raw.createdAt === "string"
        ? raw.createdAt
        : null,
    publicationConfirmedAt:
      typeof raw.publicationConfirmedAt === "string" ? raw.publicationConfirmedAt : null,
    creator
  };
}

function tryNormalizeWebLink(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  const candidate = raw.trim();
  try {
    return webLink(candidate);
  } catch {
    if (!/^https?:\/\//i.test(candidate) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(candidate)) {
      try {
        return webLink("https://" + candidate);
      } catch {
        return "";
      }
    }
    return "";
  }
}

function normalizeThreadsHandleToUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const handle = raw.trim().replace(/^@+/, "");
  if (!handle || !/^[A-Za-z0-9._]{1,40}$/.test(handle)) return "";
  return `https://www.threads.com/@${handle}`;
}

export async function deriveAccountPublicDefaults(
  db: Firestore,
  caller: { uid: string; claims?: Record<string, unknown> },
  auth?: Auth
): Promise<{
  name: string;
  avatarUrl: string;
  bio: string;
  website: string;
  socials: string[];
}> {
  const uid = caller.uid;
  const [authUser, businessSnap, userSnap, connectionSnap] = await Promise.all([
    auth ? auth.getUser(uid).catch(() => null) : Promise.resolve(null),
    db.collection("business_profiles").doc(`${uid}__primary`).get().catch(() => null),
    db.collection("users").doc(uid).get().catch(() => null),
    db.collection("connections").doc(uid).get().catch(() => null)
  ]);

  const bp = businessSnap?.exists ? (businessSnap.data() as Record<string, any>) : null;
  const userDoc = userSnap?.exists ? (userSnap.data() as Record<string, any>) : null;
  const connDoc = connectionSnap?.exists ? (connectionSnap.data() as Record<string, any>) : null;

  // NEVER expose email, uid, phoneNumber, or billing fields.
  const name = cleanText(
    authUser?.displayName ||
      caller.claims?.name ||
      bp?.creatorProfile?.creatorName ||
      bp?.businessProfile?.businessName ||
      userDoc?.displayName ||
      userDoc?.name ||
      userDoc?.creatorIdentity?.character?.name ||
      "",
    MAX_CREATOR_NAME_CHARS
  );

  const rawAvatar =
    authUser?.photoURL ||
    (typeof caller.claims?.picture === "string" ? caller.claims.picture : "") ||
    userDoc?.photoURL ||
    "";
  let avatarUrl = "";
  try {
    avatarUrl = safeAvatarUrl(rawAvatar);
  } catch {
    avatarUrl = "";
  }

  const bio = cleanText(
    bp?.creatorProfile?.professionalBackground ||
      bp?.businessProfile?.businessDescription ||
      bp?.creatorProfile?.expertise ||
      userDoc?.creatorIdentity?.whatYoureKnownFor ||
      userDoc?.bio ||
      "",
    MAX_BIO_CHARS
  );

  const website = tryNormalizeWebLink(
    bp?.businessProfile?.website || userDoc?.website || userDoc?.websiteUrl || ""
  );

  const socialCandidates: string[] = [];
  const threadsUrl = normalizeThreadsHandleToUrl(
    connDoc?.threadsUsername ||
      connDoc?.username ||
      userDoc?.threadsUsername ||
      userDoc?.threadsHandle
  );
  if (threadsUrl) socialCandidates.push(threadsUrl);

  const rawSocialLists = [userDoc?.socials, userDoc?.socialLinks, bp?.socialLinks];
  for (const list of rawSocialLists) {
    if (Array.isArray(list)) {
      for (const item of list) {
        const normalized = tryNormalizeWebLink(typeof item === "string" ? item : item?.url);
        if (normalized) socialCandidates.push(normalized);
      }
    }
  }

  const destinations = Array.isArray(userDoc?.contentDestinations)
    ? userDoc.contentDestinations
    : [];
  for (const dest of destinations) {
    const normalized = tryNormalizeWebLink(dest?.url);
    if (normalized && normalized !== website) {
      socialCandidates.push(normalized);
    }
  }

  const socials = [...new Set(socialCandidates)].slice(0, 6);
  return { name, avatarUrl, bio, website, socials };
}

function buildProductWorksDescription(product: ProductDocument): string {
  const completedSections = (product.sections || []).filter(
    (s) => s.status === "completed" && Array.isArray(s.blocks) && s.blocks.length > 0
  );
  const parts: string[] = [];
  if (product.subtitle?.trim()) {
    parts.push(product.subtitle.trim());
  } else if (product.promisedOutcome?.trim()) {
    parts.push(product.promisedOutcome.trim());
  }
  if (product.targetAudience?.trim()) {
    parts.push(`Built for ${product.targetAudience.trim()}.`);
  }
  if (completedSections.length > 0) {
    const highlights = completedSections
      .slice(0, 8)
      .map((s) => `- ${s.title}`)
      .join("\n");
    parts.push(`## What's Inside\n${highlights}`);
  }
  return sliceUnicodeCharacters(parts.join("\n\n"), MAX_FULL_DESCRIPTION_CHARS);
}

const PRODUCTWORKS_EXPORT_OPTIONS: ProductWorksImportCandidate["availableExportFormats"] = [
  {
    id: "pdf",
    label: "PDF Document",
    extension: "pdf",
    detail: "Reader-ready formatted digital download"
  },
  {
    id: "docx",
    label: "Word Document (DOCX)",
    extension: "docx",
    detail: "Editable template & workbook format"
  },
  {
    id: "markdown",
    label: "Markdown (.md)",
    extension: "md",
    detail: "Lightweight portable text format"
  },
  {
    id: "json",
    label: "Structured JSON",
    extension: "json",
    detail: "Portable structured data package"
  }
];

type Handler = (req: express.Request, res: express.Response) => Promise<unknown>;

function route(fn: Handler): express.RequestHandler {
  return (req, res, next) => {
    void fn(req, res).catch(next);
  };
}

function isConfirmedTrue(value: unknown): boolean {
  return value === true || value === "true" || value === "1";
}

function createErrorHandler() {
  return (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    if (err?.type === "entity.too.large") {
      return res.status(413).json({
        error: "Files exceed the maximum allowed upload size (10 MB digital product, 5 MB cover image).",
        code: "PAYLOAD_TOO_LARGE"
      });
    }
    if (err instanceof ProductWorksValidationError) {
      return res.status(400).json({ error: err.message });
    }
    if (err instanceof ProductWorksAccessError || err instanceof ProductWorksNotFoundError) {
      return res.status(404).json({ error: "The requested product was not found." });
    }
    if (err instanceof ProductWorksConflictError) {
      return res.status(409).json({ error: err.message });
    }
    if (err instanceof ProductWorksRateLimitError) {
      return res.status(429).json({ error: err.message });
    }
    logStructuredError({
      event: "storeworks_marketplace_error",
      requestId: getRequestId(req, res),
      app: "storeworks",
      route: req.originalUrl || req.url,
      method: req.method,
      statusCode: 503,
      error: err
    });
    return res
      .status(503)
      .json({ error: "The marketplace is temporarily unavailable. Please try again." });
  };
}

/**
 * Resolves actual stored byte size for legacy listings that had bytes: 0 or missing.
 * Updates Firestore lazily so cards and detail pages display accurate file sizes.
 */
async function repairZeroByteListingMetadata(
  docRef: any,
  raw: Record<string, any>,
  fileResolver: (key: string) => MarketplaceObjectHandle
): Promise<Record<string, any>> {
  const currentBytes = typeof raw.bytes === "number" && Number.isFinite(raw.bytes) ? raw.bytes : 0;
  if (currentBytes > 0 || !raw.objectKey || typeof raw.objectKey !== "string") {
    return raw;
  }
  const handle = fileResolver(raw.objectKey);
  if (typeof handle.getMetadata !== "function") {
    return raw;
  }
  try {
    const [meta] = await handle.getMetadata();
    const resolvedBytes = Number(meta?.size);
    if (Number.isFinite(resolvedBytes) && resolvedBytes > 0) {
      const exactBytes = Math.floor(resolvedBytes);
      await docRef.set({ bytes: exactBytes }, { merge: true }).catch(() => {});
      return { ...raw, bytes: exactBytes };
    }
  } catch {
    // Ignore storage lookup failure; keep existing metadata safely.
  }
  return raw;
}

/**
 * Syncs privacy-safe measured marketplace outcome counters under users/{uid}/telemetry/marketplace_metrics
 * for Prompt 15 (First Sale Engine & Success Score) without creating a separate analytics database.
 */
async function recordCreatorMarketplaceTelemetryEvent(
  db: Firestore,
  uid: string,
  delta: Partial<{
    publicationsCount: number;
    updatesCount: number;
    promoHandoffs: number;
  }>
): Promise<void> {
  if (!uid) return;
  try {
    const patch: Record<string, unknown> = {
      measurementBasis: "measured",
      updatedAt: new Date().toISOString()
    };
    if (delta.publicationsCount) {
      patch.publicationsCount = FieldValue.increment(delta.publicationsCount);
    }
    if (delta.updatesCount) {
      patch.updatesCount = FieldValue.increment(delta.updatesCount);
    }
    if (delta.promoHandoffs) {
      patch.promoHandoffs = FieldValue.increment(delta.promoHandoffs);
    }
    await db
      .collection("users")
      .doc(uid)
      .collection("telemetry")
      .doc("marketplace_metrics")
      .set(patch, { merge: true });
  } catch {
    // Telemetry is best-effort and must never fail creator workflows.
  }
}

export function marketplaceRoutes(
  db: Firestore,
  bucketName: string | undefined,
  access: "public" | "creator",
  options: MarketplaceRoutesOptions = {}
) {
  const router = express.Router();
  const listings = db.collection("marketplace_freebies");
  const profiles = db.collection("marketplace_profiles");
  const stagedUploads = db.collection("marketplace_staged_uploads");
  const reports = db.collection("marketplace_reports");

  const storageStore: MarketplaceObjectStore = options.storage || {
    file: (key: string) => getStorage().bucket(bucketName).file("marketplace/" + key)
  };
  const file = (key: string) => storageStore.file(key);

  const checkAdminAccess = async (uid: string): Promise<boolean> => {
    if (options.isAdmin) {
      return Boolean(await options.isAdmin(uid));
    }
    return hasOwnerEntitlement(uid);
  };

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  if (access === "public") {
    const loadPublicListingPage = async (
      creatorFilter: string,
      afterCursor: string
    ): Promise<{ items: MarketplaceListing[]; next: string | null }> => {
      const cacheKey = `pub:${creatorFilter}:${afterCursor}`;
      if (!options.disableCache) {
        const cached = publicListingsCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return { items: cached.items, next: cached.next };
        }
      }

      let query: Query = listings;
      if (creatorFilter) {
        query = query.where("creatorId", "==", creatorFilter);
      }
      query = query.orderBy(FieldPath.documentId());
      if (afterCursor) {
        query = query.startAfter(afterCursor);
      }
      const page = await query.limit(101).get();
      const rawDocs = page.docs.slice(0, 100);
      const visibleDocs = rawDocs.filter((d) => isPubliclyVisibleListing(d.data()));

      const creatorIds = [
        ...new Set(visibleDocs.map((d) => String(d.data().creatorId || "")).filter(Boolean))
      ];
      const refs = creatorIds.map((id) => profiles.doc(id));
      const creatorSnaps = refs.length ? await db.getAll(...refs) : [];
      const creators = new Map<string, MarketplaceProfile>(
        creatorSnaps
          .filter((d) => d.exists)
          .map((d) => [d.id, serializePublicProfile(d.id, d.data() as Record<string, any>)])
      );

      const repaired = await Promise.all(
        visibleDocs.map(async (d) => {
          const data = await repairZeroByteListingMetadata(
            d.ref,
            d.data() as Record<string, any>,
            file
          );
          const cid = String(data.creatorId || "");
          const creator = creators.get(cid) || serializePublicProfile(cid, { name: "Creator" });
          return serializeListing(d.id, data, creator, { forOwner: false });
        })
      );

      const next = page.size > 100 ? rawDocs[rawDocs.length - 1].id : null;
      if (!options.disableCache) {
        publicListingsCache.set(cacheKey, {
          expiresAt: Date.now() + PUBLIC_LISTING_CACHE_TTL_MS,
          items: repaired,
          next
        });
      }
      return { items: repaired, next };
    };

    router.get(
      "/profiles/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const snap = await profiles.doc(req.params.id).get();
        if (!snap.exists) return res.sendStatus(404);
        return res.json(serializePublicProfile(snap.id, snap.data() as Record<string, any>));
      })
    );

    router.post(
      "/profiles/:id/visit",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        if (isLikelyAutomatedTraffic(req)) {
          return res.json({ recorded: false, reason: "automated_traffic" });
        }
        const snap = await profiles.doc(req.params.id).get();
        if (!snap.exists) return res.sendStatus(404);
        const dedupeKey = `visit:${req.params.id}:${getVisitorFingerprint(req)}`;
        if (!checkAndMarkAnalyticsDedupe(dedupeKey, 5 * 60_000)) {
          return res.json({ recorded: false, reason: "deduplicated" });
        }
        await profiles
          .doc(req.params.id)
          .set(
            {
              storefrontVisits: FieldValue.increment(1),
              lastStorefrontVisitAt: new Date().toISOString()
            },
            { merge: true }
          )
          .catch(() => {});
        return res.json({ recorded: true });
      })
    );

    router.get(
      "/profiles/:id/avatar",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const snap = await profiles.doc(req.params.id).get();
        const data = snap.data() as Record<string, any> | undefined;
        if (!data || !data.avatarObjectKey || !data.avatarContentType) return res.sendStatus(404);
        res.set({
          "Content-Type": String(data.avatarContentType),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=300"
        });
        await pipeline(file(String(data.avatarObjectKey)).createReadStream(), res);
      })
    );

    router.get(
      "/listings",
      route(async (req, res) => {
        const creatorFilter =
          typeof req.query.creator === "string" ? req.query.creator.trim() : "";
        const afterCursor = typeof req.query.after === "string" ? req.query.after.trim() : "";
        if (creatorFilter && !validId(creatorFilter)) return res.sendStatus(400);
        if (afterCursor && !validId(afterCursor)) return res.sendStatus(400);

        const pageData = await loadPublicListingPage(creatorFilter, afterCursor);
        let items = [...pageData.items];

        const search = cleanText(req.query.q, 200);
        const category = cleanText(req.query.category, 60);
        const productType = cleanText(req.query.type, 60);
        const format = cleanText(req.query.format, 20);
        const sortParam = cleanText(req.query.sort, 20) as MarketplaceSortOption;

        if (search || category || productType || format) {
          items = items.filter((item) =>
            matchesFreebie(item, search, category, format, productType)
          );
        }
        const sort: MarketplaceSortOption =
          sortParam === "popular" || sortParam === "relevance" ? sortParam : "newest";
        items = sortMarketplaceListings(items, sort, search);

        return res.json({
          items,
          next: pageData.next
        });
      })
    );

    router.get(
      "/listings/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const rawData = snap.data() as Record<string, any> | undefined;
        if (!isPubliclyVisibleListing(rawData)) {
          return res.sendStatus(404);
        }
        const data = await repairZeroByteListingMetadata(ref, rawData!, file);
        const cid = String(data.creatorId || "");
        const profileSnap = cid ? await profiles.doc(cid).get() : null;
        const creator = profileSnap?.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(cid, { name: "Creator" });
        const serialized = serializeListing(snap.id, data, creator, { forOwner: false });

        // Deterministic related products + more from creator (reuses short cached public page)
        let relatedListings: MarketplaceListing[] = [];
        let moreFromCreator: MarketplaceListing[] = [];
        try {
          const pool = (await loadPublicListingPage("", "")).items;
          relatedListings = getRelatedMarketplaceListings(serialized, pool, 4);
          moreFromCreator = getMoreFromCreatorListings(serialized, pool, 4);
        } catch {
          // Non-fatal: still return primary product detail
        }

        const detailResponse: MarketplaceListingDetailResponse = {
          ...serialized,
          relatedListings,
          moreFromCreator
        };
        return res.json(detailResponse);
      })
    );

    // Privacy-safe measured event tracking for product views and shares (deduplicated + bot-filtered)
    router.post(
      "/listings/:id/events",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const eventType = req.body?.type;
        if (eventType !== "view" && eventType !== "share") {
          return res.status(400).json({ error: "Event type must be view or share." });
        }
        if (isLikelyAutomatedTraffic(req)) {
          return res.json({ recorded: false, reason: "automated_traffic" });
        }
        if (!options.disableRateLimit) {
          const fp = getVisitorFingerprint(req);
          if (!checkRateLimit(`evt:${fp}`, 60, 60_000)) {
            return res.status(429).json({ error: "Too many requests." });
          }
        }
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const data = snap.data() as Record<string, any> | undefined;
        if (!isPubliclyVisibleListing(data)) return res.sendStatus(404);

        const dedupeWindowMs = eventType === "view" ? 5 * 60_000 : 60_000;
        const dedupeKey = `evt:${eventType}:${req.params.id}:${getVisitorFingerprint(req)}`;
        if (!checkAndMarkAnalyticsDedupe(dedupeKey, dedupeWindowMs)) {
          return res.json({ recorded: false, reason: "deduplicated" });
        }

        const field = eventType === "view" ? "viewCount" : "shareCount";
        await ref.set({ [field]: FieldValue.increment(1) }, { merge: true }).catch(() => {});
        return res.json({ recorded: true, type: eventType });
      })
    );

    // Minimal Marketplace Safety: report a listing (never auto-removes based on unverified reports)
    router.post(
      "/listings/:id/report",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        if (!options.disableRateLimit) {
          const fp = getVisitorFingerprint(req);
          if (!checkRateLimit(`rpt:${fp}`, 5, 10 * 60_000)) {
            return res.status(429).json({
              error: "Too many report submissions. Please wait a few minutes before submitting another report."
            });
          }
        }
        const reason = req.body?.reason as MarketplaceReportReason;
        if (!marketplaceReportReasons.some((r) => r.id === reason)) {
          return res.status(400).json({
            error: "Select a valid report reason (spam, misleading, copyright, inappropriate, or broken download)."
          });
        }
        const detailsSanitized = sanitizeMarketplaceRichText(req.body?.details ?? "").text;
        if (countUnicodeCharacters(detailsSanitized) > MAX_REPORT_DETAILS_CHARS) {
          return res.status(400).json({
            error: `Report details must be ${MAX_REPORT_DETAILS_CHARS.toLocaleString()} characters or fewer.`
          });
        }

        const listingSnap = await listings.doc(req.params.id).get();
        const listingData = listingSnap.data() as Record<string, any> | undefined;
        if (!isPubliclyVisibleListing(listingData)) {
          return res.sendStatus(404);
        }

        // Optional authenticated reporter UID if Authorization Bearer token is passed
        let reporterKey = `anon:${getVisitorFingerprint(req)}`;
        const authHeader = req.headers.authorization;
        if (options.auth && authHeader?.startsWith("Bearer ")) {
          try {
            const decoded = await options.auth.verifyIdToken(authHeader.slice(7));
            reporterKey = `uid:${decoded.uid}`;
          } catch {
            // Fall back to visitor fingerprint
          }
        }

        const reportDocId = `rpt_${createHash("sha256")
          .update(`${req.params.id}:${reporterKey}`)
          .digest("hex")
          .slice(0, 24)}`;
        const reportRef = reports.doc(reportDocId);
        const now = new Date().toISOString();

        const reportPayload = {
          listingId: req.params.id,
          listingTitle: String(listingData?.title || "Untitled Product"),
          listingCreatorId: String(listingData?.creatorId || ""),
          reason,
          details: detailsSanitized,
          reporterFingerprint: createHash("sha256").update(reporterKey).digest("hex").slice(0, 16),
          status: "open",
          createdAt: now,
          reviewedAt: null,
          reviewNote: null,
          auditTrail: [
            {
              action: "report_submitted",
              actorId: "reporter",
              reason,
              timestamp: now
            }
          ]
        };

        try {
          await reportRef.create(reportPayload);
        } catch {
          return res.status(409).json({
            error: "You have already submitted a report for this product. Our team will review it.",
            code: "DUPLICATE_REPORT"
          });
        }

        // Track report count for admin prioritization ONLY — NEVER auto-hide/remove listing!
        await listings
          .doc(req.params.id)
          .set({ openReportCount: FieldValue.increment(1) }, { merge: true })
          .catch(() => {});

        logStructuredEvent({
          severity: "INFO",
          event: "storeworks_listing_reported",
          requestId: getRequestId(req, res),
          app: "storeworks",
          details: { listingId: req.params.id, reason }
        });

        return res.status(201).json({
          reportId: reportDocId,
          status: "open",
          message:
            "Thank you. Your report has been recorded for administrator review. Listings are not automatically removed without verification."
        });
      })
    );

    router.get(
      "/listings/:id/cover",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const data = (await listings.doc(req.params.id).get()).data() as
          | Record<string, any>
          | undefined;
        if (!isPubliclyVisibleListing(data) || !data?.coverObjectKey || !data?.coverContentType) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": String(data.coverContentType),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=300"
        });
        await pipeline(file(String(data.coverObjectKey)).createReadStream(), res);
      })
    );

    router.get(
      "/listings/:id/download",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        if (!options.disableRateLimit) {
          const ipKey = `dl:${req.ip || "anon"}`;
          if (!checkRateLimit(ipKey, 60, 60_000)) {
            return res
              .status(429)
              .json({ error: "Too many download requests. Please try again shortly." });
          }
        }
        const ref = listings.doc(req.params.id);
        const data = (await ref.get()).data() as Record<string, any> | undefined;
        if (!isPubliclyVisibleListing(data) || !data?.objectKey) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition":
            'attachment; filename="' + safeMarketplaceFilename(data.filename) + '"'
        });
        await pipeline(file(String(data.objectKey)).createReadStream(), res);
        // Track real completed downloads atomically (ignore obvious crawlers; deduplicate rapid double-taps)
        if (!isLikelyAutomatedTraffic(req)) {
          const dedupeKey = `dl:${req.params.id}:${getVisitorFingerprint(req)}`;
          if (checkAndMarkAnalyticsDedupe(dedupeKey, 10_000)) {
            await ref.set({ downloadCount: FieldValue.increment(1) }, { merge: true }).catch(() => {});
          }
        }
      })
    );
  } else {
    const owner = (req: express.Request) => creatorIdForUid((req as any).caller.uid);
    const callerUid = (req: express.Request) => String((req as any).caller.uid);

    const enforceCreatorRateLimit = (
      req: express.Request,
      res: express.Response,
      kind: "write" | "import" | "ai"
    ) => {
      if (options.disableRateLimit) return true;
      const limit = kind === "import" ? 12 : kind === "ai" ? 15 : 30;
      if (!checkRateLimit(`${kind}:${callerUid(req)}`, limit, 60_000)) {
        res
          .status(429)
          .json({ error: "Too many marketplace requests. Please wait a moment and try again." });
        return false;
      }
      return true;
    };

    const loadOrSyncCreatorProfile = async (
      req: express.Request,
      forceSync: boolean
    ): Promise<MarketplaceProfileResponse> => {
      const id = owner(req);
      const snap = await profiles.doc(id).get();
      const existing = snap.exists ? (snap.data() as Record<string, any>) : null;
      const accountDefaults = await deriveAccountPublicDefaults(
        db,
        (req as any).caller,
        options.auth
      );

      if (!existing) {
        const now = new Date().toISOString();
        const seeded: MarketplaceProfile = {
          id,
          name: accountDefaults.name,
          avatarUrl: accountDefaults.avatarUrl,
          bio: accountDefaults.bio,
          website: accountDefaults.website,
          socials: accountDefaults.socials,
          profileConfirmed: false,
          accountSyncedAt: now
        };
        if (seeded.name) {
          await profiles.doc(id).set({
            ...seeded,
            updatedAt: now
          });
        }
        return {
          ...seeded,
          syncedFromAccount: Boolean(
            seeded.name || seeded.bio || seeded.website || seeded.socials.length
          ),
          hasExistingProfile: Boolean(seeded.name),
          accountDefaults
        };
      }

      const serialized = serializePublicProfile(id, existing);
      const merged: MarketplaceProfile = forceSync
        ? {
            ...serialized,
            name: accountDefaults.name || serialized.name,
            avatarUrl: existing.avatarObjectKey
              ? serialized.avatarUrl
              : accountDefaults.avatarUrl || serialized.avatarUrl,
            bio: accountDefaults.bio || serialized.bio,
            website: accountDefaults.website || serialized.website,
            socials: [
              ...new Set([...(accountDefaults.socials || []), ...(serialized.socials || [])])
            ].slice(0, 6),
            accountSyncedAt: new Date().toISOString()
          }
        : {
            ...serialized,
            name: serialized.name || accountDefaults.name,
            avatarUrl: serialized.avatarUrl || accountDefaults.avatarUrl,
            bio: serialized.bio || accountDefaults.bio,
            website: serialized.website || accountDefaults.website,
            socials: serialized.socials.length > 0 ? serialized.socials : accountDefaults.socials
          };

      if (forceSync) {
        const updatePayload: Record<string, unknown> = {
          id,
          name: merged.name,
          bio: merged.bio || "",
          website: merged.website || "",
          socials: merged.socials || [],
          accountSyncedAt: merged.accountSyncedAt,
          updatedAt: new Date().toISOString()
        };
        if (!existing.avatarObjectKey) {
          updatePayload.avatarUrl = merged.avatarUrl || "";
        }
        await profiles.doc(id).set(updatePayload, { merge: true });
        invalidatePublicListingCache();
      }

      return {
        ...merged,
        syncedFromAccount: forceSync,
        hasExistingProfile: true,
        accountDefaults
      };
    };

    const resolveStagedUploadForOwner = async (
      creatorId: string,
      stagedId: unknown,
      expectedKind: "file" | "cover"
    ): Promise<Record<string, any> | null> => {
      if (typeof stagedId !== "string" || !validId(stagedId)) return null;
      const snap = await stagedUploads.doc(stagedId).get();
      const data = snap.data() as Record<string, any> | undefined;
      if (!data || data.creatorId !== creatorId || data.kind !== expectedKind) return null;
      if (typeof data.expiresAtMs === "number" && data.expiresAtMs < Date.now()) return null;
      return { id: snap.id, ...data };
    };

    router.get(
      "/profile",
      route(async (req, res) => {
        const forceSync = req.query.sync === "1" || req.query.sync === "true";
        const result = await loadOrSyncCreatorProfile(req, forceSync);
        return res.json(result);
      })
    );

    router.post(
      "/profile/sync",
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const result = await loadOrSyncCreatorProfile(req, true);
        return res.json(result);
      })
    );

    router.put(
      "/profile",
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const id = owner(req);
        const name = normalizeMarketplaceText(req.body?.name).trim();
        const bio = sanitizeMarketplaceRichText(req.body?.bio ?? "").text;
        const links = Array.isArray(req.body?.socials) ? req.body.socials : [];
        if (!name || countUnicodeCharacters(name) > MAX_CREATOR_NAME_CHARS) {
          return res.status(400).json({
            error: `Enter a public display name (1–${MAX_CREATOR_NAME_CHARS} characters).`
          });
        }
        if (countUnicodeCharacters(bio) > MAX_BIO_CHARS) {
          return res.status(400).json({
            error: `Keep your public bio under ${MAX_BIO_CHARS} characters.`
          });
        }
        if (links.length > 6) {
          return res.status(400).json({ error: "Add up to six public social links." });
        }
        let website = "";
        let socials: string[] = [];
        let avatarUrl = "";
        try {
          website = webLink(req.body?.website ?? "");
          socials = [...new Set<string>(links.map(webLink).filter(Boolean))];
          avatarUrl = safeAvatarUrl(req.body?.avatarUrl ?? "");
        } catch (e) {
          return res.status(400).json({ error: (e as Error).message });
        }

        const now = new Date().toISOString();
        const existingSnap = await profiles.doc(id).get();
        const existing = existingSnap.exists ? (existingSnap.data() as Record<string, any>) : null;
        const clearUploadedAvatar = Boolean(
          existing?.avatarObjectKey &&
            avatarUrl !== `/api/ecosystem/marketplace/profiles/${encodeURIComponent(id)}/avatar`
        );
        if (clearUploadedAvatar && existing?.avatarObjectKey) {
          await file(String(existing.avatarObjectKey))
            .delete({ ignoreNotFound: true })
            .catch(() => {});
        }

        const record: Record<string, unknown> = {
          id,
          name,
          bio,
          website,
          socials,
          avatarUrl: clearUploadedAvatar ? avatarUrl : existing?.avatarObjectKey ? "" : avatarUrl,
          ...(clearUploadedAvatar ? { avatarObjectKey: null, avatarContentType: null } : {}),
          profileConfirmed: true,
          updatedAt: now
        };
        await profiles.doc(id).set(record, { merge: true });
        invalidatePublicListingCache();
        const fresh = (await profiles.doc(id).get()).data() as Record<string, any>;
        return res.json(serializePublicProfile(id, fresh));
      })
    );

    router.post(
      "/profile/avatar",
      express.raw({ type: "multipart/form-data", limit: maxCoverImageBytes + 16384 }),
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const id = owner(req);
        let form: FormData;
        try {
          form = await new Response(req.body, {
            headers: { "Content-Type": req.get("Content-Type") || "" }
          }).formData();
        } catch {
          return res
            .status(400)
            .json({ error: "Select a PNG, JPEG, or WebP profile image up to 5 MB." });
        }
        const upload = form.get("avatar");
        if (!upload || typeof upload === "string" || !upload.size || upload.size > maxCoverImageBytes) {
          return res.status(400).json({ error: "Choose a PNG, JPEG, or WebP image up to 5 MB." });
        }
        const buffer = Buffer.from(await upload.arrayBuffer());
        const inspected = inspectSafeImageBuffer(buffer);
        if (!inspected) {
          return res
            .status(400)
            .json({ error: "Profile image must be a valid PNG, JPEG, or WebP file." });
        }

        const existingSnap = await profiles.doc(id).get();
        const existing = existingSnap.exists ? (existingSnap.data() as Record<string, any>) : null;
        const newKey = `avatars/${randomUUID()}`;
        await file(newKey).save(buffer, { resumable: false, contentType: inspected.mime });

        const now = new Date().toISOString();
        const defaults = existing?.name
          ? null
          : await deriveAccountPublicDefaults(db, (req as any).caller, options.auth);
        await profiles.doc(id).set(
          {
            id,
            ...(existing?.name ? {} : { name: defaults?.name || "" }),
            avatarObjectKey: newKey,
            avatarContentType: inspected.mime,
            avatarUrl: "",
            updatedAt: now
          },
          { merge: true }
        );

        if (existing?.avatarObjectKey && existing.avatarObjectKey !== newKey) {
          await file(String(existing.avatarObjectKey))
            .delete({ ignoreNotFound: true })
            .catch(() => {});
        }
        invalidatePublicListingCache();
        const fresh = (await profiles.doc(id).get()).data() as Record<string, any>;
        const profile = serializePublicProfile(id, fresh);
        return res.json({ avatarUrl: profile.avatarUrl || "", profile });
      })
    );

    // Persistent staged upload endpoint so retries after validation errors do NOT require reuploading files
    router.post(
      "/uploads",
      express.raw({ type: "multipart/form-data", limit: maxFreebieBytes + 65536 }),
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const id = owner(req);
        let form: FormData;
        try {
          form = await new Response(req.body, {
            headers: { "Content-Type": req.get("Content-Type") || "" }
          }).formData();
        } catch {
          return res.status(400).json({ error: "Select a valid file to upload." });
        }
        const kindRaw = form.get("kind");
        const kind = kindRaw === "cover" ? "cover" : "file";
        const upload = form.get("file") || form.get("cover");
        if (!upload || typeof upload === "string") {
          return sendValidationError(
            res,
            { [kind]: kind === "cover" ? "Select a cover image to upload." : "Select a digital product file to upload." }
          );
        }

        const buffer = Buffer.from(await upload.arrayBuffer());
        const now = Date.now();

        if (kind === "cover") {
          if (buffer.length <= 0 || buffer.length > maxCoverImageBytes) {
            return sendValidationError(res, {
              cover: "Cover image must be a valid PNG, JPEG, or WebP file up to 5 MB."
            });
          }
          const inspected = inspectSafeImageBuffer(buffer);
          if (!inspected) {
            return sendValidationError(res, {
              cover: "Cover image must be a valid PNG, JPEG, or WebP file."
            });
          }
          const objectKey = `covers/${randomUUID()}`;
          await file(objectKey).save(buffer, { resumable: false, contentType: inspected.mime });
          const stagedUploadId = `stg_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
          const sha256 = createHash("sha256").update(buffer).digest("hex");
          await stagedUploads.doc(stagedUploadId).set({
            creatorId: id,
            kind: "cover",
            objectKey,
            mimeType: inspected.mime,
            filename: safeMarketplaceFilename(upload.name || "cover.webp"),
            bytes: buffer.length,
            width: inspected.width,
            height: inspected.height,
            sha256,
            createdAt: new Date(now).toISOString(),
            expiresAtMs: now + STAGED_UPLOAD_TTL_MS
          });
          return res.status(201).json({
            stagedUploadId,
            kind: "cover",
            filename: safeMarketplaceFilename(upload.name || "cover.webp"),
            mimeType: inspected.mime,
            bytes: buffer.length,
            width: inspected.width,
            height: inspected.height,
            sha256
          });
        }

        const check = validateDigitalProductBuffer(
          buffer,
          upload.name,
          externalUploadFormats,
          maxFreebieBytes
        );
        if (!check.valid) {
          return sendValidationError(res, { file: check.error || "Invalid digital product file." });
        }

        const objectKey = randomUUID();
        await file(objectKey).save(buffer, {
          resumable: false,
          contentType: "application/octet-stream"
        });
        const stagedUploadId = `stg_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
        const safeName = safeMarketplaceFilename(upload.name);
        await stagedUploads.doc(stagedUploadId).set({
          creatorId: id,
          kind: "file",
          objectKey,
          format: check.format,
          filename: safeName,
          bytes: check.actualBytes,
          sha256: check.sha256,
          createdAt: new Date(now).toISOString(),
          expiresAtMs: now + STAGED_UPLOAD_TTL_MS
        });

        return res.status(201).json({
          stagedUploadId,
          kind: "file",
          filename: safeName,
          format: check.format,
          bytes: check.actualBytes,
          sha256: check.sha256
        });
      })
    );

    // On-demand AI short description generation (reuses Gemini client with deterministic fallback)
    router.post(
      "/short-description",
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "ai")) return;
        const title = cleanText(req.body?.title, MAX_TITLE_CHARS);
        const fullDescription = sanitizeMarketplaceRichText(req.body?.description ?? "").text;
        const category = cleanText(req.body?.category, 60);
        const targetAudience = cleanText(req.body?.targetAudience, MAX_TARGET_AUDIENCE_CHARS);

        if (!title && !fullDescription) {
          return res.status(400).json({
            error: "Enter a title or full description before generating a short summary."
          });
        }
        const generated = await generateMarketplaceShortDescription({
          title,
          fullDescription,
          category,
          targetAudience,
          useAi: true
        });
        return res.json(generated);
      })
    );

    // Creator Analytics Summary (real measured events only; syncs to Prompt 15 telemetry doc)
    router.get(
      "/analytics",
      route(async (req, res) => {
        const id = owner(req);
        const uid = callerUid(req);
        const [snap, profileSnap, telemetrySnap] = await Promise.all([
          listings.where("creatorId", "==", id).limit(100).get(),
          profiles.doc(id).get(),
          db
            .collection("users")
            .doc(uid)
            .collection("telemetry")
            .doc("marketplace_metrics")
            .get()
            .catch(() => null)
        ]);

        const profData = profileSnap.exists ? (profileSnap.data() as Record<string, any>) : null;
        const telemetryData = telemetrySnap?.exists
          ? (telemetrySnap.data() as Record<string, any>)
          : null;

        let publishedCount = 0;
        let draftCount = 0;
        let unpublishedCount = 0;
        let totalViews = 0;
        let totalDownloads = 0;
        let totalShares = 0;
        let promoHandoffs = 0;

        const perListing: MarketplaceAnalyticsSummary["listings"] = [];
        for (const doc of snap.docs) {
          const d = doc.data() as Record<string, any>;
          const status = normalizeListingStatus(d.status);
          if (status === "published") publishedCount += 1;
          else if (status === "draft") draftCount += 1;
          else unpublishedCount += 1;

          const views = typeof d.viewCount === "number" && d.viewCount > 0 ? Math.floor(d.viewCount) : 0;
          const downloads =
            typeof d.downloadCount === "number" && d.downloadCount > 0
              ? Math.floor(d.downloadCount)
              : 0;
          const shares =
            typeof d.shareCount === "number" && d.shareCount > 0 ? Math.floor(d.shareCount) : 0;
          const handoffs =
            typeof d.promoHandoffCount === "number" && d.promoHandoffCount > 0
              ? Math.floor(d.promoHandoffCount)
              : 0;

          totalViews += views;
          totalDownloads += downloads;
          totalShares += shares;
          promoHandoffs += handoffs;

          perListing.push({
            listingId: doc.id,
            title: String(d.title || "Untitled Product"),
            status,
            views,
            downloads,
            shares,
            promoHandoffs: handoffs
          });
        }

        const storefrontVisits =
          typeof profData?.storefrontVisits === "number" && profData.storefrontVisits > 0
            ? Math.floor(profData.storefrontVisits)
            : 0;
        const publicationsCount = Math.max(
          publishedCount,
          typeof telemetryData?.publicationsCount === "number"
            ? Math.floor(telemetryData.publicationsCount)
            : 0
        );
        const updatesCount =
          typeof telemetryData?.updatesCount === "number"
            ? Math.floor(telemetryData.updatesCount)
            : 0;

        const summary: MarketplaceAnalyticsSummary = {
          measurementBasis: "measured",
          totalProducts: snap.docs.length,
          publishedCount,
          draftCount,
          unpublishedCount,
          totalViews,
          totalDownloads,
          totalShares,
          promoHandoffs,
          storefrontVisits,
          publicationsCount,
          updatesCount,
          updatedAt: new Date().toISOString(),
          listings: perListing.sort((a, b) => b.downloads - a.downloads || b.views - a.views)
        };

        // Keep users/{uid}/telemetry/marketplace_metrics fresh for Prompt 15 Success Score
        await db
          .collection("users")
          .doc(uid)
          .collection("telemetry")
          .doc("marketplace_metrics")
          .set(
            {
              measurementBasis: "measured",
              publishedCount,
              totalViews,
              totalDownloads,
              totalShares,
              promoHandoffs,
              storefrontVisits,
              updatedAt: summary.updatedAt
            },
            { merge: true }
          )
          .catch(() => {});

        return res.json(summary);
      })
    );

    // Track Marketplace -> ThreadsWorks promotional handoff
    router.post(
      "/listings/:id/promo-handoff",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
        const uid = callerUid(req);
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const data = snap.data() as Record<string, any> | undefined;
        if (!data || data.creatorId !== id) return res.sendStatus(404);

        await ref.set({ promoHandoffCount: FieldValue.increment(1) }, { merge: true }).catch(() => {});
        await recordCreatorMarketplaceTelemetryEvent(db, uid, { promoHandoffs: 1 });
        return res.json({ recorded: true });
      })
    );

    // My Products Dashboard — all creator-owned listings (draft, published, unpublished)
    router.get(
      "/listings",
      route(async (req, res) => {
        const id = owner(req);
        const [snap, profileSnap] = await Promise.all([
          listings.where("creatorId", "==", id).limit(100).get(),
          profiles.doc(id).get()
        ]);
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        const items = await Promise.all(
          snap.docs.map(async (d) => {
            const repaired = await repairZeroByteListingMetadata(
              d.ref,
              d.data() as Record<string, any>,
              file
            );
            return serializeListing(d.id, repaired, creator, { forOwner: true });
          })
        );
        items.sort((a, b) =>
          (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "")
        );
        return res.json({ items });
      })
    );

    router.get(
      "/listings/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const rawData = snap.data() as Record<string, any> | undefined;
        if (!rawData || rawData.creatorId !== id) return res.sendStatus(404);
        const data = await repairZeroByteListingMetadata(ref, rawData, file);
        const profileSnap = await profiles.doc(id).get();
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        return res.json(serializeListing(snap.id, data, creator, { forOwner: true }));
      })
    );

    router.get(
      "/listings/:id/cover",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const data = (await listings.doc(req.params.id).get()).data() as
          | Record<string, any>
          | undefined;
        if (!data || data.creatorId !== owner(req) || !data.coverObjectKey || !data.coverContentType) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": String(data.coverContentType),
          "X-Content-Type-Options": "nosniff"
        });
        await pipeline(file(String(data.coverObjectKey)).createReadStream(), res);
      })
    );

    router.get(
      "/listings/:id/download",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const data = (await listings.doc(req.params.id).get()).data() as
          | Record<string, any>
          | undefined;
        if (!data || data.creatorId !== owner(req) || !data.objectKey) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition":
            'attachment; filename="' + safeMarketplaceFilename(data.filename) + '"'
        });
        await pipeline(file(String(data.objectKey)).createReadStream(), res);
      })
    );

    // ProductWorks Integration: list completed products eligible for StoreWorks import
    router.get(
      "/productworks/eligible",
      route(async (req, res) => {
        const uid = callerUid(req);
        const id = owner(req);
        const [productsSnap, existingListingsSnap] = await Promise.all([
          db.collection(PRODUCTWORKS_COLLECTIONS.PRODUCTS).where("ownerId", "==", uid).limit(50).get(),
          listings.where("creatorId", "==", id).limit(100).get()
        ]);

        const existingBySourceProduct = new Map<
          string,
          { id: string; status: MarketplaceListingStatus; versionNumber: number | null }
        >();
        for (const doc of existingListingsSnap.docs) {
          const data = doc.data() as Record<string, any>;
          if (typeof data.sourceProductId === "string" && data.sourceProductId) {
            existingBySourceProduct.set(data.sourceProductId, {
              id: doc.id,
              status: normalizeListingStatus(data.status),
              versionNumber:
                typeof data.sourceVersionNumber === "number" ? data.sourceVersionNumber : null
            });
          }
        }

        const candidates: ProductWorksImportCandidate[] = [];
        for (const doc of productsSnap.docs) {
          const prod = doc.data() as ProductDocument;
          if (!prod || prod.ownerId !== uid) continue;
          const completedSections = (prod.sections || []).filter(
            (s) => s.status === "completed" && Array.isArray(s.blocks) && s.blocks.length > 0
          );
          if (completedSections.length === 0 || !(prod.totalWordCount > 0)) continue;
          const category = mapProductWorksFormatToCategory(prod.format);
          const formatDef = getFormatDefinition(prod.format);
          const existing = existingBySourceProduct.get(prod.id);
          const fullDesc = buildProductWorksDescription(prod);
          candidates.push({
            productId: prod.id,
            projectId: prod.projectId,
            title: cleanText(prod.title, MAX_TITLE_CHARS) || "Untitled Product",
            subtitle: cleanText(prod.subtitle, 240),
            description: fullDesc,
            shortDescription: buildDeterministicShortDescription(fullDesc, prod.title, category),
            category,
            productType: category,
            targetAudience: cleanText(prod.targetAudience, MAX_TARGET_AUDIENCE_CHARS),
            promisedOutcome: cleanText(prod.promisedOutcome, 300),
            format: prod.format,
            formatLabel: formatDef.label,
            currentVersion: Number(prod.currentVersion) || 1,
            totalWordCount: Number(prod.totalWordCount) || 0,
            completedSections: completedSections.length,
            totalSections: (prod.sections || []).length,
            updatedAt: prod.updatedAt || prod.createdAt || "",
            availableExportFormats: PRODUCTWORKS_EXPORT_OPTIONS,
            existingListingId: existing?.id || null,
            existingListingStatus: existing?.status || null,
            existingListingVersionNumber: existing?.versionNumber ?? null
          });
        }

        candidates.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
        return res.json({ products: candidates });
      })
    );

    // ProductWorks Integration: import a completed ProductWorks product directly via existing export infrastructure
    router.post(
      "/productworks/import",
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "import")) return;
        const uid = callerUid(req);
        const id = owner(req);
        const productId = cleanText(req.body?.productId, 120);
        const exportFormat = cleanText(req.body?.exportFormat, 20) as ProductWorksImportFormat;
        const mode = req.body?.mode === "publish" ? "publish" : "draft";
        const publicationConfirmed = isConfirmedTrue(req.body?.publicationConfirmed);
        const updateExisting = Boolean(req.body?.updateExisting);
        const stagedCoverId = req.body?.stagedCoverId;
        const coverFitMode: MarketplaceCoverFitMode = normalizeCoverFitMode(req.body?.coverFitMode);
        const coverFocalX = clampCoverFocal(req.body?.coverFocalX, 50);
        const coverFocalY = clampCoverFocal(req.body?.coverFocalY, 50);

        if (!productId) {
          return res.status(400).json({ error: "Select a completed ProductWorks product to import." });
        }
        if (!productWorksImportFormats.some((f) => f === exportFormat)) {
          return res.status(400).json({ error: "Select PDF, DOCX, Markdown, or JSON export format." });
        }
        if (mode === "publish" && !publicationConfirmed) {
          return sendValidationError(res, {
            publicationConfirmed:
              "Review and confirm public publication before publishing this product to StoreWorks."
          });
        }

        const profileResp = await loadOrSyncCreatorProfile(req, false);
        if (mode === "publish" && !profileResp.name.trim()) {
          return sendValidationError(res, {
            profile: "Confirm your public creator display name before publishing."
          });
        }

        const product = await getProduct(db, uid, productId);
        const completedSections = (product.sections || []).filter(
          (s) => s.status === "completed" && Array.isArray(s.blocks) && s.blocks.length > 0
        );
        if (completedSections.length === 0 || !(product.totalWordCount > 0)) {
          return res.status(409).json({
            error:
              "Finish generating at least one completed section in ProductWorks before importing."
          });
        }

        const rawCategory = cleanText(req.body?.category, 60);
        const category = freebieCategories.some((c) => c === rawCategory)
          ? rawCategory
          : mapProductWorksFormatToCategory(product.format);
        const rawType = cleanText(req.body?.productType, 60);
        const productType = marketplaceProductTypes.some((t) => t === rawType) ? rawType : category;

        const validation = validateMarketplaceListingFields({
          title:
            typeof req.body?.title === "string" && req.body.title.trim()
              ? req.body.title
              : product.title || "Untitled Product",
          description:
            typeof req.body?.description === "string" && req.body.description.trim()
              ? req.body.description
              : buildProductWorksDescription(product),
          shortDescription: req.body?.shortDescription,
          category,
          productType,
          targetAudience:
            typeof req.body?.targetAudience === "string"
              ? req.body.targetAudience
              : product.targetAudience || "",
          allowedCategories: freebieCategories,
          allowedProductTypes: marketplaceProductTypes
        });
        if (!validation.valid) {
          return sendValidationError(res, validation.fieldErrors);
        }

        const existingSnap = await listings.where("creatorId", "==", id).limit(100).get();
        const duplicateDoc = existingSnap.docs.find((d) => d.data().sourceProductId === product.id);
        if (duplicateDoc && !updateExisting) {
          const dup = duplicateDoc.data() as Record<string, any>;
          return res.status(409).json({
            error:
              "This ProductWorks product is already in your StoreWorks library. Update the existing listing instead of creating a duplicate.",
            code: "DUPLICATE_PRODUCT_LISTING",
            existingListingId: duplicateDoc.id,
            existingListingStatus: normalizeListingStatus(dup.status),
            existingVersionNumber:
              typeof dup.sourceVersionNumber === "number" ? dup.sourceVersionNumber : null
          });
        }

        const { record, artifact } = await createProductExport(db, uid, product.id, exportFormat);
        const actualExportBytes = artifact.buffer ? artifact.buffer.length : 0;
        if (!artifact.buffer || actualExportBytes <= 0 || actualExportBytes > maxFreebieBytes) {
          return sendValidationError(res, {
            file: "The generated export exceeds the 10 MB StoreWorks free file limit or is empty. Try Markdown or PDF."
          });
        }

        const stagedCover = stagedCoverId
          ? await resolveStagedUploadForOwner(id, stagedCoverId, "cover")
          : null;

        const title = validation.normalized.title;
        const description = validation.normalized.description;
        const shortDescriptionManual = Boolean(
          req.body?.shortDescriptionManuallyEdited && validation.normalized.shortDescription
        );
        const shortDescription =
          validation.normalized.shortDescription ||
          buildDeterministicShortDescription(description, title, category);
        const targetAudience = validation.normalized.targetAudience;

        const formatExt = mapExportFormatToExtension(exportFormat);
        const filename = safeMarketplaceFilename(artifact.filename);
        const objectKey = randomUUID();
        await file(objectKey).save(artifact.buffer, {
          resumable: false,
          contentType: "application/octet-stream"
        });

        const now = new Date().toISOString();
        const targetStatus: MarketplaceListingStatus = mode === "publish" ? "published" : "draft";

        if (targetStatus === "published" && !profileResp.profileConfirmed) {
          await profiles.doc(id).set(
            {
              id,
              name: profileResp.name.trim(),
              bio: profileResp.bio || "",
              website: profileResp.website || "",
              socials: profileResp.socials || [],
              profileConfirmed: true,
              updatedAt: now
            },
            { merge: true }
          );
        }

        const profileSnap = await profiles.doc(id).get();
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, profileResp);

        const coverFields: Record<string, unknown> = stagedCover
          ? {
              coverObjectKey: stagedCover.objectKey,
              coverContentType: stagedCover.mimeType,
              coverWidth: stagedCover.width ?? null,
              coverHeight: stagedCover.height ?? null,
              coverFitMode,
              coverFocalX,
              coverFocalY
            }
          : {
              coverFitMode,
              coverFocalX,
              coverFocalY
            };

        if (duplicateDoc && updateExisting) {
          const prev = duplicateDoc.data() as Record<string, any>;
          const prevStatus = normalizeListingStatus(prev.status);
          const nextStatus: MarketplaceListingStatus =
            mode === "publish" ? "published" : prevStatus === "published" ? "published" : "draft";
          // Never overwrite manually edited short description unless explicitly supplied
          const resolvedShortDesc =
            validation.normalized.shortDescription ||
            (prev.shortDescriptionManuallyEdited && prev.shortDescription
              ? String(prev.shortDescription)
              : shortDescription);
          const updatedPayload: Record<string, unknown> = {
            title,
            description,
            shortDescription: resolvedShortDesc,
            shortDescriptionManuallyEdited: shortDescriptionManual || Boolean(prev.shortDescriptionManuallyEdited && !validation.normalized.shortDescription),
            category,
            productType,
            targetAudience,
            format: formatExt,
            bytes: actualExportBytes,
            filename,
            objectKey,
            sha256: artifact.sha256,
            status: nextStatus,
            sourceType: "productworks",
            sourceProductId: product.id,
            sourceVersionId: record.versionId,
            sourceVersionNumber: record.versionNumber,
            sourceExportFormat: exportFormat,
            ...coverFields,
            updatedAt: now,
            ...(nextStatus === "published"
              ? {
                  publishedAt: prev.publishedAt || now,
                  publicationConfirmedAt: now
                }
              : {})
          };
          await duplicateDoc.ref.set(updatedPayload, { merge: true });
          if (stagedCover) {
            await stagedUploads.doc(stagedCover.id).delete().catch(() => {});
          }
          if (prev.objectKey && prev.objectKey !== objectKey) {
            await file(String(prev.objectKey)).delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (stagedCover && prev.coverObjectKey && prev.coverObjectKey !== stagedCover.objectKey) {
            await file(String(prev.coverObjectKey)).delete({ ignoreNotFound: true }).catch(() => {});
          }
          invalidatePublicListingCache();
          await recordCreatorMarketplaceTelemetryEvent(db, uid, {
            updatesCount: 1,
            ...(nextStatus === "published" && prevStatus !== "published" ? { publicationsCount: 1 } : {})
          });
          const fresh = (await duplicateDoc.ref.get()).data() as Record<string, any>;
          return res.json({
            listing: serializeListing(duplicateDoc.id, fresh, creator, { forOwner: true }),
            updatedExisting: true
          });
        }

        const docId = `sw_${createHash("sha256").update(`${id}:pw:${product.id}`).digest("hex").slice(0, 24)}`;
        const ref = listings.doc(docId);
        const newPayload: Record<string, unknown> = {
          creatorId: id,
          title,
          description,
          shortDescription,
          shortDescriptionManuallyEdited: shortDescriptionManual,
          category,
          productType,
          targetAudience,
          format: formatExt,
          bytes: actualExportBytes,
          filename,
          objectKey,
          sha256: artifact.sha256,
          ...coverFields,
          status: targetStatus,
          moderationStatus: "active",
          sourceType: "productworks",
          sourceProductId: product.id,
          sourceVersionId: record.versionId,
          sourceVersionNumber: record.versionNumber,
          sourceExportFormat: exportFormat,
          downloadCount: 0,
          viewCount: 0,
          shareCount: 0,
          promoHandoffCount: 0,
          createdAt: now,
          updatedAt: now,
          publishedAt: targetStatus === "published" ? now : null,
          publicationConfirmedAt: targetStatus === "published" ? now : null
        };

        try {
          await ref.create(newPayload);
        } catch (err) {
          const winner = (await ref.get()).data();
          if (winner?.objectKey !== objectKey) {
            await file(objectKey).delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (!winner) throw err;
          return res.status(409).json({
            error: "This ProductWorks product is already imported into StoreWorks.",
            code: "DUPLICATE_PRODUCT_LISTING",
            existingListingId: ref.id
          });
        }

        if (stagedCover) {
          await stagedUploads.doc(stagedCover.id).delete().catch(() => {});
        }
        invalidatePublicListingCache();
        if (targetStatus === "published") {
          await recordCreatorMarketplaceTelemetryEvent(db, uid, { publicationsCount: 1 });
        }

        return res.status(201).json({
          listing: serializeListing(ref.id, newPayload, creator, { forOwner: true }),
          updatedExisting: false
        });
      })
    );

    const rawMultipartIfPresent: express.RequestHandler = (req, res, next) => {
      if ((req.get("Content-Type") || "").toLowerCase().includes("multipart/form-data")) {
        return express.raw({ type: "multipart/form-data", limit: MAX_MULTIPART_BYTES })(
          req,
          res,
          next
        );
      }
      return next();
    };

    // External Upload — create draft or published listing (supports direct multipart OR staged upload IDs for zero-reupload retries)
    router.post(
      "/listings",
      rawMultipartIfPresent,
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const id = owner(req);
        const uid = callerUid(req);
        const profileSnap = await profiles.doc(id).get();

        let fields: Record<string, unknown> = {};
        let directUpload: File | null = null;
        let directCover: File | null = null;

        if ((req.get("Content-Type") || "").toLowerCase().includes("multipart/form-data")) {
          let form: FormData;
          try {
            form = await new Response(req.body, {
              headers: { "Content-Type": req.get("Content-Type") || "" }
            }).formData();
          } catch {
            return sendValidationError(res, { file: "Select a valid file to upload." });
          }
          for (const key of [
            "title",
            "description",
            "shortDescription",
            "shortDescriptionManuallyEdited",
            "category",
            "productType",
            "targetAudience",
            "status",
            "publicationConfirmed",
            "requestId",
            "stagedFileId",
            "stagedCoverId",
            "coverFitMode",
            "coverFocalX",
            "coverFocalY"
          ]) {
            const val = form.get(key);
            if (typeof val === "string") fields[key] = val;
          }
          const maybeFile = form.get("file");
          if (maybeFile && typeof maybeFile !== "string" && maybeFile.size > 0) {
            directUpload = maybeFile;
          }
          const maybeCover = form.get("cover");
          if (maybeCover && typeof maybeCover !== "string" && maybeCover.size > 0) {
            directCover = maybeCover;
          }
        } else {
          fields = (req.body && typeof req.body === "object" ? req.body : {}) as Record<
            string,
            unknown
          >;
        }

        const targetStatus: MarketplaceListingStatus =
          fields.status === "draft" ? "draft" : "published";
        const publicationConfirmed = isConfirmedTrue(fields.publicationConfirmed);
        const fieldErrors: MarketplaceFieldErrors = {};

        if (targetStatus === "published") {
          const profData = profileSnap.data() as Record<string, any> | undefined;
          if (!profileSnap.exists || !String(profData?.name || "").trim()) {
            fieldErrors.profile = "Save your public creator profile first.";
          }
          if (!publicationConfirmed) {
            fieldErrors.publicationConfirmed =
              "Confirm public publication before publishing your product to the marketplace.";
          }
        }

        const validation = validateMarketplaceListingFields({
          title: fields.title,
          description: fields.description ?? "",
          shortDescription: fields.shortDescription ?? "",
          category: fields.category,
          productType:
            typeof fields.productType === "string" && fields.productType
              ? fields.productType
              : undefined,
          targetAudience: fields.targetAudience ?? "",
          allowedCategories: freebieCategories,
          allowedProductTypes: marketplaceProductTypes
        });
        Object.assign(fieldErrors, validation.fieldErrors);

        const stagedFile = !directUpload && fields.stagedFileId
          ? await resolveStagedUploadForOwner(id, fields.stagedFileId, "file")
          : null;
        if (!directUpload && !stagedFile) {
          fieldErrors.file =
            "Select a downloadable file (PDF, DOCX, ZIP, TXT, or Markdown up to 10 MB).";
        }

        let validatedDirectFile:
          | { buffer: Buffer; format: string; actualBytes: number; sha256: string; filename: string }
          | null = null;
        if (directUpload) {
          const buf = Buffer.from(await directUpload.arrayBuffer());
          const check = validateDigitalProductBuffer(
            buf,
            directUpload.name,
            externalUploadFormats,
            maxFreebieBytes
          );
          if (!check.valid) {
            fieldErrors.file =
              check.error || "Choose a PDF, DOCX, ZIP, TXT, or Markdown file up to 10 MB.";
          } else {
            validatedDirectFile = {
              buffer: buf,
              format: check.format,
              actualBytes: check.actualBytes,
              sha256: check.sha256,
              filename: safeMarketplaceFilename(directUpload.name)
            };
          }
        }

        let validatedDirectCover:
          | { buffer: Buffer; mime: "image/png" | "image/jpeg" | "image/webp"; width: number | null; height: number | null }
          | null = null;
        const stagedCover = !directCover && fields.stagedCoverId
          ? await resolveStagedUploadForOwner(id, fields.stagedCoverId, "cover")
          : null;
        if (directCover) {
          if (directCover.size > maxCoverImageBytes) {
            fieldErrors.cover = "Cover image must be 5 MB or smaller.";
          } else {
            const coverBuf = Buffer.from(await directCover.arrayBuffer());
            const inspected = inspectSafeImageBuffer(coverBuf);
            if (!inspected) {
              fieldErrors.cover = "Cover image must be a valid PNG, JPEG, or WebP file.";
            } else {
              validatedDirectCover = {
                buffer: coverBuf,
                mime: inspected.mime,
                width: inspected.width,
                height: inspected.height
              };
            }
          }
        }

        if (Object.keys(fieldErrors).length > 0) {
          return sendValidationError(res, fieldErrors);
        }

        const requestId = fields.requestId;
        if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
          return res.status(400).json({ error: "Invalid request identifier. Please retry." });
        }

        const ref = listings.doc(createHash("sha256").update(id + requestId).digest("hex"));
        const existing = await ref.get();
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        if (existing.exists) {
          return res.json({
            id: ref.id,
            listing: serializeListing(ref.id, existing.data() as Record<string, any>, creator, {
              forOwner: true
            })
          });
        }

        let objectKey = "";
        let format = "";
        let bytes = 0;
        let filename = "";
        let sha256 = "";
        let uploadedNewObject = false;

        if (validatedDirectFile) {
          objectKey = randomUUID();
          await file(objectKey).save(validatedDirectFile.buffer, {
            resumable: false,
            contentType: "application/octet-stream"
          });
          uploadedNewObject = true;
          format = validatedDirectFile.format;
          bytes = validatedDirectFile.actualBytes;
          filename = validatedDirectFile.filename;
          sha256 = validatedDirectFile.sha256;
        } else if (stagedFile) {
          objectKey = String(stagedFile.objectKey);
          format = String(stagedFile.format);
          bytes = Number(stagedFile.bytes);
          filename = String(stagedFile.filename);
          sha256 = String(stagedFile.sha256 || "");
        }

        let coverObjectKey: string | null = null;
        let coverContentType: string | null = null;
        let coverWidth: number | null = null;
        let coverHeight: number | null = null;
        let uploadedNewCover = false;

        if (validatedDirectCover) {
          coverObjectKey = `covers/${randomUUID()}`;
          await file(coverObjectKey).save(validatedDirectCover.buffer, {
            resumable: false,
            contentType: validatedDirectCover.mime
          });
          uploadedNewCover = true;
          coverContentType = validatedDirectCover.mime;
          coverWidth = validatedDirectCover.width;
          coverHeight = validatedDirectCover.height;
        } else if (stagedCover) {
          coverObjectKey = String(stagedCover.objectKey);
          coverContentType = String(stagedCover.mimeType);
          coverWidth = typeof stagedCover.width === "number" ? stagedCover.width : null;
          coverHeight = typeof stagedCover.height === "number" ? stagedCover.height : null;
        }

        const category = String(fields.category);
        const productType =
          typeof fields.productType === "string" &&
          marketplaceProductTypes.some((t) => t === fields.productType)
            ? fields.productType
            : category;
        const shortDescriptionManual = Boolean(
          isConfirmedTrue(fields.shortDescriptionManuallyEdited) &&
            validation.normalized.shortDescription
        );
        const shortDescription =
          validation.normalized.shortDescription ||
          buildDeterministicShortDescription(
            validation.normalized.description,
            validation.normalized.title,
            category
          );

        const now = new Date().toISOString();
        const payload: Record<string, unknown> = {
          creatorId: id,
          title: validation.normalized.title,
          description: validation.normalized.description,
          shortDescription,
          shortDescriptionManuallyEdited: shortDescriptionManual,
          category,
          productType,
          targetAudience: validation.normalized.targetAudience,
          format,
          bytes,
          filename,
          sha256,
          objectKey,
          ...(coverObjectKey
            ? {
                coverObjectKey,
                coverContentType,
                coverWidth,
                coverHeight
              }
            : {}),
          coverFitMode: normalizeCoverFitMode(fields.coverFitMode),
          coverFocalX: clampCoverFocal(fields.coverFocalX, 50),
          coverFocalY: clampCoverFocal(fields.coverFocalY, 50),
          status: targetStatus,
          moderationStatus: "active",
          sourceType: "upload",
          sourceProductId: null,
          sourceVersionId: null,
          sourceVersionNumber: null,
          sourceExportFormat: null,
          downloadCount: 0,
          viewCount: 0,
          shareCount: 0,
          promoHandoffCount: 0,
          createdAt: now,
          updatedAt: now,
          publishedAt: targetStatus === "published" ? now : null,
          publicationConfirmedAt: targetStatus === "published" ? now : null
        };

        try {
          await ref.create(payload);
        } catch (err) {
          const winner = (await ref.get()).data();
          if (uploadedNewObject && winner?.objectKey !== objectKey) {
            await file(objectKey).delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (uploadedNewCover && coverObjectKey && winner?.coverObjectKey !== coverObjectKey) {
            await file(coverObjectKey).delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (!winner) throw err;
        }

        if (stagedFile) {
          await stagedUploads.doc(stagedFile.id).delete().catch(() => {});
        }
        if (stagedCover) {
          await stagedUploads.doc(stagedCover.id).delete().catch(() => {});
        }
        invalidatePublicListingCache();
        if (targetStatus === "published") {
          await recordCreatorMarketplaceTelemetryEvent(db, uid, { publicationsCount: 1 });
        }

        const saved = (await ref.get()).data() as Record<string, any>;
        return res.status(201).json({
          id: ref.id,
          listing: serializeListing(ref.id, saved, creator, { forOwner: true })
        });
      })
    );

    // Edit listing metadata, status (publish/unpublish/draft), file, or cover image (multipart or JSON with staged IDs)
    router.patch(
      "/listings/:id",
      rawMultipartIfPresent,
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
        const uid = callerUid(req);
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const existing = snap.data() as Record<string, any> | undefined;
        if (!existing || existing.creatorId !== id) return res.sendStatus(404);

        let body: Record<string, unknown> = {};
        let replacementFile: File | null = null;
        let coverUpload: File | null = null;

        if ((req.get("Content-Type") || "").toLowerCase().includes("multipart/form-data")) {
          let form: FormData;
          try {
            form = await new Response(req.body, {
              headers: { "Content-Type": req.get("Content-Type") || "" }
            }).formData();
          } catch {
            return res.status(400).json({ error: "Invalid multipart update request." });
          }
          for (const key of [
            "title",
            "description",
            "shortDescription",
            "shortDescriptionManuallyEdited",
            "category",
            "productType",
            "targetAudience",
            "status",
            "publicationConfirmed",
            "removeCover",
            "stagedFileId",
            "stagedCoverId",
            "coverFitMode",
            "coverFocalX",
            "coverFocalY"
          ]) {
            const val = form.get(key);
            if (typeof val === "string") body[key] = val;
          }
          const maybeFile = form.get("file");
          if (maybeFile && typeof maybeFile !== "string" && maybeFile.size > 0) {
            replacementFile = maybeFile;
          }
          const maybeCover = form.get("cover");
          if (maybeCover && typeof maybeCover !== "string" && maybeCover.size > 0) {
            coverUpload = maybeCover;
          }
        } else {
          body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<
            string,
            unknown
          >;
        }

        const fieldErrors: MarketplaceFieldErrors = {};
        const patch: Record<string, unknown> = {};

        const validation = validateMarketplaceListingFields({
          title: body.title !== undefined ? body.title : existing.title,
          description: body.description !== undefined ? body.description : existing.description,
          shortDescription:
            body.shortDescription !== undefined ? body.shortDescription : undefined,
          category: body.category !== undefined ? body.category : existing.category,
          productType: body.productType !== undefined ? body.productType : undefined,
          targetAudience:
            body.targetAudience !== undefined ? body.targetAudience : existing.targetAudience,
          allowedCategories: freebieCategories,
          allowedProductTypes: marketplaceProductTypes,
          requireTitle: body.title !== undefined,
          requireCategory: body.category !== undefined
        });
        Object.assign(fieldErrors, validation.fieldErrors);

        if (body.title !== undefined && !fieldErrors.title) {
          patch.title = validation.normalized.title;
        }
        if (body.description !== undefined && !fieldErrors.description) {
          patch.description = validation.normalized.description;
          // Auto-refresh shortDescription only when NOT manually edited and no explicit shortDescription was passed
          if (body.shortDescription === undefined && !existing.shortDescriptionManuallyEdited) {
            patch.shortDescription = buildDeterministicShortDescription(
              validation.normalized.description,
              String(patch.title || existing.title || ""),
              String(body.category || existing.category || "Guide")
            );
          }
        }
        if (body.shortDescription !== undefined && !fieldErrors.shortDescription) {
          const explicitShort = validation.normalized.shortDescription;
          patch.shortDescription =
            explicitShort ||
            buildDeterministicShortDescription(
              String(patch.description ?? existing.description ?? ""),
              String(patch.title ?? existing.title ?? ""),
              String(body.category ?? existing.category ?? "Guide")
            );
          patch.shortDescriptionManuallyEdited = Boolean(
            explicitShort &&
              (body.shortDescriptionManuallyEdited === undefined
                ? true
                : isConfirmedTrue(body.shortDescriptionManuallyEdited))
          );
        }
        if (body.category !== undefined && !fieldErrors.category) {
          patch.category = body.category;
        }
        if (body.productType !== undefined && !fieldErrors.productType) {
          patch.productType = body.productType;
        }
        if (body.targetAudience !== undefined && !fieldErrors.targetAudience) {
          patch.targetAudience = validation.normalized.targetAudience;
        }
        if (body.coverFitMode !== undefined) {
          patch.coverFitMode = normalizeCoverFitMode(body.coverFitMode);
        }
        if (body.coverFocalX !== undefined) {
          patch.coverFocalX = clampCoverFocal(body.coverFocalX, 50);
        }
        if (body.coverFocalY !== undefined) {
          patch.coverFocalY = clampCoverFocal(body.coverFocalY, 50);
        }

        const currentStatus = normalizeListingStatus(existing.status);
        let nextStatus = currentStatus;
        if (body.status !== undefined) {
          if (
            body.status !== "draft" &&
            body.status !== "published" &&
            body.status !== "unpublished"
          ) {
            return res
              .status(400)
              .json({ error: "Status must be draft, published, or unpublished." });
          }
          nextStatus = body.status;
          if (nextStatus === "published" && currentStatus !== "published") {
            if (!isConfirmedTrue(body.publicationConfirmed)) {
              fieldErrors.publicationConfirmed =
                "Confirm public publication before making this product public.";
            }
            const profileSnap = await profiles.doc(id).get();
            const prof = profileSnap.data() as Record<string, any> | undefined;
            if (!profileSnap.exists || !String(prof?.name || "").trim()) {
              fieldErrors.profile = "Save your public creator profile before publishing.";
            }
            if (!existing.objectKey && !replacementFile && !body.stagedFileId) {
              fieldErrors.file = "Attach a downloadable file before publishing.";
            }
            const nowIso = new Date().toISOString();
            patch.publishedAt = existing.publishedAt || nowIso;
            patch.publicationConfirmedAt = nowIso;
          }
          patch.status = nextStatus;
        }

        const stagedFile = !replacementFile && body.stagedFileId
          ? await resolveStagedUploadForOwner(id, body.stagedFileId, "file")
          : null;
        const stagedCover = !coverUpload && body.stagedCoverId
          ? await resolveStagedUploadForOwner(id, body.stagedCoverId, "cover")
          : null;

        let validatedReplacement:
          | { buffer: Buffer; format: string; actualBytes: number; sha256: string; filename: string }
          | null = null;
        if (replacementFile) {
          const buf = Buffer.from(await replacementFile.arrayBuffer());
          const check = validateDigitalProductBuffer(
            buf,
            replacementFile.name,
            freebieFormats,
            maxFreebieBytes
          );
          if (!check.valid) {
            fieldErrors.file = check.error || "Replacement file must be a supported format up to 10 MB.";
          } else {
            validatedReplacement = {
              buffer: buf,
              format: check.format,
              actualBytes: check.actualBytes,
              sha256: check.sha256,
              filename: safeMarketplaceFilename(replacementFile.name)
            };
          }
        }

        let validatedCover:
          | { buffer: Buffer; mime: "image/png" | "image/jpeg" | "image/webp"; width: number | null; height: number | null }
          | null = null;
        if (coverUpload) {
          if (coverUpload.size > maxCoverImageBytes) {
            fieldErrors.cover = "Cover image must be 5 MB or smaller.";
          } else {
            const coverBuf = Buffer.from(await coverUpload.arrayBuffer());
            const inspected = inspectSafeImageBuffer(coverBuf);
            if (!inspected) {
              fieldErrors.cover = "Cover image must be a valid PNG, JPEG, or WebP file.";
            } else {
              validatedCover = {
                buffer: coverBuf,
                mime: inspected.mime,
                width: inspected.width,
                height: inspected.height
              };
            }
          }
        }

        if (Object.keys(fieldErrors).length > 0) {
          return sendValidationError(res, fieldErrors);
        }

        let oldObjectKeyToDelete: string | null = null;
        if (validatedReplacement) {
          const newObjectKey = randomUUID();
          await file(newObjectKey).save(validatedReplacement.buffer, {
            resumable: false,
            contentType: "application/octet-stream"
          });
          patch.objectKey = newObjectKey;
          patch.format = validatedReplacement.format;
          patch.bytes = validatedReplacement.actualBytes;
          patch.sha256 = validatedReplacement.sha256;
          patch.filename = validatedReplacement.filename;
          oldObjectKeyToDelete = existing.objectKey ? String(existing.objectKey) : null;
        } else if (stagedFile) {
          patch.objectKey = String(stagedFile.objectKey);
          patch.format = String(stagedFile.format);
          patch.bytes = Number(stagedFile.bytes);
          patch.sha256 = String(stagedFile.sha256 || "");
          patch.filename = String(stagedFile.filename);
          oldObjectKeyToDelete =
            existing.objectKey && existing.objectKey !== stagedFile.objectKey
              ? String(existing.objectKey)
              : null;
        }

        let oldCoverKeyToDelete: string | null = null;
        if (validatedCover) {
          const newCoverKey = `covers/${randomUUID()}`;
          await file(newCoverKey).save(validatedCover.buffer, {
            resumable: false,
            contentType: validatedCover.mime
          });
          patch.coverObjectKey = newCoverKey;
          patch.coverContentType = validatedCover.mime;
          patch.coverWidth = validatedCover.width;
          patch.coverHeight = validatedCover.height;
          oldCoverKeyToDelete = existing.coverObjectKey ? String(existing.coverObjectKey) : null;
        } else if (stagedCover) {
          patch.coverObjectKey = String(stagedCover.objectKey);
          patch.coverContentType = String(stagedCover.mimeType);
          patch.coverWidth = typeof stagedCover.width === "number" ? stagedCover.width : null;
          patch.coverHeight = typeof stagedCover.height === "number" ? stagedCover.height : null;
          oldCoverKeyToDelete =
            existing.coverObjectKey && existing.coverObjectKey !== stagedCover.objectKey
              ? String(existing.coverObjectKey)
              : null;
        } else if (isConfirmedTrue(body.removeCover) && existing.coverObjectKey) {
          patch.coverObjectKey = null;
          patch.coverContentType = null;
          patch.coverWidth = null;
          patch.coverHeight = null;
          oldCoverKeyToDelete = String(existing.coverObjectKey);
        }

        patch.updatedAt = new Date().toISOString();
        await ref.set(patch, { merge: true });

        if (stagedFile) {
          await stagedUploads.doc(stagedFile.id).delete().catch(() => {});
        }
        if (stagedCover) {
          await stagedUploads.doc(stagedCover.id).delete().catch(() => {});
        }
        if (oldObjectKeyToDelete) {
          await file(oldObjectKeyToDelete).delete({ ignoreNotFound: true }).catch(() => {});
        }
        if (oldCoverKeyToDelete) {
          await file(oldCoverKeyToDelete).delete({ ignoreNotFound: true }).catch(() => {});
        }

        invalidatePublicListingCache();
        await recordCreatorMarketplaceTelemetryEvent(db, uid, {
          updatesCount: 1,
          ...(nextStatus === "published" && currentStatus !== "published"
            ? { publicationsCount: 1 }
            : {})
        });

        const [freshSnap, profileSnap] = await Promise.all([ref.get(), profiles.doc(id).get()]);
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        return res.json({
          listing: serializeListing(ref.id, freshSnap.data() as Record<string, any>, creator, {
            forOwner: true
          })
        });
      })
    );

    router.post(
      "/listings/:id/cover",
      express.raw({ type: "multipart/form-data", limit: maxCoverImageBytes + 16384 }),
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
        const ref = listings.doc(req.params.id);
        const snap = await ref.get();
        const existing = snap.data() as Record<string, any> | undefined;
        if (!existing || existing.creatorId !== id) return res.sendStatus(404);

        let form: FormData;
        try {
          form = await new Response(req.body, {
            headers: { "Content-Type": req.get("Content-Type") || "" }
          }).formData();
        } catch {
          return res
            .status(400)
            .json({ error: "Select a PNG, JPEG, or WebP cover image up to 5 MB." });
        }
        const upload = form.get("cover");
        if (!upload || typeof upload === "string" || !upload.size || upload.size > maxCoverImageBytes) {
          return res
            .status(400)
            .json({ error: "Cover image must be a PNG, JPEG, or WebP file up to 5 MB." });
        }
        const buffer = Buffer.from(await upload.arrayBuffer());
        const inspected = inspectSafeImageBuffer(buffer);
        if (!inspected) {
          return res
            .status(400)
            .json({ error: "Cover image must be a valid PNG, JPEG, or WebP file." });
        }

        const newCoverKey = `covers/${randomUUID()}`;
        await file(newCoverKey).save(buffer, { resumable: false, contentType: inspected.mime });
        const coverFitMode = normalizeCoverFitMode(form.get("coverFitMode") ?? existing.coverFitMode);
        const coverFocalX = clampCoverFocal(form.get("coverFocalX") ?? existing.coverFocalX, 50);
        const coverFocalY = clampCoverFocal(form.get("coverFocalY") ?? existing.coverFocalY, 50);

        await ref.set(
          {
            coverObjectKey: newCoverKey,
            coverContentType: inspected.mime,
            coverWidth: inspected.width,
            coverHeight: inspected.height,
            coverFitMode,
            coverFocalX,
            coverFocalY,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
        if (existing.coverObjectKey && existing.coverObjectKey !== newCoverKey) {
          await file(String(existing.coverObjectKey))
            .delete({ ignoreNotFound: true })
            .catch(() => {});
        }
        invalidatePublicListingCache();
        const [freshSnap, profileSnap] = await Promise.all([ref.get(), profiles.doc(id).get()]);
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        return res.json({
          listing: serializeListing(ref.id, freshSnap.data() as Record<string, any>, creator, {
            forOwner: true
          })
        });
      })
    );

    router.delete(
      "/listings/:id",
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        if (!validId(req.params.id)) return res.sendStatus(404);
        const ref = listings.doc(req.params.id);
        const snapshot = await ref.get();
        const data = snapshot.data() as Record<string, any> | undefined;
        if (!data || data.creatorId !== owner(req)) return res.sendStatus(404);
        if (data.objectKey) {
          await file(String(data.objectKey)).delete({ ignoreNotFound: true }).catch(() => {});
        }
        if (data.coverObjectKey) {
          await file(String(data.coverObjectKey)).delete({ ignoreNotFound: true }).catch(() => {});
        }
        await ref.delete(snapshot.updateTime ? { lastUpdateTime: snapshot.updateTime } : undefined);
        invalidatePublicListingCache();
        return res.json({ removed: true });
      })
    );

    // -------------------------------------------------------------------------
    // Authorized Administrator Moderation Endpoints (Server-Authoritative)
    // -------------------------------------------------------------------------

    router.get(
      "/moderation/access",
      route(async (req, res) => {
        const isAdmin = await checkAdminAccess(callerUid(req));
        return res.json({ isAdmin });
      })
    );

    router.get(
      "/moderation/reports",
      route(async (req, res) => {
        const isAdmin = await checkAdminAccess(callerUid(req));
        if (!isAdmin) {
          return res.status(403).json({ error: "Administrator access required." });
        }
        const snap = await reports.limit(100).get();
        const listingIds = [
          ...new Set(
            snap.docs
              .map((d) => String(d.data().listingId || ""))
              .filter((lid) => validId(lid))
          )
        ];
        const listingSnaps = listingIds.length
          ? await db.getAll(...listingIds.map((lid) => listings.doc(lid)))
          : [];
        const listingStatusMap = new Map<string, MarketplaceModerationStatus>(
          listingSnaps
            .filter((s) => s.exists)
            .map((s) => [s.id, normalizeModerationStatus(s.data()?.moderationStatus)])
        );

        const items: MarketplaceReportRecord[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, any>;
            const lid = String(raw.listingId || "");
            return {
              id: d.id,
              listingId: lid,
              listingTitle: String(raw.listingTitle || "Untitled Product"),
              listingCreatorId: String(raw.listingCreatorId || ""),
              listingModerationStatus: listingStatusMap.get(lid) || "active",
              reason: (raw.reason || "spam") as MarketplaceReportReason,
              details: String(raw.details || ""),
              status:
                raw.status === "reviewed" || raw.status === "dismissed" || raw.status === "actioned"
                  ? raw.status
                  : "open",
              createdAt: String(raw.createdAt || ""),
              reviewedAt: typeof raw.reviewedAt === "string" ? raw.reviewedAt : null,
              reviewNote: typeof raw.reviewNote === "string" ? raw.reviewNote : null,
              auditTrail: Array.isArray(raw.auditTrail) ? raw.auditTrail : []
            };
          })
          .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

        return res.json({ reports: items });
      })
    );

    router.post(
      "/moderation/listings/:id/decision",
      route(async (req, res) => {
        const uid = callerUid(req);
        const isAdmin = await checkAdminAccess(uid);
        if (!isAdmin) {
          return res.status(403).json({ error: "Administrator access required." });
        }
        if (!validId(req.params.id)) return res.sendStatus(404);

        const action = req.body?.action as MarketplaceModerationAction;
        if (
          action !== "dismiss" &&
          action !== "mark_under_review" &&
          action !== "hide" &&
          action !== "restore"
        ) {
          return res.status(400).json({
            error: "Action must be dismiss, mark_under_review, hide, or restore."
          });
        }

        const reason = cleanText(req.body?.reason, 500);
        const reportId = typeof req.body?.reportId === "string" && validId(req.body.reportId)
          ? req.body.reportId
          : null;

        const listingRef = listings.doc(req.params.id);
        const listingSnap = await listingRef.get();
        const listingData = listingSnap.data() as Record<string, any> | undefined;
        if (!listingData) return res.sendStatus(404);

        const now = new Date().toISOString();
        const nextModerationStatus: MarketplaceModerationStatus =
          action === "hide"
            ? "hidden"
            : action === "mark_under_review"
            ? "under_review"
            : "active";

        const auditEntry = {
          action,
          actorId: creatorIdForUid(uid).slice(0, 16),
          reason:
            reason ||
            (action === "hide"
              ? "Hidden by marketplace moderator after report review."
              : action === "mark_under_review"
              ? "Marked under review by marketplace moderator."
              : action === "restore"
              ? "Restored to active visibility by marketplace moderator."
              : "Report dismissed after review."),
          timestamp: now
        };

        const prevAudit = Array.isArray(listingData.moderationAuditTrail)
          ? listingData.moderationAuditTrail.slice(-25)
          : [];
        await listingRef.set(
          {
            moderationStatus: nextModerationStatus,
            moderationReason:
              nextModerationStatus === "active" ? null : auditEntry.reason,
            moderationUpdatedAt: now,
            moderationAuditTrail: [...prevAudit, auditEntry]
          },
          { merge: true }
        );

        if (reportId) {
          const rRef = reports.doc(reportId);
          const rSnap = await rRef.get();
          const rData = rSnap.data() as Record<string, any> | undefined;
          if (rData && rData.listingId === req.params.id) {
            const prevReportAudit = Array.isArray(rData.auditTrail)
              ? rData.auditTrail.slice(-25)
              : [];
            await rRef.set(
              {
                status: action === "dismiss" ? "dismissed" : "actioned",
                reviewedAt: now,
                reviewNote: auditEntry.reason,
                auditTrail: [...prevReportAudit, auditEntry]
              },
              { merge: true }
            );
          }
        }

        invalidatePublicListingCache();
        logStructuredEvent({
          severity: "INFO",
          event: "storeworks_moderation_decision",
          requestId: getRequestId(req, res),
          app: "storeworks",
          details: { listingId: req.params.id, action, nextModerationStatus }
        });

        return res.json({
          listingId: req.params.id,
          moderationStatus: nextModerationStatus,
          auditEntry
        });
      })
    );
  }

  router.use(createErrorHandler());
  return router;
}
