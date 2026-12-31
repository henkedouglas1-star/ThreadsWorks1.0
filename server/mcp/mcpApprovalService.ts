/**
 * ThreadsWorks MCP Approval Service (Phase 2 — Firestore Atomic + Independent User Consent)
 *
 * Security invariants:
 * - Preview token alone NEVER constitutes evidence of user consent!
 * - `issue()` creates an unconfirmed approval (`userConfirmed: false`).
 * - The authenticated user MUST independently confirm the exact action via
 *   `confirmByUser(uid, token)` (e.g. from `/connect?approve_action=...` with
 *   a verified Firebase ID token).
 * - `verifyAndConsume()` executes inside an atomic Firestore transaction:
 *   verifies ownership, action match, `userConfirmed === true`, single-use,
 *   non-expiration, and exact SHA-256 payload binding.
 * - Approval tokens are stored strictly as SHA-256 hashes in `mcp_approvals`.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export type ApprovalAction = "update_draft" | "schedule_posts" | "cancel_schedule";

export interface StoredApproval {
  tokenHash: string;
  uid: string;
  action: ApprovalAction;
  payloadHash: string;
  previewSummary: string;
  approvalPayload?: unknown;
  userConfirmed: boolean;
  confirmedByUid: string | null;
  confirmedAt: string | null;
  expiresAtMs: number;
  consumed: boolean;
  consumedAt: string | null;
  createdAt: string;
}

export interface IssuedApproval {
  approvalToken: string;
  expiresAt: string;
  payloadHash: string;
}

export interface ApprovalVerificationResult {
  ok: boolean;
  errorCode?: string;
  error?: string;
}

export interface McpApprovalStore {
  issue(uid: string, action: ApprovalAction, payload: unknown, previewSummary?: string, ttlMs?: number): Promise<IssuedApproval>;
  getForUser(uid: string, approvalToken: string): Promise<Omit<StoredApproval, "tokenHash"> | null>;
  confirmByUser(uid: string, approvalToken: string): Promise<{ ok: boolean; errorCode?: string; error?: string }>;
  verifyAndConsume(uid: string, action: ApprovalAction, approvalToken: string, payload: unknown): Promise<ApprovalVerificationResult>;
}

function invalidPreview(record: StoredApproval) {
  if (record.approvalPayload === undefined ||
      computeApprovalPayloadHash(record.uid, record.action, record.approvalPayload) !== record.payloadHash) return true;
  const payload = record.approvalPayload as { conflicts?: unknown[] } | null;
  return Boolean(payload?.conflicts?.length);
}

const DEFAULT_APPROVAL_TTL_MS = 10 * 60 * 1000; // 10 minutes

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(",")}}`;
}

export function computeApprovalPayloadHash(
  uid: string,
  action: ApprovalAction,
  payload: unknown
): string {
  return crypto
    .createHash("sha256")
    .update(`${uid}|${action}|${canonicalStringify(payload)}`)
    .digest("hex");
}

function validateRecordForConsumption(
  record: StoredApproval | null,
  uid: string,
  action: ApprovalAction,
  payload: unknown
): ApprovalVerificationResult {
  if (!record) {
    return { ok: false, errorCode: "APPROVAL_NOT_FOUND", error: "Approval token is invalid or unrecognized." };
  }
  if (record.uid !== uid) {
    return { ok: false, errorCode: "APPROVAL_OWNER_MISMATCH", error: "Approval token does not belong to the authenticated account." };
  }
  if (record.action !== action) {
    return { ok: false, errorCode: "APPROVAL_ACTION_MISMATCH", error: `Approval token was issued for '${record.action}', not '${action}'.` };
  }
  if (record.consumed) {
    return { ok: false, errorCode: "APPROVAL_ALREADY_USED", error: "This approval token has already been used. Request a fresh preview before executing again." };
  }
  if (Date.now() > record.expiresAtMs) {
    return { ok: false, errorCode: "APPROVAL_EXPIRED", error: "Approval token has expired. Generate a new preview and confirm again." };
  }
  if (!record.userConfirmed || record.confirmedByUid !== uid) {
    return {
      ok: false,
      errorCode: "APPROVAL_NOT_CONFIRMED_BY_USER",
      error: "A preview token alone is not evidence of user consent. The user must independently confirm this exact action on ThreadsWorks before execution.",
    };
  }
  const actualHash = computeApprovalPayloadHash(uid, action, payload);
  if (actualHash !== record.payloadHash) {
    return {
      ok: false,
      errorCode: "APPROVAL_PAYLOAD_MISMATCH",
      error: "The proposed schedule/cancellation details do not match what the user approved. Re-preview and re-confirm.",
    };
  }
  return { ok: true };
}

/**
 * Production Firestore-backed approval store with atomic transactions
 * for multi-instance Cloud Run consistency.
 */
