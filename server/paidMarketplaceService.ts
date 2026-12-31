/**
 * Paid Marketplace & DeliveryWorks Service (Prompt 17)
 *
 * Server-authoritative paid digital product checkout, Stripe Connect seller onboarding
 * (using modern controller + capability states rather than deprecated legacy account types),
 * cryptographic webhook verification with replay/out-of-order protection, refund/dispute
 * entitlement revocation, and DeliveryWorks expiring download access with zero public paid URLs.
 *
 * SAFETY DEFAULT:
 * - Real checkout is gated behind default-off `PAID_MARKETPLACE_CHECKOUT_ENABLED=true`.
 * - Live money movement (`sk_live_*`) is additionally blocked behind default-off
 *   `PAID_MARKETPLACE_LIVE_APPROVED=true`.
 * - Free marketplace downloads (`server/freeMarketplace.ts`) remain completely unchanged.
 */

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { emitDomainEvent } from "./domainEventService";

export const SELLER_CONNECT_COLLECTION = "seller_connect_accounts";
export const PAID_ORDERS_COLLECTION = "paid_marketplace_orders";
export const PAID_ENTITLEMENTS_COLLECTION = "paid_marketplace_entitlements";
export const PAID_WEBHOOK_EVENTS_COLLECTION = "paid_marketplace_webhook_events";
export const PAID_SUPPORT_CASES_COLLECTION = "paid_marketplace_support_cases";

export const SELLER_DISCLOSURES_VERSION = "2026-12-v1";
const ALLOWED_CURRENCIES = new Set(["USD", "EUR", "GBP", "CAD", "AUD"]);

export type CapabilityState = "inactive" | "pending" | "active";

export type SellerOnboardingState =
  | "not_started"
  | "disclosures_pending"
  | "onboarding_in_progress"
  | "capabilities_pending"
  | "ready_for_test_checkout"
  | "ready_for_live_checkout"
  | "restricted";

export interface SellerConnectAccountRecord {
  sellerUid: string;
  stripeAccountId: string | null;
  mode: "sandbox" | "live";
  controllerProfile: "platform_managed_marketplace";
  capabilities: {
    card_payments: CapabilityState;
    transfers: CapabilityState;
  };
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsCurrentlyDue: string[];
  disclosuresVersion: string | null;
  disclosuresAcceptedAt: string | null;
  onboardingState: SellerOnboardingState;
  onboardingUrl: string | null;
  updatedAt: string;
  createdAt: string;
}

export type PaidOrderStatus =
  | "pending_payment"
  | "awaiting_async_payment"
  | "paid"
  | "failed"
  | "expired"
  | "canceled"
  | "refunded"
  | "disputed";

export type FulfillmentStatus =
  | "pending_payment"
  | "delivered"
  | "revoked"
  | "support_open"
  | "refund_requested"
  | "refunded";

export interface PaidMarketplaceOrder {
  campaignId?:string;
  id: string;
  mode: "sandbox" | "live";
  listingId: string;
  listingVersion: number;
  listingTitle: string;
  sellerUid: string;
  buyerUid: string;
  amountCents: number;
  currency: string;
  deliveryStoragePath: string | null;
  deliveryFileName: string | null;
  stripeCheckoutSessionId: string;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  status: PaidOrderStatus;
  fulfillmentStatus: FulfillmentStatus;
  revokedTombstone: boolean;
  revocationReason: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  disputedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaidDeliveryEntitlement {
  id: string; // matches orderId for strict 1:1 idempotency
  orderId: string;
  listingId: string;
  listingVersion: number;
  listingTitle: string;
  sellerUid: string;
  buyerUid: string;
  mode: "sandbox" | "live";
  status: "active" | "revoked";
  deliveryStoragePath: string | null;
  deliveryFileName: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  grantedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  updatedAt: string;
}

export interface PaidSupportCaseRecord {
  id: string;
  orderId: string;
  listingId: string;
  listingTitle: string;
  buyerUid: string;
  sellerUid: string;
  kind: "support" | "refund_request";
  reason: string;
  status: "open" | "seller_replied" | "resolved" | "refund_approved_manual";
  sellerNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaidMarketplaceRuntimeConfig {
  checkoutEnabled: boolean;
  liveApproved: boolean;
  stripeKeyMode: "none" | "sandbox" | "live";
  canRunSandboxCheckout: boolean;
  canRunLiveCheckout: boolean;
  liveBlockedReason: string | null;
  featureFlagName: "PAID_MARKETPLACE_CHECKOUT_ENABLED";
  liveApprovalFlagName: "PAID_MARKETPLACE_LIVE_APPROVED";
}

export class PaidMarketplaceError extends Error {
  status: number;
  code: string;
  meta?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, meta?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.meta = meta;
  }
}

export function getPaidMarketplaceRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env
): PaidMarketplaceRuntimeConfig {
  const checkoutEnabled = env.PAID_MARKETPLACE_CHECKOUT_ENABLED === "true";
  const liveApproved = env.PAID_MARKETPLACE_LIVE_APPROVED === "true";
  const key = String(env.STRIPE_SECRET_KEY || "").trim();
  const stripeKeyMode: "none" | "sandbox" | "live" = key.startsWith("sk_live_")
    ? "live"
    : key.startsWith("sk_test_")
      ? "sandbox"
      : "none";

  let liveBlockedReason: string | null = null;
  if (!checkoutEnabled) {
    liveBlockedReason =
      "Paid marketplace checkout is disabled by default (PAID_MARKETPLACE_CHECKOUT_ENABLED is not true).";
  } else if (!liveApproved) {
    liveBlockedReason =
      "Live money movement and seller payouts remain blocked until separate founder approval sets PAID_MARKETPLACE_LIVE_APPROVED=true and legal/tax review is completed.";
  } else if (stripeKeyMode !== "live") {
    liveBlockedReason = "Live Stripe secret key is not configured.";
  }

  return {
    checkoutEnabled,
    liveApproved,
    stripeKeyMode,
    canRunSandboxCheckout: checkoutEnabled && stripeKeyMode !== "live",
    canRunLiveCheckout: checkoutEnabled && liveApproved && stripeKeyMode === "live",
    liveBlockedReason,
    featureFlagName: "PAID_MARKETPLACE_CHECKOUT_ENABLED",
    liveApprovalFlagName: "PAID_MARKETPLACE_LIVE_APPROVED"
  };
}

