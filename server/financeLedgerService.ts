/**
 * FinanceWorks Owner-Only Ledger & Reconciliation Service (Prompt 30)
 *
 * - Separates revenue, expenses, refunds, fees, and payouts with currency & YYYY-MM period
 * - Deduplicates external Stripe events by `externalEventId` (never double-counts)
 * - Transparent per-currency cash-flow & profit formulas (gross vs net, pending vs settled,
 *   actuals vs estimates; never sums different currencies together)
 * - Strict owner-only isolation (`403`), immutable correction history, CSV export
 * - Zero money movement, zero bank integration, zero leakage into public profiles or AI context
 */

import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

export const FINANCE_LEDGER_COLLECTION = "finance_ledger_entries_v2";

export type FinanceEntryType = "revenue" | "expense" | "refund" | "fee" | "payout";
export type FinanceSettlementStatus = "pending" | "settled";
export type FinanceDataBasis = "actual" | "estimate";

export class FinanceLedgerError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "FinanceLedgerError";
  }
}

export interface FinanceLedgerEntry {
  id: string;
  userId: string;
  entryType: FinanceEntryType;
  amountCents: number; // positive integer cents; sign applied by entryType in summary formulas
  currency: string; // lowercase ISO-4217 e.g. "usd", "eur"
  period: string; // YYYY-MM
  category: string;
  settlementStatus: FinanceSettlementStatus;
  dataBasis: FinanceDataBasis;
  source: "stripe_event" | "manual_entry";
  externalEventId: string | null;
  note: string;
  corrections: Array<{ previousAmountCents: number; newAmountCents: number; reason: string; correctedAt: string }>;
  exposedInPublicProfile: false;
  exposedInAiContextByDefault: false;
  createdAt: string;
  updatedAt: string;
}

const VALID_TYPES: FinanceEntryType[] = ["revenue", "expense", "refund", "fee", "payout"];

function cleanCurrency(raw: unknown): string {
  const c = String(raw || "usd").trim().toLowerCase();
  if (!/^[a-z]{3}$/.test(c)) throw new FinanceLedgerError(400, "invalid_currency", "Currency must be a 3-letter ISO code (e.g. usd).");
  return c;
}

function cleanPeriod(raw: unknown): string {
  const p = String(raw || "").trim();
  if (/^\d{4}-\d{2}$/.test(p)) return p;
  return new Date().toISOString().slice(0, 7);
}

export async function recordFinanceLedgerEntry(
  db: Firestore,
  userId: string,
  input: {
    entryType: FinanceEntryType;
    amountCents: number;
    currency?: string;
    period?: string;
    category?: string;
    settlementStatus?: FinanceSettlementStatus;
    dataBasis?: FinanceDataBasis;
    source?: "stripe_event" | "manual_entry";
    externalEventId?: string | null;
    note?: string;
  }
): Promise<{ entry: FinanceLedgerEntry; deduplicated: boolean }> {
  if (!VALID_TYPES.includes(input.entryType)) {
    throw new FinanceLedgerError(400, "invalid_entry_type", `Invalid entryType "${input.entryType}".`);
  }
  const amountCents = Math.round(Number(input.amountCents));
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new FinanceLedgerError(400, "invalid_amount", "amountCents must be a positive integer.");
  }
  const currency = cleanCurrency(input.currency);
  const period = cleanPeriod(input.period);
  const externalEventId =
    typeof input.externalEventId === "string" && input.externalEventId.trim()
      ? input.externalEventId.trim().slice(0, 128)
      : null;

  const docId = externalEventId
    ? createHash("sha256").update(`${userId}|${externalEventId}|${input.entryType}`).digest("hex").slice(0, 40)
    : db.collection(FINANCE_LEDGER_COLLECTION).doc().id;

  const ref = db.collection(FINANCE_LEDGER_COLLECTION).doc(docId);
  if (externalEventId) {
    const existing = await ref.get();
    if (existing.exists) {
      const prev = existing.data() as FinanceLedgerEntry;
      if (prev.userId !== userId) throw new FinanceLedgerError(403, "forbidden", "Access denied.");
      return { entry: prev, deduplicated: true };
    }
  }

  const now = new Date().toISOString();
  const entry: FinanceLedgerEntry = {
    id: docId,
    userId,
    entryType: input.entryType,
    amountCents,
    currency,
    period,
    category: String(input.category || "general").trim().slice(0, 64) || "general",
    settlementStatus: input.settlementStatus === "pending" ? "pending" : "settled",
    dataBasis: input.dataBasis === "estimate" ? "estimate" : "actual",
    source: input.source === "stripe_event" ? "stripe_event" : "manual_entry",
    externalEventId,
    note: String(input.note || "").trim().slice(0, 300),
    corrections: [],
    exposedInPublicProfile: false,
    exposedInAiContextByDefault: false,
    createdAt: now,
    updatedAt: now
  };
  await ref.set(entry);
  return { entry, deduplicated: false };
}

