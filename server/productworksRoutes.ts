import crypto from "node:crypto";
import express from "express";
import { OAuth2Client } from "google-auth-library";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  cancelProductGenerationJob,
  claimProductGenerationJob,
  createDraftProject,
  createManualKnowledgeUnit,
  createProductCampaignDrafts,
  createProductExport,
  deleteProject,
  deleteSavedKnowledgeUnit,
  discoverProductOpportunities,
  executeProductGenerationJob,
  generateDownloadForExportRecord,
  generateProductStrategy,
  getExportRecord,
  getProduct,
  getProductCampaignContext,
  getProductJob,
  getProductWorksContextSummary,
  getProductWorksEntitlementStatus,
  getProject,
  handoffProductToEcosystem,
  listProductExports,
  listProductVersions,
  listUserProducts,
  listUserProjects,
  planProductBlueprint,
  saveGuidedProjectDraft,
  saveProductKnowledge,
  listSavedKnowledge,
  setKnowledgeApproval,
  ProductWorksAccessError,
  ProductWorksConflictError,
  ProductWorksEntitlementError,
  ProductWorksInfrastructureError,
  ProductWorksNotFoundError,
  ProductWorksRateLimitError,
  ProductWorksValidationError,
  recordProductWorksEvent,
  restoreProductVersion,
  retryProductById,
  retryProductGenerationJob,
  retrySharedBrainSync,
  reviseProductContent,
  runAndSaveProductValidation,
  runProductWorksWorkerSweep,
  startProductGenerationJob,
  updateProductDocument,
  updateProductSection,
  updateProject,
  type ProductWorksAiProvider
} from "./productworksService";
import {
  PRODUCTWORKS_TYPE_TEMPLATES,
  auditProductQualityExpanded,
  buildMarketplaceCoverSafeAreaSpec,
  getProductWorksWorkerReadinessReport,
  recordCoverRegenerationRequest
} from "./productworksExpansionService";
import { getRequestId, logStructuredError, logStructuredEvent } from "./structuredLogger";
import type {
  ExportFormat,
  HandoffTargetApp,
  ProductCampaignObjective,
  RevisionCommand
} from "../src/types/productworks";

interface AuthedCaller {
  uid: string;
  email?: string;
}

async function verifyCaller(auth: Auth, req: express.Request): Promise<AuthedCaller | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const decoded = await auth.verifyIdToken(header.slice(7));
    return {
      uid: decoded.uid,
      email: decoded.email
    };
  } catch {
    return null;
  }
}

function handleRouteError(res: express.Response, err: any, fallbackMessage: string) {
  if (err instanceof ProductWorksRateLimitError) {
    res.setHeader("Retry-After", String(err.retryAfterSeconds));
    return res.status(err.statusCode).json({
      error: err.message,
      retryAfterSeconds: err.retryAfterSeconds
    });
  }
  if (err instanceof ProductWorksInfrastructureError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      recoverable: err.recoverable,
      ...(err.jobId ? { jobId: err.jobId } : {}),
      ...(err.projectId ? { projectId: err.projectId } : {}),
      ...(err.productId ? { productId: err.productId } : {})
    });
  }
  if (
    err instanceof ProductWorksValidationError ||
    err instanceof ProductWorksEntitlementError ||
    err instanceof ProductWorksAccessError ||
    err instanceof ProductWorksNotFoundError ||
    err instanceof ProductWorksConflictError
  ) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  const requestId = getRequestId(undefined, res);
  res.locals.failureReason = err?.message || fallbackMessage;
  logStructuredError({
    event: "productworks_api_error",
    requestId,
    app: "productworks",
    statusCode: 500,
    jobId: typeof res.locals?.jobId === "string" ? res.locals.jobId : null,
    error: err
  });
  // Never expose raw internal error strings or stack details to API callers on HTTP 500
  return res.status(500).json({ error: fallbackMessage, requestId });
}