export function getSellerDisclosures() {
  return {
    version: SELLER_DISCLOSURES_VERSION,
    policyStatus: "draft_pending_founder_legal_review",
    livePayoutsAuthorized: false,
    sections: [
      {
        id: "fees",
        title: "Platform & Payment Processing Fees",
        summary:
          "Standard Stripe payment processing fees apply to card transactions. Any ContentPaysUs marketplace platform fee schedule must be explicitly approved and published by the founder before live checkout activation."
      },
      {
        id: "payout_timing",
        title: "Payout Timing & Reserves",
        summary:
          "Payout schedules, initial holding periods, and reserve requirements are governed by Stripe Connect verification status (charges_enabled and payouts_enabled). Sandbox/test mode moves no real money."
      },
      {
        id: "refunds_disputes",
        title: "Refunds, Disputes & Access Revocation",
        summary:
          "Sellers are responsible for accurate digital product descriptions and timely buyer support. Full refunds or open chargeback disputes automatically revoke buyer DeliveryWorks download access."
      },
      {
        id: "tax_legal",
        title: "Seller Tax & Consumer Law Responsibilities",
        summary:
          "Sellers remain responsible for applicable sales tax/VAT obligations, intellectual property rights for uploaded files, and consumer disclosure compliance in their jurisdiction. Consult qualified tax/legal counsel before enabling live sales."
      }
    ]
  };
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function computeSellerOnboardingState(record: {
  disclosuresAcceptedAt: string | null;
  stripeAccountId: string | null;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  capabilities: { card_payments: CapabilityState; transfers: CapabilityState };
  requirementsCurrentlyDue: string[];
  mode: "sandbox" | "live";
}): SellerOnboardingState {
  if (!record.disclosuresAcceptedAt) return "disclosures_pending";
  if (!record.stripeAccountId) return "not_started";
  if (record.requirementsCurrentlyDue.length > 0 && record.detailsSubmitted && !record.chargesEnabled) {
    return "restricted";
  }
  if (!record.detailsSubmitted) return "onboarding_in_progress";
  if (
    !record.chargesEnabled ||
    !record.payoutsEnabled ||
    record.capabilities.transfers !== "active"
  ) {
    return "capabilities_pending";
  }
  return record.mode === "live" ? "ready_for_live_checkout" : "ready_for_test_checkout";
}

// =========================================================================
// 1. SELLER STRIPE CONNECT ONBOARDING (MODERN CONTROLLER + CAPABILITIES)
// =========================================================================

export async function getSellerConnectStatus(
  db: Firestore,
  sellerUid: string
): Promise<SellerConnectAccountRecord> {
  const snap = await db.collection(SELLER_CONNECT_COLLECTION).doc(sellerUid).get();
  const now = new Date().toISOString();
  if (!snap.exists) {
    return {
      sellerUid,
      stripeAccountId: null,
      mode: "sandbox",
      controllerProfile: "platform_managed_marketplace",
      capabilities: { card_payments: "inactive", transfers: "inactive" },
      chargesEnabled: false,
      payoutsEnabled: false,
      detailsSubmitted: false,
      requirementsCurrentlyDue: [],
      disclosuresVersion: null,
      disclosuresAcceptedAt: null,
      onboardingState: "disclosures_pending",
      onboardingUrl: null,
      createdAt: now,
      updatedAt: now
    };
  }
  return snap.data() as SellerConnectAccountRecord;
}

export async function acceptSellerDisclosures(
  db: Firestore,
  sellerUid: string,
  version: string
): Promise<SellerConnectAccountRecord> {
  if (version !== SELLER_DISCLOSURES_VERSION) {
    throw new PaidMarketplaceError(
      400,
      "invalid_disclosures_version",
      `Disclosures version must match current version "${SELLER_DISCLOSURES_VERSION}".`
    );
  }
  const existing = await getSellerConnectStatus(db, sellerUid);
  const now = new Date().toISOString();
  const next: SellerConnectAccountRecord = {
    ...existing,
    sellerUid,
    disclosuresVersion: version,
    disclosuresAcceptedAt: now,
    updatedAt: now
  };
  next.onboardingState = computeSellerOnboardingState(next);
  await db.collection(SELLER_CONNECT_COLLECTION).doc(sellerUid).set(next);

  await emitDomainEvent(
    {
      userId: sellerUid,
      sourceAppId: "storeworks",
      eventType: "milestone.completed",
      entityType: "seller_connect_account",
      entityId: sellerUid,
      summary: `Accepted seller marketplace disclosures (${version}).`,
      payload: { disclosuresVersion: version },
      idempotencyKey: `paid_marketplace:disclosures:${sellerUid}:${version}`
    },
    db
  ).catch(() => {});

  return next;
}

export interface StripeConnectAdapter {
  createOrRetrieveConnectedAccount(params: {
    sellerUid: string;
    existingAccountId: string | null;
    country: string;
  }): Promise<{
    stripeAccountId: string;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    detailsSubmitted: boolean;
    capabilities: { card_payments: CapabilityState; transfers: CapabilityState };
    requirementsCurrentlyDue: string[];
    onboardingUrl: string | null;
  }>;
}

export async function startOrSyncSellerConnectOnboarding(
  db: Firestore,
  sellerUid: string,
  options: {
    country?: string;
    env?: NodeJS.ProcessEnv;
    stripeAdapter?: StripeConnectAdapter;
  } = {}
): Promise<SellerConnectAccountRecord> {
  const runtime = getPaidMarketplaceRuntimeConfig(options.env);
  if (runtime.stripeKeyMode === "live" && !runtime.liveApproved) {
    throw new PaidMarketplaceError(
      503,
      "live_payments_not_authorized",
      "Live Stripe Connect onboarding is blocked until PAID_MARKETPLACE_LIVE_APPROVED=true is separately authorized."
    );
  }

  const existing = await getSellerConnectStatus(db, sellerUid);
  if (!existing.disclosuresAcceptedAt || existing.disclosuresVersion !== SELLER_DISCLOSURES_VERSION) {
    throw new PaidMarketplaceError(
      400,
      "disclosures_required",
      "Seller must review and accept current fee, payout, refund, and tax disclosures before starting onboarding."
    );
  }

  const country = cleanText(options.country || "US", 2).toUpperCase() || "US";
  const now = new Date().toISOString();
  const mode: "sandbox" | "live" = runtime.canRunLiveCheckout ? "live" : "sandbox";

  let accountResult: Awaited<ReturnType<StripeConnectAdapter["createOrRetrieveConnectedAccount"]>>;
  if (options.stripeAdapter) {
    accountResult = await options.stripeAdapter.createOrRetrieveConnectedAccount({
      sellerUid,
      existingAccountId: existing.stripeAccountId,
      country
    });
  } else {
    // Sandbox/test-mode fallback state (never activates live money movement)
    const acctId = existing.stripeAccountId || `acct_test_${sellerUid.slice(0, 12)}`;
    accountResult = {
      stripeAccountId: acctId,
      chargesEnabled: false,
      payoutsEnabled: false,
      detailsSubmitted: false,
      capabilities: { card_payments: "pending", transfers: "pending" },
      requirementsCurrentlyDue: ["external_account", "tos_acceptance"],
      onboardingUrl: null
    };
  }

  const updated: SellerConnectAccountRecord = {
    ...existing,
    sellerUid,
    mode,
    controllerProfile: "platform_managed_marketplace",
    stripeAccountId: accountResult.stripeAccountId,
    chargesEnabled: accountResult.chargesEnabled,
    payoutsEnabled: accountResult.payoutsEnabled,
    detailsSubmitted: accountResult.detailsSubmitted,
    capabilities: accountResult.capabilities,
    requirementsCurrentlyDue: accountResult.requirementsCurrentlyDue,
    onboardingUrl: accountResult.onboardingUrl,
    updatedAt: now
  };
  updated.onboardingState = computeSellerOnboardingState(updated);
  await db.collection(SELLER_CONNECT_COLLECTION).doc(sellerUid).set(updated);
  return updated;
}

// =========================================================================
// 2. SERVER-AUTHORITATIVE CHECKOUT SESSION CREATION
// =========================================================================

export interface PaidCheckoutSessionAdapter {
  createCheckoutSession(params: {
    orderId: string;
    listingId: string;
    listingVersion: number;
    listingTitle: string;
    amountCents: number;
    currency: string;
    sellerUid: string;
    sellerStripeAccountId: string;
    buyerUid: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{
    sessionId: string;
    checkoutUrl: string;
    paymentIntentId?: string | null;
  }>;
}

export async function createPaidCheckoutSession(
  db: Firestore,
  buyerUid: string,
  input: Record<string, any>,
  options: {
    env?: NodeJS.ProcessEnv;
    checkoutAdapter?: PaidCheckoutSessionAdapter;
  } = {}
): Promise<{
  order: PaidMarketplaceOrder;
  checkoutUrl: string;
  mode: "sandbox" | "live";
}> {
  const runtime = getPaidMarketplaceRuntimeConfig(options.env);
  if (!runtime.checkoutEnabled) {
    throw new PaidMarketplaceError(
      503,
      "paid_checkout_disabled",
      "Paid marketplace checkout is currently disabled by default server feature flag (PAID_MARKETPLACE_CHECKOUT_ENABLED)."
    );
  }
  if (runtime.stripeKeyMode === "live" && !runtime.liveApproved) {
    throw new PaidMarketplaceError(
      503,
      "live_payments_not_authorized",
      "Live paid marketplace checkout is blocked until separate founder authorization sets PAID_MARKETPLACE_LIVE_APPROVED=true."
    );
  }

  // Strictly reject any client-provided price or currency override!
  if (input.priceCents !== undefined || input.amountCents !== undefined || input.currency !== undefined) {
    throw new PaidMarketplaceError(
      400,
      "client_price_forbidden",
      "Listing price and currency are strictly server-authoritative and cannot be supplied by the client."
    );
  }

  const listingId = cleanText(input.listingId, 120);
  if (!listingId) {
    throw new PaidMarketplaceError(400, "missing_listing_id", "listingId is required.");
  }

  const listingSnap = await db.collection("store_listings").doc(listingId).get();
  if (!listingSnap.exists) {
    throw new PaidMarketplaceError(404, "listing_not_found", "Listing not found.");
  }
  const listing = listingSnap.data() || {};
  const sellerUid = String(listing.userId || "");
  if (!sellerUid) {
    throw new PaidMarketplaceError(400, "invalid_listing", "Listing is missing an owner.");
  }
  if (sellerUid === buyerUid) {
    throw new PaidMarketplaceError(400, "self_purchase_not_allowed", "Creators cannot purchase their own paid listing.");
  }
  if (listing.status !== "published") {
    throw new PaidMarketplaceError(400, "listing_not_published", "Only published listings can enter checkout.");
  }

  const serverPriceCents = Math.round(Number(listing.priceCents || 0));
  if (!Number.isFinite(serverPriceCents) || serverPriceCents <= 0) {
    throw new PaidMarketplaceError(
      400,
      "use_free_marketplace_flow",
      "Free listings ($0) must use the free marketplace download flow."
    );
  }

  const serverCurrency = String(listing.currency || "USD").toUpperCase();
  if (!ALLOWED_CURRENCIES.has(serverCurrency)) {
    throw new PaidMarketplaceError(400, "unsupported_currency", `Unsupported currency "${serverCurrency}".`);
  }

  const serverVersion = Math.max(1, Math.round(Number(listing.listingVersion || 1)));
  if (
    input.expectedListingVersion !== undefined &&
    Number(input.expectedListingVersion) !== serverVersion
  ) {
    throw new PaidMarketplaceError(
      409,
      "stale_offer",
      `Listing version changed (expected v${input.expectedListingVersion}, current v${serverVersion}). Refresh the offer before checkout.`,
      { currentListingVersion: serverVersion, currentPriceCents: serverPriceCents }
    );
  }
  if (
    input.expectedPriceCents !== undefined &&
    Number(input.expectedPriceCents) !== serverPriceCents
  ) {
    throw new PaidMarketplaceError(
      409,
      "stale_offer",
      "Listing price changed since the page loaded. Refresh to confirm the current price.",
      { currentListingVersion: serverVersion, currentPriceCents: serverPriceCents }
    );
  }

  // Verify seller Connect capabilities are active before accepting checkout
  const sellerConnect = await getSellerConnectStatus(db, sellerUid);
  if (
    !sellerConnect.stripeAccountId ||
    !sellerConnect.chargesEnabled ||
    sellerConnect.capabilities.transfers !== "active"
  ) {
    throw new PaidMarketplaceError(
      409,
      "seller_not_ready",
      "Seller payout account is not ready to accept paid checkout yet."
    );
  }

  const mode: "sandbox" | "live" = runtime.canRunLiveCheckout ? "live" : "sandbox";
  const orderRef = db.collection(PAID_ORDERS_COLLECTION).doc();
  const orderId = orderRef.id;
  const now = new Date().toISOString();

  const successUrl =
    cleanText(input.successUrl, 400) || `https://threadsworks.com/apps/deliveryworks?order=${orderId}`;
  const cancelUrl =
    cleanText(input.cancelUrl, 400) || `https://threadsworks.com/marketplace?canceled=${orderId}`;

  let sessionId = `cs_test_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  let checkoutUrl = `https://checkout.stripe.com/c/pay/${sessionId}`;
  let paymentIntentId: string | null = null;

  if (options.checkoutAdapter) {
    const created = await options.checkoutAdapter.createCheckoutSession({
      orderId,
      listingId,
      listingVersion: serverVersion,
      listingTitle: String(listing.title || "Digital Product"),
      amountCents: serverPriceCents,
      currency: serverCurrency,
      sellerUid,
      sellerStripeAccountId: sellerConnect.stripeAccountId,
      buyerUid,
      successUrl,
      cancelUrl
    });
    sessionId = created.sessionId;
    checkoutUrl = created.checkoutUrl;
    paymentIntentId = created.paymentIntentId || null;
  }

  // Never store card details — only server-authoritative order metadata pinned to listingVersion
  const order: PaidMarketplaceOrder = {
    ...(typeof input.utm_campaign === "string" && /^camp-[A-Za-z0-9_-]{1,55}$/.test(input.utm_campaign) ? {campaignId:input.utm_campaign} : {}),
    id: orderId,
    mode,
    listingId,
    listingVersion: serverVersion,
    listingTitle: String(listing.title || "Digital Product").slice(0, 160),
    sellerUid,
    buyerUid,
    amountCents: serverPriceCents,
    currency: serverCurrency,
    deliveryStoragePath: cleanText(listing.deliveryStoragePath, 400) || `private_paid/${sellerUid}/${listingId}/v${serverVersion}.pdf`,
    deliveryFileName: cleanText(listing.deliveryFileName, 160) || `${String(listing.title || "product").replace(/[^a-zA-Z0-9_-]+/g, "_")}.pdf`,
    stripeCheckoutSessionId: sessionId,
    stripePaymentIntentId: paymentIntentId,
    stripeChargeId: null,
    status: "pending_payment",
    fulfillmentStatus: "pending_payment",
    revokedTombstone: false,
    revocationReason: null,
    paidAt: null,
    refundedAt: null,
    disputedAt: null,
    createdAt: now,
    updatedAt: now
  };

  await orderRef.set(order);
  return { order, checkoutUrl, mode };
}

// =========================================================================
// 3. CRYPTOGRAPHIC WEBHOOK VERIFICATION, IDEMPOTENCY & REVOCATION
// =========================================================================

export function buildStripeSignatureHeader(
  rawBody: string | Buffer,
  webhookSecret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const sig = createHmac("sha256", webhookSecret)
    .update(`${timestampSeconds}.${payload}`, "utf8")
    .digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}

export function verifyStripeWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(",").map((p) => p.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v && /^\d+$/.test(v)) timestamp = Number(v);
    if (k === "v1" && v && /^[0-9a-f]{64}$/i.test(v)) signatures.push(v.toLowerCase());
  }

  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;

  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const expectedHex = createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "hex");
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
}

