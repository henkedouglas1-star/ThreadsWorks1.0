import test from "node:test";
import assert from "node:assert/strict";
import {
  PartnerAffiliateError,
  getPartnerEarningsSummary,
  recordIdempotentAttribution,
  recordVerifiedBillingCommission,
  reverseCommissionForRefund
} from "../server/partnerAffiliateService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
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
        doc(id: string) {
          const key = `${col}/${id}`;
          return {
            id,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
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

test("Prompt 26: attribution is idempotent, blocks self-referrals, and requires consent", async () => {
  const db = createMockDb();

  await assert.rejects(
    () =>
      recordIdempotentAttribution(db, {
        partnerUserId: "u1",
        referralCode: "REF1",
        referredUserId: "u1",
        consentGranted: true
      }),
    (e: any) => e instanceof PartnerAffiliateError && e.code === "self_referral_blocked"
  );

  await assert.rejects(
    () =>
      recordIdempotentAttribution(db, {
        partnerUserId: "p1",
        referralCode: "REF1",
        referredUserId: "buyer1",
        consentGranted: false
      }),
    (e: any) => e instanceof PartnerAffiliateError && e.code === "consent_required"
  );

  const first = await recordIdempotentAttribution(db, {
    partnerUserId: "p1",
    referralCode: "REF1",
    referredUserId: "buyer1",
    consentGranted: true,
    nowIso: "2026-12-01T00:00:00Z"
  });
  assert.equal(first.deduplicated, false);

  // Replay attempt by another partner does not overwrite first-touch attribution
  const replay = await recordIdempotentAttribution(db, {
    partnerUserId: "p2_hijack",
    referralCode: "HIJACK",
    referredUserId: "buyer1",
    consentGranted: true
  });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.attribution.partnerUserId, "p1");
});

test("Prompt 26: verified billing commission is idempotent, refunds reverse, private data isolated, zero payout executed", async () => {
  const db = createMockDb();
  await recordIdempotentAttribution(db, {
    partnerUserId: "p1",
    referralCode: "REF1",
    referredUserId: "buyer1",
    consentGranted: true,
    nowIso: "2026-12-01T00:00:00Z"
  });

  const c1 = await recordVerifiedBillingCommission(db, {
    referredUserId: "buyer1",
    verifiedBillingEventId: "in_verified_001",
    grossAmountCents: 2900,
    approvedCommissionRate: 0.5,
    nowIso: "2026-12-10T00:00:00Z"
  });
  assert.equal(c1.deduplicated, false);
  assert.equal(c1.commission!.commissionAmountCents, 1450);
  assert.equal(c1.commission!.status, "pending");
  assert.equal(c1.commission!.payoutExecuted, false);

  // Duplicate billing event deduplicates cleanly
  const dup = await recordVerifiedBillingCommission(db, {
    referredUserId: "buyer1",
    verifiedBillingEventId: "in_verified_001",
    grossAmountCents: 2900,
    approvedCommissionRate: 0.5,
    nowIso: "2026-12-10T00:00:00Z"
  });
  assert.equal(dup.deduplicated, true);

  // Private partner data isolation (403)
  await assert.rejects(
    () => getPartnerEarningsSummary(db, "intruder", "p1"),
    (e: any) => e instanceof PartnerAffiliateError && e.status === 403
  );

  const beforeRefund = await getPartnerEarningsSummary(db, "p1", "p1");
  assert.equal(beforeRefund.pendingCents, 1450);
  assert.equal(beforeRefund.payoutExecutionEnabled, false);

  // Refund reverses commission
  const rev = await reverseCommissionForRefund(db, "in_verified_001", "Stripe charge.refunded");
  assert.equal(rev.reversed, true);
  assert.equal(rev.commission!.status, "reversed");

  const afterRefund = await getPartnerEarningsSummary(db, "p1", "p1");
  assert.equal(afterRefund.pendingCents, 0);
  assert.equal(afterRefund.reversedCents, 1450);
});
