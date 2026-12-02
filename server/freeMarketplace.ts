import express from "express";
import { createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type { Firestore, Query } from "firebase-admin/firestore";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import {
  externalUploadFormats,
  freebieCategories,
  freebieFormats,
  mapExportFormatToExtension,
  mapProductWorksFormatToCategory,
  marketplaceProductTypes,
  matchesFreebie,
  maxCoverImageBytes,
  maxFreebieBytes,
  normalizeListingStatus,
  productWorksImportFormats,
  safeAvatarUrl,
  sortMarketplaceListings,
  webLink,
  type MarketplaceListing,
  type MarketplaceListingStatus,
  type MarketplaceProfile,
  type MarketplaceProfileResponse,
  type MarketplaceSortOption,
  type ProductWorksImportCandidate,
  type ProductWorksImportFormat
} from "../src/types/freeMarketplace";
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
import { getRequestId, logStructuredError } from "./structuredLogger";

export interface MarketplaceObjectHandle {
  save(buffer: Buffer, options: { resumable: boolean; contentType: string }): Promise<void>;
  createReadStream(): Readable;
  delete(options?: { ignoreNotFound?: boolean }): Promise<unknown>;
}

export interface MarketplaceObjectStore {
  file(key: string): MarketplaceObjectHandle;
}

export interface MarketplaceRoutesOptions {
  auth?: Auth;
  storage?: MarketplaceObjectStore;
  disableRateLimit?: boolean;
}

const MAX_MULTIPART_BYTES = maxFreebieBytes + maxCoverImageBytes + 65536;

export const creatorIdForUid = (uid: string): string =>
  createHash("sha256").update("storeworks-profile/" + uid).digest("hex");

const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

export const safeMarketplaceFilename = (name: string): string => {
  const base = String(name || "download")
    .split(/[\\/]/)
    .pop() || "download";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "download").slice(-120);
};