async function resolveOrderForWebhookEvent(
  db: Firestore,
  obj: Record<string, any>
): Promise<PaidMarketplaceOrder | null> {
  const metaOrderId = cleanText(obj?.metadata?.orderId, 120);
  if (metaOrderId) {
    const snap = await db.collection(PAID_ORDERS_COLLECTION).doc(metaOrderId).get();
    if (snap.exists) return snap.data() as PaidMarketplaceOrder;
  }

  const sessionId = typeof obj?.id === "string" && obj.id.startsWith("cs_") ? obj.id : null;
  if (sessionId) {
    const q = await db
      .collection(PAID_ORDERS_COLLECTION)
      .where("stripeCheckoutSessionId", "==", sessionId)
      .limit(1)
      .get();
    if (!q.empty) return q.docs[0].data() as PaidMarketplaceOrder;
  }

  const piId = typeof obj?.payment_intent === "string" ? obj.payment_intent : null;
  if (piId) {
    const q = await db
      .collection(PAID_ORDERS_COLLECTION)
      .where("stripePaymentIntentId", "==", piId)
      .limit(1)
      .get();
    if (!q.empty) return q.docs[0].data() as PaidMarketplaceOrder;
  }

  return null;
}

async function grantIdempotentEntitlement(
  db: Firestore,
  order: PaidMarketplaceOrder,
  now: string
): Promise<{ entitlement: PaidDeliveryEntitlement; newlyGranted: boolean }> {
  const ref = db.collection(PAID_ENTITLEMENTS_COLLECTION).doc(order.id);
  const existing = await ref.get();
  if (existing.exists) {
    return { entitlement: existing.data() as PaidDeliveryEntitlement, newlyGranted: false };
  }

  const entitlement: PaidDeliveryEntitlement = {
    id: order.id,
    orderId: order.id,
    listingId: order.listingId,
    listingVersion: order.listingVersion,
    listingTitle: order.listingTitle,
    sellerUid: order.sellerUid,
    buyerUid: order.buyerUid,
    mode: order.mode,
    status: "active",
    deliveryStoragePath: order.deliveryStoragePath,
    deliveryFileName: order.deliveryFileName,
    downloadCount: 0,
    lastDownloadedAt: null,
    grantedAt: now,
    revokedAt: null,
    revokedReason: null,
    updatedAt: now
  };

  await ref.set(entitlement);

  // Record verified sale ledger entry (strictly tagged isTestTransaction when sandbox!)
  await db
    .collection("finance_entries")
    .doc(`paid_order_${order.id}`)
    .set(
      {
        id: `paid_order_${order.id}`,
        userId: order.sellerUid,
        buyerUid: order.buyerUid,
        orderId: order.id,
        listingId: order.listingId,
        listingVersion: order.listingVersion,
        type: "verified_sale",
        status: "verified",
        source: "store_checkout",
        amountCents: order.amountCents,
        currency: order.currency,
        isTestTransaction: order.mode !== "live",
        createdAt: now,
        updatedAt: now
      },
      { merge: true }
    )
    .catch(() => {});

  await emitDomainEvent(
    {
      userId: order.sellerUid,
      sourceAppId: "storeworks",
      targetAppId: "deliveryworks",
      eventType: "sale.recorded",
      provenance: "verified_platform_data",
      entityType: "paid_order",
      entityId: order.id,
      summary: `Confirmed paid checkout for "${order.listingTitle}" (${order.mode}).`,
      payload: {
        orderId: order.id,
        listingId: order.listingId,
        listingVersion: order.listingVersion,
        amountCents: order.amountCents,
        currency: order.currency,
        mode: order.mode
      },
      idempotencyKey: `paid_marketplace:sale:${order.id}`
    },
    db
  ).catch(() => {});

  return { entitlement, newlyGranted: true };
}

