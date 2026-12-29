/**
 * ThreadsWorks MCP Approval Service
 *
 * Enforces explicit, payload-bound, single-use, time-bounded user approvals
 * before any scheduling, cancellation, or external publishing action.
 *
 * Security invariants:
 * - Approval tokens are cryptographically bound via SHA-256 to the EXACT
 *   canonicalized `{ uid, action, payload }`.
 * - Single-use: once consumed, replay fails closed (`APPROVAL_ALREADY_USED`).
 * - Short TTL (10 minutes): stale approvals fail closed (`APPROVAL_EXPIRED`).
 * - Owner-bound: another account cannot redeem someone else's approval token.
 */

import crypto from "node:crypto";

export type ApprovalAction = "schedule_posts" | "cancel_schedule";

interface StoredApproval {
  token: string;
  uid: string;
  action: ApprovalAction;
  payloadHash: string;
  expiresAtMs: number;
  consumed: boolean;
  createdAt: string;
}

const DEFAULT_APPROVAL_TTL_MS = 10 * 60 * 1000; // 10 minutes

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

export class McpApprovalStore {
  private approvals = new Map<string, StoredApproval>();

  issue(
    uid: string,
    action: ApprovalAction,
    payload: unknown,
    ttlMs = DEFAULT_APPROVAL_TTL_MS
  ): { approvalToken: string; expiresAt: string; payloadHash: string } {
    const token = `appr_${crypto.randomBytes(20).toString("base64url")}`;
    const payloadHash = computeApprovalPayloadHash(uid, action, payload);
    const expiresAtMs = Date.now() + ttlMs;
    this.approvals.set(token, {
      token,
      uid,
      action,
      payloadHash,
      expiresAtMs,
      consumed: false,
      createdAt: new Date().toISOString(),
    });
    return {
      approvalToken: token,
      expiresAt: new Date(expiresAtMs).toISOString(),
      payloadHash,
    };
  }

  verifyAndConsume(
    uid: string,
    action: ApprovalAction,
    approvalToken: string,
    payload: unknown
  ): { ok: boolean; errorCode?: string; error?: string } {
    const clean = String(approvalToken || "").trim();
    if (!clean) {
      return {
        ok: false,
        errorCode: "APPROVAL_REQUIRED",
        error: "Explicit user approval is required. Run preview_schedule first and pass the returned approvalToken after user confirmation.",
      };
    }

    const record = this.approvals.get(clean);
    if (!record) {
      return {
        ok: false,
        errorCode: "APPROVAL_NOT_FOUND",
        error: "Approval token is invalid or unrecognized.",
      };
    }

    if (record.uid !== uid) {
      return {
        ok: false,
        errorCode: "APPROVAL_OWNER_MISMATCH",
        error: "Approval token does not belong to the authenticated account.",
      };
    }

    if (record.action !== action) {
      return {
        ok: false,
        errorCode: "APPROVAL_ACTION_MISMATCH",
        error: `Approval token was issued for '${record.action}', not '${action}'.`,
      };
    }

    if (record.consumed) {
      return {
        ok: false,
        errorCode: "APPROVAL_ALREADY_USED",
        error: "This approval token has already been used. Request a fresh preview before executing again.",
      };
    }

    if (Date.now() > record.expiresAtMs) {
      return {
        ok: false,
        errorCode: "APPROVAL_EXPIRED",
        error: "Approval token has expired. Generate a new preview and confirm again.",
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

    record.consumed = true;
    this.approvals.set(clean, record);
    return { ok: true };
  }
}