export function detectSafeImageMimeType(buffer: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (!buffer || buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

const rateBuckets = new Map<string, number[]>();

export function resetMarketplaceRateLimitsForTesting(): void {
  rateBuckets.clear();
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

function cleanText(value: unknown, maxLen: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLen) : "";
}

function serializePublicProfile(id: string, raw?: Record<string, any> | null): MarketplaceProfile {
  const socials = Array.isArray(raw?.socials)
    ? raw.socials.filter((item: unknown): item is string => typeof item === "string" && Boolean(item.trim())).slice(0, 6)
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
    ...(typeof raw?.profileConfirmed === "boolean" ? { profileConfirmed: raw.profileConfirmed } : {}),
    ...(typeof raw?.accountSyncedAt === "string" ? { accountSyncedAt: raw.accountSyncedAt } : {}),
    ...(typeof raw?.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {})
  };
}

function serializeListing(
  docId: string,
  raw: Record<string, any>,
  creator: MarketplaceProfile,
  options?: { forOwner?: boolean }
): MarketplaceListing {
  const status = normalizeListingStatus(raw.status);
  const hasCover = typeof raw.coverObjectKey === "string" && raw.coverObjectKey.length > 0;
  const coverImageUrl = hasCover
    ? options?.forOwner
      ? `/api/ecosystem/marketplace/me/listings/${encodeURIComponent(docId)}/cover`
      : `/api/ecosystem/marketplace/listings/${encodeURIComponent(docId)}/cover`
    : typeof raw.coverImageUrl === "string" && raw.coverImageUrl
    ? raw.coverImageUrl
    : null;
  const category = freebieCategories.some((c) => c === raw.category) ? raw.category : "Other";
  const productType = marketplaceProductTypes.some((t) => t === raw.productType)
    ? raw.productType
    : category;

  return {
    id: docId,
    title: String(raw.title || ""),
    description: String(raw.description || ""),
    category,
    productType,
    targetAudience: typeof raw.targetAudience === "string" ? raw.targetAudience : "",
    format: String(raw.format || "pdf").toLowerCase(),
    bytes: typeof raw.bytes === "number" && Number.isFinite(raw.bytes) ? raw.bytes : 0,
    filename: typeof raw.filename === "string" ? raw.filename : undefined,
    status,
    sourceType: raw.sourceType === "productworks" ? "productworks" : "upload",
    sourceProductId: typeof raw.sourceProductId === "string" ? raw.sourceProductId : null,
    sourceVersionId: typeof raw.sourceVersionId === "string" ? raw.sourceVersionId : null,
    sourceVersionNumber:
      typeof raw.sourceVersionNumber === "number" ? raw.sourceVersionNumber : null,
    sourceExportFormat: typeof raw.sourceExportFormat === "string" ? raw.sourceExportFormat : null,
    coverImageUrl,
    downloadCount:
      typeof raw.downloadCount === "number" && Number.isFinite(raw.downloadCount) && raw.downloadCount >= 0
        ? Math.floor(raw.downloadCount)
        : 0,
    isFree: true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    publishedAt: typeof raw.publishedAt === "string" ? raw.publishedAt : status === "published" && typeof raw.createdAt === "string" ? raw.createdAt : null,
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
    80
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
    600
  );

  const website = tryNormalizeWebLink(
    bp?.businessProfile?.website || userDoc?.website || userDoc?.websiteUrl || ""
  );

  const socialCandidates: string[] = [];
  const threadsUrl = normalizeThreadsHandleToUrl(
    connDoc?.threadsUsername || connDoc?.username || userDoc?.threadsUsername || userDoc?.threadsHandle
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

  const destinations = Array.isArray(userDoc?.contentDestinations) ? userDoc.contentDestinations : [];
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
      .slice(0, 5)
      .map((s) => `• ${s.title}`)
      .join("\n");
    parts.push(`What's inside:\n${highlights}`);
  }
  return parts.join("\n\n").slice(0, 2000);
}

const PRODUCTWORKS_EXPORT_OPTIONS: ProductWorksImportCandidate["availableExportFormats"] = [
  { id: "pdf", label: "PDF Document", extension: "pdf", detail: "Reader-ready formatted digital download" },
  { id: "docx", label: "Word Document (DOCX)", extension: "docx", detail: "Editable template & workbook format" },
  { id: "markdown", label: "Markdown (.md)", extension: "md", detail: "Lightweight portable text format" },
  { id: "json", label: "Structured JSON", extension: "json", detail: "Portable structured data package" }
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
      return res.status(413).json({ error: "Files exceed the maximum allowed upload size." });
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
    return res.status(503).json({ error: "The marketplace is temporarily unavailable. Please try again." });
  };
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
  const storageStore: MarketplaceObjectStore = options.storage || {
    file: (key: string) => getStorage().bucket(bucketName).file("marketplace/" + key)
  };
  const file = (key: string) => storageStore.file(key);

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  if (access === "public") {
    router.get(
      "/profiles/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const snap = await profiles.doc(req.params.id).get();
        if (!snap.exists) return res.sendStatus(404);
        return res.json(serializePublicProfile(snap.id, snap.data() as Record<string, any>));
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
        let query: Query = listings;
        if (req.query.creator) {
          if (!validId(req.query.creator)) return res.sendStatus(400);
          query = query.where("creatorId", "==", req.query.creator);
        }
        query = query.orderBy(FieldPath.documentId());
        if (req.query.after) {
          if (!validId(req.query.after)) return res.sendStatus(400);
          query = query.startAfter(req.query.after);
        }
        const page = await query.limit(101).get();
        const rawDocs = page.docs.slice(0, 100);
        const publishedDocs = rawDocs.filter((d) => normalizeListingStatus(d.data().status) === "published");

        const creatorIds = [...new Set(publishedDocs.map((d) => String(d.data().creatorId || "")).filter(Boolean))];
        const refs = creatorIds.map((id) => profiles.doc(id));
        const creatorSnaps = refs.length ? await db.getAll(...refs) : [];
        const creators = new Map<string, MarketplaceProfile>(
          creatorSnaps
            .filter((d) => d.exists)
            .map((d) => [d.id, serializePublicProfile(d.id, d.data() as Record<string, any>)])
        );

        let items: MarketplaceListing[] = publishedDocs.map((d) => {
          const data = d.data() as Record<string, any>;
          const cid = String(data.creatorId || "");
          const creator = creators.get(cid) || serializePublicProfile(cid, { name: "Creator" });
          return serializeListing(d.id, data, creator, { forOwner: false });
        });

        const search = cleanText(req.query.q, 200);
        const category = cleanText(req.query.category, 60);
        const productType = cleanText(req.query.type, 60);
        const format = cleanText(req.query.format, 20);
        const sortParam = cleanText(req.query.sort, 20) as MarketplaceSortOption;

        if (search || category || productType || format) {
          items = items.filter((item) => matchesFreebie(item, search, category, format, productType));
        }
        const sort: MarketplaceSortOption =
          sortParam === "popular" || sortParam === "relevance" ? sortParam : "newest";
        items = sortMarketplaceListings(items, sort, search);

        return res.json({
          items,
          next: page.size > 100 ? rawDocs[rawDocs.length - 1].id : null
        });
      })
    );

    router.get(
      "/listings/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const snap = await listings.doc(req.params.id).get();
        const data = snap.data() as Record<string, any> | undefined;
        if (!data || normalizeListingStatus(data.status) !== "published") {
          return res.sendStatus(404);
        }
        const cid = String(data.creatorId || "");
        const profileSnap = cid ? await profiles.doc(cid).get() : null;
        const creator = profileSnap?.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(cid, { name: "Creator" });
        return res.json(serializeListing(snap.id, data, creator, { forOwner: false }));
      })
    );

    router.get(
      "/listings/:id/cover",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const data = (await listings.doc(req.params.id).get()).data() as Record<string, any> | undefined;
        if (
          !data ||
          normalizeListingStatus(data.status) !== "published" ||
          !data.coverObjectKey ||
          !data.coverContentType
        ) {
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
            return res.status(429).json({ error: "Too many download requests. Please try again shortly." });
          }
        }
        const ref = listings.doc(req.params.id);
        const data = (await ref.get()).data() as Record<string, any> | undefined;
        if (!data || normalizeListingStatus(data.status) !== "published" || !data.objectKey) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": 'attachment; filename="' + safeMarketplaceFilename(data.filename) + '"'
        });
        await pipeline(file(String(data.objectKey)).createReadStream(), res);
        // Track real completed downloads atomically (never fabricate counts).
        await ref.set({ downloadCount: FieldValue.increment(1) }, { merge: true }).catch(() => {});
      })
    );
  } else {
    const owner = (req: express.Request) => creatorIdForUid((req as any).caller.uid);
    const callerUid = (req: express.Request) => String((req as any).caller.uid);

    const enforceCreatorRateLimit = (req: express.Request, res: express.Response, kind: "write" | "import") => {
      if (options.disableRateLimit) return true;
      const limit = kind === "import" ? 12 : 30;
      if (!checkRateLimit(`${kind}:${callerUid(req)}`, limit, 60_000)) {
        res.status(429).json({ error: "Too many marketplace requests. Please wait a moment and try again." });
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
      const accountDefaults = await deriveAccountPublicDefaults(db, (req as any).caller, options.auth);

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
          syncedFromAccount: Boolean(seeded.name || seeded.bio || seeded.website || seeded.socials.length),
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
            socials: [...new Set([...(accountDefaults.socials || []), ...(serialized.socials || [])])].slice(0, 6),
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
      }

      return {
        ...merged,
        syncedFromAccount: forceSync,
        hasExistingProfile: true,
        accountDefaults
      };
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
        const name = req.body?.name;
        const bio = req.body?.bio ?? "";
        const links = Array.isArray(req.body?.socials) ? req.body.socials : [];
        if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
          return res.status(400).json({ error: "Enter a public display name (1–80 characters)." });
        }
        if (typeof bio !== "string" || bio.length > 600) {
          return res.status(400).json({ error: "Keep your public bio under 600 characters." });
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
          await file(String(existing.avatarObjectKey)).delete({ ignoreNotFound: true }).catch(() => {});
        }

        const record: Record<string, unknown> = {
          id,
          name: name.trim(),
          bio: bio.trim(),
          website,
          socials,
          avatarUrl: clearUploadedAvatar ? avatarUrl : existing?.avatarObjectKey ? "" : avatarUrl,
          ...(clearUploadedAvatar ? { avatarObjectKey: null, avatarContentType: null } : {}),
          profileConfirmed: true,
          updatedAt: now
        };
        await profiles.doc(id).set(record, { merge: true });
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
          return res.status(400).json({ error: "Select a PNG, JPEG, or WebP profile image up to 5 MB." });
        }
        const upload = form.get("avatar");
        if (!upload || typeof upload === "string" || !upload.size || upload.size > maxCoverImageBytes) {
          return res.status(400).json({ error: "Choose a PNG, JPEG, or WebP image up to 5 MB." });
        }
        const buffer = Buffer.from(await upload.arrayBuffer());
        const mime = detectSafeImageMimeType(buffer);
        if (!mime) {
          return res.status(400).json({ error: "Profile image must be a valid PNG, JPEG, or WebP file." });
        }

        const existingSnap = await profiles.doc(id).get();
        const existing = existingSnap.exists ? (existingSnap.data() as Record<string, any>) : null;
        const newKey = `avatars/${randomUUID()}`;
        await file(newKey).save(buffer, { resumable: false, contentType: mime });

        const now = new Date().toISOString();
        const defaults = existing?.name
          ? null
          : await deriveAccountPublicDefaults(db, (req as any).caller, options.auth);
        await profiles.doc(id).set(
          {
            id,
            ...(existing?.name ? {} : { name: defaults?.name || "" }),
            avatarObjectKey: newKey,
            avatarContentType: mime,
            avatarUrl: "",
            updatedAt: now
          },
          { merge: true }
        );

        if (existing?.avatarObjectKey && existing.avatarObjectKey !== newKey) {
          await file(String(existing.avatarObjectKey)).delete({ ignoreNotFound: true }).catch(() => {});
        }
        const fresh = (await profiles.doc(id).get()).data() as Record<string, any>;
        const profile = serializePublicProfile(id, fresh);
        return res.json({ avatarUrl: profile.avatarUrl || "", profile });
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
        const items = snap.docs
          .map((d) => serializeListing(d.id, d.data() as Record<string, any>, creator, { forOwner: true }))
          .sort((a, b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || ""));
        return res.json({ items });
      })
    );

    router.get(
      "/listings/:id",
      route(async (req, res) => {
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
        const snap = await listings.doc(req.params.id).get();
        const data = snap.data() as Record<string, any> | undefined;
        if (!data || data.creatorId !== id) return res.sendStatus(404);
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
        const data = (await listings.doc(req.params.id).get()).data() as Record<string, any> | undefined;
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
        const data = (await listings.doc(req.params.id).get()).data() as Record<string, any> | undefined;
        if (!data || data.creatorId !== owner(req) || !data.objectKey) {
          return res.sendStatus(404);
        }
        res.set({
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": 'attachment; filename="' + safeMarketplaceFilename(data.filename) + '"'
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
              versionNumber: typeof data.sourceVersionNumber === "number" ? data.sourceVersionNumber : null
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
          candidates.push({
            productId: prod.id,
            projectId: prod.projectId,
            title: cleanText(prod.title, 160) || "Untitled Product",
            subtitle: cleanText(prod.subtitle, 240),
            description: buildProductWorksDescription(prod),
            category,
            productType: category,
            targetAudience: cleanText(prod.targetAudience, 240),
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

        if (!productId) {
          return res.status(400).json({ error: "Select a completed ProductWorks product to import." });
        }
        if (!productWorksImportFormats.some((f) => f === exportFormat)) {
          return res.status(400).json({ error: "Select PDF, DOCX, Markdown, or JSON export format." });
        }
        if (mode === "publish" && !publicationConfirmed) {
          return res.status(400).json({
            error: "Review and confirm public publication before publishing this product to StoreWorks."
          });
        }

        // Verify profile exists before publishing publicly; auto-sync profile if missing for drafts
        const profileResp = await loadOrSyncCreatorProfile(req, false);
        if (mode === "publish" && !profileResp.name.trim()) {
          return res.status(400).json({
            error: "Confirm your public creator display name before publishing."
          });
        }

        // Server-authoritative ProductWorks ownership & completeness check
        const product = await getProduct(db, uid, productId);
        const completedSections = (product.sections || []).filter(
          (s) => s.status === "completed" && Array.isArray(s.blocks) && s.blocks.length > 0
        );
        if (completedSections.length === 0 || !(product.totalWordCount > 0)) {
          return res.status(409).json({
            error: "Finish generating at least one completed section in ProductWorks before importing."
          });
        }

        // Duplicate listing protection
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
            existingVersionNumber: typeof dup.sourceVersionNumber === "number" ? dup.sourceVersionNumber : null
          });
        }

        // Reuse existing ProductWorks verified export generator (pins immutable version, preserves history!)
        const { record, artifact } = await createProductExport(db, uid, product.id, exportFormat);
        if (!artifact.buffer || artifact.sizeBytes <= 0 || artifact.sizeBytes > maxFreebieBytes) {
          return res.status(400).json({
            error: "The generated export exceeds the 10 MB StoreWorks free file limit. Try Markdown or PDF."
          });
        }

        const title = cleanText(req.body?.title, 160) || cleanText(product.title, 160) || "Untitled Product";
        const description =
          typeof req.body?.description === "string" && req.body.description.trim()
            ? cleanText(req.body.description, 2000)
            : buildProductWorksDescription(product);
        const rawCategory = cleanText(req.body?.category, 60);
        const category = freebieCategories.some((c) => c === rawCategory)
          ? rawCategory
          : mapProductWorksFormatToCategory(product.format);
        const rawType = cleanText(req.body?.productType, 60);
        const productType = marketplaceProductTypes.some((t) => t === rawType) ? rawType : category;
        const targetAudience =
          cleanText(req.body?.targetAudience, 240) || cleanText(product.targetAudience, 240);

        const formatExt = mapExportFormatToExtension(exportFormat);
        const filename = safeMarketplaceFilename(artifact.filename);
        const objectKey = randomUUID();
        await file(objectKey).save(artifact.buffer, {
          resumable: false,
          contentType: "application/octet-stream"
        });

        const now = new Date().toISOString();
        const targetStatus: MarketplaceListingStatus = mode === "publish" ? "published" : "draft";

        // Ensure creator profile document is saved if publishing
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

        if (duplicateDoc && updateExisting) {
          const prev = duplicateDoc.data() as Record<string, any>;
          const nextStatus: MarketplaceListingStatus =
            mode === "publish" ? "published" : normalizeListingStatus(prev.status) === "published" ? "published" : "draft";
          const updatedPayload: Record<string, unknown> = {
            title,
            description,
            category,
            productType,
            targetAudience,
            format: formatExt,
            bytes: artifact.sizeBytes,
            filename,
            objectKey,
            sha256: artifact.sha256,
            status: nextStatus,
            sourceType: "productworks",
            sourceProductId: product.id,
            sourceVersionId: record.versionId,
            sourceVersionNumber: record.versionNumber,
            sourceExportFormat: exportFormat,
            updatedAt: now,
            ...(nextStatus === "published"
              ? {
                  publishedAt: prev.publishedAt || now,
                  publicationConfirmedAt: now
                }
              : {})
          };
          await duplicateDoc.ref.set(updatedPayload, { merge: true });
          if (prev.objectKey && prev.objectKey !== objectKey) {
            await file(String(prev.objectKey)).delete({ ignoreNotFound: true }).catch(() => {});
          }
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
          category,
          productType,
          targetAudience,
          format: formatExt,
          bytes: artifact.sizeBytes,
          filename,
          objectKey,
          sha256: artifact.sha256,
          status: targetStatus,
          sourceType: "productworks",
          sourceProductId: product.id,
          sourceVersionId: record.versionId,
          sourceVersionNumber: record.versionNumber,
          sourceExportFormat: exportFormat,
          downloadCount: 0,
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

        return res.status(201).json({
          listing: serializeListing(ref.id, newPayload, creator, { forOwner: true }),
          updatedExisting: false
        });
      })
    );

    // External Upload — create draft or published listing (with optional cover image)
    router.post(
      "/listings",
      express.raw({ type: "multipart/form-data", limit: MAX_MULTIPART_BYTES }),
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        const id = owner(req);
        const profileSnap = await profiles.doc(id).get();
        let form: FormData;
        try {
          form = await new Response(req.body, {
            headers: { "Content-Type": req.get("Content-Type") || "" }
          }).formData();
        } catch {
          return res.status(400).json({ error: "Select a file to upload." });
        }

        const title = form.get("title");
        const description = form.get("description") ?? "";
        const category = form.get("category");
        const rawType = form.get("productType");
        const targetAudience = cleanText(form.get("targetAudience"), 240);
        const rawStatus = form.get("status");
        const targetStatus: MarketplaceListingStatus =
          rawStatus === "draft" ? "draft" : "published";
        const publicationConfirmed = isConfirmedTrue(form.get("publicationConfirmed"));
        const upload = form.get("file");
        const coverUpload = form.get("cover");

        if (targetStatus === "published") {
          const profData = profileSnap.data() as Record<string, any> | undefined;
          if (!profileSnap.exists || !String(profData?.name || "").trim()) {
            return res.status(400).json({ error: "Save your public creator profile first." });
          }
          if (!publicationConfirmed) {
            return res.status(400).json({
              error: "Confirm public publication before publishing your product to the marketplace."
            });
          }
        }

        if (
          typeof title !== "string" ||
          !title.trim() ||
          title.trim().length > 160 ||
          typeof description !== "string" ||
          description.length > 2000 ||
          !freebieCategories.some((c) => c === category) ||
          !upload ||
          typeof upload === "string"
        ) {
          return res.status(400).json({ error: "Check the title, category, description, and file." });
        }

        const format = upload.name.split(".").pop()?.toLowerCase() || "";
        if (!externalUploadFormats.some((f) => f === format) || !upload.size || upload.size > maxFreebieBytes) {
          return res.status(400).json({
            error: "Choose a PDF, DOCX, ZIP, TXT, or Markdown file up to 10 MB."
          });
        }

        let coverBuffer: Buffer | null = null;
        let coverMime: "image/png" | "image/jpeg" | "image/webp" | null = null;
        if (coverUpload && typeof coverUpload !== "string" && coverUpload.size > 0) {
          if (coverUpload.size > maxCoverImageBytes) {
            return res.status(400).json({ error: "Cover image must be 5 MB or smaller." });
          }
          coverBuffer = Buffer.from(await coverUpload.arrayBuffer());
          coverMime = detectSafeImageMimeType(coverBuffer);
          if (!coverMime) {
            return res.status(400).json({ error: "Cover image must be a valid PNG, JPEG, or WebP file." });
          }
        }

        const requestId = form.get("requestId");
        if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
          return res.sendStatus(400);
        }

        const ref = listings.doc(createHash("sha256").update(id + requestId).digest("hex"));
        const existing = await ref.get();
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        if (existing.exists) {
          return res.json({
            id: ref.id,
            listing: serializeListing(ref.id, existing.data() as Record<string, any>, creator, { forOwner: true })
          });
        }

        const objectKey = randomUUID();
        const object = file(objectKey);
        const fileBuffer = Buffer.from(await upload.arrayBuffer());
        await object.save(fileBuffer, { resumable: false, contentType: "application/octet-stream" });

        let coverObjectKey: string | null = null;
        if (coverBuffer && coverMime) {
          coverObjectKey = `covers/${randomUUID()}`;
          await file(coverObjectKey).save(coverBuffer, { resumable: false, contentType: coverMime });
        }

        const productType =
          typeof rawType === "string" && marketplaceProductTypes.some((t) => t === rawType)
            ? rawType
            : String(category);
        const now = new Date().toISOString();
        const payload: Record<string, unknown> = {
          creatorId: id,
          title: title.trim(),
          description: description.trim(),
          category,
          productType,
          targetAudience,
          format,
          bytes: upload.size,
          filename: safeMarketplaceFilename(upload.name),
          objectKey,
          ...(coverObjectKey ? { coverObjectKey, coverContentType: coverMime } : {}),
          status: targetStatus,
          sourceType: "upload",
          sourceProductId: null,
          sourceVersionId: null,
          sourceVersionNumber: null,
          sourceExportFormat: null,
          downloadCount: 0,
          createdAt: now,
          updatedAt: now,
          publishedAt: targetStatus === "published" ? now : null,
          publicationConfirmedAt: targetStatus === "published" ? now : null
        };

        try {
          await ref.create(payload);
        } catch (err) {
          const winner = (await ref.get()).data();
          if (winner?.objectKey !== objectKey) {
            await object.delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (coverObjectKey && winner?.coverObjectKey !== coverObjectKey) {
            await file(coverObjectKey).delete({ ignoreNotFound: true }).catch(() => {});
          }
          if (!winner) throw err;
        }

        const saved = (await ref.get()).data() as Record<string, any>;
        return res.status(201).json({
          id: ref.id,
          listing: serializeListing(ref.id, saved, creator, { forOwner: true })
        });
      })
    );

    // Edit listing metadata, status (publish/unpublish/draft), file, or cover image
    const rawMultipartIfPresent: express.RequestHandler = (req, res, next) => {
      if ((req.get("Content-Type") || "").toLowerCase().includes("multipart/form-data")) {
        return express.raw({ type: "multipart/form-data", limit: MAX_MULTIPART_BYTES })(req, res, next);
      }
      return next();
    };

    router.patch(
      "/listings/:id",
      rawMultipartIfPresent,
      route(async (req, res) => {
        if (!enforceCreatorRateLimit(req, res, "write")) return;
        if (!validId(req.params.id)) return res.sendStatus(404);
        const id = owner(req);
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
            "category",
            "productType",
            "targetAudience",
            "status",
            "publicationConfirmed",
            "removeCover"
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
          body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
        }

        const patch: Record<string, unknown> = {};
        if (body.title !== undefined) {
          if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 160) {
            return res.status(400).json({ error: "Title must be 1–160 characters." });
          }
          patch.title = body.title.trim();
        }
        if (body.description !== undefined) {
          if (typeof body.description !== "string" || body.description.length > 2000) {
            return res.status(400).json({ error: "Description must be 2,000 characters or fewer." });
          }
          patch.description = body.description.trim();
        }
        if (body.category !== undefined) {
          if (!freebieCategories.some((c) => c === body.category)) {
            return res.status(400).json({ error: "Choose a valid category." });
          }
          patch.category = body.category;
        }
        if (body.productType !== undefined) {
          if (!marketplaceProductTypes.some((t) => t === body.productType)) {
            return res.status(400).json({ error: "Choose a valid product type." });
          }
          patch.productType = body.productType;
        }
        if (body.targetAudience !== undefined) {
          patch.targetAudience = cleanText(body.targetAudience, 240);
        }

        const currentStatus = normalizeListingStatus(existing.status);
        let nextStatus = currentStatus;
        if (body.status !== undefined) {
          if (body.status !== "draft" && body.status !== "published" && body.status !== "unpublished") {
            return res.status(400).json({ error: "Status must be draft, published, or unpublished." });
          }
          nextStatus = body.status;
          if (nextStatus === "published" && currentStatus !== "published") {
            if (!isConfirmedTrue(body.publicationConfirmed)) {
              return res.status(400).json({
                error: "Confirm public publication before making this product public."
              });
            }
            const profileSnap = await profiles.doc(id).get();
            const prof = profileSnap.data() as Record<string, any> | undefined;
            if (!profileSnap.exists || !String(prof?.name || "").trim()) {
              return res.status(400).json({ error: "Save your public creator profile before publishing." });
            }
            if (!existing.objectKey && !replacementFile) {
              return res.status(400).json({ error: "Attach a downloadable file before publishing." });
            }
            const nowIso = new Date().toISOString();
            patch.publishedAt = existing.publishedAt || nowIso;
            patch.publicationConfirmedAt = nowIso;
          }
          patch.status = nextStatus;
        }

        let oldObjectKeyToDelete: string | null = null;
        if (replacementFile) {
          const ext = replacementFile.name.split(".").pop()?.toLowerCase() || "";
          if (!freebieFormats.some((f) => f === ext) || replacementFile.size > maxFreebieBytes) {
            return res.status(400).json({
              error: "Replacement file must be a supported format up to 10 MB."
            });
          }
          const newObjectKey = randomUUID();
          await file(newObjectKey).save(Buffer.from(await replacementFile.arrayBuffer()), {
            resumable: false,
            contentType: "application/octet-stream"
          });
          patch.objectKey = newObjectKey;
          patch.format = ext;
          patch.bytes = replacementFile.size;
          patch.filename = safeMarketplaceFilename(replacementFile.name);
          oldObjectKeyToDelete = existing.objectKey ? String(existing.objectKey) : null;
        }

        let oldCoverKeyToDelete: string | null = null;
        if (coverUpload) {
          if (coverUpload.size > maxCoverImageBytes) {
            return res.status(400).json({ error: "Cover image must be 5 MB or smaller." });
          }
          const coverBuf = Buffer.from(await coverUpload.arrayBuffer());
          const coverMime = detectSafeImageMimeType(coverBuf);
          if (!coverMime) {
            return res.status(400).json({ error: "Cover image must be a valid PNG, JPEG, or WebP file." });
          }
          const newCoverKey = `covers/${randomUUID()}`;
          await file(newCoverKey).save(coverBuf, { resumable: false, contentType: coverMime });
          patch.coverObjectKey = newCoverKey;
          patch.coverContentType = coverMime;
          oldCoverKeyToDelete = existing.coverObjectKey ? String(existing.coverObjectKey) : null;
        } else if (isConfirmedTrue(body.removeCover) && existing.coverObjectKey) {
          patch.coverObjectKey = null;
          patch.coverContentType = null;
          oldCoverKeyToDelete = String(existing.coverObjectKey);
        }

        patch.updatedAt = new Date().toISOString();
        await ref.set(patch, { merge: true });

        if (oldObjectKeyToDelete) {
          await file(oldObjectKeyToDelete).delete({ ignoreNotFound: true }).catch(() => {});
        }
        if (oldCoverKeyToDelete) {
          await file(oldCoverKeyToDelete).delete({ ignoreNotFound: true }).catch(() => {});
        }

        const [freshSnap, profileSnap] = await Promise.all([ref.get(), profiles.doc(id).get()]);
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        return res.json({
          listing: serializeListing(ref.id, freshSnap.data() as Record<string, any>, creator, { forOwner: true })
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
          return res.status(400).json({ error: "Select a PNG, JPEG, or WebP cover image up to 5 MB." });
        }
        const upload = form.get("cover");
        if (!upload || typeof upload === "string" || !upload.size || upload.size > maxCoverImageBytes) {
          return res.status(400).json({ error: "Cover image must be a PNG, JPEG, or WebP file up to 5 MB." });
        }
        const buffer = Buffer.from(await upload.arrayBuffer());
        const mime = detectSafeImageMimeType(buffer);
        if (!mime) {
          return res.status(400).json({ error: "Cover image must be a valid PNG, JPEG, or WebP file." });
        }

        const newCoverKey = `covers/${randomUUID()}`;
        await file(newCoverKey).save(buffer, { resumable: false, contentType: mime });
        await ref.set(
          {
            coverObjectKey: newCoverKey,
            coverContentType: mime,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
        if (existing.coverObjectKey && existing.coverObjectKey !== newCoverKey) {
          await file(String(existing.coverObjectKey)).delete({ ignoreNotFound: true }).catch(() => {});
        }
        const [freshSnap, profileSnap] = await Promise.all([ref.get(), profiles.doc(id).get()]);
        const creator = profileSnap.exists
          ? serializePublicProfile(profileSnap.id, profileSnap.data() as Record<string, any>)
          : serializePublicProfile(id, { name: "" });
        return res.json({
          listing: serializeListing(ref.id, freshSnap.data() as Record<string, any>, creator, { forOwner: true })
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
        return res.json({ removed: true });
      })
    );
  }

  router.use(createErrorHandler());
  return router;
}