export async function processPaidMarketplaceWebhook(
  db: Firestore,
  params: {
    rawBody: string | Buffer;
    signatureHeader: string | undefined;
    webhookSecret: string | undefined;
    nowSeconds?: number;
  }
): Promise<{
  processed: boolean;
  deduplicated: boolean;
  eventId: string;
  eventType: string;
  orderId: string | null;
  action: string;
}> {
  const validSig = verifyStripeWebhookSignature(
    params.rawBody,
    params.signatureHeader,
    params.webhookSecret,
    params.nowSeconds
  );
  if (!validSig) {
    throw new PaidMarketplaceError(
      400,
      "invalid_signature",
      "Webhook signature verification failed. Event rejected."
    );
  }

  let event: any;
  try {
    const rawStr = Buffer.isBuffer(params.rawBody) ? params.rawBody.toString("utf8") : params.rawBody;
    event = JSON.parse(rawStr);
  } catch {
    throw new PaidMarketplaceError(400, "invalid_json", "Webhook body is not valid JSON.");
  }

  const eventId = cleanText(event?.id, 160);
  const eventType = cleanText(event?.type, 120);
  const obj = event?.data?.object;
  if (!eventId || !eventType || !obj || typeof obj !== "object") {
    throw new PaidMarketplaceError(400, "malformed_event", "Webhook event missing required fields.");
  }

  // Strict event replay protection
  const dedupeRef = db.collection(PAID_WEBHOOK_EVENTS_COLLECTION).doc(eventId);
  const dedupeSnap = await dedupeRef.get();
  if (dedupeSnap.exists) {
    const prev = dedupeSnap.data() || {};
    return {
      processed: false,
      deduplicated: true,
      eventId,
      eventType,
      orderId: prev.orderId || null,
      action: "replayed_event_ignored"
    };
  }

  const now = new Date().toISOString();
  const order = await resolveOrderForWebhookEvent(db, obj);
  let action = "ignored_unknown_order";

  if (order) {
    const orderRef = db.collection(PAID_ORDERS_COLLECTION).doc(order.id);

    if (eventType === "checkout.session.completed") {
      const paymentStatus = String(obj.payment_status || "").toLowerCase();
      if (order.revokedTombstone || order.status === "refunded" || order.status === "disputed") {
        // Out-of-order protection: refund/dispute already arrived; NEVER re-grant access!
        action = "skipped_due_to_prior_revocation";
      } else if (paymentStatus === "paid") {
        const nextOrder: PaidMarketplaceOrder = {
          ...order,
          status: "paid",
          fulfillmentStatus: "delivered",
          stripePaymentIntentId:
            typeof obj.payment_intent === "string" ? obj.payment_intent : order.stripePaymentIntentId,
          paidAt: order.paidAt || now,
          updatedAt: now
        };
        await orderRef.set(nextOrder);
        await grantIdempotentEntitlement(db, nextOrder, now);
        action = "entitlement_granted";
      } else {
        await orderRef.set(
          {
            status: "awaiting_async_payment",
            stripePaymentIntentId:
              typeof obj.payment_intent === "string" ? obj.payment_intent : order.stripePaymentIntentId,
            updatedAt: now
          },
          { merge: true }
        );
        action = "awaiting_async_payment";
      }
    } else if (eventType === "checkout.session.async_payment_succeeded") {
      if (order.revokedTombstone || order.status === "refunded" || order.status === "disputed") {
        action = "skipped_due_to_prior_revocation";
      } else {
        const nextOrder: PaidMarketplaceOrder = {
          ...order,
          status: "paid",
          fulfillmentStatus: "delivered",
          paidAt: order.paidAt || now,
          updatedAt: now
        };
        await orderRef.set(nextOrder);
        await grantIdempotentEntitlement(db, nextOrder, now);
        action = "async_entitlement_granted";
      }
    } else if (
      eventType === "checkout.session.async_payment_failed" ||
      eventType === "payment_intent.payment_failed"
    ) {
      await orderRef.set(
        {
          status: "failed",
          fulfillmentStatus: "pending_payment",
          updatedAt: now
        },
        { merge: true }
      );
      action = "payment_failed_no_access";
    } else if (eventType === "checkout.session.expired") {
      if (order.status === "pending_payment") {
        await orderRef.set({ status: "expired", updatedAt: now }, { merge: true });
      }
      action = "checkout_expired_no_access";
    } else if (eventType === "charge.refunded" || eventType === "charge.dispute.created") {
      const isDispute = eventType === "charge.dispute.created";
      const isFullRefund = isDispute || obj.refunded === true || Number(obj.amount_refunded || 0) >= order.amountCents;
      const reason = isDispute ? "charge_dispute_opened" : isFullRefund ? "full_refund" : "partial_refund";

      await orderRef.set(
        {
          status: isDispute ? "disputed" : "refunded",
          fulfillmentStatus: isDispute ? "revoked" : isFullRefund ? "refunded" : order.fulfillmentStatus,
          stripeChargeId: typeof obj.id === "string" ? obj.id : order.stripeChargeId,
          revokedTombstone: isFullRefund,
          revocationReason: isFullRefund ? reason : order.revocationReason,
          refundedAt: !isDispute ? now : order.refundedAt,
          disputedAt: isDispute ? now : order.disputedAt,
          updatedAt: now
        },
        { merge: true }
      );

      if (isFullRefund) {
        const entRef = db.collection(PAID_ENTITLEMENTS_COLLECTION).doc(order.id);
        const entSnap = await entRef.get();
        if (entSnap.exists) {
          await entRef.set(
            {
              status: "revoked",
              revokedAt: now,
              revokedReason: reason,
              updatedAt: now
            },
            { merge: true }
          );
        }
        // Mark finance ledger entry reversed/refunded so revenue isn't overstated
        await db
          .collection("finance_entries")
          .doc(`paid_order_${order.id}`)
          .set({ status: isDispute ? "disputed" : "refunded", updatedAt: now }, { merge: true })
          .catch(() => {});
        action = isDispute ? "dispute_access_revoked" : "refund_access_revoked";
      } else {
        action = "partial_refund_recorded";
      }
    } else {
      action = "unhandled_event_type";
    }
  }

  await dedupeRef.set({
    eventId,
    eventType,
    orderId: order?.id || null,
    action,
    processedAt: now
  });

  return {
    processed: true,
    deduplicated: false,
    eventId,
    eventType,
    orderId: order?.id || null,
    action
  };
}

