import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Readable } from "node:stream";
import type { AddressInfo } from "node:net";
import {
  MAX_FULL_DESCRIPTION_CHARS,
  MAX_SHORT_DESCRIPTION_CHARS,
  buildDeterministicShortDescription,
  countUnicodeCharacters,
  parseRichTextBlocks,
  sanitizeMarketplaceRichText,
  validateMarketplaceListingFields
} from "../src/lib/marketplaceText";
import {
  buildThreadsPromotionBrief,
  formatFileMetadataBadge,
  freebieCategories,
  marketplaceProductTypes
} from "../src/types/freeMarketplace";
import { createPromotionPayloadFromListing } from "../src/lib/marketplacePromoHandoff";
import { SafeRichText } from "../src/components/storeworks/SafeRichText";
import {
  creatorIdForUid,
  marketplaceRoutes,
  resetMarketplaceRateLimitsForTesting,
  type MarketplaceObjectStore
} from "../server/freeMarketplace";
import { inspectSafeImageBuffer, validateDigitalProductBuffer } from "../server/marketplaceMediaAndFiles";

// ---------------------------------------------------------------------------
// Minimal In-Memory Firestore & Object Store Test Doubles
// ---------------------------------------------------------------------------

function applyMerge(prev: Record<string, any>, patch: Record<string, any>): Record<string, any> {
  const next = { ...prev };
  for (const [key, val] of Object.entries(patch)) {
    if (val && typeof val === "object" && "operand" in val && typeof (val as any).operand === "number") {
      const current = typeof next[key] === "number" ? next[key] : 0;
      next[key] = current + Number((val as any).operand);
    } else {
      next[key] = structuredClone(val);
    }
  }
  return next;
}

