import test from "node:test";
import assert from "node:assert/strict";
import {
  FinanceLedgerError,
  correctFinanceLedgerEntry,
  getOwnerFinanceSummary,
  recordFinanceLedgerEntry
} from "../server/financeLedgerService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  let seq = 0;
  const makeQuery = (col: string, filters: Array<{ f: string; v: any }> = [], max = 500) => ({
    where(f: string, _op: string, v: any) {
      return makeQuery(col, [...filters, { f, v }], max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(`${col}/`))
        .map(([k, d]) => ({ id: k.slice(col.length + 1), data: () => structuredClone(d) }))
        .filter((d) => filters.every(({ f, v }) => d.data()[f] === v))
        .slice(0, max);
      return { empty: docs.length === 0, docs };
    }
  });
  return {
    store,
    collection(col: string) {
      return {
        ...makeQuery(col),
        doc(id?: string) {
          const docId = id || `auto_${++seq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId, data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}

test("Prompt 30: totals reconcile per currency, refunds/fees accounted, duplicate Stripe events ignored, and missing data labeled", async () => {
  const db = createMockDb();

  // Empty period labels missing data honestly
  const empty = await getOwnerFinanceSummary(db, "owner_1", "owner_1", "2026-12");
  assert.equal(empty.entryCount, 0);
  assert.ok(empty.missingDataNote && empty.missingDataNote.includes("No finance entries"));

  // Record USD revenue, fee, refund, expense, payout + separate EUR revenue
  const rev1 = await recordFinanceLedgerEntry(db, "owner_1", {
    entryType: "revenue",
    amountCents: 10000,
    currency: "usd",
    period: "2026-12",
    source: "stripe_event",
    externalEventId: "evt_stripe_1"
  });
  assert.equal(rev1.deduplicated, false);
  assert.equal(rev1.entry.exposedInPublicProfile, false);
  assert.equal(rev1.entry.exposedInAiContextByDefault, false);

  // Duplicate Stripe event ignored (never double-counted)
  const dup = await recordFinanceLedgerEntry(db, "owner_1", {
    entryType: "revenue",
    amountCents: 10000,
    currency: "usd",
    period: "2026-12",
    source: "stripe_event",
    externalEventId: "evt_stripe_1"
  });
  assert.equal(dup.deduplicated, true);

  await recordFinanceLedgerEntry(db, "owner_1", { entryType: "fee", amountCents: 320, currency: "usd", period: "2026-12" });
  await recordFinanceLedgerEntry(db, "owner_1", { entryType: "refund", amountCents: 2000, currency: "usd", period: "2026-12" });
  const exp = await recordFinanceLedgerEntry(db, "owner_1", { entryType: "expense", amountCents: 1500, currency: "usd", period: "2026-12" });
  await recordFinanceLedgerEntry(db, "owner_1", { entryType: "revenue", amountCents: 5000, currency: "eur", period: "2026-12", settlementStatus: "pending" });

  // Manual correction preserves history
  const corrected = await correctFinanceLedgerEntry(db, "owner_1", exp.entry.id, 1680, "Adjusted hosting invoice");
  assert.equal(corrected.corrections.length, 1);
  assert.equal(corrected.corrections[0].previousAmountCents, 1500);

  const summary = await getOwnerFinanceSummary(db, "owner_1", "owner_1", "2026-12");
  // USD: gross 10000 - refund 2000 - fee 320 = netRevenue 7680; netProfit = 7680 - 1680 = 6000
  assert.equal(summary.currencies.usd.grossRevenueCents, 10000);
  assert.equal(summary.currencies.usd.netRevenueCents, 7680);
  assert.equal(summary.currencies.usd.netProfitCents, 6000);
  // EUR remains strictly separated from USD and tracks pending vs settled
  assert.equal(summary.currencies.eur.grossRevenueCents, 5000);
  assert.equal(summary.currencies.eur.pendingNetRevenueCents, 5000);
  assert.equal(summary.currencies.eur.settledNetRevenueCents, 0);

  // Cross-account access strictly denied (403)
  await assert.rejects(
    () => getOwnerFinanceSummary(db, "intruder", "owner_1", "2026-12"),
    (e: any) => e instanceof FinanceLedgerError && e.status === 403
  );
  await assert.rejects(
    () => correctFinanceLedgerEntry(db, "intruder", exp.entry.id, 1, "tamper"),
    (e: any) => e instanceof FinanceLedgerError && e.status === 403
  );
});