// =========================================================================
// 4. DELIVERYWORKS LIBRARY & AUTHORIZED EXPIRING DOWNLOAD ACCESS
// =========================================================================

export async function getBuyerDeliveryLibrary(db: Firestore, buyerUid: string) {
  const [ordersSnap, entitlementsSnap, casesSnap] = await Promise.all([
    db.collection(PAID_ORDERS_COLLECTION).where("buyerUid", "==", buyerUid).limit(100).get(),
    db.collection(PAID_ENTITLEMENTS_COLLECTION).where("buyerUid", "==", buyerUid).limit(100).get(),
    db.collection(PAID_SUPPORT_CASES_COLLECTION).where("buyerUid", "==", buyerUid).limit(50).get()
  ]);

  const entByOrder = new Map<string, PaidDeliveryEntitlement>();
  for (const doc of entitlementsSnap.docs) {
    const e = doc.data() as PaidDeliveryEntitlement;
    entByOrder.set(e.orderId, e);
  }

  const purchases = ordersSnap.docs
    .map((doc) => {
      const o = doc.data() as PaidMarketplaceOrder;
      const ent = entByOrder.get(o.id) || null;
      return {
        orderId: o.id,
        listingId: o.listingId,
        listingVersion: o.listingVersion,
        listingTitle: o.listingTitle,
        amountCents: o.amountCents,
        currency: o.currency,
        mode: o.mode,
        orderStatus: o.status,
        fulfillmentStatus: o.fulfillmentStatus,
        entitlementId: ent?.id || null,
        entitlementStatus: ent?.status || (o.status === "paid" ? "active" : "not_granted"),
        canDownload: Boolean(ent && ent.status === "active" && o.status === "paid"),
        downloadCount: ent?.downloadCount || 0,
        lastDownloadedAt: ent?.lastDownloadedAt || null,
        revokedReason: ent?.revokedReason || o.revocationReason || null,
        // NEVER expose raw storage path or public URL for paid files!
        publicFileUrl: null,
        purchasedAt: o.paidAt || o.createdAt
      };
    })
    .sort((a, b) => String(b.purchasedAt || "").localeCompare(String(a.purchasedAt || "")));

  const supportCases = casesSnap.docs
    .map((d) => d.data() as PaidSupportCaseRecord)
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

  return { purchases, supportCases };
}

