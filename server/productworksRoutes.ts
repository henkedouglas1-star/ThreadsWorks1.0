import { retrieveSharedIntelligenceContext } from "./sharedIntelligenceService";
import crypto from "node:crypto";
import express from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  cancelProductGenerationJob,
  createProductCampaignDrafts,
  claimProductGenerationJob,
  createDraftProject,
  createProductExport,
  deleteProject,
  executeProductGenerationJob,
  generateDownloadForExportRecord,
  generateProductStrategy,
  getExportRecord,
  getProduct,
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
import type { ExportFormat, HandoffTargetApp, RevisionCommand } from "../src/types/productworks";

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
  if (
    err instanceof ProductWorksValidationError ||
    err instanceof ProductWorksEntitlementError ||
    err instanceof ProductWorksAccessError ||
    err instanceof ProductWorksNotFoundError ||
    err instanceof ProductWorksConflictError
  ) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error("[PRODUCTWORKS_API]", err?.message || err);
  // Never expose raw internal error strings or stack details to API callers on HTTP 500
  return res.status(500).json({ error: fallbackMessage });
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

  router.get("/knowledge", async (req, res) => {
    try { return res.json({ success: true, knowledge: await listSavedKnowledge(db, (req as any).caller.uid) }); }
    catch (err) { return handleRouteError(res, err, "Could not load knowledge."); }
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

  // POST /api/productworks/jobs/:id/retry
  router.post("/jobs/:id/retry", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const job = await retryProductGenerationJob(db, caller.uid, req.params.id, {
        aiProvider: options?.aiProvider,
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

  // POST /api/productworks/products/:id/retry — Authoritative server-side product recovery & retry
  router.post("/products/:id/retry", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await retryProductById(db, caller.uid, req.params.id, {
        aiProvider: options?.aiProvider,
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

  router.get("/products/:id/campaign-context", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const product = await getProduct(db, caller.uid, req.params.id);
      const project = await getProject(db, caller.uid, product.projectId);
      const context = await retrieveSharedIntelligenceContext({
        userId: caller.uid,
        appId: "threadsworks",
        businessId: project.businessId || "default",
        taskType: "product_content_campaign",
        domains: ["identity", "business", "audience", "content", "performance", "products"],
        maxContextChars: 6000
      }, db);
      return res.json({ success: true, businessId: project.businessId || "default", context });
    } catch (err) {
      return handleRouteError(res, err, "Could not load approved business and historical campaign context.");
    }
  });

  router.post("/products/:id/campaigns", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const result = await createProductCampaignDrafts(db, caller.uid, req.params.id, req.body || {});
      return res.status(201).json({ success: true, ...result });
    } catch (err) {
      return handleRouteError(res, err, "Could not save the ProductWorks campaign drafts.");
    }
  });

  // POST /api/productworks/products/:id/handoff
  router.post("/products/:id/handoff", async (req, res) => {
    const caller = (req as any).caller as AuthedCaller;
    try {
      const targetApp = String(req.body?.targetApp || "").trim().toLowerCase() as HandoffTargetApp;
      const result = await handoffProductToEcosystem(db, caller.uid, req.params.id, targetApp);
      return res.status(201).json(result);
    } catch (err) {
      return handleRouteError(res, err, "Could not hand off product to target application.");
    }
  });

  return router;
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
  }
) {
  const router = express.Router();
  router.use(express.json({ limit: "64kb" }));

  router.use(async (req, res, next) => {
    const configuredSecret = (
      process.env.PRODUCTWORKS_WORKER_SECRET ||
      process.env.CRON_SECRET_KEY ||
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
      console.warn(`[PRODUCTWORKS_WORKER_AUTH] Rejected ${req.method} ${req.path}: ${failureReason}`);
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
      const claim = await claimProductGenerationJob(db, jobId);
      if (!claim.claimed) {
        return res.status(200).json({
          success: true,
          claimed: false,
          reason: claim.reason || "not_claimable",
          job: claim.job || null
        });
      }

      // Keep the HTTP request alive so Cloud Tasks does not acknowledge unfinished work.
      const finalJob = await executeProductGenerationJob(db, jobId, {
        aiProvider: options?.aiProvider,
        retryFailedOnly: true,
        alreadyClaimed: true,
        leaseToken: claim.job?.leaseToken || undefined
      });
      return res.status(200).json({ success: true, claimed: true, job: finalJob });
    } catch (err) {
      return handleRouteError(res, err, "Could not run ProductWorks worker job.");
    }
  });

  return router;
}