function buildSafeContentDisposition(filename: string): string {
  const cleaned = String(filename || "product-export.bin")
    .replace(/[\r\n"\\;]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 120) || "product-export.bin";
  return `attachment; filename="${cleaned}"; filename*=UTF-8''${encodeURIComponent(cleaned)}`;
}

function timingSafeSecretEqual(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createProductWorksRouter(
  db: Firestore,
  auth: Auth,
  options?: { aiProvider?: ProductWorksAiProvider; runInline?: boolean }
) {
  const router = express.Router();
  router.use(express.json({ limit: "256kb" }));

  // Require valid Firebase ID token on EVERY ProductWorks endpoint
  router.use(async (req, res, next) => {
    const caller = await verifyCaller(auth, req);
    if (!caller) {
      return res.status(401).json({ error: "Authentication required to access ProductWorks." });
    }
    (req as any).caller = caller;
    return next();
  });

  // GET /api/productworks/status — Entitlement, allowance, and active job summary
  router.get("/status", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const entitlement = await getProductWorksEntitlementStatus(db, caller.uid, caller.email);
      recordProductWorksEvent(db, caller.uid, "productworks_opened", { tier: entitlement.tier }).catch(() => {});
      return res.json({ success: true, entitlement });
    } catch (err) {
      return handleRouteError(res, err, "Could not load ProductWorks entitlement status.");
    }
  });

  // GET /api/productworks/context — Owner- and business-scoped Shared Intelligence readiness + approved knowledge
  router.get("/context", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const businessId = typeof req.query.businessId === "string" ? req.query.businessId : "default";
      const context = await getProductWorksContextSummary(db, caller.uid, businessId);
      return res.json({ success: true, context });
    } catch (err) {
      return handleRouteError(res, err, "Could not load creator intelligence context.");
    }
  });

  // POST /api/productworks/draft — Save or update owner-scoped guided creation draft without duplication
  router.post("/draft", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const project = await saveGuidedProjectDraft(db, caller.uid, req.body || {});
      return res.json({ success: true, project });
    } catch (err) {
      return handleRouteError(res, err, "Could not save ProductWorks draft.");
    }
  });

  // POST /api/productworks/strategy — Generate or reuse cached structured Product Strategy (does NOT charge generation allowance)
  router.post("/strategy", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const result = await generateProductStrategy(db, {
        ownerId: caller.uid,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        businessId: typeof body.businessId === "string" ? body.businessId : undefined,
        idea: typeof body.idea === "string" ? body.idea : "",
        sourceNotes: typeof body.sourceNotes === "string" ? body.sourceNotes : undefined,
        useSharedIntelligence: body.useSharedIntelligence !== false,
        selectedKnowledgeIds: Array.isArray(body.selectedKnowledgeIds) ? body.selectedKnowledgeIds : undefined,
        clarificationAnswer: typeof body.clarificationAnswer === "string" ? body.clarificationAnswer : undefined,
        forceRegenerate: body.forceRegenerate === true,
        aiProvider: options?.aiProvider
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not build product strategy.");
    }
  });

  // POST /api/productworks/blueprint — Generate or reuse cached structured Product Blueprint (does NOT charge generation allowance)
  router.post("/blueprint", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const result = await planProductBlueprint(db, {
        ownerId: caller.uid,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        businessId: typeof body.businessId === "string" ? body.businessId : undefined,
        idea: typeof body.idea === "string" ? body.idea : "",
        sourceNotes: typeof body.sourceNotes === "string" ? body.sourceNotes : undefined,
        useSharedIntelligence: body.useSharedIntelligence !== false,
        selectedKnowledgeIds: Array.isArray(body.selectedKnowledgeIds) ? body.selectedKnowledgeIds : undefined,
        strategy: body.strategy,
        preferences: body.preferences,
        forceRegenerate: body.forceRegenerate === true,
        aiProvider: options?.aiProvider
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not build product blueprint.");
    }
  });

  // POST /api/productworks/discover — Discover 2-4 structured digital product opportunities (does NOT charge generation allowance)
  router.post("/discover", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const discovery = await discoverProductOpportunities(db, {
        ownerId: caller.uid,
        businessId: typeof body.businessId === "string" ? body.businessId : undefined,
        focusTopic: typeof body.focusTopic === "string" ? body.focusTopic : undefined,
        expertiseNotes: typeof body.expertiseNotes === "string" ? body.expertiseNotes : undefined,
        useSharedIntelligence: body.useSharedIntelligence !== false,
        selectedKnowledgeIds: Array.isArray(body.selectedKnowledgeIds) ? body.selectedKnowledgeIds : undefined,
        aiProvider: options?.aiProvider
      });
      return res.json({ success: true, discovery });
    } catch (err) {
      return handleRouteError(res, err, "Could not discover product opportunities.");
    }
  });

  router.get("/knowledge", async (req, res) => {
    try {
      const businessId = typeof req.query.businessId === "string" && req.query.businessId.trim()
        ? req.query.businessId.trim()
        : undefined;
      return res.json({ success: true, knowledge: await listSavedKnowledge(db, (req as any).caller.uid, businessId) });
    } catch (err) {
      return handleRouteError(res, err, "Could not load knowledge.");
    }
  });
  router.post("/knowledge", async (req, res) => {
    try {
      const unit = await createManualKnowledgeUnit(db, (req as any).caller.uid, req.body || {});
      return res.status(201).json({ success: true, unit });
    } catch (err) {
      return handleRouteError(res, err, "Could not save creator knowledge entry.");
    }
  });
  router.delete("/knowledge/:id", async (req, res) => {
    try {
      await deleteSavedKnowledgeUnit(db, (req as any).caller.uid, req.params.id);
      return res.json({ success: true });
    } catch (err) {
      return handleRouteError(res, err, "Could not remove knowledge entry.");
    }
  });
  router.post("/products/:id/knowledge", async (req, res) => {
    try { return res.json({ success: true, knowledge: await saveProductKnowledge(db, (req as any).caller.uid, req.params.id) }); }
    catch (err) { return handleRouteError(res, err, "Could not save knowledge."); }
  });
  router.patch("/knowledge/:id", async (req, res) => {
    try {
      if (typeof req.body?.approved !== "boolean") throw new ProductWorksValidationError("Approval must be a boolean.");
      await setKnowledgeApproval(db, (req as any).caller.uid, req.params.id, req.body.approved);
      return res.json({ success: true });
    } catch (err) { return handleRouteError(res, err, "Could not update knowledge."); }
  });

  // GET /api/productworks/projects
  router.get("/projects", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const projects = await listUserProjects(db, caller.uid);
      return res.json({ success: true, projects });
    } catch (err) {
      return handleRouteError(res, err, "Could not list ProductWorks projects.");
    }
  });

  // POST /api/productworks/projects
  router.post("/projects", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const project = await createDraftProject(db, caller.uid, req.body || {});
      return res.status(201).json({ success: true, project });
    } catch (err) {
      return handleRouteError(res, err, "Could not create ProductWorks project.");
    }
  });

  // GET /api/productworks/projects/:id
  router.get("/projects/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const project = await getProject(db, caller.uid, req.params.id);
      return res.json({ success: true, project });
    } catch (err) {
      return handleRouteError(res, err, "Could not load ProductWorks project.");
    }
  });

  // PATCH /api/productworks/projects/:id
  router.patch("/projects/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const project = await updateProject(db, caller.uid, req.params.id, req.body || {});
      return res.json({ success: true, project });
    } catch (err) {
      return handleRouteError(res, err, "Could not update ProductWorks project.");
    }
  });

  // DELETE /api/productworks/projects/:id
  router.delete("/projects/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      await deleteProject(db, caller.uid, req.params.id);
      return res.json({ success: true });
    } catch (err) {
      return handleRouteError(res, err, "Could not archive ProductWorks project.");
    }
  });

  // POST /api/productworks/generate — Durable async generation (returns HTTP 202 with jobId)
  router.post("/generate", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await startProductGenerationJob(db, {
        ownerId: caller.uid,
        email: caller.email,
        input: req.body || {},
        projectId: typeof req.body?.projectId === "string" ? req.body.projectId : undefined,
        aiProvider: options?.aiProvider,
        allowForeground: req.body?.allowForeground === true,
        runInline: options?.runInline
      });
      return res.status(202).json({
        success: true,
        jobId: result.job.id,
        status: result.job.status,
        reusedIdempotent: result.reusedIdempotent,
        job: result.job,
        project: result.project,
        product: result.product
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not start ProductWorks generation job.");
    }
  });

  // GET /api/productworks/jobs/:id
  router.get("/jobs/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const job = await getProductJob(db, caller.uid, req.params.id);
      return res.json({ success: true, job });
    } catch (err) {
      return handleRouteError(res, err, "Could not load generation job status.");
    }
  });

  router.post("/jobs/:id/advance", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const job = await executeProductGenerationJob(db, req.params.id, {
        foregroundOwnerId: caller.uid,
        aiProvider: options?.aiProvider
      });
      return res.json({ success: true, job });
    } catch (err) {
      return handleRouteError(res, err, "Could not continue product generation.");
    }
  });

  // POST /api/productworks/jobs/:id/retry
  router.post("/jobs/:id/retry", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const job = await retryProductGenerationJob(db, caller.uid, req.params.id, {
        aiProvider: options?.aiProvider,
        allowForeground: req.body?.allowForeground === true,
        runInline: options?.runInline
      });
      return res.status(202).json({ success: true, jobId: job.id, status: job.status, job });
    } catch (err) {
      return handleRouteError(res, err, "Could not retry generation job.");
    }
  });

  // POST /api/productworks/jobs/:id/cancel
  router.post("/jobs/:id/cancel", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const job = await cancelProductGenerationJob(db, caller.uid, req.params.id);
      return res.json({ success: true, job });
    } catch (err) {
      return handleRouteError(res, err, "Could not cancel generation job.");
    }
  });

  // GET /api/productworks/products
  router.get("/products", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const products = await listUserProducts(db, caller.uid);
      return res.json({ success: true, products });
    } catch (err) {
      return handleRouteError(res, err, "Could not list saved products.");
    }
  });

  // GET /api/productworks/products/:id
  router.get("/products/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await getProduct(db, caller.uid, req.params.id);
      return res.json({ success: true, product });
    } catch (err) {
      return handleRouteError(res, err, "Could not load product.");
    }
  });

  // Prompt 18 — ProductWorks Expansion (reuses existing products/versions/exports)
  router.get("/templates", (_req, res) => {
    return res.json({ success: true, templates: PRODUCTWORKS_TYPE_TEMPLATES });
  });

  router.get("/worker-readiness", (_req, res) => {
    return res.json({ success: true, workerReadiness: getProductWorksWorkerReadinessReport() });
  });

  router.get("/products/:id/cover-spec", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await getProduct(db, caller.uid, req.params.id);
      return res.json({ success: true, coverSpec: buildMarketplaceCoverSafeAreaSpec(product as any) });
    } catch (err) {
      return handleRouteError(res, err, "Could not load cover specification.");
    }
  });

  router.post("/products/:id/cover-spec", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const result = await recordCoverRegenerationRequest(db, caller.uid, req.params.id, {
        headline: typeof body.headline === "string" ? body.headline : undefined,
        subtitle: typeof body.subtitle === "string" ? body.subtitle : undefined,
        badge: typeof body.badge === "string" ? body.badge : undefined,
        requestImageRegen: body.requestImageRegen === true
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not update cover specification.");
    }
  });

  router.post("/products/:id/quality-audit", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await getProduct(db, caller.uid, req.params.id);
      return res.json({ success: true, audit: auditProductQualityExpanded(product) });
    } catch (err) {
      return handleRouteError(res, err, "Could not run quality audit.");
    }
  });

  // POST /api/productworks/products/:id/retry — Authoritative server-side product recovery & retry
  router.post("/products/:id/retry", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await retryProductById(db, caller.uid, req.params.id, {
        aiProvider: options?.aiProvider,
        allowForeground: req.body?.allowForeground === true,
        runInline: options?.runInline
      });
      return res.status(result.alreadyComplete ? 200 : 202).json({
        success: true,
        jobId: result.job.id,
        status: result.job.status,
        alreadyComplete: result.alreadyComplete,
        job: result.job,
        product: result.product
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not retry saved product generation.");
    }
  });

  // POST /api/productworks/products/:id/sync-brain — Idempotent retry of Shared Brain completion sync
  router.post("/products/:id/sync-brain", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await retrySharedBrainSync(db, caller.uid, req.params.id);
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not sync completed product to Shared Brain.");
    }
  });

  // PATCH /api/productworks/products/:id
  router.patch("/products/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await updateProductDocument(db, caller.uid, req.params.id, req.body || {});
      return res.json({ success: true, product });
    } catch (err) {
      return handleRouteError(res, err, "Could not update product.");
    }
  });

  // PATCH /api/productworks/products/:id/sections/:sectionId
  router.patch("/products/:id/sections/:sectionId", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await updateProductSection(
        db,
        caller.uid,
        req.params.id,
        req.params.sectionId,
        req.body || {}
      );
      return res.json({ success: true, product });
    } catch (err) {
      return handleRouteError(res, err, "Could not save section changes.");
    }
  });

  // POST /api/productworks/products/:id/revise
  router.post("/products/:id/revise", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const validCommands = new Set<RevisionCommand>([
        "improve",
        "rewrite",
        "expand",
        "condense",
        "simplify",
        "add_example",
        "add_exercise",
        "make_actionable",
        "check_accuracy",
        "change_tone",
        "custom"
      ]);
      const command = validCommands.has(body.command) ? (body.command as RevisionCommand) : "improve";
      if (typeof body.sectionId !== "string" || !body.sectionId.trim()) {
        throw new ProductWorksValidationError("sectionId is required for AI revision.");
      }

      const result = await reviseProductContent(
        db,
        caller.uid,
        req.params.id,
        {
          sectionId: body.sectionId.trim(),
          blockId: typeof body.blockId === "string" && body.blockId.trim() ? body.blockId.trim() : undefined,
          command,
          customInstruction: typeof body.customInstruction === "string" ? body.customInstruction.trim() : undefined,
          previewOnly: body.previewOnly === true
        },
        options?.aiProvider
      );
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not revise product section.");
    }
  });

  // POST /api/productworks/products/:id/validate
  router.post("/products/:id/validate", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await runAndSaveProductValidation(db, caller.uid, req.params.id);
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not validate product.");
    }
  });

  // GET /api/productworks/products/:id/versions
  router.get("/products/:id/versions", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const versions = await listProductVersions(db, caller.uid, req.params.id);
      return res.json({ success: true, versions });
    } catch (err) {
      return handleRouteError(res, err, "Could not load version history.");
    }
  });

  // POST /api/productworks/products/:id/restore
  router.post("/products/:id/restore", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const versionId = typeof req.body?.versionId === "string" ? req.body.versionId.trim() : "";
      if (!versionId) throw new ProductWorksValidationError("versionId is required.");
      const product = await restoreProductVersion(db, caller.uid, req.params.id, versionId);
      return res.json({ success: true, product });
    } catch (err) {
      return handleRouteError(res, err, "Could not restore product version.");
    }
  });

  // GET /api/productworks/products/:id/exports
  router.get("/products/:id/exports", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const exportsList = await listProductExports(db, caller.uid, req.params.id);
      return res.json({ success: true, exports: exportsList });
    } catch (err) {
      return handleRouteError(res, err, "Could not list product exports.");
    }
  });

  // POST /api/productworks/products/:id/exports
  router.post("/products/:id/exports", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const format = String(req.body?.format || "pdf").trim().toLowerCase() as ExportFormat;
      const versionId =
        typeof req.body?.versionId === "string" && req.body.versionId.trim()
          ? req.body.versionId.trim()
          : undefined;
      const { record } = await createProductExport(db, caller.uid, req.params.id, format, {
        versionId
      });
      return res.status(201).json({
        success: true,
        export: record,
        downloadUrl: `/api/productworks/exports/${record.id}/download`
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not generate verified product export.");
    }
  });

  // GET /api/productworks/exports/:id
  router.get("/exports/:id", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const record = await getExportRecord(db, caller.uid, req.params.id);
      return res.json({ success: true, export: record });
    } catch (err) {
      return handleRouteError(res, err, "Could not load export metadata.");
    }
  });

  // GET /api/productworks/exports/:id/download — Private authorized immutable file download
  router.get("/exports/:id/download", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const { record, artifact } = await generateDownloadForExportRecord(db, caller.uid, req.params.id);
      res.setHeader("Content-Type", artifact.mimeType);
      res.setHeader("Content-Disposition", buildSafeContentDisposition(artifact.filename));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Export-SHA256", artifact.sha256);
      if (record.versionId) {
        res.setHeader("X-Export-Version-Id", record.versionId);
      }
      res.setHeader("Content-Length", String(artifact.sizeBytes));
      return res.status(200).send(artifact.buffer);
    } catch (err) {
      return handleRouteError(res, err, "Could not download verified export.");
    }
  });

  // GET /api/productworks/products/:id/campaign-context — Grounded product campaign context
  router.get("/products/:id/campaign-context", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const context = await getProductCampaignContext(db, caller.uid, req.params.id);
      return res.json({ success: true, context });
    } catch (err) {
      return handleRouteError(res, err, "Could not load product campaign context.");
    }
  });

  // POST /api/productworks/products/:id/campaigns — Generate 1, 4, or 7 grounded ThreadsWorks draft posts
  router.post("/products/:id/campaigns", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const body = req.body || {};
      const result = await createProductCampaignDrafts(
        db,
        caller.uid,
        req.params.id,
        {
          count: Number(body.count) as 1 | 4 | 7,
          objective: typeof body.objective === "string" ? (body.objective as ProductCampaignObjective) : undefined,
          angleNote: typeof body.angleNote === "string" ? body.angleNote : undefined,
          idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined
        },
        options?.aiProvider
      );
      return res.status(result.createdCount > 0 ? 201 : 200).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Could not create product campaign drafts.");
    }
  });

  // POST /api/productworks/products/:id/handoff
  router.post("/products/:id/handoff", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const targetApp = String(req.body?.targetApp || "").trim().toLowerCase() as HandoffTargetApp;
      const result = await handoffProductToEcosystem(db, caller.uid, req.params.id, targetApp);
      return res.status(result.reusedExisting ? 200 : 201).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Could not hand off product to target application.");
    }
  });

  return router;
}