function getDefaultDownloadSigningSecret(): string {
  return (
    process.env.DELIVERY_DOWNLOAD_SIGNING_SECRET ||
    process.env.STRIPE_WEBHOOK_SECRET ||
    "threadsworks-dev-ephemeral-signing-secret"
  );
}

export async function mintExpiringDownloadToken(
  db: Firestore,
  buyerUid: string,
  entitlementId: string,
  options: { signingSecret?: string; ttlSeconds?: number; nowMs?: number } = {}
): Promise<{
  entitlementId: string;
  token: string;
  downloadPath: string;
  expiresAt: string;
  ttlSeconds: number;
  publicUrl: false;
}> {
  const entSnap = await db.collection(PAID_ENTITLEMENTS_COLLECTION).doc(entitlementId).get();
  if (!entSnap.exists) {
    throw new PaidMarketplaceError(404, "entitlement_not_found", "Delivery entitlement not found.");
  }
  const ent = entSnap.data() as PaidDeliveryEntitlement;
  if (ent.buyerUid !== buyerUid) {
    throw new PaidMarketplaceError(403, "forbidden", "Access denied.");
  }
  if (ent.status !== "active") {
    throw new PaidMarketplaceError(
      403,
      "entitlement_revoked",
      `Download access is revoked (${ent.revokedReason || "inactive"}).`
    );
  }

  const orderSnap = await db.collection(PAID_ORDERS_COLLECTION).doc(ent.orderId).get();
  const order = orderSnap.exists ? (orderSnap.data() as PaidMarketplaceOrder) : null;
  if (!order || order.status !== "paid") {
    throw new PaidMarketplaceError(
      403,
      "payment_not_confirmed",
      "Download access is available only for confirmed paid orders."
    );
  }

  const ttlSeconds = Math.max(60, Math.min(900, Math.round(options.ttlSeconds ?? 300)));
  const nowMs = options.nowMs ?? Date.now();
  const expEpochSec = Math.floor(nowMs / 1000) + ttlSeconds;
  const secret = options.signingSecret || getDefaultDownloadSigningSecret();

  const payloadObj = {
    eid: ent.id,
    uid: buyerUid,
    oid: ent.orderId,
    ver: ent.listingVersion,
    exp: expEpochSec
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(payloadB64, "utf8").digest("base64url");
  const token = `${payloadB64}.${sig}`;

  return {
    entitlementId: ent.id,
    token,
    downloadPath: `/api/ecosystem/delivery/download/${encodeURIComponent(ent.id)}?token=${encodeURIComponent(token)}`,
    expiresAt: new Date(expEpochSec * 1000).toISOString(),
    ttlSeconds,
    publicUrl: false
  };
}

export async function verifyAndAuthorizeExpiringDownload(
  db: Firestore,
  entitlementId: string,
  token: string,
  options: { signingSecret?: string; nowMs?: number } = {}
): Promise<{
  entitlement: PaidDeliveryEntitlement;
  storagePath: string;
  fileName: string;
}> {
  if (!token || !token.includes(".")) {
    throw new PaidMarketplaceError(401, "invalid_download_token", "Valid download token is required.");
  }
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) {
    throw new PaidMarketplaceError(401, "invalid_download_token", "Malformed download token.");
  }

  const secret = options.signingSecret || getDefaultDownloadSigningSecret();
  const expectedSig = createHmac("sha256", secret).update(payloadB64, "utf8").digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    throw new PaidMarketplaceError(403, "invalid_download_signature", "Download token signature is invalid.");
  }

  let parsed: { eid: string; uid: string; oid: string; ver: number; exp: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    throw new PaidMarketplaceError(401, "invalid_download_token", "Download token payload unreadable.");
  }

  if (parsed.eid !== entitlementId) {
    throw new PaidMarketplaceError(403, "token_mismatch", "Download token does not match requested entitlement.");
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  if (!parsed.exp || nowSec > parsed.exp) {
    throw new PaidMarketplaceError(410, "token_expired", "Download link expired. Request a fresh download link from your DeliveryWorks library.");
  }

  // Re-verify LIVE entitlement & order state so refunded orders are blocked even before token TTL expires!
  const entRef = db.collection(PAID_ENTITLEMENTS_COLLECTION).doc(entitlementId);
  const entSnap = await entRef.get();
  if (!entSnap.exists) {
    throw new PaidMarketplaceError(404, "entitlement_not_found", "Delivery entitlement not found.");
  }
  const ent = entSnap.data() as PaidDeliveryEntitlement;
  if (ent.buyerUid !== parsed.uid) {
    throw new PaidMarketplaceError(403, "forbidden", "Access denied.");
  }
  if (ent.status !== "active") {
    throw new PaidMarketplaceError(403, "entitlement_revoked", "Download access has been revoked.");
  }

  const orderSnap = await db.collection(PAID_ORDERS_COLLECTION).doc(ent.orderId).get();
  const order = orderSnap.exists ? (orderSnap.data() as PaidMarketplaceOrder) : null;
  if (!order || order.status !== "paid") {
    throw new PaidMarketplaceError(403, "payment_not_confirmed", "Order is not in confirmed paid state.");
  }

  const now = new Date().toISOString();
  const nextCount = (ent.downloadCount || 0) + 1;
  await entRef.set({ downloadCount: nextCount, lastDownloadedAt: now, updatedAt: now }, { merge: true });

  await emitDomainEvent(
    {
      userId: ent.buyerUid,
      sourceAppId: "deliveryworks",
      eventType: "marketplace.download_recorded",
      provenance: "verified_platform_data",
      entityType: "paid_entitlement",
      entityId: ent.id,
      summary: `Authorized DeliveryWorks download #${nextCount} for "${ent.listingTitle}".`,
      payload: { orderId: ent.orderId, listingId: ent.listingId, listingVersion: ent.listingVersion, downloadCount: nextCount },
      idempotencyKey: `deliveryworks:paid_dl:${ent.id}:${nextCount}`
    },
    db
  ).catch(() => {});

  return {
    entitlement: { ...ent, downloadCount: nextCount, lastDownloadedAt: now },
    storagePath: ent.deliveryStoragePath || "",
    fileName: ent.deliveryFileName || "digital-product.pdf"
  };
}