export class FirestoreMcpApprovalStore implements McpApprovalStore {
  constructor(private db: Firestore, private namespace = "mcp") {}

  async issue(
    uid: string,
    action: ApprovalAction,
    payload: unknown,
    previewSummary = "",
    ttlMs = DEFAULT_APPROVAL_TTL_MS
  ): Promise<IssuedApproval> {
    const approvalToken = `appr_${crypto.randomBytes(20).toString("base64url")}`;
    const tokenHash = sha256Hex(approvalToken);
    const payloadHash = computeApprovalPayloadHash(uid, action, payload);
    const expiresAtMs = Date.now() + ttlMs;
    const record: StoredApproval = {
      tokenHash,
      uid,
      action,
      payloadHash,
      previewSummary: String(previewSummary || "").slice(0, 400),
      approvalPayload: payload,
      userConfirmed: false,
      confirmedByUid: null,
      confirmedAt: null,
      expiresAtMs,
      consumed: false,
      consumedAt: null,
      createdAt: new Date().toISOString(),
    };
    await this.db.collection(`${this.namespace}_approvals`).doc(tokenHash).set(record);
    return { approvalToken, expiresAt: new Date(expiresAtMs).toISOString(), payloadHash };
  }

  async getForUser(uid: string, approvalToken: string): Promise<Omit<StoredApproval, "tokenHash"> | null> {
    const clean = String(approvalToken || "").trim();
    if (!clean) return null;
    const snap = await this.db.collection(`${this.namespace}_approvals`).doc(sha256Hex(clean)).get();
    if (!snap.exists) return null;
    const data = snap.data() as StoredApproval;
    if (data.uid !== uid) return null;
    const { tokenHash: _h, ...safe } = data;
    return safe;
  }

  async confirmByUser(uid: string, approvalToken: string): Promise<{ ok: boolean; errorCode?: string; error?: string }> {
    const clean = String(approvalToken || "").trim();
    if (!clean) return { ok: false, errorCode: "APPROVAL_NOT_FOUND", error: "Approval token is required." };
    const ref = this.db.collection(`${this.namespace}_approvals`).doc(sha256Hex(clean));
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: false, errorCode: "APPROVAL_NOT_FOUND", error: "Approval request not found." };
      const data = snap.data() as StoredApproval;
      if (data.uid !== uid) return { ok: false, errorCode: "APPROVAL_OWNER_MISMATCH", error: "Cannot confirm another user's approval." };
      if (invalidPreview(data)) return { ok: false, errorCode: "APPROVAL_PREVIEW_REQUIRED", error: "Resolve any conflicts and request a fresh approval." };
      if (data.consumed) return { ok: false, errorCode: "APPROVAL_ALREADY_USED", error: "Approval was already consumed." };
      if (Date.now() > data.expiresAtMs) return { ok: false, errorCode: "APPROVAL_EXPIRED", error: "Approval expired." };
      tx.update(ref, {
        userConfirmed: true,
        confirmedByUid: uid,
        confirmedAt: new Date().toISOString(),
      });
      return { ok: true };
    });
  }

  async verifyAndConsume(
    uid: string,
    action: ApprovalAction,
    approvalToken: string,
    payload: unknown
  ): Promise<ApprovalVerificationResult> {
    const clean = String(approvalToken || "").trim();
    if (!clean) {
      return {
        ok: false,
        errorCode: "APPROVAL_REQUIRED",
        error: "Explicit user approval is required. Run preview_schedule, have the user confirm on ThreadsWorks, then pass approvalToken.",
      };
    }
    const ref = this.db.collection(`${this.namespace}_approvals`).doc(sha256Hex(clean));
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const record = snap.exists ? (snap.data() as StoredApproval) : null;
      const check = validateRecordForConsumption(record, uid, action, payload);
      if (!check.ok) return check;
      tx.update(ref, {
        consumed: true,
        consumedAt: new Date().toISOString(),
      });
      return { ok: true };
    });
  }
}

