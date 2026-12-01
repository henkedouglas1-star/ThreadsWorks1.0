import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  createBrandTheme,
  PRODUCT_FORMATS,
  validateCreateProductInput,
  type ProductDocument,
  type ProductFormatId
} from "../src/types/productworks";
import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import {
  createProductCampaignDrafts,
  createProductExport,
  createProductVersionSnapshot,
  generateDownloadForExportRecord,
  getProduct,
  PRODUCTWORKS_COLLECTIONS,
  ProductWorksAccessError,
  resetProductWorksRateLimitsForTesting,
  restoreProductVersion,
  reviseProductContent,
  updateProductDocument,
  type ProductWorksAiProvider
} from "../server/productworksService";
import { retrieveSharedIntelligenceContext } from "../server/sharedIntelligenceService";

function assertNoUndefined(value: unknown, trail = "root"): void {
  if (value === undefined) {
    throw new Error(`Strict Firestore mock rejected undefined at ${trail}`);
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoUndefined(v, `${trail}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        assertNoUndefined(v, `${trail}.${k}`);
      }
    }
  }
}

function createStrictMockFirestore() {
  const store = new Map<string, Record<string, any>>();
  let autoId = 0;

  const matches = (data: Record<string, any>, filters: Array<{ field: string; op: string; val: any }>) =>
    filters.every(({ field, op, val }) => {
      const actual = data[field];
      if (op === "==") return actual === val;
      if (op === "in") return Array.isArray(val) && val.includes(actual);
      return false;
    });

  const makeQuery = (
    prefix: string,
    filters: Array<{ field: string; op: string; val: any }> = [],
    max?: number,
    cursor?: string
  ) => ({
    where(field: string, op: string, val: any) {
      return makeQuery(prefix, [...filters, { field, op, val }], max, cursor);
    },
    orderBy() {
      return makeQuery(prefix, filters, max, cursor);
    },
    startAfter(id: string) {
      return makeQuery(prefix, filters, max, id);
    },
    limit(n: number) {
      return makeQuery(prefix, filters, n, cursor);
    },
    async get() {
      const docs: Array<{ id: string; exists: boolean; ref: any; data: () => Record<string, any> }> = [];
      for (const [fullPath, value] of Array.from(store.entries()).sort(([a], [b]) => a.localeCompare(b))) {
        if (!fullPath.startsWith(`${prefix}/`)) continue;
        const remainder = fullPath.slice(prefix.length + 1);
        if (remainder.includes("/")) continue;
        if (cursor && remainder <= cursor) continue;
        if (matches(value, filters)) {
          const clone = structuredClone(value);
          docs.push({ id: remainder, exists: true, ref: makeDocRef(fullPath), data: () => clone });
        }
      }
      const sliced = typeof max === "number" ? docs.slice(0, max) : docs;
      return { empty: sliced.length === 0, size: sliced.length, docs: sliced };
    }
  });

  const makeDocRef = (fullPath: string): any => ({
    id: fullPath.split("/").pop() || "",
    path: fullPath,
    async get() {
      const found = store.get(fullPath);
      return {
        id: fullPath.split("/").pop() || "",
        exists: Boolean(found),
        ref: makeDocRef(fullPath),
        data: () => (found ? structuredClone(found) : undefined)
      };
    },
    async set(data: Record<string, any>, opts?: { merge?: boolean }) {
      assertNoUndefined(data, fullPath);
      if (opts?.merge && store.has(fullPath)) {
        store.set(fullPath, { ...store.get(fullPath)!, ...structuredClone(data) });
      } else {
        store.set(fullPath, structuredClone(data));
      }
    },
    async update(data: Record<string, any>) {
      assertNoUndefined(data, fullPath);
      if (!store.has(fullPath)) throw new Error(`Missing doc ${fullPath}`);
      store.set(fullPath, { ...store.get(fullPath)!, ...structuredClone(data) });
    },
    async delete() {
      store.delete(fullPath);
    },
    collection(sub: string) {
      return makeCollection(`${fullPath}/${sub}`);
    }
  });

  const makeCollection = (prefix: string) => ({
    doc(id?: string) {
      const docId = id || `auto_${++autoId}`;
      return makeDocRef(`${prefix}/${docId}`);
    },
    where(field: string, op: string, val: any) {
      return makeQuery(prefix, [{ field, op, val }]);
    },
    orderBy() {
      return makeQuery(prefix);
    },
    limit(n: number) {
      return makeQuery(prefix, [], n);
    },
    async get() {
      return makeQuery(prefix).get();
    }
  });

  return {
    _store: store,
    collection(name: string) {
      return makeCollection(name);
    },
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: any, opts?: any) => ref.set(data, opts),
        update: (ref: any, data: any) => ref.update(data),
        delete: (ref: any) => ref.delete()
      };
      return fn(tx);
    }
  } as any;
}

function seedProductFixture(
  db: any,
  opts: {
    ownerId: string;
    businessId?: string;
    projectId?: string;
    productId?: string;
    format?: ProductFormatId;
    title?: string;
  }
): ProductDocument {
  const now = new Date().toISOString();
  const businessId = opts.businessId || "biz_alpha";
  const projectId = opts.projectId || `proj_${opts.productId || "p1"}`;
  const productId = opts.productId || "prod_p4_001";
  const format = opts.format || "workbook";
  const title = opts.title || "First Sale Execution Workbook";

  const product: ProductDocument = {
    id: productId,
    projectId,
    ownerId: opts.ownerId,
    format,
    title,
    subtitle: "Structured creator execution system from idea to first sale",
    targetAudience: "Independent digital creators launching their first flagship product",
    promisedOutcome: "Publish a complete digital asset and launch campaign in 7 days",
    tone: "Direct, authoritative, practical",
    theme: createBrandTheme("minimal_editorial"),
    blueprint: {
      title,
      subtitle: "Structured creator execution system from idea to first sale",
      format,
      targetAudience: "Independent digital creators launching their first flagship product",
      promisedOutcome: "Publish a complete digital asset and launch campaign in 7 days",
      tone: "Direct, authoritative, practical",
      sections: [],
      estimatedReadTimeMinutes: 12,
      createdAt: now
    },
    knowledgeUnits: [],
    sections: [
      {
        id: "sec_1",
        index: 0,
        title: "Clarifying Your First Offer",
        summary: "Define one concrete audience outcome and deliverable scope.",
        objective: "Select an immediately usable scope that solves one real workflow.",
        status: "completed",
        wordCount: 84,
        attempts: 1,
        updatedAt: now,
        blocks: [
          {
            id: "blk_1_locked",
            type: "definition",
            label: "Core Creator Principle",
            text: "Keep this locked foundational rule intact across all future AI revisions.",
            locked: true,
            origin: "user_edited",
            updatedAt: now
          },
          {
            id: "blk_1_body",
            type: "paragraph",
            text: "Start with one repeatable creator method you can document step by step. Buyers value clarity, structure, and immediate usability over bloated page counts.",
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          },
          {
            id: "blk_1_check",
            type: "checklist",
            label: "Offer Scope Checklist",
            text: "Verify these three readiness milestones before drafting:",
            items: [
              "Name the exact reader outcome in one sentence",
              "List the three milestones required to reach that outcome",
              "Define one measurable deliverable the buyer finishes today"
            ],
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          }
        ]
      },
      {
        id: "sec_2",
        index: 1,
        title: "Building Your Actionable Worksheet",
        summary: "Turn expertise into fill-in-the-blank tables and buyer prompts.",
        objective: "Provide structured exercises that guide execution without guesswork.",
        status: "completed",
        wordCount: 92,
        attempts: 1,
        updatedAt: now,
        blocks: [
          {
            id: "blk_2_table",
            type: "table",
            label: "7-Day Launch Schedule",
            text: "Follow this day-by-day execution table:",
            headers: ["Day", "Deliverable", "Success Signal"],
            rows: [
              ["Day 1", "Outline core promise", "Approved 3-section blueprint"],
              ["Day 3", "Complete workbook exercises", "Zero placeholder blocks"],
              ["Day 7", "Publish storefront draft", "Downloadable PDF & DOCX verified"]
            ],
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          },
          {
            id: "blk_2_worksheet",
            type: "worksheet",
            label: "Buyer Action Prompt",
            text: "Write the single clearest transformation your product enables:",
            items: ["Target reader:", "Starting state:", "Finished artifact:"],
            locked: false,
            origin: "ai_generated",
            updatedAt: now
          }
        ]
      }
    ],
    totalWordCount: 176,
    currentVersion: 1,
    status: "ready_for_review",
    createdAt: now,
    updatedAt: now
  };

  db._store.set(`${PRODUCTWORKS_COLLECTIONS.PROJECTS}/${projectId}`, {
    id: projectId,
    ownerId: opts.ownerId,
    businessId,
    title,
    format,
    status: "ready_for_review",
    createdAt: now,
    updatedAt: now
  });
  db._store.set(`${PRODUCTWORKS_COLLECTIONS.PRODUCTS}/${productId}`, structuredClone(product));
  return product;
}

/** Minimal stored-ZIP entry parser for validating OOXML .docx structure without external packages. */
function parseStoredZipEntries(buf: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buf.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const dataStart = nameStart + nameLen + extraLen;
    if (compressionMethod === 0) {
      entries.set(name, buf.subarray(dataStart, dataStart + compressedSize).toString("utf8"));
    }
    offset = dataStart + compressedSize;
  }
  return entries;
}

test("Phase 4 Release: Unified ProductWorks experience supports all 4 creation modes, all 7 formats, and preserves In Development gate", () => {
  const expectedFormats: ProductFormatId[] = [
    "guide",
    "ebook",
    "workbook",
    "playbook",
    "framework",
    "prompt_library",
    "course"
  ];
  assert.deepEqual(
    PRODUCT_FORMATS.map((f) => f.id).sort(),
    [...expectedFormats].sort(),
    "All 7 product formats must be registered in PRODUCT_FORMATS"
  );

  for (const mode of ["guided", "quick", "discover", "improve"] as const) {
    for (const format of expectedFormats) {
      const validated = validateCreateProductInput({
        idea: `Create a structured ${format} helping creators launch their first digital asset.`,
        format,
        mode
      });
      assert.equal(validated.valid, true, `Validation failed for ${mode}/${format}: ${validated.error}`);
      assert.equal(validated.normalized?.format, format);
      assert.equal(validated.normalized?.mode, mode);
    }
  }

  const pwApp = CONTENT_PAYS_US_APPS.find((a) => a.id === "productworks");
  assert.ok(pwApp, "ProductWorks must exist in ContentPaysUs registry");
  assert.equal(
    pwApp.availability,
    "In Development",
    "ProductWorks must remain marked In Development until authorized production release"
  );
});

test("Phase 4 Release: Real PDF, DOCX, Markdown, and JSON exports pass binary structure, content, checksum, filename, and 403 ownership checks", async () => {
  resetProductWorksRateLimitsForTesting();
  const db = createStrictMockFirestore();
  const product = seedProductFixture(db, {
    ownerId: "owner_exports",
    productId: "prod_export_verify",
    title: "Creator Revenue / Launch: Workbook (2026)??"
  });

  const formats = ["pdf", "docx", "markdown", "json"] as const;
  for (const format of formats) {
    const { record, artifact } = await createProductExport(db, "owner_exports", product.id, format);
    assert.equal(record.verified, true);
    assert.equal(record.format, format);
    assert.ok(record.versionId, "Export must be pinned to an immutable versionId");
    assert.equal(record.sha256, createHash("sha256").update(artifact.buffer).digest("hex"));
    assert.ok(artifact.sizeBytes > 100, `${format} export must be non-empty`);
    assert.ok(!/[\\/:*?"<>|\s]/.test(record.filename.replace(/\.[^.]+$/, "")), `Filename must be sanitized: ${record.filename}`);

    if (format === "pdf") {
      const pdfStr = artifact.buffer.toString("latin1");
      assert.ok(pdfStr.startsWith("%PDF-1."), "PDF must start with valid %PDF-1.x header");
      assert.ok(pdfStr.includes("%%EOF"), "PDF must end with %%EOF trailer");
      assert.ok(pdfStr.includes("Clarifying Your First Offer"), "PDF stream must contain actual section heading");
      assert.ok(pdfStr.toLowerCase().includes("core creator principle"), "PDF stream must contain actual block label");
      assert.ok(pdfStr.includes("Keep this locked foundational rule"), "PDF stream must contain actual block body text");
    } else if (format === "docx") {
      assert.equal(artifact.buffer.readUInt32LE(0), 0x04034b50, "DOCX must start with valid ZIP local file header PK\\x03\\x04");
      const entries = parseStoredZipEntries(artifact.buffer);
      assert.ok(entries.has("[Content_Types].xml"), "DOCX must contain [Content_Types].xml");
      assert.ok(entries.has("word/document.xml"), "DOCX must contain word/document.xml");
      assert.ok(entries.has("docProps/core.xml"), "DOCX must contain docProps/core.xml");
      const docXml = entries.get("word/document.xml") || "";
      assert.ok(docXml.includes("Clarifying Your First Offer"), "DOCX word/document.xml must include section title");
      assert.ok(docXml.includes("7-Day Launch Schedule"), "DOCX word/document.xml must include table block");
    } else if (format === "markdown") {
      const md = artifact.buffer.toString("utf8");
      assert.ok(md.includes("# Creator Revenue"), "Markdown must include H1 title");
      assert.ok(md.includes("Clarifying Your First Offer"), "Markdown must include section heading");
    } else if (format === "json") {
      const parsed = JSON.parse(artifact.buffer.toString("utf8"));
      assert.equal(parsed.product.id, product.id);
      assert.equal(parsed.product.sections.length, 2);
      assert.ok(parsed.exportedAt || parsed.schemaVersion);
    }

    // Verified owner download succeeds and matches SHA-256
    const dl = await generateDownloadForExportRecord(db, "owner_exports", record.id);
    assert.equal(dl.record.sha256, record.sha256);
    assert.equal(createHash("sha256").update(dl.artifact.buffer).digest("hex"), record.sha256);

    // Cross-account download must fail with ProductWorksAccessError (403)
    await assert.rejects(
      () => generateDownloadForExportRecord(db, "attacker_exports", record.id),
      ProductWorksAccessError
    );
  }
});

test("Phase 4 Release: Editor persistence, section add/reorder, locked-block AI revision guard, and immutable version restore", async () => {
  resetProductWorksRateLimitsForTesting();
  const db = createStrictMockFirestore();
  const product = seedProductFixture(db, {
    ownerId: "owner_editor",
    productId: "prod_editor_lifecycle"
  });

  // 1. Save immutable baseline v1
  const v1 = await createProductVersionSnapshot(db, product, "Baseline v1", "manual_checkpoint");
  assert.equal(v1.versionNumber, 1);

  // 2. Add a third section, reorder sections, update title, and persist
  const withAdded = await updateProductDocument(db, "owner_editor", product.id, {
    title: "First Sale Execution Workbook — Revised",
    addSection: {
      title: "Delivery & Buyer Onboarding",
      objective: "Reduce support friction after checkout."
    }
  });
  assert.equal(withAdded.sections.length, 3);
  const addedSectionId = withAdded.sections[2].id;

  const saved = await updateProductDocument(db, "owner_editor", product.id, {
    sectionOrder: [withAdded.sections[0].id, addedSectionId, withAdded.sections[1].id]
  });
  assert.equal(saved.sections[1].id, addedSectionId);

  // 3. Reopen from Firestore to verify durable persistence
  const reopened = await getProduct(db, "owner_editor", product.id);
  assert.equal(reopened.title, "First Sale Execution Workbook — Revised");
  assert.equal(reopened.sections[1].id, addedSectionId);

  // 4. Targeted AI revision attempt that tries to mutate a locked block must preserve locked block verbatim
  const hostileRevisionAi: ProductWorksAiProvider = {
    async generateJson<T>() {
      return {
        summary: "Tightened section clarity",
        blocks: [
          {
            id: "blk_1_locked",
            type: "definition",
            label: "TAMPERED LABEL",
            text: "ATTEMPTED OVERWRITE OF LOCKED BLOCK"
          },
          {
            id: "blk_1_body",
            type: "paragraph",
            text: "Refined, sharper paragraph focused on immediate buyer outcomes."
          }
        ]
      } as T;
    }
  };
  const revised = await reviseProductContent(
    db,
    "owner_editor",
    product.id,
    {
      sectionId: "sec_1",
      command: "improve",
      previewOnly: false
    },
    hostileRevisionAi
  );
  assert.ok(revised.preservedLockedCount >= 1, "Revision must preserve at least one locked block");
  const lockedBlock = revised.product.sections[0].blocks.find((b) => b.id === "blk_1_locked");
  assert.ok(lockedBlock, "Locked block must still exist after AI revision");
  assert.equal(lockedBlock.text, "Keep this locked foundational rule intact across all future AI revisions.");
  assert.equal(lockedBlock.locked, true);

  // 5. Restore baseline v1 snapshot cleanly
  const restored = await restoreProductVersion(db, "owner_editor", product.id, v1.id);
  assert.equal(restored.title, "First Sale Execution Workbook");
  assert.equal(restored.sections.length, 2);
});

test("Phase 4 Release: ProductWorks campaigns sync into PR #87 business-scoped Shared Intelligence without cross-business leakage", async () => {
  resetProductWorksRateLimitsForTesting();
  const db = createStrictMockFirestore();
  const productA = seedProductFixture(db, {
    ownerId: "owner_si",
    businessId: "biz_one",
    projectId: "proj_biz_one",
    productId: "prod_biz_one",
    title: "Biz One Practical Guide"
  });
  db._store.set("users/owner_si", { uid: "owner_si", email: "creator@example.com", offer: "Practical Guides" });

  const stubCampaignAi: ProductWorksAiProvider = {
    async generateJson<T>() {
      return {
        posts: [
          {
            angle: "core_mechanism",
            title: "Biz One Launch Draft",
            body: "Structured Biz One breakdown showing how to package one repeatable workflow into a buyer-ready guide."
          }
        ]
      } as T;
    }
  };

  const campaign = await createProductCampaignDrafts(
    db,
    "owner_si",
    productA.id,
    { count: 1, objective: "launch_announcement" },
    stubCampaignAi
  );
  assert.equal(campaign.drafts.length, 1);
  assert.equal(campaign.drafts[0].businessId, "biz_one");
  assert.ok(campaign.drafts[0].charCount <= 500);

  // Allow best-effort fire-and-forget PR #87 historical sync microtask to settle
  await new Promise((r) => setTimeout(r, 25));

  // Verify PR #87 historical content index received the draft strictly under biz_one
  const indexedDocs = Array.from(db._store.entries())
    .filter(([k]) => k.startsWith("shared_intelligence_historical_content/"))
    .map(([, v]) => v);
  assert.ok(indexedDocs.length >= 1, "Campaign draft must sync to PR #87 shared_intelligence_historical_content");
  assert.equal(indexedDocs[0].ownerId, "owner_si");
  assert.equal(indexedDocs[0].businessId, "biz_one");

  // Verify business isolation in retrieveSharedIntelligenceContext
  const ctxBizOne = await retrieveSharedIntelligenceContext(
    { userId: "owner_si", appId: "productworks", taskType: "product_creation", businessId: "biz_one", domains: ["content", "products"] },
    db
  );
  const ctxBizTwo = await retrieveSharedIntelligenceContext(
    { userId: "owner_si", appId: "productworks", taskType: "product_creation", businessId: "biz_two", domains: ["content", "products"] },
    db
  );
  assert.ok(
    (ctxBizOne.savedProducts?.items || []).some((p: any) => p.id === productA.id),
    "biz_one context must include biz_one product"
  );
  assert.equal(
    (ctxBizTwo.savedProducts?.items || []).some((p: any) => p.id === productA.id),
    false,
    "biz_two context must NEVER leak biz_one product"
  );
});

test("Phase 4 Release: firestore.rules explicitly locks PR #87 Shared Intelligence and ProductWorks server collections", () => {
  const rules = fs.readFileSync(path.join(process.cwd(), "firestore.rules"), "utf8");
  for (const col of [
    "productworks_campaigns",
    "shared_intelligence_backfill_runs",
    "shared_intelligence_backfill_audits",
    "shared_intelligence_historical_content",
    "shared_intelligence_content_aliases"
  ]) {
    const pattern = new RegExp(`match /${col}/\\{[^}]+\\}\\s*\\{\\s*allow read, write: if false;`);
    assert.match(rules, pattern, `firestore.rules must explicitly lock ${col} to server-only`);
  }
});