// =========================================================================
// 5. SELLER FULFILLMENT ISOLATION & SUPPORT / REFUND WORKFLOW
// =========================================================================

export async function listSellerOrders(db: Firestore, sellerUid: string) {
  const [ordersSnap, casesSnap] = await Promise.all([
    db.collection(PAID_ORDERS_COLLECTION).where("sellerUid", "==", sellerUid).limit(100).get(),
    db.collection(PAID_SUPPORT_CASES_COLLECTION).where("sellerUid", "==", sellerUid).limit(50).get()
  ]);

  const orders = ordersSnap.docs
    .map((d) => {
      const o = d.data() as PaidMarketplaceOrder;
      return {
        id: o.id,
        mode: o.mode,
        listingId: o.listingId,
        listingVersion: o.listingVersion,
        listingTitle: o.listingTitle,
        amountCents: o.amountCents,
        currency: o.currency,
        status: o.status,
        fulfillmentStatus: o.fulfillmentStatus,
        paidAt: o.paidAt,
        refundedAt: o.refundedAt,
        disputedAt: o.disputedAt,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt
      };
    })
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  const supportCases = casesSnap.docs
    .map((d) => d.data() as PaidSupportCaseRecord)
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

  return { orders, supportCases };
}

export async function updateSellerFulfillmentStatus(
  db: Firestore,
  sellerUid: string,
  orderId: string,
  fulfillmentStatus: FulfillmentStatus
): Promise<PaidMarketplaceOrder> {
  const allowed = new Set<FulfillmentStatus>([
    "pending_payment",
    "delivered",
    "revoked",
    "support_open",
    "refund_requested",
    "refunded"
  ]);
  if (!allowed.has(fulfillmentStatus)) {
    throw new PaidMarketplaceError(400, "invalid_fulfillment_status", "Unsupported fulfillment status.");
  }

  const ref = db.collection(PAID_ORDERS_COLLECTION).doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) throw new PaidMarketplaceError(404, "order_not_found", "Order not found.");
  const existing = snap.data() as PaidMarketplaceOrder;
  if (existing.sellerUid !== sellerUid) {
    throw new PaidMarketplaceError(403, "forbidden", "Access denied.");
  }

  const now = new Date().toISOString();
  const updated: PaidMarketplaceOrder = { ...existing, fulfillmentStatus, updatedAt: now };
  await ref.set({ fulfillmentStatus, updatedAt: now }, { merge: true });
  return updated;
}

