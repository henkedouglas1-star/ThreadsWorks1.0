/**
 * Connected Application Workflows & Typed Cross-App Handoff Service (Prompt 23)
 *
 * Connects existing ecosystem apps without duplicating underlying records:
 * - Versioned typed handoff envelope (`schemaVersion: 1`) carrying source, destination,
 *   projectId, entityId/version, contextSourceIds, actorUserId, and idempotencyKey
 * - Draft-by-default flows: offer→product→marketplace→promotion, demand→responder→CRM,
 *   analytics→campaign, Academy→action (never triggers unauthorized external side effects)
 * - Shared project activity history with destination ownership checks, retry & cancel recovery
 * - Canonical deep-link resolver preserving legacy aliases and safe auth return paths
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";

export const CONNECTED_HANDOFFS_COLLECTION = "connected_workflow_handoffs";
export const CONNECTED_HANDOFF_SCHEMA_VERSION = 1;

export type ConnectedAppId =
  | "offerworks"
  | "productworks"
  | "storeworks"
  | "threadsworks"
  | "funnelworks"
  | "demandworks"
  | "post-responder"
  | "salesworks"
  | "growthworks"
  | "academy"
  | "deliveryworks";

const CANONICAL_APP_PATHS: Record<ConnectedAppId, string> = {
  offerworks: "/apps/offerworks",
  productworks: "/apps/productworks",
  storeworks: "/apps/storeworks",
  threadsworks: "/create",
  funnelworks: "/apps/funnelworks",
  demandworks: "/apps/demandworks",
  "post-responder": "/post-responder",
  salesworks: "/apps/salesworks",
  growthworks: "/apps/growthworks",
  academy: "/academy",
  deliveryworks: "/apps/deliveryworks"
};

const APP_ALIASES: Record<string, ConnectedAppId> = {
  offerworks: "offerworks",
  offers: "offerworks",
  productworks: "productworks",
  products: "productworks",
  storeworks: "storeworks",
  marketplace: "storeworks",
  threadsworks: "threadsworks",
  create: "threadsworks",
  funnelworks: "funnelworks",
  funnels: "funnelworks",
  demandworks: "demandworks",
  topicsniper: "demandworks",
  "post-responder": "post-responder",
  responder: "post-responder",
  salesworks: "salesworks",
  crm: "salesworks",
  growthworks: "growthworks",
  analytics: "growthworks",
  academy: "academy",
  deliveryworks: "deliveryworks"
};

const ALLOWED_FLOW_DESTINATIONS: Record<ConnectedAppId, ConnectedAppId[]> = {
  offerworks: ["productworks", "storeworks", "threadsworks", "funnelworks", "salesworks"],
  productworks: ["storeworks", "threadsworks", "funnelworks", "deliveryworks"],
  storeworks: ["threadsworks", "funnelworks", "deliveryworks"],
  demandworks: ["post-responder", "salesworks", "threadsworks"],
  "post-responder": ["salesworks", "threadsworks"],
  growthworks: ["threadsworks", "funnelworks", "offerworks"],
  academy: ["offerworks", "productworks", "threadsworks", "funnelworks", "salesworks", "storeworks"],
  funnelworks: ["salesworks", "threadsworks", "deliveryworks"],
  salesworks: ["offerworks", "threadsworks"],
  threadsworks: ["offerworks", "productworks", "funnelworks", "salesworks"],
  deliveryworks: ["storeworks", "threadsworks"]
};

export class ConnectedWorkflowError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ConnectedWorkflowError";
  }
}

export function normalizeAppId(raw: unknown): ConnectedAppId {
  const key = String(raw || "").trim().toLowerCase();
  const mapped = APP_ALIASES[key];
  if (!mapped) throw new ConnectedWorkflowError(400, "invalid_app_id", `Unsupported application "${key}".`);
  return mapped;
}

export function resolveCanonicalAppDeepLink(
  rawApp: unknown,
  options?: { entityId?: string | null; projectId?: string | null; handoffId?: string | null }
): string {
  const appId = normalizeAppId(rawApp);
  const basePath = CANONICAL_APP_PATHS[appId];
  const params = new URLSearchParams();
  if (options?.projectId) params.set("projectId", String(options.projectId).trim().slice(0, 100));
  if (options?.entityId) params.set("recordId", String(options.entityId).trim().slice(0, 100));
  if (options?.handoffId) params.set("handoffId", String(options.handoffId).trim().slice(0, 100));
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export type HandoffStatus = "draft_ready" | "completed" | "failed" | "cancelled";

export interface TypedHandoffEnvelope {
  schemaVersion: number;
  id: string;
  userId: string;
  actorUserId: string;
  sourceAppId: ConnectedAppId;
  destinationAppId: ConnectedAppId;
  projectId: string | null;
  entityType: string;
  entityId: string;
  entityVersion: number;
  contextSourceIds: string[];
  idempotencyKey: string;
  deliveryMode: "draft_only";
  requiresUserConfirmationForExternalSideEffects: true;
  status: HandoffStatus;
  deepLinkPath: string;
  pinnedSummary: string;
  attemptCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function dispatchTypedHandoff(
  db: Firestore,
  userId: string,
  input: {
    sourceAppId: string;
    destinationAppId: string;
    projectId?: string | null;
    entityType: string;
    entityId: string;
    entityVersion?: number;
    contextSourceIds?: string[];
    pinnedSummary?: string;
    idempotencyKey?: string;
    autoPublishExternal?: boolean;
  }
): Promise<{ handoff: TypedHandoffEnvelope; deduplicated: boolean }> {
  // Never allow a cross-app handoff to bypass human review for external side effects
  if (input.autoPublishExternal === true) {
    throw new ConnectedWorkflowError(
      403,
      "external_side_effect_blocked",
      "Cross-app handoffs are draft-only by default. Users must preview and explicitly confirm external publishing or sending."
    );
  }

  const sourceAppId = normalizeAppId(input.sourceAppId);
  const destinationAppId = normalizeAppId(input.destinationAppId);
  if (!ALLOWED_FLOW_DESTINATIONS[sourceAppId]?.includes(destinationAppId)) {
    throw new ConnectedWorkflowError(
      400,
      "unsupported_handoff_route",
      `Handoff from ${sourceAppId} to ${destinationAppId} is not a supported workflow route.`
    );
  }

  const entityType = String(input.entityType || "").trim().slice(0, 64);
  const entityId = String(input.entityId || "").trim().slice(0, 128);
  if (!entityType || !entityId) {
    throw new ConnectedWorkflowError(400, "missing_entity_ref", "entityType and entityId are required.");
  }

  const entityVersion = Math.max(1, Math.round(Number(input.entityVersion) || 1));
  const projectId = typeof input.projectId === "string" && input.projectId.trim() ? input.projectId.trim().slice(0, 128) : null;
  const idempotencyKey =
    String(input.idempotencyKey || "").trim().slice(0, 120) ||
    createHash("sha256")
      .update(`${userId}|${sourceAppId}|${destinationAppId}|${entityType}|${entityId}|v${entityVersion}`)
      .digest("hex")
      .slice(0, 32);

  const handoffId = createHash("sha256").update(`${userId}:${idempotencyKey}`).digest("hex").slice(0, 40);
  const ref = db.collection(CONNECTED_HANDOFFS_COLLECTION).doc(handoffId);
  const existing = await ref.get();
  if (existing.exists) {
    const prev = existing.data() as TypedHandoffEnvelope;
    if (prev.userId !== userId) throw new ConnectedWorkflowError(403, "forbidden", "Access denied.");
    return { handoff: prev, deduplicated: true };
  }

  const now = new Date().toISOString();
  const handoff: TypedHandoffEnvelope = {
    schemaVersion: CONNECTED_HANDOFF_SCHEMA_VERSION,
    id: handoffId,
    userId,
    actorUserId: userId,
    sourceAppId,
    destinationAppId,
    projectId,
    entityType,
    entityId,
    entityVersion,
    contextSourceIds: Array.isArray(input.contextSourceIds)
      ? input.contextSourceIds.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : [],
    idempotencyKey,
    deliveryMode: "draft_only",
    requiresUserConfirmationForExternalSideEffects: true,
    status: "draft_ready",
    deepLinkPath: resolveCanonicalAppDeepLink(destinationAppId, { entityId, projectId, handoffId }),
    pinnedSummary: String(input.pinnedSummary || `${sourceAppId} -> ${destinationAppId} (${entityType}#${entityId} v${entityVersion})`)
      .trim()
      .slice(0, 300),
    attemptCount: 1,
    lastError: null,
    createdAt: now,
    updatedAt: now
  };

  await ref.set(handoff);
  await emitDomainEvent(
    {
      userId,
      projectId,
      sourceAppId,
      targetAppId: destinationAppId,
      eventType: "handoff.dispatched",
      provenance: "user_provided_fact",
      entityType,
      entityId,
      summary: handoff.pinnedSummary,
      payload: { handoffId, entityVersion, deliveryMode: "draft_only" },
      idempotencyKey: `handoff:${handoffId}`
    },
    db
  ).catch(() => {});

  return { handoff, deduplicated: false };
}

export async function listProjectWorkflowHistory(
  db: Firestore,
  userId: string,
  projectId?: string | null
): Promise<TypedHandoffEnvelope[]> {
  const snap = await db.collection(CONNECTED_HANDOFFS_COLLECTION).where("userId", "==", userId).limit(200).get();
  return snap.docs
    .map((d: any) => d.data() as TypedHandoffEnvelope)
    .filter((h) => (!projectId ? true : h.projectId === projectId))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function transitionHandoffStatus(
  db: Firestore,
  userId: string,
  handoffId: string,
  action: "complete" | "fail" | "retry" | "cancel",
  errorMessage?: string
): Promise<TypedHandoffEnvelope> {
  const ref = db.collection(CONNECTED_HANDOFFS_COLLECTION).doc(handoffId);
  const snap = await ref.get();
  if (!snap.exists) throw new ConnectedWorkflowError(404, "not_found", "Handoff not found.");
  const existing = snap.data() as TypedHandoffEnvelope;
  if (existing.userId !== userId) throw new ConnectedWorkflowError(403, "forbidden", "Access denied.");

  const now = new Date().toISOString();
  let nextStatus: HandoffStatus = existing.status;
  let attemptCount = existing.attemptCount;
  let lastError = existing.lastError;

  if (action === "cancel") {
    if (existing.status === "completed") {
      throw new ConnectedWorkflowError(409, "already_completed", "Completed handoffs cannot be cancelled.");
    }
    nextStatus = "cancelled";
  } else if (action === "fail") {
    nextStatus = "failed";
    lastError = String(errorMessage || "Destination draft preparation failed.").slice(0, 300);
  } else if (action === "retry") {
    if (existing.status !== "failed") {
      throw new ConnectedWorkflowError(409, "not_retryable", "Only failed handoffs can be retried.");
    }
    if (existing.attemptCount >= 3) {
      throw new ConnectedWorkflowError(429, "retry_limit_reached", "Maximum retry attempts (3) reached.");
    }
    nextStatus = "draft_ready";
    attemptCount = existing.attemptCount + 1;
    lastError = null;
  } else if (action === "complete") {
    if (existing.status === "cancelled") {
      throw new ConnectedWorkflowError(409, "cancelled", "Cancelled handoffs cannot be completed.");
    }
    nextStatus = "completed";
  }

  const updated: TypedHandoffEnvelope = {
    ...existing,
    status: nextStatus,
    attemptCount,
    lastError,
    updatedAt: now
  };
  await ref.set(updated, { merge: true });
  return updated;
}