/**
 * Reusable Google OIDC ID-token verifier for Cloud Tasks / Cloud Scheduler worker requests.
 * Enforces:
 * - Explicit authorized service account email (`PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` or `AUTHORIZED_SERVICE_ACCOUNT_EMAIL`)
 * - Strict audience allowlist (`PRODUCTWORKS_WORKER_OIDC_AUDIENCE` and/or HTTPS `PRODUCTWORKS_WORKER_BASE_URL`)
 * - Verified Google OIDC email claim (`email_verified === true`) matching the configured service account
 */
export function createGoogleOidcVerifier(options?: {
  env?: NodeJS.ProcessEnv;
  oidcClient?: Pick<OAuth2Client, "verifyIdToken">;
}) {
  const client = options?.oidcClient || new OAuth2Client();

  return async (token: string, req: express.Request): Promise<boolean> => {
    const env = options?.env ?? process.env;
    const requestId = getRequestId(req);
    const routePath = String(req.originalUrl || req.path || "").split("?")[0];
    const authorizedSa = (
      env.PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL ||
      env.AUTHORIZED_SERVICE_ACCOUNT_EMAIL ||
      ""
    ).trim();
    if (!authorizedSa) {
      logStructuredEvent({
        severity: "WARNING",
        event: "productworks_worker_oidc_rejected",
        requestId,
        app: "productworks_worker",
        route: routePath,
        failureReason: "missing_sa_config"
      });
      return false;
    }

    const rawAudiences = (env.PRODUCTWORKS_WORKER_OIDC_AUDIENCE || "")
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
    const allowedAudiences = new Set<string>();
    const addAudienceVariants = (candidate: string) => {
      allowedAudiences.add(candidate);
      if (/^https:\/\//i.test(candidate)) {
        try {
          const parsed = new URL(candidate);
          if (!parsed.username && !parsed.password && parsed.pathname === "/" && !parsed.search && !parsed.hash) {
            allowedAudiences.add(parsed.origin);
            allowedAudiences.add(`${parsed.origin}/`);
          }
        } catch {
          // Keep exact string only
        }
      }
    };
    for (const aud of rawAudiences) {
      addAudienceVariants(aud);
    }

    const baseUrlRaw = (env.PRODUCTWORKS_WORKER_BASE_URL || "").trim();
    if (baseUrlRaw) {
      try {
        const parsedBase = new URL(baseUrlRaw);
        if (parsedBase.protocol === "https:" && !parsedBase.username && !parsedBase.password) {
          const origin = parsedBase.origin;
          const pathOnly = routePath;
          allowedAudiences.add(origin);
          allowedAudiences.add(`${origin}/`);
          if (pathOnly.startsWith("/api/productworks/worker/")) {
            allowedAudiences.add(`${origin}${pathOnly}`);
          }
        }
      } catch {
        // Ignore malformed PRODUCTWORKS_WORKER_BASE_URL; rely on explicit OIDC audience
      }
    }

    const audienceList = Array.from(allowedAudiences);
    if (audienceList.length === 0) {
      logStructuredEvent({
        severity: "WARNING",
        event: "productworks_worker_oidc_rejected",
        requestId,
        app: "productworks_worker",
        route: routePath,
        failureReason: "missing_audience_config"
      });
      return false;
    }

    try {
      const ticket = await client.verifyIdToken({
        idToken: token,
        audience: audienceList.length === 1 ? audienceList[0] : audienceList
      });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email_verified !== true) {
        logStructuredEvent({
          severity: "WARNING",
          event: "productworks_worker_oidc_rejected",
          requestId,
          app: "productworks_worker",
          route: routePath,
          failureReason: "email_unverified",
          details: { allowedAudienceCount: audienceList.length }
        });
        return false;
      }
      if (payload.email.toLowerCase() !== authorizedSa.toLowerCase()) {
        logStructuredEvent({
          severity: "WARNING",
          event: "productworks_worker_oidc_rejected",
          requestId,
          app: "productworks_worker",
          route: routePath,
          failureReason: "sa_email_mismatch",
          details: { allowedAudienceCount: audienceList.length }
        });
        return false;
      }
      return true;
    } catch (err: any) {
      const rawMessage = String(err?.message || "token_verification_failed");
      const reason = /audience|recipient/i.test(rawMessage)
        ? "audience_mismatch"
        : /expired|used too late/i.test(rawMessage)
        ? "token_expired"
        : "token_verification_failed";
      logStructuredEvent({
        severity: "WARNING",
        event: "productworks_worker_oidc_rejected",
        requestId,
        app: "productworks_worker",
        route: routePath,
        failureReason: reason,
        details: { allowedAudienceCount: audienceList.length }
      });
      return false;
    }
  };
}

