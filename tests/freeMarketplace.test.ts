import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { Readable } from "node:stream";
import type { AddressInfo } from "node:net";
import {
  buildPublicListingUrl,
  buildThreadsPromotionBrief,
  matchesFreebie,
  safeAvatarUrl,
  sortMarketplaceListings,
  webLink,
  type Freebie,
  type MarketplaceListing
} from "../src/types/freeMarketplace";
import { createPromotionPayloadFromListing } from "../src/lib/marketplacePromoHandoff";
import {
  creatorIdForUid,
  detectSafeImageMimeType,
  marketplaceRoutes,
  resetMarketplaceRateLimitsForTesting,
  safeMarketplaceFilename,
  type MarketplaceObjectStore
} from "../server/freeMarketplace";
import { PRODUCTWORKS_COLLECTIONS } from "../server/productworksService";
import type { ProductDocument } from "../src/types/productworks";

// ---------------------------------------------------------------------------
// In-Memory Firestore & Storage Test Doubles (Zero external network/GCP calls)
// ---------------------------------------------------------------------------

function applyFieldValueMerges(prev: Record<string, any>, patch: Record<string, any>): Record<string, any> {
  const next = { ...prev };
  for (const [key, val] of Object.entries(patch)) {
    if (val && typeof val === "object" && "operand" in val && typeof (val as any).operand === "number") {
      // Firestore FieldValue.increment(n)
      const current = typeof next[key] === "number" ? next[key] : 0;
      next[key] = current + Number((val as any).operand);
    } else {
      next[key] = structuredClone(val);
    }
  }
  return next;
}