function createMemoryDb(initial: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(
    Object.entries(initial).map(([k, v]) => [k, structuredClone(v)])
  );

  const makeDocRef = (colPath: string, id: string): any => {
    const full = `${colPath}/${id}`;
    return {
      id,
      path: full,
      collection(sub: string) {
        return makeCollection(`${full}/${sub}`);
      },
      async get() {
        const found = store.get(full);
        return {
          id,
          ref: makeDocRef(colPath, id),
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
        store.set(full, applyMerge(prev, data));
      },
      async delete() {
        store.delete(full);
      }
    };
  };

  const makeQuery = (
    colPath: string,
    filters: Array<{ field: string; val: any }> = [],
    afterId?: string,
    limitCount?: number
  ) => ({
    where(field: string, _op: string, val: any) {
      return makeQuery(colPath, [...filters, { field, val }], afterId, limitCount);
    },
    orderBy(_field: any) {
      return makeQuery(colPath, filters, afterId, limitCount);
    },
    startAfter(cursor: string) {
      return makeQuery(colPath, filters, cursor, limitCount);
    },
    limit(n: number) {
      return makeQuery(colPath, filters, afterId, n);
    },
    async get() {
      let entries = [...store.entries()]
        .filter(([k]) => k.startsWith(`${colPath}/`) && !k.slice(colPath.length + 1).includes("/"))
        .map(([k, v]) => ({ id: k.slice(colPath.length + 1), v }))
        .filter(({ v }) => filters.every((f) => v[f.field] === f.val))
        .sort((a, b) => a.id.localeCompare(b.id));
      if (afterId) entries = entries.filter((e) => e.id > afterId);
      if (typeof limitCount === "number") entries = entries.slice(0, limitCount);
      const docs = entries.map(({ id, v }) => ({
        id,
        ref: makeDocRef(colPath, id),
        exists: true,
        data: () => structuredClone(v)
      }));
      return { docs, size: docs.length, empty: docs.length === 0 };
    }
  });

  const makeCollection = (colPath: string) => ({
    doc: (id: string) => makeDocRef(colPath, id),
    where: (field: string, op: string, val: any) => makeQuery(colPath).where(field, op, val),
    orderBy: (field: any) => makeQuery(colPath).orderBy(field),
    limit: (n: number) => makeQuery(colPath).limit(n),
    get: () => makeQuery(colPath).get()
  });

  return {
    store,
    db: {
      collection: (name: string) => makeCollection(name),
      async getAll(...refs: Array<{ get: () => Promise<any> }>) {
        return Promise.all(refs.map((r) => r.get()));
      }
    } as any
  };
}

function createMemoryObjectStore(): {
  objects: Map<string, { buffer: Buffer; contentType: string }>;
  storage: MarketplaceObjectStore;
} {
  const objects = new Map<string, { buffer: Buffer; contentType: string }>();
  const storage: MarketplaceObjectStore = {
    file(key: string) {
      return {
        async save(buffer: Buffer, options: { resumable: boolean; contentType: string }) {
          objects.set(key, { buffer: Buffer.from(buffer), contentType: options.contentType });
        },
        createReadStream() {
          const found = objects.get(key);
          if (!found) {
            return new Readable({
              read() {
                this.destroy(new Error("NOT_FOUND"));
              }
            });
          }
          return Readable.from(found.buffer);
        },
        async delete() {
          objects.delete(key);
        },
        async getMetadata() {
          const found = objects.get(key);
          if (!found) throw new Error("NOT_FOUND");
          return [{ size: String(found.buffer.length), contentType: found.contentType }];
        }
      };
    }
  };
  return { objects, storage };
}

/** Builds a valid minimal PNG with custom width x height in the IHDR chunk */
function makePngWithDimensions(width: number, height: number): Buffer {
  const buf = Buffer.alloc(32);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR length = 13
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const VALID_PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "utf8");

async function startMarketplaceServer(opts: {
  initialDocs?: Record<string, Record<string, any>>;
  adminUids?: string[];
  disableRateLimit?: boolean;
}) {
  resetMarketplaceRateLimitsForTesting();
  const { db, store } = createMemoryDb(opts.initialDocs);
  const { storage, objects } = createMemoryObjectStore();
  const adminSet = new Set(opts.adminUids || []);

  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(
    "/api/ecosystem/marketplace",
    marketplaceRoutes(db, undefined, "public", {
      storage,
      disableRateLimit: opts.disableRateLimit ?? true,
      disableCache: true
    })
  );
  app.use("/api/ecosystem/marketplace/me", (req, res, next) => {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Auth required" });
    }
    const uid = authHeader.slice(7).trim();
    (req as any).caller = { uid, claims: { name: `Creator ${uid}` } };
    return next();
  });
  app.use(
    "/api/ecosystem/marketplace/me",
    marketplaceRoutes(db, undefined, "creator", {
      storage,
      disableRateLimit: opts.disableRateLimit ?? true,
      disableCache: true,
      isAdmin: (uid) => adminSet.has(uid)
    })
  );

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}/api/ecosystem/marketplace`,
    store,
    objects,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

// ---------------------------------------------------------------------------
// 1. Unicode, Emojis, 10,000-Char Description & Malicious HTML / XSS Tests
// ---------------------------------------------------------------------------

test("Unicode grapheme counting, CRLF normalization, 10,000-char limit & rich-text formatting work identically", () => {
  // Combined ZWJ emoji sequence counts as 1 grapheme cluster
  assert.equal(countUnicodeCharacters("👨‍👩‍👧‍👦"), 1);
  assert.equal(countUnicodeCharacters("🇺🇸"), 1);
  // CRLF and LF count identically so multipart wire encoding cannot trigger false length overflows
  assert.equal(countUnicodeCharacters("Line 1\r\nLine 2\r\nLine 3"), countUnicodeCharacters("Line 1\nLine 2\nLine 3"));

  const richUnicodeIntro = [
    "# Creator Launch Course™ © 2026 ®",
    "",
    "Build your **first digital product** & earn *€100 → £250 → ¥50,000* with ±5% effort ≤ 2 hrs/day 🚀✨👨‍👩‍👧‍👦",
    "",
    "International support: Café résumé, Español ñ, 日本語コース, 한국어 가이드, العربية, “curly quotes” & ‘apostrophes’.",
    "",
    "- Step 1: Validate your niche",
    "- Step 2: Publish on [StoreWorks](https://threadsworks.com/marketplace)",
    "",
    "1. Download the PDF",
    "2. Apply the checklist"
  ].join("\n");

  const padLen = MAX_FULL_DESCRIPTION_CHARS - countUnicodeCharacters(richUnicodeIntro);
  const exact10k = richUnicodeIntro + "a".repeat(padLen);
  assert.equal(countUnicodeCharacters(exact10k), MAX_FULL_DESCRIPTION_CHARS);

  const validRes = validateMarketplaceListingFields({
    title: "80-Page Creator Course™ 🚀",
    description: exact10k,
    category: "Course",
    productType: "Course",
    allowedCategories: freebieCategories,
    allowedProductTypes: marketplaceProductTypes
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.normalized.description.includes("Creator Launch Course™ © 2026 ®"), true);
  assert.equal(validRes.normalized.description.includes("日本語コース"), true);
  assert.equal(validRes.normalized.description.includes("👨‍👩‍👧‍👦"), true);

  // 10,001 characters returns field-specific error (NOT generic "Check the title, category, description, and file.")
  const over10k = exact10k + "x";
  const overRes = validateMarketplaceListingFields({
    title: "80-Page Creator Course™",
    description: over10k,
    category: "Course",
    allowedCategories: freebieCategories
  });
  assert.equal(overRes.valid, false);
  assert.ok(overRes.fieldErrors.description?.includes("10,000"));
  assert.equal(overRes.fieldErrors.title, undefined);
  assert.equal(overRes.fieldErrors.category, undefined);

  // Rich-text AST + React SafeRichText rendering preserves formatting and safe links
  const blocks = parseRichTextBlocks(richUnicodeIntro);
  assert.equal(blocks[0].type, "heading");
  assert.ok(blocks.some((b) => b.type === "ul"));
  assert.ok(blocks.some((b) => b.type === "ol"));

  const html = renderToStaticMarkup(React.createElement(SafeRichText, { content: richUnicodeIntro }));
  assert.match(html, /<h2[^>]*>.*Creator Launch Course™ © 2026 ®.*<\/h2>/);
  assert.match(html, /<strong[^>]*>first digital product<\/strong>/);
  assert.match(html, /<em[^>]*>€100 → £250 → ¥50,000<\/em>/);
  assert.match(html, /<ul[^>]*>.*<li[^>]*>/);
  assert.match(html, /<ol[^>]*>.*<li[^>]*>/);
  assert.match(html, /href="https:\/\/threadsworks\.com\/marketplace"/);
  assert.match(html, /rel="ugc noopener noreferrer"/);
});

test("Malicious HTML, script injection, event handlers, and unsafe URLs are neutralized in storage & SafeRichText", () => {
  const maliciousInput = [
    "## Real Course Guide",
    "<script>alert('xss')</script>",
    '<img src="x" onerror="alert(document.cookie)" />',
    '<iframe src="https://evil.example/phish"></iframe>',
    '[Free Bonus](javascript:alert("pwn"))',
    '<a href="javascript:void(0)">Bad Link</a>',
    '<a href="https://threadsworks.com/start">Safe Pasted Link</a>',
    "Legitimate math stays intact: 2 < 5 and x >= 10."
  ].join("\n");

  const sanitized = sanitizeMarketplaceRichText(maliciousInput);
  assert.equal(sanitized.hadDangerousHtml, true);
  assert.equal(sanitized.text.toLowerCase().includes("<script"), false);
  assert.equal(sanitized.text.toLowerCase().includes("onerror"), false);
  assert.equal(sanitized.text.toLowerCase().includes("<iframe"), false);
  assert.equal(sanitized.text.toLowerCase().includes("javascript:"), false);
  assert.equal(sanitized.text.includes("[Safe Pasted Link](https://threadsworks.com/start)"), true);
  assert.equal(sanitized.text.includes("2 < 5"), true);

  const renderedHtml = renderToStaticMarkup(
    React.createElement(SafeRichText, { content: maliciousInput })
  );
  assert.equal(renderedHtml.toLowerCase().includes("<script"), false);
  assert.equal(renderedHtml.toLowerCase().includes("onerror"), false);
  assert.equal(renderedHtml.toLowerCase().includes("javascript:"), false);
  assert.match(renderedHtml, /href="https:\/\/threadsworks\.com\/start"/);
});

// ---------------------------------------------------------------------------
// 2. File Signature Validation, 1600x1000 Cover Inspection & 0 KB Fix
// ---------------------------------------------------------------------------

test("Digital product file validation checks actual bytes & signatures, and cover inspector reads 1600x1000 PNG dimensions", () => {
  const okPdf = validateDigitalProductBuffer(VALID_PDF_BYTES, "80-page-course.pdf", ["pdf", "docx", "zip", "txt", "md"], 10 * 1024 * 1024);
  assert.equal(okPdf.valid, true);
  assert.equal(okPdf.actualBytes, VALID_PDF_BYTES.length);
  assert.equal(okPdf.format, "pdf");
  assert.ok(okPdf.sha256.length === 64);

  const spoofedPdf = validateDigitalProductBuffer(Buffer.from("<html>not a pdf</html>"), "fake.pdf", ["pdf"], 10 * 1024 * 1024);
  assert.equal(spoofedPdf.valid, false);
  assert.match(spoofedPdf.error || "", /valid PDF/i);

  const emptyPdf = validateDigitalProductBuffer(Buffer.alloc(0), "empty.pdf", ["pdf"], 10 * 1024 * 1024);
  assert.equal(emptyPdf.valid, false);
  assert.match(emptyPdf.error || "", /empty/i);

  const coverPng = makePngWithDimensions(1600, 1000);
  const inspected = inspectSafeImageBuffer(coverPng);
  assert.deepEqual(inspected, { mime: "image/png", width: 1600, height: 1000 });

  // Badge helper never shows misleading "0 KB" when size is pending/unknown
  assert.equal(formatFileMetadataBadge("pdf", 0), "PDF");
  assert.equal(formatFileMetadataBadge("pdf", 0, "Exported on save"), "PDF · Exported on save");
  assert.equal(formatFileMetadataBadge("pdf", 482_304), "PDF · 471 KB");
});

// ---------------------------------------------------------------------------
// 3. End-to-End Publication, Field Errors, Staged Retry, Idempotency & Legacy 0 KB Repair
// ---------------------------------------------------------------------------

test("End-to-end 10,000-char publication, staged zero-reupload retry, idempotency, short description preservation & 0 KB repair", async () => {
  const founderUid = "founder_p13";
  const founderCid = creatorIdForUid(founderUid);
  const otherUid = "other_creator_p13";
  const otherCid = creatorIdForUid(otherUid);

  const legacyObjectKey = "legacy-pdf-key";
  const srv = await startMarketplaceServer({
    adminUids: [founderUid],
    initialDocs: {
      [`marketplace_profiles/${founderCid}`]: {
        id: founderCid,
        name: "Douglas Henke",
        bio: "Digital entrepreneur & strategist",
        website: "https://threadsworks.com",
        socials: ["https://www.threads.com/@douglashenke"],
        profileConfirmed: true
      },
      [`marketplace_profiles/${otherCid}`]: {
        id: otherCid,
        name: "Other Creator",
        website: "",
        socials: [],
        profileConfirmed: true
      },
      // Legacy published listing with missing shortDescription, status, and bytes: 0
      "marketplace_freebies/legacy_zero_kb": {
        creatorId: otherCid,
        title: "Legacy Guide Without Short Description",
        description: "Practical workbook explaining how creators build their first digital product step by step.",
        category: "Course",
        format: "pdf",
        bytes: 0,
        filename: "legacy-course.pdf",
        objectKey: legacyObjectKey,
        createdAt: "2026-11-20T00:00:00.000Z"
      }
    }
  });
  await srv.objects.set(legacyObjectKey, {
    buffer: Buffer.concat([VALID_PDF_BYTES, Buffer.alloc(12_000, 0x20)]),
    contentType: "application/octet-stream"
  });

  try {
    // 1. Legacy listing automatically repairs 0 KB -> real stored bytes and derives shortDescription!
    const legacyResp = await fetch(`${srv.baseUrl}/listings/legacy_zero_kb`);
    assert.equal(legacyResp.status, 200);
    const legacyJson = (await legacyResp.json()) as any;
    assert.ok(legacyJson.bytes > 12_000, "Legacy 0 KB bytes must be repaired from stored metadata");
    assert.ok(legacyJson.shortDescription.length > 20, "Legacy listing must auto-derive shortDescription");

    // 2. Stage valid PDF file + 1600x1000 PNG cover via POST /me/uploads
    const fileForm = new FormData();
    fileForm.set("kind", "file");
    fileForm.set("file", new File([VALID_PDF_BYTES], "80-Page-Course.pdf", { type: "application/pdf" }));
    const stageFileRes = await fetch(`${srv.baseUrl}/me/uploads`, {
      method: "POST",
      headers: { Authorization: `Bearer ${founderUid}` },
      body: fileForm
    });
    assert.equal(stageFileRes.status, 201);
    const stagedFile = (await stageFileRes.json()) as any;
    assert.equal(stagedFile.bytes, VALID_PDF_BYTES.length);
    assert.equal(stagedFile.format, "pdf");

    const coverForm = new FormData();
    coverForm.set("kind", "cover");
    coverForm.set("cover", new File([makePngWithDimensions(1600, 1000)], "cover.png", { type: "image/png" }));
    const stageCoverRes = await fetch(`${srv.baseUrl}/me/uploads`, {
      method: "POST",
      headers: { Authorization: `Bearer ${founderUid}` },
      body: coverForm
    });
    assert.equal(stageCoverRes.status, 201);
    const stagedCover = (await stageCoverRes.json()) as any;
    assert.equal(stagedCover.width, 1600);
    assert.equal(stagedCover.height, 1000);

    // 3. Cross-account isolation: User B CANNOT hijack Founder's stagedFileId!
    const hijackRes = await fetch(`${srv.baseUrl}/me/listings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${otherUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "Hijack Attempt",
        description: "Should fail",
        category: "Course",
        status: "draft",
        requestId: "11111111-1111-4111-8111-111111111111",
        stagedFileId: stagedFile.stagedUploadId
      })
    });
    assert.equal(hijackRes.status, 400);
    const hijackBody = (await hijackRes.json()) as any;
    assert.ok(hijackBody.fieldErrors?.file);

    // 4. Field-specific validation error on oversized (>10,000) description preserves staged file for retry
    const reqId = "22222222-2222-4222-8222-222222222222";
    const failRes = await fetch(`${srv.baseUrl}/me/listings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "80-Page Creator Course™ 🚀",
        description: "A".repeat(10_005),
        category: "Course",
        status: "published",
        publicationConfirmed: true,
        requestId: reqId,
        stagedFileId: stagedFile.stagedUploadId,
        stagedCoverId: stagedCover.stagedUploadId
      })
    });
    assert.equal(failRes.status, 400);
    const failBody = (await failRes.json()) as any;
    assert.equal(failBody.code, "VALIDATION_ERROR");
    assert.ok(failBody.fieldErrors?.description?.includes("10,000"));

    // 5. Retry with valid 8,500-char rich Unicode description using SAME stagedFileId & stagedCoverId (zero reupload!)
    const longRichDesc =
      "## Complete 80-Page Course™ 🚀\n\n**Included:**\n- Module 1: Audience → Trust\n- Module 2: Digital Product Creation (€/$)\n\n" +
      "Detailed curriculum notes with accented café & 日本語 examples. ".repeat(130);
    assert.ok(countUnicodeCharacters(longRichDesc) > 6000 && countUnicodeCharacters(longRichDesc) < 10_000);

    const publishRes = await fetch(`${srv.baseUrl}/me/listings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "80-Page Creator Course™ 🚀",
        description: longRichDesc,
        shortDescription: "My custom edited short summary for cards.",
        shortDescriptionManuallyEdited: true,
        category: "Course",
        productType: "Course",
        targetAudience: "Solo creators building their first course",
        status: "published",
        publicationConfirmed: true,
        requestId: reqId,
        stagedFileId: stagedFile.stagedUploadId,
        stagedCoverId: stagedCover.stagedUploadId,
        coverFitMode: "fit",
        coverFocalX: 40,
        coverFocalY: 60
      })
    });
    assert.equal(publishRes.status, 201);
    const published = (await publishRes.json()) as any;
    assert.equal(published.listing.bytes, VALID_PDF_BYTES.length);
    assert.equal(published.listing.coverFitMode, "fit");
    assert.equal(published.listing.coverFocalX, 40);
    assert.equal(published.listing.coverWidth, 1600);
    assert.equal(published.listing.coverHeight, 1000);
    assert.equal(published.listing.shortDescription, "My custom edited short summary for cards.");

    // 6. Idempotent replay with same requestId returns existing listing without creating a duplicate
    const replayRes = await fetch(`${srv.baseUrl}/me/listings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "80-Page Creator Course™ 🚀",
        description: longRichDesc,
        category: "Course",
        status: "published",
        publicationConfirmed: true,
        requestId: reqId,
        stagedFileId: "already-consumed"
      })
    });
    // Because stagedFile was consumed, direct replay check only needs valid fields; send multipart replay with same requestId:
    const replayForm = new FormData();
    replayForm.set("title", "80-Page Creator Course™ 🚀");
    replayForm.set("description", longRichDesc);
    replayForm.set("category", "Course");
    replayForm.set("status", "published");
    replayForm.set("publicationConfirmed", "true");
    replayForm.set("requestId", reqId);
    replayForm.set("file", new File([VALID_PDF_BYTES], "80-Page-Course.pdf"));
    const replayOk = await fetch(`${srv.baseUrl}/me/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${founderUid}` },
      body: replayForm
    });
    assert.equal(replayOk.status, 200);
    const replayBody = (await replayOk.json()) as any;
    assert.equal(replayBody.id, published.id);

    // 7. Updating full description does NOT overwrite manually edited shortDescription!
    const patchRes = await fetch(`${srv.baseUrl}/me/listings/${published.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        description: longRichDesc + "\n\nUpdated chapter list!"
      })
    });
    assert.equal(patchRes.status, 200);
    const patched = (await patchRes.json()) as any;
    assert.equal(patched.listing.shortDescription, "My custom edited short summary for cards.");

    // 8. On-demand short description endpoint works offline with deterministic fallback
    const shortGenRes = await fetch(`${srv.baseUrl}/me/short-description`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "80-Page Creator Course™",
        description: longRichDesc,
        category: "Course"
      })
    });
    assert.equal(shortGenRes.status, 200);
    const shortGen = (await shortGenRes.json()) as any;
    assert.equal(shortGen.source, "deterministic_fallback");
    assert.ok(countUnicodeCharacters(shortGen.shortDescription) <= MAX_SHORT_DESCRIPTION_CHARS);

    // 9. Public detail returns relatedListings (legacy_zero_kb in same Course category)
    const detailRes = await fetch(`${srv.baseUrl}/listings/${published.id}`);
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()) as any;
    assert.ok(Array.isArray(detail.relatedListings));
    assert.ok(detail.relatedListings.some((r: any) => r.id === "legacy_zero_kb"));

    // 10. Privacy-safe analytics: view, share, storefront visit, promo handoff & bot filtering
    const botViewRes = await fetch(`${srv.baseUrl}/listings/${published.id}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Googlebot/2.1" },
      body: JSON.stringify({ type: "view" })
    });
    assert.equal(((await botViewRes.json()) as any).recorded, false);

    const realView1 = await fetch(`${srv.baseUrl}/listings/${published.id}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/125" },
      body: JSON.stringify({ type: "view" })
    });
    assert.equal(((await realView1.json()) as any).recorded, true);

    // Duplicate immediate view from same visitor is deduplicated
    const realView2 = await fetch(`${srv.baseUrl}/listings/${published.id}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/125" },
      body: JSON.stringify({ type: "view" })
    });
    assert.equal(((await realView2.json()) as any).recorded, false);

    await fetch(`${srv.baseUrl}/listings/${published.id}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 Chrome/125" },
      body: JSON.stringify({ type: "share" })
    });
    await fetch(`${srv.baseUrl}/profiles/${founderCid}/visit`, {
      method: "POST",
      headers: { "User-Agent": "Mozilla/5.0 Chrome/125" }
    });
    await fetch(`${srv.baseUrl}/me/listings/${published.id}/promo-handoff`, {
      method: "POST",
      headers: { Authorization: `Bearer ${founderUid}` }
    });

    const analyticsRes = await fetch(`${srv.baseUrl}/me/analytics`, {
      headers: { Authorization: `Bearer ${founderUid}` }
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as any;
    assert.equal(analytics.measurementBasis, "measured");
    assert.equal(analytics.totalViews, 1);
    assert.equal(analytics.totalShares, 1);
    assert.equal(analytics.storefrontVisits, 1);
    assert.equal(analytics.promoHandoffs, 1);
    assert.ok(srv.store.has(`users/${founderUid}/telemetry/marketplace_metrics`));

    // 11. Reporting & Moderation: user report never auto-hides; duplicate blocked; non-admin 403; admin hide/restore works with audit trail
    const reportRes = await fetch(`${srv.baseUrl}/listings/${published.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ reason: "broken_download", details: "Checking report flow" })
    });
    assert.equal(reportRes.status, 201);
    const reportData = (await reportRes.json()) as any;

    // Duplicate report prevented
    const dupReportRes = await fetch(`${srv.baseUrl}/listings/${published.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ reason: "spam" })
    });
    assert.equal(dupReportRes.status, 409);

    // Listing is STILL publicly visible after unverified report (never auto-removed!)
    const stillVisible = await fetch(`${srv.baseUrl}/listings/${published.id}`);
    assert.equal(stillVisible.status, 200);

    // Non-admin blocked from moderation routes
    const nonAdminReports = await fetch(`${srv.baseUrl}/me/moderation/reports`, {
      headers: { Authorization: `Bearer ${otherUid}` }
    });
    assert.equal(nonAdminReports.status, 403);

    // Admin views reports & hides listing with audit trail
    const adminReports = await fetch(`${srv.baseUrl}/me/moderation/reports`, {
      headers: { Authorization: `Bearer ${founderUid}` }
    });
    assert.equal(adminReports.status, 200);
    const adminReportsBody = (await adminReports.json()) as any;
    assert.equal(adminReportsBody.reports.length, 1);

    const hideRes = await fetch(`${srv.baseUrl}/me/moderation/listings/${published.id}/decision`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "hide",
        reason: "Verified broken archive",
        reportId: reportData.reportId
      })
    });
    assert.equal(hideRes.status, 200);

    // Hidden listing returns 404 publicly, but owner still sees it with moderationReason
    assert.equal((await fetch(`${srv.baseUrl}/listings/${published.id}`)).status, 404);
    const ownerView = await fetch(`${srv.baseUrl}/me/listings/${published.id}`, {
      headers: { Authorization: `Bearer ${founderUid}` }
    });
    const ownerListing = (await ownerView.json()) as any;
    assert.equal(ownerListing.moderationStatus, "hidden");
    assert.equal(ownerListing.moderationReason, "Verified broken archive");

    // Admin restores listing -> publicly visible again
    const restoreRes = await fetch(`${srv.baseUrl}/me/moderation/listings/${published.id}/decision`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${founderUid}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ action: "restore" })
    });
    assert.equal(restoreRes.status, 200);
    assert.equal((await fetch(`${srv.baseUrl}/listings/${published.id}`)).status, 200);
  } finally {
    await srv.close();
  }
});

