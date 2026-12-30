/**
 * Additive Express Router for Unified Application Consolidation V1 (`/api/unified`).
 *
 * All legacy `/api/*` endpoints remain untouched. This router surfaces:
 * - `GET /bootstrap`: feature flags, 7 unified apps, 9 ThreadsWorks studios,
 *   consolidated entitlements, and recent cross-app handoffs
 * - `POST /ai/generate`: unified AI generation endpoint
 * - `GET /handoffs` & `POST /handoffs`: cross-app workflow handoffs with approval gates
 * - `GET /projects/:projectId/summary`: cross-app shared project aggregation
 */

import { Router, type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { resolveConsolidationFlags } from "../shared/featureFlags";
import {
  THREADSWORKS_UNIFIED_STUDIOS,
  UNIFIED_APPLICATIONS
} from "../shared/unifiedAppsRegistry";
import { mapLegacyEntitlementsToUnifiedApps } from "../shared/unifiedEntitlementMapper";
import { getUserEntitlements } from "./entitlementService";
import {
  UnifiedAiError,
  executeUnifiedAiGeneration,
  type UnifiedAiModeId
} from "./unifiedAiService";
import {
  createUnifiedCrossAppHandoff,
  getCrossAppProjectSummary,
  listUnifiedHandoffs,
  type CrossAppHandoffActionType
} from "./unifiedDataService";

export function createUnifiedRouter(db: Firestore | null, auth: Auth | null) {
  const router = Router();

  const requireAuthUid = async (req: Request): Promise<string> => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token || !auth) throw new Error("UNAUTHORIZED");
    try {
      const decoded = await auth.verifyIdToken(token);
      if (!decoded?.uid) throw new Error("UNAUTHORIZED");
      return decoded.uid;
    } catch {
      throw new Error("UNAUTHORIZED");
    }
  };

  router.get("/bootstrap", async (req: Request, res: Response) => {
    try {
      const uid = await requireAuthUid(req);
      const flags = resolveConsolidationFlags(process.env);
      const entitlements = db ? await getUserEntitlements(db, uid) : null;
      const consolidatedEntitlements = mapLegacyEntitlementsToUnifiedApps(entitlements ?? {});
      const recentHandoffs = await listUnifiedHandoffs(db, uid, 10);

      res.json({
        flags,
        applications: UNIFIED_APPLICATIONS,
        threadsWorksStudios: THREADSWORKS_UNIFIED_STUDIOS,
        entitlements: {
          ...consolidatedEntitlements,
          isBundleSubscriber: Boolean(entitlements?.isBundleSubscriber),
          isProSubscriber: Boolean(entitlements?.isProSubscriber),
          isOwner: Boolean(entitlements?.isOwner)
        },
        recentHandoffs
      });
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        return res.status(401).json({ error: "Authentication required." });
      }
      return res.status(500).json({ error: "Failed to load unified workspace bootstrap." });
    }
  });

  router.post("/ai/generate", async (req: Request, res: Response) => {
    try {
      const uid = await requireAuthUid(req);
      // Do not expose a second AI generation path before canonical durable quota integration.
      if (process.env.THREADSWORKS_TEST_OFFLINE !== "1" || process.env.NODE_ENV === "production" || process.env.UNIFIED_EXPERIMENTAL_MUTATIONS_ENABLED !== "true") {
        return res.status(503).json({ error: "Use the existing application generation tools." });
      }
      const body = req.body || {};
      const result = await executeUnifiedAiGeneration(
        {
          userId: uid,
          mode: body.mode as UnifiedAiModeId,
          prompt: typeof body.prompt === "string" ? body.prompt : "",
          appId: typeof body.appId === "string" ? body.appId : undefined,
          projectId: typeof body.projectId === "string" ? body.projectId : undefined,
          tone: typeof body.tone === "string" ? body.tone : undefined,
          goal: typeof body.goal === "string" ? body.goal : undefined,
          extraContext: typeof body.extraContext === "string" ? body.extraContext : undefined,
          maxOutputTokens:
            typeof body.maxOutputTokens === "number" ? body.maxOutputTokens : undefined
        },
        { db }
      );
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        return res.status(401).json({ error: "Authentication required." });
      }
      if (err instanceof UnifiedAiError) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      return res.status(500).json({ error: "Unified AI generation failed. Please retry." });
    }
  });

  router.get("/handoffs", async (req: Request, res: Response) => {
    try {
      const uid = await requireAuthUid(req);
      const handoffs = await listUnifiedHandoffs(db, uid, 25);
      res.json({ handoffs });
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        return res.status(401).json({ error: "Authentication required." });
      }
      return res.status(500).json({ error: "Failed to load handoffs." });
    }
  });

  router.post("/handoffs", async (req: Request, res: Response) => {
    try {
      const uid = await requireAuthUid(req);
      const body = req.body || {};
      const record = await createUnifiedCrossAppHandoff(db, {
        userId: uid,
        sourceAppId: String(body.sourceAppId || ""),
        targetAppId: String(body.targetAppId || ""),
        actionType: body.actionType as CrossAppHandoffActionType,
        projectId: typeof body.projectId === "string" ? body.projectId : null,
        title: String(body.title || ""),
        summary: String(body.summary || ""),
        payload: body.payload && typeof body.payload === "object" ? body.payload : {},
        userApproved: body.userApproved === true
      });
      res.status(201).json({ handoff: record });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Authentication required." });
      if (msg === "FORBIDDEN_PROJECT") return res.status(403).json({ error: "Forbidden project access." });
      if (msg.startsWith("INVALID_")) return res.status(400).json({ error: "Invalid handoff parameters." });
      return res.status(500).json({ error: "Failed to create cross-app handoff." });
    }
  });

  router.get("/projects/:projectId/summary", async (req: Request, res: Response) => {
    try {
      const uid = await requireAuthUid(req);
      const summary = await getCrossAppProjectSummary(db, uid, req.params.projectId);
      res.json({ summary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "UNAUTHORIZED") return res.status(401).json({ error: "Authentication required." });
      if (msg === "FORBIDDEN_PROJECT") return res.status(403).json({ error: "Forbidden project access." });
      if (msg === "NOT_FOUND") return res.status(404).json({ error: "Project not found." });
      if (msg === "INVALID_PROJECT_ID") return res.status(400).json({ error: "Project ID is required." });
      return res.status(500).json({ error: "Failed to load cross-app project summary." });
    }
  });

  return router;
}
