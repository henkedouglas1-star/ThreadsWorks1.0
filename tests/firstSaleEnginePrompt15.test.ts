import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEnhancedFirstSaleState,
  loadFirstSalePersonalState,
  saveFirstSaleBaseline,
  saveFirstSaleStepOverride,
  saveWeeklyReview
} from "../server/firstSaleSuccessService";
import { isEligibleVerifiedCreatorSale, type FirstSaleSnapshot } from "../server/ecosystemDomainLogic";
import { resolveAppHubRoute } from "../src/lib/appHubRouting";

function createMockDb() {
  const store = new Map<string, Map<string, Record<string, any>>>();
  const ensure = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };
  let seq = 0;
  const db: any = {
    collection(name: string) {
      const col = ensure(name);
      return {
        doc(id?: string) {
          const docId = id || `${name}_${++seq}`;
          return {
            id: docId,
            async get() {
              const found = col.get(docId);
              return { id: docId, exists: found !== undefined, data: () => (found ? { ...found } : undefined) };
            },
            async set(next: Record<string, any>, opts?: { merge?: boolean }) {
              col.set(docId, opts?.merge ? { ...(col.get(docId) || {}), ...next } : { ...next });
            }
          };
        },
        where(field: string, _op: string, val: any) {
          return {
            limit() {
              return {
                async get() {
                  const docs = Array.from(col.entries())
                    .filter(([, d]) => d[field] === val)
                    .map(([id, d]) => ({ id, exists: true, data: () => ({ ...d }) }));
                  return { empty: docs.length === 0, size: docs.length, docs };
                }
              };
            }
          };
        }
      };
    }
  };
  return db;
}

function emptySnapshot(): FirstSaleSnapshot {
  return {
    hasCreatorProfile: false,
    hasDemandResearch: false,
    hasOfferBlueprint: false,
    hasDigitalProduct: false,
    hasProductPromotionDrafts: false,
    hasThreadsContent: false,
    hasFunnelOrLeadAsset: false,
    hasCrmLeads: false,
    hasDiscoveryMeetings: false,
    hasStoreListing: false,
    hasDeliverySetup: false,
    hasProofItem: false,
    verifiedCreatorSalesCount: 0,
    excludedSalesCount: 0
  };
}

test("Prompt 15: new creator vs returning creator paths, 5 stages, and deterministic Success Score rubric", async () => {
  const db = createMockDb();

  // New creator starts at Step 1 (Foundation), score 0, celebration locked
  const newPersonal = await loadFirstSalePersonalState(db, "creator_new");
  const newState = buildEnhancedFirstSaleState({ snapshot: emptySnapshot(), personal: newPersonal });
  assert.equal(newState.isReturningCreator, false);
  assert.equal(newState.stages.map((s) => s.id).join(","), "foundation,build,attract,convert,operate");
  assert.equal(newState.nextBestAction?.milestone.id, "creator_assessment");
  assert.equal(newState.successScore.score, 0);
  assert.equal(newState.successScore.band, "Foundation");
  assert.equal(newState.celebrationUnlocked, false);
  assert.match(newState.successScore.disclaimer, /never follower counts/i);

  // Returning creator with completed foundation + product skips straight to first uncompleted step
  const returningSnap: FirstSaleSnapshot = {
    ...emptySnapshot(),
    hasCreatorProfile: true,
    hasDemandResearch: true,
    hasOfferBlueprint: true,
    hasDigitalProduct: true,
    hasThreadsContent: true
  };
  const returningState = buildEnhancedFirstSaleState({ snapshot: returningSnap, personal: newPersonal });
  assert.equal(returningState.isReturningCreator, true);
  assert.equal(returningState.nextBestAction?.milestone.id, "product_promotion");
  assert.equal(returningState.successScore.verifiedPoints, 50);
  assert.equal(returningState.successScore.selfReportedPoints, 0);
  assert.equal(returningState.successScore.score, 50);
  assert.equal(returningState.successScore.band, "Market-Ready");
  assert.equal(returningState.celebrationUnlocked, false);
});

