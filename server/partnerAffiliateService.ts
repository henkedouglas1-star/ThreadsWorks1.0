/**
 * Partner Hub & AffiliateWorks Unified Attribution Service (Prompt 26)
 *
 * Unifies referral identity and attribution without altering approved financial policies
 * or executing automatic payouts:
 * - Reads approved commission rate from existing program config (never hardcodes new rates)
 * - Consent-based, bounded attribution window with strict idempotency
 * - Blocks self-referrals (`400`) and replay attacks
 * - Calculates pending/approved/reversed commissions strictly from verified billing events
 * - Refunds cleanly reverse eligible commission records (`status: "reversed"`)
 * - Strict partner-only data isolation (`403`)
 * - Zero automatic payout execution (`payoutExecuted: false`, sandbox/review only)
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export const PARTNER_ATTRIBUTIONS_COLLECTION = "partner_attributions_v2";
export const PARTNER_COMMISSIONS_V2_COLLECTION = "partner_commissions_v2";

export class PartnerAffiliateError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "PartnerAffiliateError";
  }
}

export interface PartnerAttributionRecord {
  id: string;
  partnerUserId: string;
  referralCode: string;
  referredUserId: string;
  consentGranted: true;
  attributionWindowDays: number;
  attributedAt: string;
  expiresAt: string;
}

export interface PartnerCommissionV2Record {
  id: string;
  partnerUserId: string;
  referredUserId: string;
  verifiedBillingEventId: string;
  grossAmountCents: number;
  commissionRate: number;
  commissionAmountCents: number;
  currency: string;
  status: "pending" | "approved" | "reversed";
  sandboxOnly: true;
  payoutExecuted: false;
  reversedAt: string | null;
  reversalReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function recordIdempotentAttribution(
  db: Firestore,
  input: {
    partnerUserId: string;
    referralCode: string;
    referredUserId: string;
    consentGranted: boolean;
    attributionWindowDays?: number;
    nowIso?: string;
  }
): Promise<{ attribution: PartnerAttributionRecord; deduplicated: boolean }> {
  const partnerUserId = String(input.partnerUserId || "").trim();
  const referredUserId = String(input.referredUserId || "").trim();
  const referralCode = String(input.referralCode || "").trim().slice(0, 64);

  if (!partnerUserId || !referredUserId || !referralCode) {
    throw new PartnerAffiliateError(400, "invalid_attribution", "Partner, referral code, and referred user are required.");
  }
  if (partnerUserId === referredUserId) {
    throw new PartnerAffiliateError(400, "self_referral_blocked", "Self-referrals are not eligible for partner attribution.");
  }
  if (input.consentGranted !== true) {
    throw new PartnerAffiliateError(400, "consent_required", "Explicit attribution consent is required.");
  }

  const windowDays = Math.max(1, Math.min(90, Math.round(Number(input.attributionWindowDays) || 30)));
  const docId = createHash("sha256").update(`attr|${referredUserId}`).digest("hex").slice(0, 40);
  const ref = db.collection(PARTNER_ATTRIBUTIONS_COLLECTION).doc(docId);
  const existing = await ref.get();
  if (existing.exists) {
    // First-touch idempotent attribution prevents replay/hijacking
    return { attribution: existing.data() as PartnerAttributionRecord, deduplicated: true };
  }

  const nowMs = input.nowIso ? Date.parse(input.nowIso) : Date.now();
  const now = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + windowDays * 24 * 60 * 60 * 1000).toISOString();

  const attribution: PartnerAttributionRecord = {
    id: docId,
    partnerUserId,
    referralCode,
    referredUserId,
    consentGranted: true,
    attributionWindowDays: windowDays,
    attributedAt: now,
    expiresAt
  };
  await ref.set(attribution);
  return { attribution, deduplicated: false };
}

/**
 * Calculates a sandbox commission strictly from a verified billing event using the
 * approved commission rate from existing program configuration. Never executes payouts.
 */
