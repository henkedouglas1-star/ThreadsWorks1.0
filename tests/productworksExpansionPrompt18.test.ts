import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createBrandTheme, type ContentBlock, type ProductDocument, type ProductSection } from "../src/types/productworks";
import {
  MAX_COVER_REGENS_PER_PRODUCT,
  PRODUCTWORKS_TYPE_TEMPLATES,
  auditProductQualityExpanded,
  buildFailedSectionsResumePlan,
  buildMarketplaceCoverSafeAreaSpec,
  getProductWorksWorkerReadinessReport,
  recordCoverRegenerationRequest
} from "../server/productworksExpansionService";
import { ProductWorksAccessError, ProductWorksConflictError } from "../server/productworksService";
import { computeProductContentHash, generateVerifiedProductExport } from "../server/productworksExportService";

const NOW = "2026-12-03T12:00:00.000Z";

function block(id: string, text: string, overrides: Partial<ContentBlock> = {}): ContentBlock {
  return { id, type: "paragraph", text, locked: false, origin: "ai_generated", updatedAt: NOW, ...overrides };
}

function section(id: string, index: number, title: string, blocks: ContentBlock[], status: ProductSection["status"] = "completed"): ProductSection {
  return {
    id,
    index,
    title,
    summary: `${title} summary`,
    objective: `${title} objective`,
    status,
    blocks,
    wordCount: blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0),
    attempts: 1,
    updatedAt: NOW
  };
}

function buildProduct(overrides: Partial<ProductDocument> = {}): ProductDocument {
  const sections = overrides.sections || [
    section("sec_1", 0, "Clarifying Your First Sellable Promise", [
      block("b1", "A focused first digital product solves one specific problem completely. Buyers who see the before-and-after shift quickly move forward with less friction.")
    ]),
    section("sec_2", 1, "Structuring Practical Action Modules", [
      block("b2", "Organize each module around one decision, one concrete example, and one short action checklist so momentum stays visible.")
    ])
  ];
  return {
    id: "prod_p18",
    projectId: "proj_p18",
    ownerId: "owner_a",
    title: "Creator First Sale Playbook",
    subtitle: "Turn daily expertise into a practical digital product",
    format: "playbook",
    targetAudience: "Independent creators",
    promisedOutcome: "Publish a focused first product",
    tone: "Clear and practical",
    status: "ready_for_review",
    currentVersion: 2,
    blueprint: {
      title: "Creator First Sale Playbook",
      subtitle: "",
      format: "playbook",
      targetAudience: "Independent creators",
      promisedOutcome: "Publish a focused first product",
      tone: "Clear",
      estimatedReadTimeMinutes: 15,
      createdAt: NOW,
      sections: []
    } as any,
    knowledgeUnits: [],
    sections,
    theme: createBrandTheme("minimal_editorial", { authorName: "Douglas Henke", subtitle: "Execution guide" }),
    totalWordCount: 60,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  } as ProductDocument;
}