/**
 * Authenticated Durable Worker Router for Cloud Scheduler / Cloud Tasks recovery:
 * Mount at `/api/productworks/worker`.
 * Requires EITHER a verified Google Cloud OIDC token OR a timing-safe match against
 * `process.env.PRODUCTWORKS_WORKER_SECRET` / `process.env.CRON_SECRET_KEY` (no hardcoded fallback).
 */
export function createProductWorksWorkerRouter(
  db: Firestore,
  options?: {
    aiProvider?: ProductWorksAiProvider;
    verifyOidcToken?: (token: string, req: express.Request) => Promise<boolean>;
    runInline?: boolean;
    env?: NodeJS.ProcessEnv;
  }
) {
  const router = express.Router();
  router.use(express.json({ limit: "64kb" }));

  router.use(async (req, res, next) => {
    const env = options?.env ?? process.env;
    const configuredSecret = (
      env.PRODUCTWORKS_WORKER_SECRET ||
      env.CRON_SECRET_KEY ||
      ""
    ).trim();

    const headerSecret = String(req.headers["x-worker-secret"] || req.headers["x-cron-secret"] || "").trim();
    const authHeader = String(req.headers.authorization || "").trim();
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    let authorized = false;
    let failureReason = "missing_credentials";

    if (configuredSecret && (timingSafeSecretEqual(headerSecret, configuredSecret) || timingSafeSecretEqual(bearerToken, configuredSecret))) {
      authorized = true;
    } else if (bearerToken && options?.verifyOidcToken) {
      try {
        authorized = await options.verifyOidcToken(bearerToken, req);
        if (!authorized) failureReason = "oidc_verification_failed";
      } catch {
        authorized = false;
        failureReason = "oidc_verification_error";
      }
    } else if (headerSecret || bearerToken) {
      failureReason = configuredSecret ? "secret_mismatch" : "worker_auth_not_configured";
    } else if (!configuredSecret && !options?.verifyOidcToken) {
      failureReason = "worker_auth_not_configured";
    }

    if (!authorized) {
      res.locals.failureReason = failureReason;
      logStructuredEvent({
        severity: "WARNING",
        event: "productworks_worker_auth_rejected",
        requestId: getRequestId(req, res),
        app: "productworks_worker",
        method: req.method,
        route: String(req.originalUrl || req.path || "").split("?")[0],
        statusCode: 401,
        failureReason
      });
      return res.status(401).json({ error: "Unauthorized worker invocation." });
    }
    return next();
  });

  // POST /api/productworks/worker/sweep — Claim & resume queued or lease-expired jobs
  router.post("/sweep", async (req, res) => {
    try {
      const maxJobs = Math.max(1, Math.min(20, Number(req.body?.maxJobs) || 5));
      const result = await runProductWorksWorkerSweep(db, {
        maxJobs,
        aiProvider: options?.aiProvider,
        runInline: options?.runInline === true
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not execute ProductWorks worker sweep.");
    }
  });

  // POST /api/productworks/worker/run/:jobId — Claim & execute a specific queued/stale job
  router.post("/run/:jobId", async (req, res) => {
    try {
      const jobId = String(req.params.jobId || "").trim();
      if (!jobId) {
        throw new ProductWorksValidationError("jobId is required.");
      }
      const generation = req.body?.generation;
      if (generation !== undefined && (!Number.isSafeInteger(generation) || generation < 1)) {
        throw new ProductWorksValidationError("Invalid task generation.");
      }
      const claim = await claimProductGenerationJob(db, jobId, undefined, { dispatchGeneration: generation });
      if (!claim.claimed) {
        // Keep delivery retryable while another invocation holds the lease.
        // It may have been interrupted before Cloud Tasks got its response.
        const leased = claim.reason === "already_leased";
        return res.status(leased ? 503 : 200).json({
          success: !leased,
          claimed: false,
          reason: claim.reason || "not_claimable"
        });
      }

      // Keep the HTTP request alive so Cloud Tasks does not acknowledge unfinished work.
      const finalJob = await executeProductGenerationJob(db, jobId, {
        aiProvider: options?.aiProvider,
        retryFailedOnly: true,
        alreadyClaimed: true,
        leaseToken: claim.job?.leaseToken || undefined
      });
      const terminal = ["ready_for_review", "partially_completed", "failed", "cancelled"].includes(finalJob.status);
      return res.status(terminal ? 200 : 503).json({
        success: terminal, claimed: true, jobId, status: finalJob.status
      });
    } catch (err) {
      return handleRouteError(res, err, "Could not run ProductWorks worker job.");
    }
  });

  return router;
}
