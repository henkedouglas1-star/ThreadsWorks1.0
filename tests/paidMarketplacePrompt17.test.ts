import test from "node:test";
import assert from "node:assert/strict";
import {
  PAID_ENTITLEMENTS_COLLECTION,
  PAID_ORDERS_COLLECTION,
  PAID_WEBHOOK_EVENTS_COLLECTION,
  SELLER_DISCLOSURES_VERSION,
  PaidMarketplaceError,
  acceptSellerDisclosures,
  buildStripeSignatureHeader,
  createPaidCheckoutSession,
  getBuyerDeliveryLibrary,
  getPaidMarketplaceRuntimeConfig,
  listSellerOrders,
  mintExpiringDownloadToken,
  openBuyerSupportOrRefundCase,
  processPaidMarketplaceWebhook,
  startOrSyncSellerConnectOnboarding,
  updateSellerFulfillmentStatus,
  updateSupportCaseAsSeller,
  verifyAndAuthorizeExpiringDownload
} from "../server/paidMarketplaceService";

function createInMemoryFirestore() {
  const store = new Map<string, Map<string, Record<string, any>>>();
  let seq = 1;

  const getCol = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };

  const makeQuery = (name: string, filters: Array<{ field: string; op: string; value: any }> = []) => ({
    where(field: string, op: string, value: any) {
      return makeQuery(name, [...filters, { field, op, value }]);
    },
    limit(n: number) {
      return {
        async get() {
          const entries = [...getCol(name).entries()].filter(([, data]) =>
            filters.every((f) => (f.op === "==" ? data[f.field] === f.value : true))
          );
          const sliced = entries.slice(0, n);
          return {
            size: sliced.length,
            empty: sliced.length === 0,
            docs: sliced.map(([id, data]) => ({ id, data: () => ({ ...data }) }))
          };
        }
      };
    },
    async get() {
      const entries = [...getCol(name).entries()].filter(([, data]) =>
        filters.every((f) => (f.op === "==" ? data[f.field] === f.value : true))
      );
      return {
        size: entries.length,
        empty: entries.length === 0,
        docs: entries.map(([id, data]) => ({ id, data: () => ({ ...data }) }))
      };
    }
  });

  return {
    _store: store,
    collection(name: string) {
      return {
        doc(id?: string) {
          const docId = id || `${name}_${seq++}`;
          return {
            id: docId,
            async get() {
              const data = getCol(name).get(docId);
              return {
                id: docId,
                exists: Boolean(data),
                data: () => (data ? { ...data } : undefined)
              };
            },
            async set(data: Record<string, any>, options?: { merge?: boolean }) {
              if (options?.merge) {
                const prev = getCol(name).get(docId) || {};
                getCol(name).set(docId, { ...prev, ...data });
              } else {
                getCol(name).set(docId, { ...data });
              }
            },
            async delete() {
              getCol(name).delete(docId);
            }
          };
        },
        where(field: string, op: string, value: any) {
          return makeQuery(name, [{ field, op, value }]);
        },
        limit(n: number) {
          return makeQuery(name).limit(n);
        }
      };
    }
  };
}

const SANDBOX_ENV = {
  PAID_MARKETPLACE_CHECKOUT_ENABLED: "true",
  PAID_MARKETPLACE_LIVE_APPROVED: "false",
  STRIPE_SECRET_KEY: "sk_test_sandbox_only"
} as NodeJS.ProcessEnv;

async function setupReadySellerAndListing(db: any, sellerUid: string, listingId = "listing_paid_1") {
  await acceptSellerDisclosures(db, sellerUid, SELLER_DISCLOSURES_VERSION);
  await startOrSyncSellerConnectOnboarding(db, sellerUid, {
    env: SANDBOX_ENV,
    stripeAdapter: {
      async createOrRetrieveConnectedAccount() {
        return {
          stripeAccountId: `acct_test_${sellerUid}`,
          chargesEnabled: true,
          payoutsEnabled: true,
          detailsSubmitted: true,
          capabilities: { card_payments: "active", transfers: "active" },
          requirementsCurrentlyDue: [],
          onboardingUrl: null
        };
      }
    }
  });

  await db.collection("store_listings").doc(listingId).set({
    id: listingId,
    userId: sellerUid,
    title: "Creator Growth System PDF",
    description: "Practical workbook",
    priceCents: 2900,
    currency: "USD",
    listingVersion: 2,
    status: "published",
    deliveryStoragePath: `private_paid/${sellerUid}/${listingId}/v2.pdf`,
    deliveryFileName: "creator-growth-system-v2.pdf"
  });
}