function createInMemoryFirestore(initialDocs: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(
    Object.entries(initialDocs).map(([k, v]) => [k, structuredClone(v)])
  );

  const makeDocRef = (col: string, id: string) => {
    const full = `${col}/${id}`;
    return {
      id,
      path: full,
      async get() {
        const found = store.get(full);
        return {
          id,
          ref: makeDocRef(col, id),
          exists: found !== undefined,
          updateTime: found ? { isEqual: () => true } : undefined,
          data: () => (found ? structuredClone(found) : undefined)
        };
      },
      async create(data: Record<string, any>) {
        if (store.has(full)) {
          const err: any = new Error("ALREADY_EXISTS");
          err.code = 6;
          throw err;
        }
        store.set(full, structuredClone(data));
      },
      async set(data: Record<string, any>, opts?: { merge?: boolean }) {
        const prev = opts?.merge ? store.get(full) || {} : {};
        store.set(full, applyFieldValueMerges(prev, data));
      },
      async delete() {
        store.delete(full);
      }
    };
  };

  const makeQuery = (
    col: string,
    filters: Array<{ field: string; val: any }> = [],
    afterId?: string,
    limitCount?: number
  ) => ({
    where(field: string, _op: string, val: any) {
      return makeQuery(col, [...filters, { field, val }], afterId, limitCount);
    },
    orderBy(_field: any) {
      return makeQuery(col, filters, afterId, limitCount);
    },
    startAfter(cursor: string) {
      return makeQuery(col, filters, cursor, limitCount);
    },
    limit(n: number) {
      return makeQuery(col, filters, afterId, n);
    },
    async get() {
      let entries = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`) && !k.slice(col.length + 1).includes("/"))
        .map(([k, v]) => ({ id: k.slice(col.length + 1), v }))
        .filter(({ v }) => filters.every((f) => v[f.field] === f.val))
        .sort((a, b) => a.id.localeCompare(b.id));
      if (afterId) {
        entries = entries.filter((e) => e.id > afterId);
      }
      if (typeof limitCount === "number") {
        entries = entries.slice(0, limitCount);
      }
      const docs = entries.map(({ id, v }) => ({
        id,
        ref: makeDocRef(col, id),
        exists: true,
        data: () => structuredClone(v)
      }));
      return { empty: docs.length === 0, size: docs.length, docs };
    }
  });

  const db = {
    _store: store,
    collection(name: string) {
      return {
        doc(id?: string) {
          const resolvedId = id || `auto_${Math.random().toString(36).slice(2, 12)}`;
          return makeDocRef(name, resolvedId);
        },
        where(field: string, _op: string, val: any) {
          return makeQuery(name, [{ field, val }]);
        },
        orderBy(field: any) {
          return makeQuery(name).orderBy(field);
        },
        limit(n: number) {
          return makeQuery(name).limit(n);
        },
        async get() {
          return makeQuery(name).get();
        }
      };
    },
    async getAll(...refs: Array<{ get: () => Promise<any> }>) {
      return Promise.all(refs.map((r) => r.get()));
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
        create: (ref: any, data: any) => ref.create(data),
        delete: (ref: any) => ref.delete()
      };
      return fn(tx);
    }
  };
  return db as any;
}

function createInMemoryObjectStore(): MarketplaceObjectStore & { objects: Map<string, { buffer: Buffer; contentType: string }> } {
  const objects = new Map<string, { buffer: Buffer; contentType: string }>();
  return {
    objects,
    file(key: string) {
      return {
        async save(buffer: Buffer, options: { resumable: boolean; contentType: string }) {
          objects.set(key, { buffer: Buffer.from(buffer), contentType: options.contentType });
        },
        createReadStream() {
          const entry = objects.get(key);
          if (!entry) {
            return Readable.from(Buffer.alloc(0));
          }
          return Readable.from([entry.buffer]);
        },
        async delete() {
          objects.delete(key);
        }
      };
    }
  };
}

function createSampleProduct(ownerId: string, productId = "pw_prod_1"): ProductDocument {
  const now = "2026-12-01T12:00:00.000Z";
  return {
    id: productId,
    projectId: "pw_proj_1",
    ownerId,
    title: "Creator First Sale Playbook",
    subtitle: "A step-by-step system to turn daily Threads posts into your first digital product sale.",
    format: "workbook",
    targetAudience: "Solo digital creators with under 1,000 followers",
    promisedOutcome: "Publish and share your first free digital product in one weekend.",
    tone: "Clear, practical, encouraging",
    status: "ready_for_review",
    blueprint: {
      title: "Creator First Sale Playbook",
      subtitle: "Step-by-step system",
      format: "workbook",
      targetAudience: "Solo digital creators",
      promisedOutcome: "Publish your first product",
      tone: "Clear, practical, encouraging",
      sections: [
        {
          id: "sec_1",
          index: 0,
          title: "Pick One Specific Problem",
          objective: "Define a sharp digital product promise.",
          keyConcepts: ["Specificity beats breadth", "Validate with real replies"],
          requiredBlocks: ["heading", "paragraph"],
          exampleIdea: "Analyze top audience questions",
          exerciseIdea: "Draft a 1-sentence product promise",
          completionCriteria: "Clear outcome statement"
        }
      ],
      estimatedReadTimeMinutes: 15,
      createdAt: now
    },
    sections: [
      {
        id: "sec_1",
        index: 0,
        title: "Pick One Specific Problem",
        summary: "Choose a problem your audience asks about every week.",
        objective: "Define a sharp digital product promise.",
        status: "completed",
        wordCount: 42,
        attempts: 1,
        updatedAt: now,
        blocks: [
          {
            id: "blk_1",
            type: "heading",
            text: "Start With One Real Question",
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          },
          {
            id: "blk_2",
            type: "paragraph",
            text: "Your first digital product works best when it solves one narrow, repeatable challenge for your ideal reader. Keep the scope focused so readers get a tangible win in under thirty minutes.",
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          }
        ]
      }
    ],
    knowledgeUnits: [],
    totalWordCount: 42,
    currentVersion: 2,
    theme: {
      presetId: "minimal_editorial",
      name: "Minimal Editorial",
      primaryColor: "#7c3aed",
      accentColor: "#0f172a",
      backgroundColor: "#ffffff",
      textColor: "#0f172a",
      headingFont: "sans",
      bodyFont: "sans",
      authorName: "Creator Alpha",
      subtitle: "Free Digital Workbook",
      coverStyle: "workbook"
    },
    createdAt: now,
    updatedAt: now
  };
}

// Valid minimal 1x1 PNG bytes (magic header 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01
]);

async function startTestServer(db: any, storage: MarketplaceObjectStore, options?: { authUsers?: Record<string, any>; disableRateLimit?: boolean }) {
  const app = express();
  app.use(express.json());
  const mockAuth = {
    async getUser(uid: string) {
      const found = options?.authUsers?.[uid];
      if (!found) throw new Error("user not found");
      return found;
    }
  } as any;

  app.use(
    "/api/ecosystem/marketplace",
    marketplaceRoutes(db, undefined, "public", {
      storage,
      disableRateLimit: options?.disableRateLimit ?? true
    })
  );

  // Simple bearer token auth mapping "Bearer uid:<uid>" -> caller
  app.use("/api/ecosystem/marketplace/me", (req, res, next) => {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer uid:")) {
      return res.status(401).json({ error: "Authentication required." });
    }
    const uid = authHeader.slice("Bearer uid:".length).trim();
    const userRecord = options?.authUsers?.[uid];
    (req as any).caller = {
      uid,
      email: userRecord?.email || `${uid}@private.example.com`,
      claims: {
        name: userRecord?.displayName || "",
        picture: userRecord?.photoURL || ""
      }
    };
    return next();
  });

  app.use(
    "/api/ecosystem/marketplace/me",
    marketplaceRoutes(db, undefined, "creator", {
      auth: mockAuth,
      storage,
      disableRateLimit: options?.disableRateLimit ?? true
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/ecosystem/marketplace`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

// ---------------------------------------------------------------------------
// 1. Domain Helpers, Search, Filtering, Real-Data Sorting & URL Safety
// ---------------------------------------------------------------------------

test("Marketplace combines search words, category, productType, and file format", () => {
  const item: Freebie = {
    id: "1",
    title: "First Sale",
    description: "A creator workbook",
    category: "Workbook",
    productType: "Workbook",
    format: "pdf",
    bytes: 100,
    creator: { id: "2", name: "Douglas", website: "", socials: [] }
  };
  assert.equal(matchesFreebie(item, "douglas Sale", "Workbook", "pdf"), true);
  assert.equal(matchesFreebie(item, "douglas Sale", "Workbook", "pdf", "Workbook"), true);
  assert.equal(matchesFreebie(item, "douglas Sale", "Workbook", "pdf", "Template"), false);
  assert.equal(matchesFreebie(item, "guide", "", ""), false);
  assert.equal(matchesFreebie(item, "", "Guide", "pdf"), false);
  assert.equal(matchesFreebie(item, "", "", "zip"), false);
  assert.equal(matchesFreebie(item, "", "", ""), true);
});

test("Public profiles accept optional web links and reject executable or credential-bearing URLs", () => {
  assert.equal(webLink(""), "");
  assert.equal(webLink("https://threads.com/@creator"), "https://threads.com/@creator");
  assert.equal(
    safeAvatarUrl("/api/ecosystem/marketplace/profiles/abc/avatar"),
    "/api/ecosystem/marketplace/profiles/abc/avatar"
  );
  for (const value of [
    "javascript:alert(1)",
    "file:///private",
    "data:image/svg+xml,<svg/>",
    "https://name:pass@example.com",
    "invalid",
    12
  ]) {
    assert.throws(() => webLink(value));
  }
});

test("Marketplace sorting uses real dates, real download counts, and search relevance without fabrication", () => {
  const mk = (id: string, title: string, downloadCount: number, publishedAt: string): MarketplaceListing => ({
    id,
    title,
    description: "Practical guide",
    category: "Guide",
    productType: "Guide",
    format: "pdf",
    bytes: 1024,
    status: "published",
    sourceType: "productworks",
    downloadCount,
    isFree: true,
    publishedAt,
    creator: { id: "c1", name: "Alice", website: "", socials: [] }
  });

  const a = mk("a", "Threads Hook Guide", 2, "2026-12-01T10:00:00.000Z");
  const b = mk("b", "Complete Creator Toolkit", 15, "2026-11-28T10:00:00.000Z");
  const c = mk("c", "First Sale Playbook", 0, "2026-12-01T15:00:00.000Z");

  assert.deepEqual(
    sortMarketplaceListings([a, b, c], "newest").map((x) => x.id),
    ["c", "a", "b"]
  );
  assert.deepEqual(
    sortMarketplaceListings([a, b, c], "popular").map((x) => x.id),
    ["b", "a", "c"]
  );
  assert.deepEqual(
    sortMarketplaceListings([a, b, c], "relevance", "Hook Guide").map((x) => x.id),
    ["a", "b", "c"]
  );
});

test("Safe image magic-byte validation and filename sanitization block spoofed or traversal inputs", () => {
  assert.equal(detectSafeImageMimeType(VALID_PNG_BYTES), "image/png");
  assert.equal(
    detectSafeImageMimeType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")),
    null
  );
  assert.equal(detectSafeImageMimeType(Buffer.from("plain text pretending to be png")), null);
  assert.equal(safeMarketplaceFilename("../../etc/passwd.pdf"), "passwd.pdf");
  assert.equal(safeMarketplaceFilename("my guide (v2)!.pdf"), "my_guide__v2__.pdf");
});

// ---------------------------------------------------------------------------
// 2. Account Profile Sync, Privacy Protection & Creator Storefront
// ---------------------------------------------------------------------------

test("Account profile sync populates public fields from Auth, BusinessProfile, and Threads without exposing private email", async () => {
  const uid = "creator_alpha";
  const db = createInMemoryFirestore({
    [`business_profiles/${uid}__primary`]: {
      creatorProfile: {
        creatorName: "Douglas Henke",
        professionalBackground: "Helping creators turn knowledge into their first digital product sale."
      },
      businessProfile: {
        website: "https://threadsworks.com"
      }
    },
    [`connections/${uid}`]: {
      threadsUsername: "douglashenke"
    },
    [`users/${uid}`]: {
      email: "private-owner@example.com",
      stripeCustomerId: "cus_secret123",
      subscriptionStatus: "active"
    }
  });
  const storage = createInMemoryObjectStore();
  const { baseUrl, close } = await startTestServer(db, storage, {
    authUsers: {
      [uid]: {
        uid,
        email: "private-owner@example.com",
        displayName: "Douglas Henke",
        photoURL: "https://cdn.example.com/avatar.png"
      }
    }
  });

  try {
    // Unauthenticated access to /me/profile must fail with 401
    const unauth = await fetch(`${baseUrl}/me/profile`);
    assert.equal(unauth.status, 401);

    // Authenticated GET /me/profile auto-populates from existing account sources
    const res = await fetch(`${baseUrl}/me/profile`, {
      headers: { Authorization: `Bearer uid:${uid}` }
    });
    assert.equal(res.status, 200);
    const prof = (await res.json()) as any;
    assert.equal(prof.id, creatorIdForUid(uid));
    assert.equal(prof.name, "Douglas Henke");
    assert.equal(prof.avatarUrl, "https://cdn.example.com/avatar.png");
    assert.match(prof.bio, /first digital product sale/i);
    assert.equal(prof.website, "https://threadsworks.com/");
    assert.ok(prof.socials.includes("https://www.threads.com/@douglashenke"));
    // Private account info must NEVER be exposed
    assert.equal(prof.email, undefined);
    assert.equal(prof.stripeCustomerId, undefined);
    assert.equal(prof.subscriptionStatus, undefined);
    assert.equal(JSON.stringify(prof).includes("private-owner@example.com"), false);

    // Public storefront endpoint also never leaks private data
    const pubRes = await fetch(`${baseUrl}/profiles/${encodeURIComponent(prof.id)}`);
    assert.equal(pubRes.status, 200);
    const pubProf = (await pubRes.json()) as any;
    assert.equal(pubProf.name, "Douglas Henke");
    assert.equal(pubProf.email, undefined);
    assert.equal(JSON.stringify(pubProf).includes("private-owner@example.com"), false);
  } finally {
    await close();
  }
});

// ---------------------------------------------------------------------------
// 3. ProductWorks Direct Import, Export Selection, Duplicate Prevention & Lifecycle
// ---------------------------------------------------------------------------

test("ProductWorks import reuses export generator, prevents duplicates, enforces explicit publication consent, tracks real downloads, and protects drafts & cross-account isolation", async () => {
  const uidA = "creator_a";
  const uidB = "creator_b";
  const prodA = createSampleProduct(uidA, "pw_prod_a1");

  const db = createInMemoryFirestore({
    [`${PRODUCTWORKS_COLLECTIONS.PRODUCTS}/${prodA.id}`]: prodA
  });
  const storage = createInMemoryObjectStore();
  const { baseUrl, close } = await startTestServer(db, storage, {
    authUsers: {
      [uidA]: { uid: uidA, displayName: "Creator Alpha", email: "alpha@private.test" },
      [uidB]: { uid: uidB, displayName: "Creator Beta", email: "beta@private.test" }
    }
  });

  try {
    // 1. Creator A sees eligible completed ProductWorks product; Creator B sees none
    const eligA = await (await fetch(`${baseUrl}/me/productworks/eligible`, {
      headers: { Authorization: `Bearer uid:${uidA}` }
    })).json() as any;
    assert.equal(eligA.products.length, 1);
    assert.equal(eligA.products[0].productId, prodA.id);
    assert.equal(eligA.products[0].category, "Workbook");
    assert.equal(eligA.products[0].availableExportFormats.length, 4);

    const eligB = await (await fetch(`${baseUrl}/me/productworks/eligible`, {
      headers: { Authorization: `Bearer uid:${uidB}` }
    })).json() as any;
    assert.equal(eligB.products.length, 0);

    // 2. Cross-account import attempt by Creator B must be rejected (404)
    const crossImport = await fetch(`${baseUrl}/me/productworks/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer uid:${uidB}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ productId: prodA.id, exportFormat: "pdf", mode: "draft" })
    });
    assert.equal(crossImport.status, 404);

    // 3. Attempting to publish without explicit confirmation must fail (400)
    const unconfirmedPublish = await fetch(`${baseUrl}/me/productworks/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer uid:${uidA}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        productId: prodA.id,
        exportFormat: "markdown",
        mode: "publish",
        publicationConfirmed: false
      })
    });
    assert.equal(unconfirmedPublish.status, 400);

    // 4. Import ProductWorks product as private DRAFT (PDF export)
    const draftRes = await fetch(`${baseUrl}/me/productworks/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer uid:${uidA}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        productId: prodA.id,
        exportFormat: "pdf",
        mode: "draft"
      })
    });
    assert.equal(draftRes.status, 201);
    const { listing: draftListing } = (await draftRes.json()) as { listing: MarketplaceListing };
    assert.equal(draftListing.status, "draft");
    assert.equal(draftListing.sourceType, "productworks");
    assert.equal(draftListing.sourceProductId, prodA.id);
    assert.equal(draftListing.sourceVersionNumber, 2);
    assert.equal(draftListing.format, "pdf");
    assert.ok(draftListing.bytes > 100);
    assert.equal(draftListing.downloadCount, 0);

    // Original ProductWorks product preserved intact
    const preservedProd = db._store.get(`${PRODUCTWORKS_COLLECTIONS.PRODUCTS}/${prodA.id}`);
    assert.equal(preservedProd.title, prodA.title);
    assert.equal(preservedProd.currentVersion, 2);

    // 5. Private draft MUST NOT be visible or downloadable publicly
    const pubListWhileDraft = (await (await fetch(`${baseUrl}/listings`)).json()) as { items: MarketplaceListing[] };
    assert.equal(pubListWhileDraft.items.length, 0);
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}/download`)).status, 404);

    // Cross-account access to Creator A's draft by Creator B MUST fail (404)
    assert.equal(
      (await fetch(`${baseUrl}/me/listings/${draftListing.id}`, {
        headers: { Authorization: `Bearer uid:${uidB}` }
      })).status,
      404
    );
    assert.equal(
      (await fetch(`${baseUrl}/me/listings/${draftListing.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer uid:${uidB}`, "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Hijacked" })
      })).status,
      404
    );

    // 6. Duplicate publication protection blocks accidental second import of same ProductWorks product (409)
    const dupRes = await fetch(`${baseUrl}/me/productworks/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer uid:${uidA}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ productId: prodA.id, exportFormat: "docx", mode: "draft" })
    });
    assert.equal(dupRes.status, 409);
    const dupBody = (await dupRes.json()) as any;
    assert.equal(dupBody.code, "DUPLICATE_PRODUCT_LISTING");
    assert.equal(dupBody.existingListingId, draftListing.id);

    // Updating existing listing in-place with DOCX export succeeds without creating duplicate
    const updateImportRes = await fetch(`${baseUrl}/me/productworks/import`, {
      method: "POST",
      headers: {
        Authorization: `Bearer uid:${uidA}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        productId: prodA.id,
        exportFormat: "docx",
        mode: "draft",
        updateExisting: true
      })
    });
    assert.equal(updateImportRes.status, 200);
    const updatedImport = (await updateImportRes.json()) as { listing: MarketplaceListing; updatedExisting: boolean };
    assert.equal(updatedImport.updatedExisting, true);
    assert.equal(updatedImport.listing.id, draftListing.id);
    assert.equal(updatedImport.listing.format, "docx");

    // 7. Upload valid PNG cover image; reject spoofed SVG cover
    const badCoverForm = new FormData();
    badCoverForm.set("cover", new Blob(["<svg><script>alert(1)</script></svg>"], { type: "image/png" }), "evil.png");
    const badCoverRes = await fetch(`${baseUrl}/me/listings/${draftListing.id}/cover`, {
      method: "POST",
      headers: { Authorization: `Bearer uid:${uidA}` },
      body: badCoverForm
    });
    assert.equal(badCoverRes.status, 400);

    const goodCoverForm = new FormData();
    goodCoverForm.set("cover", new Blob([VALID_PNG_BYTES], { type: "image/png" }), "cover.png");
    const goodCoverRes = await fetch(`${baseUrl}/me/listings/${draftListing.id}/cover`, {
      method: "POST",
      headers: { Authorization: `Bearer uid:${uidA}` },
      body: goodCoverForm
    });
    assert.equal(goodCoverRes.status, 200);
    // Cover still inaccessible publicly while listing is a draft
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}/cover`)).status, 404);

    // 8. Edit metadata and Publish with explicit consent
    const publishWithoutConsent = await fetch(`${baseUrl}/me/listings/${draftListing.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer uid:${uidA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "published" })
    });
    assert.equal(publishWithoutConsent.status, 400);

    const publishRes = await fetch(`${baseUrl}/me/listings/${draftListing.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer uid:${uidA}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Creator First Sale Playbook (Free Edition)",
        status: "published",
        publicationConfirmed: true
      })
    });
    assert.equal(publishRes.status, 200);
    const { listing: pubListing } = (await publishRes.json()) as { listing: MarketplaceListing };
    assert.equal(pubListing.status, "published");
    assert.equal(pubListing.title, "Creator First Sale Playbook (Free Edition)");

    // 9. Now visible in public discovery, detail page, cover image, creator storefront, and downloadable!
    const publicCatalog = (await (await fetch(`${baseUrl}/listings`)).json()) as { items: MarketplaceListing[] };
    assert.equal(publicCatalog.items.length, 1);
    assert.equal(publicCatalog.items[0].id, draftListing.id);

    const coverPubRes = await fetch(`${baseUrl}/listings/${draftListing.id}/cover`);
    assert.equal(coverPubRes.status, 200);
    assert.equal(coverPubRes.headers.get("content-type"), "image/png");
    assert.equal(coverPubRes.headers.get("x-content-type-options"), "nosniff");

    const dlRes = await fetch(`${baseUrl}/listings/${draftListing.id}/download`);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get("x-content-type-options"), "nosniff");
    assert.match(dlRes.headers.get("content-disposition") || "", /^attachment; filename="/);
    const dlBytes = Buffer.from(await dlRes.arrayBuffer());
    assert.ok(dlBytes.length > 100);

    // Real download count incremented to 1
    const detailAfterDl = (await (await fetch(`${baseUrl}/listings/${draftListing.id}`)).json()) as MarketplaceListing;
    assert.equal(detailAfterDl.downloadCount, 1);

    // 10. Unpublishing immediately hides listing, detail, cover, and download from public
    const unpubRes = await fetch(`${baseUrl}/me/listings/${draftListing.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer uid:${uidA}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "unpublished" })
    });
    assert.equal(unpubRes.status, 200);
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}/download`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/listings/${draftListing.id}/cover`)).status, 404);

    // Owner still sees it in My Products with preserved downloadCount
    const myList = (await (await fetch(`${baseUrl}/me/listings`, {
      headers: { Authorization: `Bearer uid:${uidA}` }
    })).json()) as { items: MarketplaceListing[] };
    assert.equal(myList.items.length, 1);
    assert.equal(myList.items[0].status, "unpublished");
    assert.equal(myList.items[0].downloadCount, 1);
  } finally {
    await close();
  }
});