export async function correctFinanceLedgerEntry(
  db: Firestore,
  userId: string,
  entryId: string,
  newAmountCents: number,
  reason: string
): Promise<FinanceLedgerEntry> {
  const ref = db.collection(FINANCE_LEDGER_COLLECTION).doc(entryId);
  const snap = await ref.get();
  if (!snap.exists) throw new FinanceLedgerError(404, "not_found", "Ledger entry not found.");
  const existing = snap.data() as FinanceLedgerEntry;
  if (existing.userId !== userId) throw new FinanceLedgerError(403, "forbidden", "Access denied.");

  const amt = Math.round(Number(newAmountCents));
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new FinanceLedgerError(400, "invalid_amount", "Corrected amount must be a positive integer.");
  }
  const cleanReason = String(reason || "").trim().slice(0, 240);
  if (!cleanReason) throw new FinanceLedgerError(400, "missing_reason", "Correction reason is required.");

  const now = new Date().toISOString();
  const updated: FinanceLedgerEntry = {
    ...existing,
    amountCents: amt,
    corrections: [
      ...(existing.corrections || []),
      { previousAmountCents: existing.amountCents, newAmountCents: amt, reason: cleanReason, correctedAt: now }
    ],
    updatedAt: now
  };
  await ref.set(updated, { merge: true });
  return updated;
}

export async function getOwnerFinanceSummary(
  db: Firestore,
  requestingUserId: string,
  targetUserId: string,
  period?: string
) {
  if (requestingUserId !== targetUserId) {
    throw new FinanceLedgerError(403, "forbidden", "Finance records are strictly owner-only.");
  }
  const snap = await db.collection(FINANCE_LEDGER_COLLECTION).where("userId", "==", targetUserId).limit(500).get();
  const entries = snap.docs
    .map((d: any) => d.data() as FinanceLedgerEntry)
    .filter((e) => (!period ? true : e.period === period));

  const byCurrency: Record<
    string,
    {
      currency: string;
      grossRevenueCents: number;
      refundsCents: number;
      feesCents: number;
      expensesCents: number;
      payoutsCents: number;
      netRevenueCents: number;
      netProfitCents: number;
      settledNetRevenueCents: number;
      pendingNetRevenueCents: number;
      estimateEntryCount: number;
    }
  > = {};

  for (const e of entries) {
    const bucket =
      byCurrency[e.currency] ||
      (byCurrency[e.currency] = {
        currency: e.currency,
        grossRevenueCents: 0,
        refundsCents: 0,
        feesCents: 0,
        expensesCents: 0,
        payoutsCents: 0,
        netRevenueCents: 0,
        netProfitCents: 0,
        settledNetRevenueCents: 0,
        pendingNetRevenueCents: 0,
        estimateEntryCount: 0
      });

    if (e.dataBasis === "estimate") bucket.estimateEntryCount++;
    if (e.entryType === "revenue") bucket.grossRevenueCents += e.amountCents;
    if (e.entryType === "refund") bucket.refundsCents += e.amountCents;
    if (e.entryType === "fee") bucket.feesCents += e.amountCents;
    if (e.entryType === "expense") bucket.expensesCents += e.amountCents;
    if (e.entryType === "payout") bucket.payoutsCents += e.amountCents;

    const netImpact =
      e.entryType === "revenue" ? e.amountCents : e.entryType === "refund" || e.entryType === "fee" ? -e.amountCents : 0;
    if (e.settlementStatus === "pending") bucket.pendingNetRevenueCents += netImpact;
    else bucket.settledNetRevenueCents += netImpact;
  }

  for (const b of Object.values(byCurrency)) {
    b.netRevenueCents = b.grossRevenueCents - b.refundsCents - b.feesCents;
    b.netProfitCents = b.netRevenueCents - b.expensesCents;
  }

  return {
    period: period || "all",
    entryCount: entries.length,
    currencies: byCurrency,
    missingDataNote:
      entries.length === 0
        ? "No finance entries recorded for this period. Bank integrations are disabled; record manual entries or verified Stripe events."
        : null,
    formulas: {
      netRevenueCents: "grossRevenueCents - refundsCents - feesCents",
      netProfitCents: "netRevenueCents - expensesCents"
    },
    disclaimer:
      "Informational creator bookkeeping summary only — not tax, accounting, legal, or investment advice. Zero money movement."
  };
}