test("Prompt 17: Default-off feature flag, live payment block, server-authoritative pricing & free listing preservation", async () => {
  const db = createInMemoryFirestore() as any;
  const sellerUid = "seller_flag_1";
  const buyerUid = "buyer_flag_1";

  // Default runtime disables paid checkout & blocks live payments
  const defaultCfg = getPaidMarketplaceRuntimeConfig({} as NodeJS.ProcessEnv);
  assert.equal(defaultCfg.checkoutEnabled, false);
  assert.equal(defaultCfg.liveApproved, false);
  assert.equal(defaultCfg.canRunLiveCheckout, false);

  // Onboarding blocked until disclosures accepted
  await assert.rejects(
    () => startOrSyncSellerConnectOnboarding(db, sellerUid, { env: SANDBOX_ENV }),
    (err: any) => err instanceof PaidMarketplaceError && err.code === "disclosures_required"
  );

  await setupReadySellerAndListing(db, sellerUid);

  // Default-off flag blocks checkout
  await assert.rejects(
    () => createPaidCheckoutSession(db, buyerUid, { listingId: "listing_paid_1" }, { env: {} as NodeJS.ProcessEnv }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 503 && err.code === "paid_checkout_disabled"
  );

  // Live Stripe key without live approval is blocked
  await assert.rejects(
    () =>
      createPaidCheckoutSession(
        db,
        buyerUid,
        { listingId: "listing_paid_1" },
        {
          env: {
            PAID_MARKETPLACE_CHECKOUT_ENABLED: "true",
            PAID_MARKETPLACE_LIVE_APPROVED: "false",
            STRIPE_SECRET_KEY: "sk_live_not_authorized"
          } as NodeJS.ProcessEnv
        }
      ),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 503 && err.code === "live_payments_not_authorized"
  );

  // Client-provided price or currency is strictly forbidden
  await assert.rejects(
    () =>
      createPaidCheckoutSession(
        db,
        buyerUid,
        { listingId: "listing_paid_1", priceCents: 100 },
        { env: SANDBOX_ENV }
      ),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 400 && err.code === "client_price_forbidden"
  );

  // Stale listing version or stale price rejected (409)
  await assert.rejects(
    () =>
      createPaidCheckoutSession(
        db,
        buyerUid,
        { listingId: "listing_paid_1", expectedListingVersion: 1 },
        { env: SANDBOX_ENV }
      ),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 409 && err.code === "stale_offer"
  );

  // Free listing ($0) must stay on free marketplace flow
  await db.collection("store_listings").doc("listing_free_1").set({
    id: "listing_free_1",
    userId: sellerUid,
    title: "Free Starter Guide",
    priceCents: 0,
    currency: "USD",
    listingVersion: 1,
    status: "published"
  });
  await assert.rejects(
    () => createPaidCheckoutSession(db, buyerUid, { listingId: "listing_free_1" }, { env: SANDBOX_ENV }),
    (err: any) => err instanceof PaidMarketplaceError && err.code === "use_free_marketplace_flow"
  );
});

test("Prompt 17: Test-mode purchase delivers once, forged/replayed webhooks fail, expiring download works & refund revokes access", async () => {
  const db = createInMemoryFirestore() as any;
  const sellerUid = "seller_flow_1";
  const buyerUid = "buyer_flow_1";
  const webhookSecret = "whsec_test_secret_12345";
  const downloadSecret = "dl_signing_secret_12345";
  const nowSec = 1_800_000_000;

  await setupReadySellerAndListing(db, sellerUid);

  const { order, mode } = await createPaidCheckoutSession(
    db,
    buyerUid,
    { utm_campaign:"camp-launch", listingId: "listing_paid_1", expectedListingVersion: 2, expectedPriceCents: 2900 },
    { env: SANDBOX_ENV }
  );
  assert.equal(mode, "sandbox");
  assert.equal(order.campaignId,"camp-launch");
  assert.equal(order.amountCents, 2900);
  assert.equal(order.listingVersion, 2);
  assert.equal(order.status, "pending_payment");

  // Pending unpaid order cannot download
  await assert.rejects(
    () => mintExpiringDownloadToken(db, buyerUid, order.id, { signingSecret: downloadSecret }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 404
  );

  // Forged webhook signature MUST be rejected and grant zero access
  const paidPayload = JSON.stringify({
    id: "evt_paid_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: order.stripeCheckoutSessionId,
        payment_status: "paid",
        payment_intent: "pi_test_1",
        metadata: { orderId: order.id }
      }
    }
  });
  await assert.rejects(
    () =>
      processPaidMarketplaceWebhook(db, {
        rawBody: paidPayload,
        signatureHeader: `t=${nowSec},v1=${"0".repeat(64)}`,
        webhookSecret,
        nowSeconds: nowSec
      }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 400 && err.code === "invalid_signature"
  );
  assert.equal(db._store.get(PAID_ENTITLEMENTS_COLLECTION)?.size || 0, 0);

  // Valid signed webhook delivers exactly once
  const validSig = buildStripeSignatureHeader(paidPayload, webhookSecret, nowSec);
  const firstRes = await processPaidMarketplaceWebhook(db, {
    rawBody: paidPayload,
    signatureHeader: validSig,
    webhookSecret,
    nowSeconds: nowSec
  });
  assert.equal(firstRes.processed, true);
  assert.equal(firstRes.deduplicated, false);
  assert.equal(firstRes.action, "entitlement_granted");
  assert.equal(db._store.get(PAID_ENTITLEMENTS_COLLECTION)?.size, 1);

  // Replayed webhook returns deduplicated=true and does not duplicate entitlement
  const replayRes = await processPaidMarketplaceWebhook(db, {
    rawBody: paidPayload,
    signatureHeader: validSig,
    webhookSecret,
    nowSeconds: nowSec + 5
  });
  assert.equal(replayRes.processed, false);
  assert.equal(replayRes.deduplicated, true);
  assert.equal(db._store.get(PAID_ENTITLEMENTS_COLLECTION)?.size, 1);
  assert.equal(db._store.get(PAID_WEBHOOK_EVENTS_COLLECTION)?.size, 1);

  // Buyer DeliveryWorks library has zero public paid URLs and authorizes expiring download
  const library = await getBuyerDeliveryLibrary(db, buyerUid);
  assert.equal(library.purchases.length, 1);
  assert.equal(library.purchases[0].canDownload, true);
  assert.equal(library.purchases[0].publicFileUrl, null);

  const tokenInfo = await mintExpiringDownloadToken(db, buyerUid, order.id, {
    signingSecret: downloadSecret,
    ttlSeconds: 120,
    nowMs: nowSec * 1000
  });
  assert.equal(tokenInfo.publicUrl, false);

  // Valid before expiry
  const dlOk = await verifyAndAuthorizeExpiringDownload(db, order.id, tokenInfo.token, {
    signingSecret: downloadSecret,
    nowMs: (nowSec + 60) * 1000
  });
  assert.equal(dlOk.entitlement.downloadCount, 1);

  // Expired after TTL (410)
  await assert.rejects(
    () =>
      verifyAndAuthorizeExpiringDownload(db, order.id, tokenInfo.token, {
        signingSecret: downloadSecret,
        nowMs: (nowSec + 300) * 1000
      }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 410 && err.code === "token_expired"
  );

  // Refund webhook revokes entitlement AND immediately blocks previously minted unexpired token!
  const refundPayload = JSON.stringify({
    id: "evt_refund_1",
    type: "charge.refunded",
    data: {
      object: {
        id: "ch_test_1",
        payment_intent: "pi_test_1",
        refunded: true,
        amount_refunded: 2900,
        metadata: { orderId: order.id }
      }
    }
  });
  const refundSig = buildStripeSignatureHeader(refundPayload, webhookSecret, nowSec + 10);
  const refundRes = await processPaidMarketplaceWebhook(db, {
    rawBody: refundPayload,
    signatureHeader: refundSig,
    webhookSecret,
    nowSeconds: nowSec + 10
  });
  assert.equal(refundRes.action, "refund_access_revoked");

  await assert.rejects(
    () =>
      verifyAndAuthorizeExpiringDownload(db, order.id, tokenInfo.token, {
        signingSecret: downloadSecret,
        nowMs: (nowSec + 20) * 1000
      }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 403 && err.code === "entitlement_revoked"
  );
});

test("Prompt 17: Failed checkout cannot download, out-of-order dispute blocks late grant, and seller/buyer isolation enforced", async () => {
  const db = createInMemoryFirestore() as any;
  const sellerA = "seller_A";
  const sellerB = "seller_B";
  const buyerA = "buyer_A";
  const buyerB = "buyer_B";
  const webhookSecret = "whsec_iso_secret";
  const nowSec = 1_800_000_500;

  await setupReadySellerAndListing(db, sellerA, "listing_iso_1");

  // 1. Failed checkout order cannot download
  const failedCheckout = await createPaidCheckoutSession(
    db,
    buyerA,
    { listingId: "listing_iso_1" },
    { env: SANDBOX_ENV }
  );
  const failPayload = JSON.stringify({
    id: "evt_fail_1",
    type: "checkout.session.async_payment_failed",
    data: { object: { id: failedCheckout.order.stripeCheckoutSessionId, metadata: { orderId: failedCheckout.order.id } } }
  });
  await processPaidMarketplaceWebhook(db, {
    rawBody: failPayload,
    signatureHeader: buildStripeSignatureHeader(failPayload, webhookSecret, nowSec),
    webhookSecret,
    nowSeconds: nowSec
  });
  assert.equal(db._store.get(PAID_ORDERS_COLLECTION)?.get(failedCheckout.order.id)?.status, "failed");
  await assert.rejects(
    () => mintExpiringDownloadToken(db, buyerA, failedCheckout.order.id),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 404
  );

  // 2. Out-of-order dispute arriving BEFORE checkout.session.completed blocks late entitlement grant
  const oooCheckout = await createPaidCheckoutSession(
    db,
    buyerA,
    { listingId: "listing_iso_1" },
    { env: SANDBOX_ENV }
  );
  const disputePayload = JSON.stringify({
    id: "evt_dispute_ooo",
    type: "charge.dispute.created",
    data: { object: { id: "dp_1", metadata: { orderId: oooCheckout.order.id } } }
  });
  await processPaidMarketplaceWebhook(db, {
    rawBody: disputePayload,
    signatureHeader: buildStripeSignatureHeader(disputePayload, webhookSecret, nowSec + 1),
    webhookSecret,
    nowSeconds: nowSec + 1
  });
  const latePaidPayload = JSON.stringify({
    id: "evt_late_paid_ooo",
    type: "checkout.session.completed",
    data: {
      object: {
        id: oooCheckout.order.stripeCheckoutSessionId,
        payment_status: "paid",
        metadata: { orderId: oooCheckout.order.id }
      }
    }
  });
  const lateRes = await processPaidMarketplaceWebhook(db, {
    rawBody: latePaidPayload,
    signatureHeader: buildStripeSignatureHeader(latePaidPayload, webhookSecret, nowSec + 2),
    webhookSecret,
    nowSeconds: nowSec + 2
  });
  assert.equal(lateRes.action, "skipped_due_to_prior_revocation");
  assert.equal(db._store.get(PAID_ENTITLEMENTS_COLLECTION)?.get(oooCheckout.order.id), undefined);

  // 3. Seller isolation & buyer support isolation
  const sellerAOrders = await listSellerOrders(db, sellerA);
  const sellerBOrders = await listSellerOrders(db, sellerB);
  assert.equal(sellerAOrders.orders.length, 2);
  assert.equal(sellerBOrders.orders.length, 0);

  await assert.rejects(
    () => updateSellerFulfillmentStatus(db, sellerB, failedCheckout.order.id, "delivered"),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 403
  );

  // Intruder buyer cannot open support case on Buyer A's order
  await assert.rejects(
    () => openBuyerSupportOrRefundCase(db, buyerB, failedCheckout.order.id, { kind: "refund_request", reason: "Not my order" }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 403
  );

  // Buyer A opens support case; Seller B blocked, Seller A allowed
  const supportCase = await openBuyerSupportOrRefundCase(db, buyerA, failedCheckout.order.id, {
    kind: "refund_request",
    reason: "Checkout failed twice, please advise."
  });
  await assert.rejects(
    () => updateSupportCaseAsSeller(db, sellerB, supportCase.id, { status: "resolved" }),
    (err: any) => err instanceof PaidMarketplaceError && err.status === 403
  );
  const resolvedCase = await updateSupportCaseAsSeller(db, sellerA, supportCase.id, {
    status: "seller_replied",
    sellerNote: "No charge was captured on failed checkout."
  });
  assert.equal(resolvedCase.status, "seller_replied");
});