// ---------------------------------------------------------------------------
// 4. External File Upload, Cover Support, Rate Limiting & ThreadsWorks Promo Handoff
// ---------------------------------------------------------------------------

test("External upload supports private drafts, confirmed publication, and sanitized filenames", async () => {
  const uid = "uploader_1";
  const db = createInMemoryFirestore();
  const storage = createInMemoryObjectStore();
  const { baseUrl, close } = await startTestServer(db, storage, {
    authUsers: { [uid]: { uid, displayName: "External Creator" } }
  });

  try {
    // Save public profile
    const profRes = await fetch(`${baseUrl}/me/profile`, {
      method: "PUT",
      headers: { Authorization: `Bearer uid:${uid}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "External Creator",
        bio: "Practical creator templates",
        website: "https://example.com",
        socials: ["https://www.threads.com/@extcreator"]
      })
    });
    assert.equal(profRes.status, 200);

    // Upload external Markdown file as confirmed published listing with PNG cover
    const form = new FormData();
    form.set("title", "30-Day Content Checklist");
    form.set("description", "Daily content checklist for solo creators.");
    form.set("category", "Checklist");
    form.set("productType", "Checklist");
    form.set("targetAudience", "Creators building daily consistency");
    form.set("status", "published");
    form.set("publicationConfirmed", "true");
    form.set("requestId", "11111111-2222-3333-4444-555555555555");
    form.set("file", new Blob(["# 30-Day Checklist\n\n- Day 1: Share a story\n"], { type: "text/markdown" }), "../30 day checklist!.md");
    form.set("cover", new Blob([VALID_PNG_BYTES], { type: "image/png" }), "thumb.png");

    const uploadRes = await fetch(`${baseUrl}/me/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer uid:${uid}` },
      body: form
    });
    assert.equal(uploadRes.status, 201);
    const { listing } = (await uploadRes.json()) as { id: string; listing: MarketplaceListing };
    assert.equal(listing.sourceType, "upload");
    assert.equal(listing.status, "published");
    assert.equal(listing.filename, "30_day_checklist_.md");
    assert.ok(listing.coverImageUrl);

    // ThreadsWorks promotional draft brief includes title, description, audience & public listing URL
    const promoPayload = createPromotionPayloadFromListing(listing, "https://threadsworks.com");
    assert.equal(promoPayload.publicUrl, buildPublicListingUrl(listing.id, "https://threadsworks.com"));
    const brief = buildThreadsPromotionBrief(promoPayload);
    assert.match(brief.rawThought, /30-Day Content Checklist/);
    assert.match(brief.rawThought, /Daily content checklist for solo creators/);
    assert.match(brief.rawThought, /Creators building daily consistency/);
    assert.ok(brief.rawThought.includes(promoPayload.publicUrl));
    assert.equal(brief.ctaLinkUrl, promoPayload.publicUrl);
  } finally {
    await close();
  }
});

test("Marketplace write rate limiting returns 429 when burst threshold is exceeded", async () => {
  resetMarketplaceRateLimitsForTesting();
  const uid = "burst_user";
  const db = createInMemoryFirestore();
  const storage = createInMemoryObjectStore();
  const { baseUrl, close } = await startTestServer(db, storage, {
    authUsers: { [uid]: { uid, displayName: "Burst User" } },
    disableRateLimit: false
  });

  try {
    let saw429 = false;
    for (let i = 0; i < 32; i += 1) {
      const res = await fetch(`${baseUrl}/me/profile`, {
        method: "PUT",
        headers: { Authorization: `Bearer uid:${uid}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Burst User", socials: [] })
      });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true);
  } finally {
    resetMarketplaceRateLimitsForTesting();
    await close();
  }
});