export async function openBuyerSupportOrRefundCase(
  db: Firestore,
  buyerUid: string,
  orderId: string,
  input: { kind?: string; reason?: string }
): Promise<PaidSupportCaseRecord> {
  const orderRef = db.collection(PAID_ORDERS_COLLECTION).doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) throw new PaidMarketplaceError(404, "order_not_found", "Order not found.");
  const order = orderSnap.data() as PaidMarketplaceOrder;
  if (order.buyerUid !== buyerUid) {
    throw new PaidMarketplaceError(403, "forbidden", "Access denied.");
  }

  const reason = cleanText(input.reason, 1200);
  if (reason.length < 5) {
    throw new PaidMarketplaceError(400, "reason_required", "Please provide a brief description of your support or refund request.");
  }
  const kind: "support" | "refund_request" =
    input.kind === "refund_request" ? "refund_request" : "support";

  const now = new Date().toISOString();
  const caseRef = db.collection(PAID_SUPPORT_CASES_COLLECTION).doc();
  const record: PaidSupportCaseRecord = {
    id: caseRef.id,
    orderId: order.id,
    listingId: order.listingId,
    listingTitle: order.listingTitle,
    buyerUid,
    sellerUid: order.sellerUid,
    kind,
    reason,
    status: "open",
    sellerNote: "",
    createdAt: now,
    updatedAt: now
  };
  await caseRef.set(record);
  await orderRef.set(
    {
      fulfillmentStatus: kind === "refund_request" ? "refund_requested" : "support_open",
      updatedAt: now
    },
    { merge: true }
  );

  return record;
}

export async function updateSupportCaseAsSeller(
  db: Firestore,
  sellerUid: string,
  caseId: string,
  input: { status?: string; sellerNote?: string }
): Promise<PaidSupportCaseRecord> {
  const ref = db.collection(PAID_SUPPORT_CASES_COLLECTION).doc(caseId);
  const snap = await ref.get();
  if (!snap.exists) throw new PaidMarketplaceError(404, "case_not_found", "Support case not found.");
  const existing = snap.data() as PaidSupportCaseRecord;
  if (existing.sellerUid !== sellerUid) {
    throw new PaidMarketplaceError(403, "forbidden", "Access denied.");
  }

  const allowedStatuses = new Set(["open", "seller_replied", "resolved", "refund_approved_manual"]);
  const nextStatus =
    typeof input.status === "string" && allowedStatuses.has(input.status)
      ? (input.status as PaidSupportCaseRecord["status"])
      : existing.status;
  const sellerNote =
    typeof input.sellerNote === "string" ? cleanText(input.sellerNote, 1200) : existing.sellerNote;
  const now = new Date().toISOString();

  const updated: PaidSupportCaseRecord = { ...existing, status: nextStatus, sellerNote, updatedAt: now };
  await ref.set({ status: nextStatus, sellerNote, updatedAt: now }, { merge: true });
  return updated;
}
