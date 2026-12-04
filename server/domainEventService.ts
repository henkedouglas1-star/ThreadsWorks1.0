import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { DEFAULT_BUSINESS_ID } from "../src/types/businessProfile";
import {
  DOMAIN_EVENT_SCHEMA_VERSION,
  type DomainEventRecord,
  type DomainEventType,
  type EmitDomainEventInput
} from "../src/types/domainEvents";

const COLLECTION = "ecosystem_domain_events";
const FORBIDDEN_SECRET_KEY_RE = /(token|secret|password|apikey|api_key|authorization|private_key|cookie|credential)/i;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /\+?\d[\d\s().-]{7,}\d/g;

function getDb(dbOverride?: Firestore): Firestore {
  return dbOverride || getFirestore();
}

export function sanitizeDomainEventText(value: unknown, maxLen = 300): string {
  if (typeof value !== "string") return "";
  return value
    .replace(EMAIL_RE, "[redacted-email]")
    .replace(PHONE_RE, "[redacted-phone]")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeEventPayload(
  input: unknown,
  depth = 0
): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || depth > 3) {
    return {};
  }
  const out: Record<string, unknown> = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 24);
  for (const [rawKey, val] of entries) {
    const key = String(rawKey || "").trim().slice(0, 64);
    if (!key || FORBIDDEN_SECRET_KEY_RE.test(key)) continue;
    if (typeof val === "string") {
      out[key] = sanitizeDomainEventText(val, 400);
    } else if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = val;
    } else if (typeof val === "boolean" || val === null) {
      out[key] = val;
    } else if (Array.isArray(val)) {
      out[key] = val.slice(0, 12).map((item) =>
        typeof item === "string"
          ? sanitizeDomainEventText(item, 160)
          : typeof item === "number" || typeof item === "boolean"
          ? item
          : sanitizeEventPayload(item, depth + 1)
      );
    } else if (typeof val === "object") {
      out[key] = sanitizeEventPayload(val, depth + 1);
    }
  }
  return out;
}

export function computeEventDocId(userId: string, idempotencyKey: string): string {
  return createHash("sha256")
    .update(`${userId}::${idempotencyKey}`)
    .digest("hex")
    .slice(0, 36);
}

/**
 * Emits a deduplicated, redacted, owner-scoped domain event.
 * Never throws on optional telemetry emission unless caller explicitly awaits strict write.
 */
export async function emitDomainEvent(
  input: EmitDomainEventInput,
  dbOverride?: Firestore
): Promise<{ success: boolean; event?: DomainEventRecord; deduplicated?: boolean; error?: string }> {
  const userId = String(input.userId || "").trim();
  if (!userId || !input.sourceAppId || !input.eventType) {
    return { success: false, error: "userId, sourceAppId, and eventType are required." };
  }

  const db = getDb(dbOverride);
  const businessId = String(input.businessId || DEFAULT_BUSINESS_ID).trim() || DEFAULT_BUSINESS_ID;
  const now = new Date().toISOString();
  const occurredAt = input.occurredAt || now;
  const sanitizedPayload = sanitizeEventPayload(input.payload || {});
  const summary = sanitizeDomainEventText(input.summary || input.eventType, 280);
  const idempotencyKey =
    (input.idempotencyKey && String(input.idempotencyKey).trim()) ||
    `${input.eventType}:${input.sourceAppId}:${input.entityId || ""}:${occurredAt}:${JSON.stringify(sanitizedPayload).slice(0, 120)}`;
  const docId = computeEventDocId(userId, idempotencyKey);

  const ref = db.collection(COLLECTION).doc(docId);
  const existing = await ref.get().catch(() => null);
  if (existing && existing.exists) {
    const existingData = existing.data() as DomainEventRecord | undefined;
    if (existingData && existingData.userId === userId) {
      return { success: true, event: existingData, deduplicated: true };
    }
  }

  const record: DomainEventRecord = {
    id: docId,
    schemaVersion: DOMAIN_EVENT_SCHEMA_VERSION,
    userId,
    businessId,
    projectId: input.projectId ? String(input.projectId) : null,
    sourceAppId: String(input.sourceAppId).trim().slice(0, 64),
    targetAppId: input.targetAppId ? String(input.targetAppId).trim().slice(0, 64) : null,
    eventType: input.eventType,
    provenance: input.provenance || "user_provided_fact",
    entityType: input.entityType ? String(input.entityType).trim().slice(0, 64) : undefined,
    entityId: input.entityId ? String(input.entityId).trim().slice(0, 128) : undefined,
    summary,
    payload: sanitizedPayload,
    idempotencyKey: idempotencyKey.slice(0, 200),
    occurredAt,
    createdAt: now
  };

  await ref.set(record);
  return { success: true, event: record, deduplicated: false };
}

/**
 * Lists owner-scoped domain events sorted newest-first without requiring composite indexes.
 */
export async function listDomainEvents(
  userId: string,
  options?: {
    businessId?: string;
    eventTypes?: DomainEventType[];
    sourceAppId?: string;
    limit?: number;
  },
  dbOverride?: Firestore
): Promise<DomainEventRecord[]> {
  if (!userId) return [];
  const db = getDb(dbOverride);
  const limit = Math.max(1, Math.min(options?.limit || 50, 100));
  const snap = await db.collection(COLLECTION).where("userId", "==", userId).limit(200).get();
  const typeFilter = options?.eventTypes?.length ? new Set(options.eventTypes) : null;

  return snap.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() || {}) } as DomainEventRecord))
    .filter((ev) => {
      if (ev.userId !== userId) return false;
      if (options?.businessId && (ev.businessId || DEFAULT_BUSINESS_ID) !== options.businessId) return false;
      if (options?.sourceAppId && ev.sourceAppId !== options.sourceAppId) return false;
      if (typeFilter && !typeFilter.has(ev.eventType)) return false;
      return true;
    })
    .sort((a, b) => String(b.occurredAt || b.createdAt || "").localeCompare(String(a.occurredAt || a.createdAt || "")))
    .slice(0, limit);
}