export async function recordVerifiedBillingCommission(
  db: Firestore,
  input: {
    referredUserId: string;
    verifiedBillingEventId: string;
    grossAmountCents: number;
    currency?: string;
    approvedCommissionRate: number;
    nowIso?: string;
  }
): Promise<{ commission: PartnerCommissionV2Record | null; deduplicated: boolean; reason?: string }> {
  const billingEventId = String(input.verifiedBillingEventId || "").trim();
  if (!billingEventId) {
    throw new PartnerAffiliateError(400, "missing_billing_event", "A verified billing event ID is required.");
  }
  const gross = Math.max(0, Math.round(Number(input.grossAmountCents) || 0));
  if (gross <= 0) {
    return { commission: null, deduplicated: false, reason: "zero_amount_event" };
  }
  const rate = Number(input.approvedCommissionRate);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1) {
    throw new PartnerAffiliateError(400, "invalid_commission_rate", "Approved commission rate must be between 0 and 1.");
  }

  const commId = createHash("sha256").update(`comm|${billingEventId}`).digest("hex").slice(0, 40);
  const commRef = db.collection(PARTNER_COMMISSIONS_V2_COLLECTION).doc(commId);
  const existing = await commRef.get();
  if (existing.exists) {
    return { commission: existing.data() as PartnerCommissionV2Record, deduplicated: true };
  }

  const attrId = createHash("sha256").update(`attr|${String(input.referredUserId || "").trim()}`).digest("hex").slice(0, 40);
  const attrSnap = await db.collection(PARTNER_ATTRIBUTIONS_COLLECTION).doc(attrId).get();
  if (!attrSnap.exists) {
    return { commission: null, deduplicated: false, reason: "no_active_attribution" };
  }
  const attr = attrSnap.data() as PartnerAttributionRecord;
  const nowMs = input.nowIso ? Date.parse(input.nowIso) : Date.now();
  if (nowMs > Date.parse(attr.expiresAt)) {
    return { commission: null, deduplicated: false, reason: "attribution_window_expired" };
  }

  const now = new Date(nowMs).toISOString();
  const commission: PartnerCommissionV2Record = {
    id: commId,
    partnerUserId: attr.partnerUserId,
    referredUserId: attr.referredUserId,
    verifiedBillingEventId: billingEventId,
    grossAmountCents: gross,
    commissionRate: rate,
    commissionAmountCents: Math.round(gross * rate),
    currency: String(input.currency || "usd").toLowerCase().slice(0, 8),
    status: "pending",
    sandboxOnly: true,
    payoutExecuted: false,
    reversedAt: null,
    reversalReason: null,
    createdAt: now,
    updatedAt: now
  };
  await commRef.set(commission);
  return { commission, deduplicated: false };
}

export async function reverseCommissionForRefund(
  db: Firestore,
  verifiedBillingEventId: string,
  reason = "Verified refund"
): Promise<{ reversed: boolean; commission: PartnerCommissionV2Record | null }> {
  const commId = createHash("sha256").update(`comm|${String(verifiedBillingEventId || "").trim()}`).digest("hex").slice(0, 40);
  const ref = db.collection(PARTNER_COMMISSIONS_V2_COLLECTION).doc(commId);
  const snap = await ref.get();
  if (!snap.exists) return { reversed: false, commission: null };
  const prev = snap.data() as PartnerCommissionV2Record;
  if (prev.status === "reversed") return { reversed: false, commission: prev };

  const now = new Date().toISOString();
  const updated: PartnerCommissionV2Record = {
    ...prev,
    status: "reversed",
    reversedAt: now,
    reversalReason: String(reason || "Verified refund").slice(0, 240),
    updatedAt: now
  };
  await ref.set(updated, { merge: true });
  return { reversed: true, commission: updated };
}

export async function getPartnerEarningsSummary(
  db: Firestore,
  requestingUserId: string,
  targetPartnerUserId: string
) {
  if (requestingUserId !== targetPartnerUserId) {
    throw new PartnerAffiliateError(403, "forbidden", "Partners may only view their own attribution and commission records.");
  }
  const snap = await db
    .collection(PARTNER_COMMISSIONS_V2_COLLECTION)
    .where("partnerUserId", "==", targetPartnerUserId)
    .limit(500)
    .get();
  const rows = snap.docs.map((d: any) => d.data() as PartnerCommissionV2Record);
  const sum = (s: PartnerCommissionV2Record["status"]) =>
    rows.filter((r) => r.status === s).reduce((acc, r) => acc + r.commissionAmountCents, 0);

  return {
    partnerUserId: targetPartnerUserId,
    pendingCents: sum("pending"),
    approvedCents: sum("approved"),
    reversedCents: sum("reversed"),
    totalRecords: rows.length,
    payoutExecutionEnabled: false,
    disclosureNote:
      "Earnings reflect verified billing events only. Automatic payouts are disabled until founder payout authorization."
  };
}
