# ThreadsWorks — Checkout Recovery, 7-Day Pro Trial & Payment Lifecycle

**Branch:** `feat/checkout-recovery-payment-lifecycle`  
**Scope:** Checkout recovery (`after_expiration.recovery.enabled` + `checkout.session.expired`), 7-day Pro trial eligibility (Issue #199), payment lifecycle validation, idempotent admin sales notifications, GA4 ecommerce tracking, and Stripe `$7` vs `$15` price audit.

---

## 1. Stripe `$7` vs `$15` Monthly Price Audit (Read-Only — No Live Prices Modified)

- **Authoritative Codebase Pricing:**
  - `src/config/threadsWorksPlans.ts` and `server/billingRegistry.ts` enforce **ThreadsWorks Pro Monthly = `$7/month` (`700` cents)** and **Annual = `$59/year` (`5900` cents)**, **Free = 15 posts/month**, **ContentPaysBundle = `$100/month` (`10000` cents)**.
  - `server/billingCheckoutService.ts` retrieves the configured `STRIPE_MONTHLY_PRICE_ID` from Stripe before creating any Checkout session and **rejects** any price whose `unit_amount !== 700`, `currency !== "usd"`, `recurring.interval !== "month"`, or `livemode` mismatches the server environment (`INVALID_STRIPE_PRICE`, HTTP 503).
- **Operational Risk of Legacy Active `$15/month` Price in Stripe Dashboard:**
  - Keeping both `$7` and `$15` monthly prices active in Stripe does **not** allow the app to charge `$15` (the strict `unit_amount === 700` check blocks it), **but** accidentally setting `STRIPE_MONTHLY_PRICE_ID` to the `$15` price ID will cause all Pro checkouts to fail with `INVALID_STRIPE_PRICE`, and legacy Payment Links referencing the `$15` price could confuse customers.
- **Recommended Manual Stripe Dashboard Remediation (Founder Action):**
  1. Open **Stripe Dashboard → Products → ThreadsWorks Pro**.
  2. Verify which active price ID is `$7.00 USD / month` and confirm Cloud Run `STRIPE_MONTHLY_PRICE_ID` matches that exact `$7` price ID.
  3. Archive (do not delete) the unused `$15.00 USD / month` price once you confirm zero active subscriptions rely on it.

---

## 2. Required Production Configuration Changes

### A. Stripe Webhook Subscription Update (Required for Phase 1 Recovery)
In **Stripe Dashboard → Developers → Webhooks → `https://threadsworks.com/api/stripe/webhook`**, ensure the following events are subscribed:
- `checkout.session.completed`
- `checkout.session.expired` *(missing in current production webhook — MUST BE ADDED)*
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`
- `charge.refunded`

### B. Cloud Run Environment Variables / Secrets (No Secret Values Stored in Repo)
| Variable | Purpose | Default / Notes |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Stripe API key (`sk_live_...` in prod, `sk_test_...` in sandbox) | Existing |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret (`whsec_...`) | Existing |
| `STRIPE_MONTHLY_PRICE_ID` | `$7/month` ThreadsWorks Pro price ID (`price_...`) | Existing — verify `$7` |
| `STRIPE_YEARLY_PRICE_ID` | `$59/year` ThreadsWorks Pro price ID (`price_...`) | Existing |
| `MEMBERSHIP_STRIPE_MODE` | `live` (prod) or `test` (sandbox/preview) | Existing |
| `RESEND_API_KEY` | Authenticated transactional email delivery for consent-aware checkout recovery & admin sales alerts | Required for live email delivery; fails honestly (`provider_unconfigured`) when absent |
| `BILLING_EMAIL_FROM` | Verified sender address (e.g. `ThreadsWorks <billing@threadsworks.com>`) | Defaults to `ThreadsWorks <billing@threadsworks.com>` |
| `ADMIN_SALES_NOTIFY_EMAIL` | Business administrator recipient for confirmed sale alerts | Defaults to `henkedouglas1@gmail.com` |

---

## 3. Sandbox Validation & Verification Status

- **Level 1–2 Automated Verification (Completed Locally):**
  - `tests/checkoutRecoveryAndLifecycle.test.ts`: Real `stripe.webhooks.generateTestHeaderString` + `stripe.webhooks.constructEvent` signature verification (valid & tampered), `after_expiration.recovery.enabled`, `consent_collection.promotions: "auto"`, one-time 7-day Pro trial eligibility (denying repeat trials), `checkout.session.expired` consent check, Stripe recovery URL validation, atomic duplicate recovery prevention, suppression after payment, recovered conversion tracking, delayed payment (`unpaid` → `async_payment_succeeded`), renewal (`invoice.paid`), cancellation (`customer.subscription.deleted`), idempotent admin sales notifications with zero sensitive payment info, and GA4 `sign_up` / `begin_checkout` / `add_payment_info` / `trial_started` / `purchase` deduplication + attribution + zero PII.
- **Level 3–5 Live Stripe Sandbox & Production Verification (Pending Deployment & Live Secrets):**
  - Live Stripe CLI replay (`stripe listen --forward-to ...` + `stripe trigger checkout.session.expired`) and live production checkout verification require deploying this PR to Preview/Production and subscribing `checkout.session.expired` in Stripe Dashboard. No live charges or customer emails were triggered during testing.
