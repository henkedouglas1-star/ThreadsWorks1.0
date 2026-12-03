# Paid Marketplace & DeliveryWorks Readiness (Prompt 17)

**Status:** Engineering sandbox foundation implemented · **Live payments & seller payouts BLOCKED until founder authorization**  
**Default Feature Flags:** `PAID_MARKETPLACE_CHECKOUT_ENABLED=false` · `PAID_MARKETPLACE_LIVE_APPROVED=false`

---

## 1. Stripe Connect Architecture (Official Requirements Verified 2026-12)

Per current Stripe Connect documentation (`docs.stripe.com/connect/accounts`, `docs.stripe.com/connect/account-capabilities`, `docs.stripe.com/connect/destination-charges`):

1. **No deprecated legacy account types:** Legacy `type: "standard" | "express" | "custom"` connected account types are deprecated by Stripe for new integrations. ContentPaysUs StoreWorks uses **modern controller-based accounts** (`controllerProfile: "platform_managed_marketplace"`) with explicit capability tracking:
   - `capabilities.card_payments` (`inactive | pending | active`)
   - `capabilities.transfers` (`inactive | pending | active`)
   - `charges_enabled`, `payouts_enabled`, `details_submitted`, and `requirements.currently_due`
2. **Checkout Session & Metadata Contract:**
   - Checkout sessions are created strictly server-side from canonical `store_listings` records (`server/paidMarketplaceService.ts`).
   - Client-supplied `priceCents`, `amountCents`, or `currency` fields are rejected (`400 client_price_forbidden`).
   - Orders pin immutable `listingId`, `listingVersion`, `sellerUid`, `amountCents`, `currency`, and private `deliveryStoragePath`. Stale offers (`expectedListingVersion` or `expectedPriceCents` mismatch) fail with `409 stale_offer`.
   - Metadata (`orderId`, `listingId`, `listingVersion`, `sellerUid`, `buyerUid`) must be stamped on **both** the Checkout Session AND `payment_intent_data.metadata` so downstream `charge.refunded` and `charge.dispute.created` webhooks resolve the exact order cleanly.
3. **Webhook Signature, Idempotency & Out-of-Order Protection:**
   - Dedicated endpoint: `POST /api/ecosystem/marketplace/paid/webhook` (mounted with `express.raw({ type: "application/json" })` before JSON body parsing in `server.ts`).
   - HMAC-SHA256 `Stripe-Signature` (`t=...,v1=...`) verification with `timingSafeEqual` and 300-second replay window (`400 invalid_signature` on forged/tampered/expired events).
   - Strict deduplication by Stripe `event.id` in `paid_marketplace_webhook_events`.
   - Entitlements (`paid_marketplace_entitlements`, doc ID = `orderId`) are granted **only** after confirmed payment (`checkout.session.completed` with `payment_status === "paid"` or `checkout.session.async_payment_succeeded`). Failed/expired/unpaid sessions never grant download access.
   - Full refunds (`charge.refunded`) and disputes (`charge.dispute.created`) revoke buyer DeliveryWorks download access immediately and set a `revokedTombstone` so out-of-order delayed completion events cannot re-grant revoked access.
4. **Zero Card Storage & Zero Public Paid File URLs:**
   - Card details are never collected, logged, or persisted by ContentPaysUs servers.
   - Paid digital product files are served strictly via short-lived HMAC-signed expiring tokens (`60–900s`, default `300s`) that re-verify live entitlement & order state on every download (`410 token_expired`, `403 entitlement_revoked`).
5. **Free Marketplace Preserved Unchanged:**
   - `server/freeMarketplace.ts` and all free download routes remain completely untouched. `$0` listings are rejected from paid checkout (`400 use_free_marketplace_flow`).

---

## 2. Tax, Legal & Consumer Disclosures (Requires Founder & Counsel Sign-Off)

The application exposes versioned seller disclosures (`SELLER_DISCLOSURES_VERSION = "2026-12-v1"`) that sellers must acknowledge before onboarding. **No financial policy is silently activated by code.** Before enabling live money movement, the founder must review and approve:

1. **Platform Fee Policy:** Exact marketplace platform application fee percentage / fixed fee (currently unconfigured; do not hardcode assumed percentages).
2. **Payout & Reserve Policy:** Payout cadence, initial risk holding periods for new sellers, and negative-balance recovery terms under Stripe Connect controller loss allocation.
3. **Refund & Dispute Policy:** Buyer refund eligibility window for digital goods, dispute evidence workflow, and automatic DeliveryWorks access revocation upon full refund or open dispute.
4. **Sales Tax / VAT / Marketplace Facilitator Obligations:** Determine whether ContentPaysUs operates as a Marketplace Facilitator in US states / EU / UK (Stripe Tax configuration + W-9 / 1099-K / DAC7 reporting requirements).
5. **Consumer Disclosures:** Clear pre-checkout disclosure of digital delivery nature, refund terms, seller identity, and support contact path.

---

## 3. Live Capability Gaps & Operational Pre-Launch Checklist

Live checkout and seller payouts remain **BLOCKED** until every item below is completed and approved by the founder:

- [ ] Provision Stripe Connect platform profile in Stripe Dashboard (test mode first, then live mode).
- [ ] Configure live/sandbox webhook endpoint `https://threadsworks.com/api/ecosystem/marketplace/paid/webhook` subscribing to: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`, `charge.refunded`, `charge.dispute.created`, `account.updated`.
- [ ] Provision Secret Manager secrets: `STRIPE_CONNECT_WEBHOOK_SECRET`, `DELIVERY_DOWNLOAD_SIGNING_SECRET`, and approved platform fee configuration.
- [ ] Complete tax, legal, refund, and seller agreement review.
- [ ] Run authenticated end-to-end Stripe test-mode purchase, expiring download, and refund revocation QA on preview.
- [ ] Explicitly authorize live activation via founder-approved env flags: `PAID_MARKETPLACE_CHECKOUT_ENABLED=true` and `PAID_MARKETPLACE_LIVE_APPROVED=true`.

## 4. Instant Rollback / Kill Switch

Set `PAID_MARKETPLACE_CHECKOUT_ENABLED=false` (or unset `PAID_MARKETPLACE_LIVE_APPROVED`) on Cloud Run to immediately halt new paid checkouts without affecting existing buyer DeliveryWorks library access or free marketplace listings.
