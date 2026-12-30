/**
 * Unified Cross-Application Data & Handoff Orchestrator (Phase 2).
 *
 * Connects the 7 primary applications around shared projects and authorized
 * domain handoffs WITHOUT duplicating customer records or performing
 * destructive database migrations:
 * - ProductWorks creates a digital product
 * - SalesWorks creates its storefront listing / funnel
 * - ThreadsWorks generates its promotional campaign
 * - GrowthWorks identifies buyer demand & measures performance
 * - AutomationWorks coordinates approved workflows
 * - FinanceWorks tracks resulting revenue & margins
 *
 * Strict safeguard: external publishing, outbound email broadcasts, and
 * financial/payment mutations ALWAYS require explicit user approval.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";
import {
  getUnifiedAppById,
  resolveLegacyIdToUnifiedApp,
  type UnifiedAppId
} from "../shared/unifiedAppsRegistry";

export type CrossAppHandoffActionType =
  | "product_to_storefront"
  | "product_to_promo_campaign"
  | "campaign_to_growth_tracking"
  | "sale_to_finance_ledger"
  | "growth_signal_to_content_idea"
  | "approved_workflow_dispatch";

export interface UnifiedCrossAppHandoffInput {
  userId: string;
  sourceAppId: string;
  targetAppId: string;
  actionType: CrossAppHandoffActionType;
  projectId?: string | null;
  title: string;
  summary: string;
  payload?: Record<string, unknown>;
  /** Must be explicitly true for consequential/external actions */
  userApproved?: boolean;
}

export interface UnifiedCrossAppHandoffRecord {
  id: string;
  userId: string;
  sourceAppId: UnifiedAppId;
  targetAppId: UnifiedAppId;
  actionType: CrossAppHandoffActionType;
  projectId: string | null;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  requiresUserApproval: boolean;
  approvalStatus: "approved" | "pending_approval";
  status: "ready" | "awaiting_approval";
  createdAt: string;
}

export interface CrossAppProjectSummary {
  projectId: string;
  userId: string;
  projectName: string;
  objective: string;
  status: string;
  counts: {
    products: number;
    storeListings: number;
    threadsPosts: number;
    crmContacts: number;
    financeEntries: number;
    handoffs: number;
  };
  recentHandoffs: UnifiedCrossAppHandoffRecord[];
}

const CONSEQUENTIAL_ACTIONS = new Set<CrossAppHandoffActionType>([
  "sale_to_finance_ledger",
  "approved_workflow_dispatch"
]);

function normalizeUnifiedApp(raw: string): UnifiedAppId {
  const direct = getUnifiedAppById(raw);
  if (direct) return direct.id;
  const legacy = resolveLegacyIdToUnifiedApp(raw);
  if (legacy) return legacy.unifiedApp.id;
  throw new Error(`INVALID_APP:${raw}`);
}

export function requiresExplicitApproval(actionType: CrossAppHandoffActionType): boolean {
  return CONSEQUENTIAL_ACTIONS.has(actionType);
}

/**
 * Creates a safe, owner-scoped cross-application handoff record in
 * `connected_workflow_handoffs` and emits a redacted `handoff.dispatched`
 * domain event without duplicating underlying customer records.
 */
export async function createUnifiedCrossAppHandoff(
  db: Firestore | null,
  input: UnifiedCrossAppHandoffInput
): Promise<UnifiedCrossAppHandoffRecord> {
  const userId = (input.userId || "").trim();
  if (!userId || userId === "anonymous") {
    throw new Error("UNAUTHORIZED");
  }

  const sourceAppId = normalizeUnifiedApp(input.sourceAppId);
  const targetAppId = normalizeUnifiedApp(input.targetAppId);
  const title = (input.title || "").trim().slice(0, 160);
  const summary = (input.summary || "").trim().slice(0, 600);
  if (!title) throw new Error("INVALID_TITLE");

  const needsApproval = requiresExplicitApproval(input.actionType);
  const isApproved = !needsApproval || input.userApproved === true;

  const id = `uh_${crypto.randomBytes(8).toString("hex")}`;
  const createdAt = new Date().toISOString();

  const record: UnifiedCrossAppHandoffRecord = {
    id,
    userId,
    sourceAppId,
    targetAppId,
    actionType: input.actionType,
    projectId: input.projectId ? String(input.projectId).trim() : null,
    title,
    summary,
    payload: input.payload && typeof input.payload === "object" ? input.payload : {},
    requiresUserApproval: needsApproval,
    approvalStatus: isApproved ? "approved" : "pending_approval",
    status: isApproved ? "ready" : "awaiting_approval",
    createdAt
  };

  if (db) {
    // Verify project ownership if projectId is supplied
    if (record.projectId) {
      const projectSnap = await db.collection("projects").doc(record.projectId).get();
      if (projectSnap.exists && projectSnap.data()?.userId !== userId) {
        throw new Error("FORBIDDEN_PROJECT");
      }
    }

    await db.collection("connected_workflow_handoffs").doc(id).set({
      ...record,
      schemaVersion: "unified_v1"
    });

    try {
      await emitDomainEvent(
        {
          userId,
          eventType: "handoff.dispatched",
          sourceAppId,
          entityId: id,
          summary: `${sourceAppId} -> ${targetAppId}: ${title}`,
          idempotencyKey: `unified_handoff:${id}`,
          payload: {
            handoffId: id,
            sourceAppId,
            targetAppId,
            projectId: record.projectId,
            actionType: record.actionType,
            approvalStatus: record.approvalStatus
          }
        },
        db
      );
    } catch {
      // Non-fatal event logging failure
    }
  }

  return record;
}

