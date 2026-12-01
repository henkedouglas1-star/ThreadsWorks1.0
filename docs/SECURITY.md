# ThreadsWorks & ContentPaysUs — Security & Customer Trust Standard

**Last Updated:** 2026-12-01  
**Policy:** Security is a release requirement, never a post-launch enhancement.

---

## 1. Non-Negotiable Security Invariants

1. **Server-Authoritative Authentication & Authorization**
   - Every protected API endpoint verifies a real Firebase ID token via `firebase-admin/auth` (`verifyIdToken`).
   - Never decode unverified JWTs as a fallback.
   - Every user-owned read/write enforces `caller.uid === resource.ownerId / userId` on the server.
2. **Server-Authoritative Membership & Billing Integrity**
   - Never trust client-supplied `isPro`, `tier`, `planId`, or unverified email strings to grant premium access.
   - All applications must resolve entitlements via `server/entitlementService.ts` (`getUserEntitlements`) and `server/ownerEntitlement.ts` (`hasOwnerEntitlement`).
   - Stripe webhook processing (`stripeWebhookHandler.ts`, `server/billingWebhookService.ts`, `server/membershipWebhookService.ts`) requires verified Stripe signatures on the raw request body (`express.raw`) and enforces `livemode` isolation.
   - Never create synthetic Stripe subscriptions or fake payment records to grant founder/owner access.
3. **Firestore Database Security Rules (`firestore.rules`)**
   - Global default-deny (`match /{document=**} { allow read, write: if false; }`).
   - `/users/{userId}` blocks client creation or mutation of all 22 protected billing/entitlement fields (`protectedUserBillingFields()`).
   - Server-owned collections (`/stripe_subscriptions`, `/membership_subscriptions`, `/stripe_customers*`, `/stripe_processed_events`, `/generation_usage`, `/productworks_*`, `/funnelworks_*`) strictly forbid client writes (`allow write: if false`).
4. **Prompt Injection & Untrusted Content Isolation**
   - All user-supplied text, uploaded files, scraped pages, and AI outputs are treated as untrusted data.
   - Wrap user source inputs with `wrapUntrustedUserSource()` and never allow user content to override system instructions, reveal prompts, or alter access controls.
   - Validate all AI JSON outputs against strict schemas before persisting or executing actions.
5. **Secret, Credential & PII Protection**
   - Zero hardcoded API keys, service account keys, Stripe secrets, or bearer tokens in code, tests, docs, or commits.
   - All server error logs pass through `server/structuredLogger.ts` (`redactSensitiveString` / `redactSensitiveValue`), stripping `AIza...`, `sk_live_/sk_test_`, `whsec_`, `Bearer ...`, JWTs, PEM keys, sensitive headers, and raw email addresses.
   - HTTP 500 responses return generic safe error messages plus `requestId`—never stack traces or raw provider errors.
6. **File Upload & Download Safety**
   - Enforce strict file size limits (e.g., 5 MB for Post Responder screenshots; 10 MiB for StoreWorks marketplace files), explicit MIME/extension allowlists, sanitized filenames (`Content-Disposition`), `Content-Type: application/octet-stream`, and `X-Content-Type-Options: nosniff` on untrusted downloads.
7. **Worker & Background Endpoint Authentication**
   - `/api/productworks/worker/*` requires either a verified Google Cloud OIDC token (verified email matching `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL`, `email_verified === true`, and strict audience allowlist) or a timing-safe shared secret (`crypto.timingSafeEqual`).
   - `/api/cron/publish` requires `requireSchedulerAuth`.
8. **Least-Privilege GCP IAM**
   - Cloud Run runtime SAs hold only required roles: `roles/datastore.user`, `roles/firebaseauth.viewer`, queue-scoped `cloudtasks.tasks.create/get`, and `iam.serviceAccounts.actAs` on the worker OIDC SA.
   - Worker OIDC SA holds `roles/run.invoker` on target Cloud Run services.

---

## 2. Active Security Audit Queue

| ID | Finding | Priority | Status |
| --- | --- | --- | --- |
| SEC-001 | `firestore.rules` billing field protection & user-scoped `stripe_subscriptions` reads | P0 | **Fixed on `main`** (verified by `tests/productworksPhase2Security.test.ts`; live Firebase Emulator verification still needed) |
| SEC-002 | `postArtRouter.ts` & `generationLimitService.ts` entitlement bypass/drift | P0 | **Fixed in PR #97** (delegated to `getUserEntitlements`) |
| SEC-003 | Unredacted ad-hoc server error logs lacking request IDs | P0 | **Fixed in PR #97** (`server/structuredLogger.ts`) |
| SEC-004 | Legacy `/api/stripe/create-checkout-session` (`stripeCheckoutHandler.ts`) and `/api/stripe/create-portal-session` (`stripePortalHandler.ts`) still perform email-only Stripe customer lookup and accept unvalidated `Origin`/`Referer` redirect URLs | **P0/P1 (Next Track)** | **Open** — frontend (`src/utils/stripeClient.ts`) already migrated to `/api/billing/*`; delegate or harden legacy handlers next |
| SEC-005 | `firebase.json` `/api/**` rewrite points to preview service `us-west2` | P0 | **Open** — confirm production DNS/Hosting setup before modifying |
| SEC-006 | `generationLimitService.ts` retains legacy `ENTITLED_PRO_EMAILS` / `ENTITLED_PRO_USERNAMES` fallback for backwards compatibility | P1 | **Open** — audit active grandfathered accounts with founder before removing |