test("Prompt 15: no fake sales allowed, skipped steps recover, and verified vs self-reported points stay separated", async () => {
  const db = createMockDb();

  // Attempting to self-report or skip verified_first_sale MUST throw
  await assert.rejects(
    () => saveFirstSaleStepOverride(db, "creator_1", { stepId: "verified_first_sale", action: "self_report_complete" }),
    /cannot be skipped or self-reported/i
  );
  await assert.rejects(
    () => saveFirstSaleStepOverride(db, "creator_1", { stepId: "verified_first_sale", action: "skip" }),
    /cannot be skipped or self-reported/i
  );

  // Test, self-purchase, refunded, and SaaS subscription transactions remain strictly excluded
  assert.equal(
    isEligibleVerifiedCreatorSale({ id: "t1", sellerUid: "u1", buyerUid: "u1", amountCents: 2900, status: "verified" }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({ id: "t2", sellerUid: "u1", buyerUid: "u2", amountCents: 2900, status: "verified", isTestTransaction: true }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({ id: "t3", sellerUid: "u1", buyerUid: "u2", amountCents: 2900, status: "refunded" }).eligible,
    false
  );
  assert.equal(
    isEligibleVerifiedCreatorSale({ id: "t4", sellerUid: "u1", buyerUid: "u2", amountCents: 700, status: "verified", source: "threadsworks_saas_subscription" }).eligible,
    false
  );

  // Skip optional step (buyer_demand) -> nextBestAction advances; unskip recovers it cleanly
  await saveFirstSaleStepOverride(db, "creator_1", { stepId: "buyer_demand", action: "skip", note: "Will revisit Friday" });
  let personal = await loadFirstSalePersonalState(db, "creator_1");
  const snapWithProfile = { ...emptySnapshot(), hasCreatorProfile: true };
  let state = buildEnhancedFirstSaleState({ snapshot: snapWithProfile, personal });
  assert.equal(state.nextBestAction?.milestone.id, "offer_definition");
  assert.equal(state.milestones.find((m) => m.id === "buyer_demand")?.skipped, true);

  // Recover skipped step via unskip
  await saveFirstSaleStepOverride(db, "creator_1", { stepId: "buyer_demand", action: "unskip" });
  personal = await loadFirstSalePersonalState(db, "creator_1");
  state = buildEnhancedFirstSaleState({ snapshot: snapWithProfile, personal });
  assert.equal(state.nextBestAction?.milestone.id, "buyer_demand");

  // Self-reported step increments selfReportedPoints separately from verifiedPoints
  await saveFirstSaleStepOverride(db, "creator_1", { stepId: "buyer_demand", action: "self_report_complete", note: "Interviewed 3 readers" });
  personal = await loadFirstSalePersonalState(db, "creator_1");
  state = buildEnhancedFirstSaleState({ snapshot: snapWithProfile, personal });
  assert.equal(state.successScore.verifiedPoints, 10);
  assert.equal(state.successScore.selfReportedPoints, 10);
  assert.equal(state.successScore.score, 20);
  assert.equal(state.celebrationUnlocked, false);

  // Only a genuine verified creator sale unlocks celebration & final 20 verified points
  const withSale = buildEnhancedFirstSaleState({
    snapshot: { ...snapWithProfile, verifiedCreatorSalesCount: 1 },
    personal
  });
  assert.equal(withSale.celebrationUnlocked, true);
  assert.equal(withSale.hasAchievedFirstVerifiedSale, true);
  assert.equal(withSale.successScore.band, "First Sale Verified");
  assert.equal(withSale.successScore.verifiedPoints, 30);
});

test("Prompt 15: baseline persistence, weekly review redaction, and canonical deep link resolution", async () => {
  const db = createMockDb();

  const baseline = await saveFirstSaleBaseline(db, "creator_2", {
    targetAudience: "Independent coaches",
    coreProblem: "Inconsistent client inquiries from social content",
    starterOffer: "Client Conversion Toolkit ($29)",
    readiness: "ready_to_sell"
  });
  assert.equal(baseline.readiness, "ready_to_sell");

  // Weekly review redacts private email/phone before persisting
  const review = await saveWeeklyReview(db, "creator_2", {
    shippedSummary: "Published toolkit and spoke with buyer@private.com at +1 (555) 234-5678",
    conversationsCount: 4,
    offersMadeCount: 2,
    nextWeekFocus: "Follow up with 2 warm prospects"
  });
  assert.doesNotMatch(review.shippedSummary, /buyer@private\.com/);
  assert.doesNotMatch(review.shippedSummary, /555/);

  // Every milestone deep link resolves to a valid route in App Hub / Academy / Marketplace
  const personal = await loadFirstSalePersonalState(db, "creator_2");
  const state = buildEnhancedFirstSaleState({ snapshot: emptySnapshot(), personal });
  for (const m of state.milestones) {
    assert.ok(m.deepLinkPath.startsWith("/"), `Invalid deepLinkPath for ${m.id}: ${m.deepLinkPath}`);
    if (m.deepLinkPath !== "/marketplace") {
      const resolved = resolveAppHubRoute(m.deepLinkPath);
      assert.ok(resolved, `Deep link did not resolve in canonical router: ${m.deepLinkPath}`);
    }
    if (m.academyPath) {
      assert.ok(
        m.academyPath === "/academy/first-sale" || m.academyPath === "/academy/first-1000-followers",
        `Unexpected academy path: ${m.academyPath}`
      );
    }
  }
});