export async function listUnifiedHandoffs(
  db: Firestore | null,
  userId: string,
  limit = 20
): Promise<UnifiedCrossAppHandoffRecord[]> {
  if (!db || !userId || userId === "anonymous") return [];
  try {
    const snap = await db
      .collection("connected_workflow_handoffs")
      .where("userId", "==", userId)
      .limit(Math.min(Math.max(limit, 1), 50))
      .get();

    return snap.docs
      .map((doc) => doc.data() as UnifiedCrossAppHandoffRecord)
      .filter((row) => row && row.userId === userId)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  } catch {
    return [];
  }
}

async function countUserCollection(
  db: Firestore,
  collectionName: string,
  userId: string,
  projectId?: string
): Promise<number> {
  try {
    const snap = await db
      .collection(collectionName)
      .where("userId", "==", userId)
      .limit(200)
      .get();
    if (!projectId) return snap.size;
    return snap.docs.filter((d) => {
      const data = d.data();
      return !data.projectId || data.projectId === projectId;
    }).length;
  } catch {
    return 0;
  }
}

/**
 * Non-destructive read aggregation across existing collections for a shared project.
 * Enforces strict owner isolation (`project.userId === userId`).
 */
export async function getCrossAppProjectSummary(
  db: Firestore | null,
  userId: string,
  projectId: string
): Promise<CrossAppProjectSummary> {
  if (!userId || userId === "anonymous") throw new Error("UNAUTHORIZED");
  const cleanProjectId = (projectId || "").trim();
  if (!cleanProjectId) throw new Error("INVALID_PROJECT_ID");

  if (!db) {
    return {
      projectId: cleanProjectId,
      userId,
      projectName: "Creator Project",
      objective: "",
      status: "active",
      counts: {
        products: 0,
        storeListings: 0,
        threadsPosts: 0,
        crmContacts: 0,
        financeEntries: 0,
        handoffs: 0
      },
      recentHandoffs: []
    };
  }

  const projectSnap = await db.collection("projects").doc(cleanProjectId).get();
  if (!projectSnap.exists) {
    throw new Error("NOT_FOUND");
  }
  const projectData = projectSnap.data() || {};
  if (projectData.userId !== userId) {
    throw new Error("FORBIDDEN_PROJECT");
  }

  const [products, storeListings, threadsPosts, crmContacts, financeEntries, handoffs] =
    await Promise.all([
      countUserCollection(db, "productworks_products", userId, cleanProjectId),
      countUserCollection(db, "store_listings", userId, cleanProjectId),
      countUserCollection(db, "posts", userId, cleanProjectId),
      countUserCollection(db, "crm_contacts", userId, cleanProjectId),
      countUserCollection(db, "finance_ledger_entries_v2", userId, cleanProjectId),
      listUnifiedHandoffs(db, userId, 15)
    ]);

  const projectHandoffs = handoffs.filter(
    (h) => !h.projectId || h.projectId === cleanProjectId
  );

  return {
    projectId: cleanProjectId,
    userId,
    projectName: String(projectData.name || "Untitled Project"),
    objective: String(projectData.objective || ""),
    status: String(projectData.status || "active"),
    counts: {
      products,
      storeListings,
      threadsPosts,
      crmContacts,
      financeEntries,
      handoffs: projectHandoffs.length
    },
    recentHandoffs: projectHandoffs.slice(0, 8)
  };
}