/**
 * In-memory approval store strictly for isolated unit tests.
 */
export class InMemoryMcpApprovalStore implements McpApprovalStore {
  private approvals = new Map<string, StoredApproval>();

  async issue(
    uid: string,
    action: ApprovalAction,
    payload: unknown,
    previewSummary = "",
    ttlMs = DEFAULT_APPROVAL_TTL_MS
  ): Promise<IssuedApproval> {
    const approvalToken = `appr_${crypto.randomBytes(20).toString("base64url")}`;
    const tokenHash = sha256Hex(approvalToken);
    const payloadHash = computeApprovalPayloadHash(uid, action, payload);
    const expiresAtMs = Date.now() + ttlMs;
    this.approvals.set(tokenHash, {
      tokenHash,
      uid,
      action,
      payloadHash,
      previewSummary: String(previewSummary || "").slice(0, 400),
      approvalPayload: payload,
      userConfirmed: false,
      confirmedByUid: null,
      confirmedAt: null,
      expiresAtMs,
      consumed: false,
      consumedAt: null,
      createdAt: new Date().toISOString(),
    });
    return { approvalToken, expiresAt: new Date(expiresAtMs).toISOString(), payloadHash };
  }

  async getForUser(uid: string, approvalToken: string): Promise<Omit<StoredApproval, "tokenHash"> | null> {
    const record = this.approvals.get(sha256Hex(String(approvalToken || "").trim()));
    if (!record || record.uid !== uid) return null;
    const { tokenHash: _h, ...safe } = record;
    return safe;
  }

  async confirmByUser(uid: string, approvalToken: string): Promise<{ ok: boolean; errorCode?: string; error?: string }> {
    const hash = sha256Hex(String(approvalToken || "").trim());
    const data = this.approvals.get(hash);
    if (!data) return { ok: false, errorCode: "APPROVAL_NOT_FOUND", error: "Approval request not found." };
    if (data.uid !== uid) return { ok: false, errorCode: "APPROVAL_OWNER_MISMATCH", error: "Cannot confirm another user's approval." };
    if (invalidPreview(data)) return { ok: false, errorCode: "APPROVAL_PREVIEW_REQUIRED", error: "Resolve any conflicts and request a fresh approval." };
      if (data.consumed) return { ok: false, errorCode: "APPROVAL_ALREADY_USED", error: "Approval was already consumed." };
    if (Date.now() > data.expiresAtMs) return { ok: false, errorCode: "APPROVAL_EXPIRED", error: "Approval expired." };
    this.approvals.set(hash, {
      ...data,
      userConfirmed: true,
      confirmedByUid: uid,
      confirmedAt: new Date().toISOString(),
    });
    return { ok: true };
  }

  async verifyAndConsume(
    uid: string,
    action: ApprovalAction,
    approvalToken: string,
    payload: unknown
  ): Promise<ApprovalVerificationResult> {
    const clean = String(approvalToken || "").trim();
    if (!clean) {
      return { ok: false, errorCode: "APPROVAL_REQUIRED", error: "Explicit user approval is required." };
    }
    const hash = sha256Hex(clean);
    const record = this.approvals.get(hash) || null;
    const check = validateRecordForConsumption(record, uid, action, payload);
    if (!check.ok) return check;
    this.approvals.set(hash, {
      ...record!,
      consumed: true,
      consumedAt: new Date().toISOString(),
    });
    return { ok: true };
  }
}