test("Connected ThreadsWorks promotion handoff transfers benefits, creator context, short/full description & public URL", () => {
  const payload = createPromotionPayloadFromListing(
    {
      id: "sw_course_1",
      title: "80-Page Creator Course™",
      description: "## What You Learn\n- Build your first guide\n- Launch your StoreWorks storefront",
      shortDescription: "Step-by-step free course to build and publish your first digital product.",
      targetAudience: "Creators earning their first online sale",
      category: "Course",
      productType: "Course",
      format: "pdf",
      creator: {
        id: "creator_abc",
        name: "Douglas Henke",
        bio: "Founder of ContentPaysUs",
        website: "https://threadsworks.com",
        socials: []
      }
    },
    "https://threadsworks.com"
  );
  assert.ok(payload.benefits && payload.benefits.length === 2);
  assert.equal(payload.creatorStorefrontUrl, "https://threadsworks.com/marketplace/creators/creator_abc");

  const brief = buildThreadsPromotionBrief(payload);
  assert.match(brief.rawThought, /80-Page Creator Course™/);
  assert.match(brief.rawThought, /Build your first guide/);
  assert.match(brief.rawThought, /Creators earning their first online sale/);
  assert.match(brief.rawThought, /Douglas Henke/);
  assert.equal(brief.ctaLinkUrl, "https://threadsworks.com/marketplace/products/sw_course_1");
});