function createMockDb(seed: Record<string, Record<string, any>>) {
  const store = new Map<string, Record<string, any>>(Object.entries(seed).map(([k, v]) => [k, structuredClone(v)]));
  return {
    store,
    collection(name: string) {
      return {
        doc(id: string) {
          const key = `${name}/${id}`;
          return {
            async get() {
              const data = store.get(key);
              return { exists: Boolean(data), id, data: () => (data ? structuredClone(data) : undefined) };
            },
            async set(patch: Record<string, any>, opts?: { merge?: boolean }) {
              for (const [k, v] of Object.entries(patch)) {
                if (v === undefined) throw new Error(`undefined field ${k}`);
              }
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...patch } : { ...patch });
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 18: interrupted jobs resume only failed/pending sections without re-billing quota", () => {
  const sections = [
    section("s1", 0, "Done One", [block("x1", "Completed content one.")]),
    section("s2", 1, "Failed Two", [], "failed"),
    section("s3", 2, "Done Three", [block("x3", "Completed content three.")]),
    section("s4", 3, "Pending Four", [], "pending"),
    // Marked completed in job checkpoint but content missing → must regenerate, not trust stale flag
    section("s5", 4, "Stale Five", [], "generating")
  ];
  const plan = buildFailedSectionsResumePlan(
    {
      id: "job_1",
      productId: "prod_p18",
      status: "failed",
      sectionStates: [
        { sectionId: "s1", title: "Done One", status: "completed", attempts: 1 },
        { sectionId: "s2", title: "Failed Two", status: "failed", attempts: 3 },
        { sectionId: "s5", title: "Stale Five", status: "completed", attempts: 1 }
      ]
    } as any,
    sections
  );
  assert.deepEqual(plan.completedSectionIds, ["s1", "s3"]);
  assert.deepEqual(plan.sectionsToGenerateIds, ["s2", "s4", "s5"]);
  assert.equal(plan.willRebillGenerationQuota, false);
  assert.ok(plan.skipReasonBySectionId.s1.includes("preserved"));
});

test("Prompt 18: exports are deterministic for a pinned version with real artifacts and SHA-256 checksums", () => {
  const product = buildProduct();
  const pinnedHash = computeProductContentHash({
    title: product.title,
    subtitle: product.subtitle,
    theme: product.theme,
    sections: product.sections
  });
  assert.match(pinnedHash, /^[a-f0-9]{64}$/);

  for (const format of ["pdf", "docx", "markdown", "json"] as const) {
    const a = generateVerifiedProductExport(product, format as any, { deterministicTimestampIso: NOW });
    const b = generateVerifiedProductExport(product, format as any, { deterministicTimestampIso: NOW });
    assert.ok(a.sizeBytes > 0, `${format} export must be non-empty`);
    assert.equal(a.sha256, createHash("sha256").update(a.buffer).digest("hex"), `${format} checksum must match bytes`);
    if (format !== "pdf") assert.equal(a.sha256, b.sha256, `${format} export must be deterministic for a pinned version`);
    if (format === "pdf") assert.equal(a.buffer.subarray(0, 4).toString("latin1"), "%PDF");
    if (format === "docx") assert.equal(a.buffer.subarray(0, 2).toString("latin1"), "PK");
  }
  // Editing content changes the pinned hash (immutable version identity)
  const edited = buildProduct({ title: "Edited Title" });
  assert.notEqual(
    computeProductContentHash({ title: edited.title, subtitle: edited.subtitle, theme: edited.theme, sections: edited.sections }),
    pinnedHash
  );
});

test("Prompt 18: 16:10 cover safe-area spec and regeneration cost cap", async () => {
  const spec = buildMarketplaceCoverSafeAreaSpec(buildProduct());
  assert.equal(spec.aspectRatio, "16:10");
  assert.equal(spec.widthPx / spec.heightPx, 1.6);
  assert.equal(spec.safeArea.innerWidthPx, 1280);
  assert.equal(spec.safeArea.innerHeightPx, 800);
  assert.equal(spec.canRegenerateImage, true);

  const longSpec = buildMarketplaceCoverSafeAreaSpec(buildProduct({ title: "T".repeat(80) }));
  assert.ok(longSpec.warnings.some((w) => w.includes("64 characters")));

  const db = createMockDb({ "productworks_products/prod_p18": buildProduct() });
  for (let i = 1; i <= MAX_COVER_REGENS_PER_PRODUCT; i++) {
    const r = await recordCoverRegenerationRequest(db, "owner_a", "prod_p18", { requestImageRegen: true });
    assert.equal(r.coverSpec.regenerationCount, i);
  }
  await assert.rejects(
    () => recordCoverRegenerationRequest(db, "owner_a", "prod_p18", { requestImageRegen: true }),
    (err: any) => err instanceof ProductWorksConflictError && err.statusCode === 409
  );
  // Text-only edits remain free after the cap and never increment spend
  const textOnly = await recordCoverRegenerationRequest(db, "owner_a", "prod_p18", { headline: "Fresh Headline" });
  assert.equal(textOnly.imageRegenerated, false);
  assert.equal(textOnly.coverSpec.regenerationCount, MAX_COVER_REGENS_PER_PRODUCT);
  assert.equal(textOnly.coverSpec.headline, "Fresh Headline");
  assert.equal(textOnly.coverSpec.canRegenerateImage, false);
});

test("Prompt 18: unauthorized cross-account cover access is denied", async () => {
  const db = createMockDb({ "productworks_products/prod_p18": buildProduct() });
  await assert.rejects(
    () => recordCoverRegenerationRequest(db, "intruder", "prod_p18", { headline: "Hijack" }),
    (err: any) => err instanceof ProductWorksAccessError
  );
  assert.equal(db.store.get("productworks_products/prod_p18").title, "Creator First Sale Playbook");
});

test("Prompt 18: expanded quality audit flags issues and never proposes edits to locked blocks", () => {
  const dupBody = "This repeated body text explains the same framework twice to trigger duplicate detection logic reliably.";
  const product = buildProduct({
    sections: [
      section("a", 0, "Getting Started", [block("a1", "TODO: write intro [insert story here]", { locked: false })]),
      section("b", 1, "getting started", [block("b1", dupBody)]),
      section("c", 2, "Framework Details", [block("c1", dupBody)]),
      section("d", 3, "Results", [block("d1", "This method offers guaranteed income for everyone.", { locked: true })]),
      section("e", 4, "Empty Section", [], "failed")
    ]
  });
  const audit = auditProductQualityExpanded(product);
  const codes = audit.findings.map((f) => f.code);
  assert.ok(codes.includes("missing_section"));
  assert.ok(codes.includes("duplicate_section"));
  assert.ok(codes.includes("placeholder_text"));
  assert.ok(codes.includes("unsupported_claim"));
  assert.equal(audit.hasBlockingFindings, true);

  const lockedProposal = audit.fixProposals.find((p) => p.blockId === "d1");
  assert.ok(lockedProposal);
  assert.equal(lockedProposal!.skippedBecauseLocked, true);
  const unlockedProposal = audit.fixProposals.find((p) => p.blockId === "a1");
  assert.equal(unlockedProposal!.skippedBecauseLocked, false);
  assert.ok(!/TODO|\[insert/i.test(unlockedProposal!.proposedText));
  // Audit is non-destructive: original product content untouched
  assert.equal(product.sections[3].blocks[0].text, "This method offers guaranteed income for everyone.");
});

test("Prompt 18: worker readiness honestly reports client-driven fallback and never claims live proof", () => {
  const unconfigured = getProductWorksWorkerReadinessReport({} as NodeJS.ProcessEnv);
  assert.equal(unconfigured.executionMode, "client_driven_advance_fallback");
  assert.equal(unconfigured.strictDurableDispatchVerified, false);
  assert.ok(unconfigured.missingEnvVars.includes("PRODUCTWORKS_TASKS_QUEUE"));
  assert.ok(unconfigured.workerGaps.length >= 2);

  const configured = getProductWorksWorkerReadinessReport({
    PRODUCTWORKS_TASKS_PROJECT: "p",
    PRODUCTWORKS_TASKS_REGION: "us-west1",
    PRODUCTWORKS_TASKS_QUEUE: "q",
    PRODUCTWORKS_WORKER_BASE_URL: "https://worker.example.com",
    PRODUCTWORKS_WORKER_OIDC_AUDIENCE: "https://worker.example.com",
    PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL: "w@example.iam.gserviceaccount.com"
  } as NodeJS.ProcessEnv);
  assert.equal(configured.strictDurableDispatchVerified, false);
  assert.ok(configured.workerGaps.some((g) => g.includes("must be verified in GCP")));
});

test("Prompt 18: product type templates are valid, reusable, and 16:10 by default", () => {
  assert.ok(PRODUCTWORKS_TYPE_TEMPLATES.length >= 5);
  const ids = new Set(PRODUCTWORKS_TYPE_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, PRODUCTWORKS_TYPE_TEMPLATES.length);
  for (const t of PRODUCTWORKS_TYPE_TEMPLATES) {
    assert.equal(t.coverDefaults.aspectRatio, "16:10");
    assert.ok(t.recommendedSections.length >= 3);
    assert.ok(!/guaranteed/i.test(JSON.stringify(t)));
  }
});