// ---------------------------------------------------------------------------
// 5. Light/Dark Theme Integration, Contrast & PR #107 Non-Regression Invariants
// ---------------------------------------------------------------------------

test("Marketplace inherits ThemeProvider, enforces explicit light/dark input contrast, and preserves PR #107 durable generation", () => {
  const mainTsx = fs.readFileSync(path.resolve(process.cwd(), "src/main.tsx"), "utf8");
  assert.match(mainTsx, /<ThemeProvider>[\s\S]*<Marketplace \/>[\s\S]*<\/ThemeProvider>/);

  const stylesTs = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/storeworks/marketplaceStyles.tsx"),
    "utf8"
  );
  // Explicit high-contrast light + dark tokens for inputs and selects
  assert.match(stylesTs, /bg-white dark:bg-zinc-950/);
  assert.match(stylesTs, /text-slate-900 dark:text-zinc-100/);
  assert.doesNotMatch(stylesTs, /bg-zinc-900[^"]*text-white/);

  // ProductWorks Publish to Marketplace hooks exist
  const finishView = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/ecosystem/productworks/FinishStageView.tsx"),
    "utf8"
  );
  assert.match(finishView, /Publish to Marketplace/);
  assert.match(finishView, /\/marketplace\/publish\?importProduct=/);

  const myProductsView = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/ecosystem/productworks/MyProductsView.tsx"),
    "utf8"
  );
  assert.match(myProductsView, /Publish to Marketplace/);

  // ContentEngineView integrates StoreWorks promo handoff without auto-publishing and preserves PR #107 durable generation
  const contentEngine = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/ContentEngineView.tsx"),
    "utf8"
  );
  assert.match(contentEngine, /readPendingMarketplacePromotion/);
  assert.match(contentEngine, /buildThreadsPromotionBrief/);

  const serverTs = fs.readFileSync(path.resolve(process.cwd(), "server.ts"), "utf8");
  assert.match(serverTs, /\/api\/generate-posts-jobs\/:jobId\/advance/);
});