test("Approved Roadmap V2.1 preserves exact Prompts 12-31 sequence and mission", () => {
  const roadmap = fs.readFileSync(
    path.resolve(process.cwd(), "docs/SUCCESS_ROADMAP.md"),
    "utf8"
  );
  assert.match(roadmap, /1,000 creators\. 1,000 first sales\./i);
  const expectedSequence = [
    ["Prompt 12", "Intelligent Scheduling"],
    ["Prompt 13", "Marketplace Improvements"],
    ["Prompt 14", "Shared Intelligence & Memory"],
    ["Prompt 15", "First Sale Engine & Success Score"],
    ["Prompt 16", "OfferWorks & SalesWorks"],
    ["Prompt 17", "Paid Marketplace & DeliveryWorks"],
    ["Prompt 18", "ProductWorks Expansion"],
    ["Prompt 19", "FunnelWorks"],
    ["Prompt 20", "Content Intelligence"],
    ["Prompt 21", "DemandWorks & TopicSniper"],
    ["Prompt 22", "Analytics & GrowthWorks"],
    ["Prompt 23", "Connected Application Workflows"],
    ["Prompt 24", "Academy"],
    ["Prompt 25", "Community"],
    ["Prompt 26", "Partner Hub & AffiliateWorks"],
    ["Prompt 27", "Unified Account & Mobile Experience"],
    ["Prompt 28", "AutomationWorks"],
    ["Prompt 29", "MeetingWorks & TeamWorks"],
    ["Prompt 30", "FinanceWorks"],
    ["Prompt 31", "AdsWorks"]
  ];
  let prevIdx = -1;
  for (const [promptNum, label] of expectedSequence) {
    const idx = roadmap.indexOf(`**${promptNum}**`);
    assert.ok(idx > prevIdx, `Expected ${promptNum} (${label}) in exact roadmap order`);
    const lineEnd = roadmap.indexOf("\n", idx);
    const row = roadmap.slice(idx, lineEnd > idx ? lineEnd : undefined);
    assert.ok(row.includes(label), `Expected ${promptNum} row to include "${label}", got: ${row}`);
    prevIdx = idx;
  }
});
