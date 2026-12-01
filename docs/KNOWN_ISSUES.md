# ThreadsWorks & ContentPaysUs — Known Issues Register

**Last Updated:** 2026-12-01  
**Baseline Commit:** `main` @ `ea7f6f2`

Issues are tracked by severity (`P0` = production blocker, `P1` = core app defect/gap, `P2` = architectural/security debt).

---

## P0 — Critical Production & Infrastructure Issues

### KI-001: Firebase Hosting `/api/**` Rewrite Points to Preview Service (`us-west2`)
- **Location:** `firebase.json` lines 52–59
- **Symptom:** `hosting.rewrites` routes `/api/**` to `serviceId: "ais-dev-wqabw2zr6tsvgudvy34ugu"` in `us-west2` instead of production `threadsworks` in `us-west1`.
- **Impact:** If `threadsworks.com` serves through Firebase Hosting rather than direct Cloud Run domain mapping, production API calls are routed to the `us-west2` preview container (which may run Stripe test mode or a different revision).
- **Status:** Confirmed in repo; live DNS/Hosting topology verification required before editing `firebase.json` so preview hosting deploys are not broken.

### KI-002: ProductWorks Worker OIDC Audience Mismatch & Unhelpful 401 Diagnostics
- **Location:** `server/productworksService.ts` (`resolveProductWorksDispatchConfig`, `dispatchProductWorksTask`), `server/productworksRoutes.ts` (`createGoogleOidcVerifier`)
- **Symptom:**
  1. Preflight fails if `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` is unset even when `PRODUCTWORKS_WORKER_BASE_URL` is a valid HTTPS origin, and does not extract the first non-empty entry from comma-separated allowlists (addressed in open PR #92).
  2. `createGoogleOidcVerifier` does not normalize trailing slashes between `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` and Cloud Scheduler/Tasks `--oidc-token-audience`, and logs only `{"event":"productworks_worker_oidc_rejected"}` without a safe non-secret rejection reason (`audience_mismatch`, `email_unverified`, `sa_email_mismatch`, etc.).
  3. `dispatchProductWorksTask` does not retry transient Cloud Tasks HTTP/network failures (`408/429/5xx/ETIMEDOUT`) with a stable task name, and `dispatchJobExecution` writes dispatch metadata without a transaction guard against an already-claimed worker lease (open draft PR #91).
- **Status:** Actionable in code (scheduled in P0 fix track) + live Cloud Run/Tasks/Scheduler env verification required.

### KI-003: No Global Structured Error Logging or Request-ID Correlation
- **Location:** `server.ts`, `server/productworksRoutes.ts`, `server/ecosystemRoutes.ts`, `server/billingRoutes.ts`
- **Symptom:** Request IDs are only generated locally inside two content generation endpoints (`server.ts:5817`, `server.ts:6629`). Uncaught errors and route failures write ad-hoc `console.error` strings without uniform JSON fields (`requestId`, `app`, `route`, `jobId`, `failureReason`) or guaranteed secret/PII redaction.
- **Status:** Actionable in code (scheduled in P0 fix track).

### KI-004: Membership Authority Inconsistencies Across Services
- **Location:** `server/generationLimitService.ts`, `server/postArtRouter.ts`, `stripeCheckoutHandler.ts`, `stripePortalHandler.ts`
- **Symptom:**
  1. `server/postArtRouter.ts:54` queries `stripe_subscriptions` directly (ignoring `active === true`, `livemode`, and `membership_subscriptions` such as ContentPaysBundle) instead of calling `getUserEntitlements(db, uid)`.
  2. `server/generationLimitService.ts` (`isUserPro`) does not check `getUserEntitlements(db, userId)` / `membership_subscriptions`, so ContentPaysBundle subscribers in `membership_subscriptions` may not receive Pro generation allowances; it also retains legacy `ENTITLED_PRO_EMAILS` (including typo `henkedouglas1@email.com`) and email-prefix `ENTITLED_PRO_USERNAMES` matching.
  3. Legacy `stripeCheckoutHandler.ts` and `stripePortalHandler.ts` still fall back to email-only Stripe customer listing (`stripe.customers.list({ email })`) instead of requiring verified `stripe_customers_by_user` ownership.
- **Status:** Actionable in code (P0 fix track will unify `postArtRouter` and `generationLimitService` onto `getUserEntitlements`; legacy Stripe checkout/portal hardening tracked under P4).

### KI-005: CI Validation Does Not Run on `push` to `main`; Inspection Only Checks `us-west1`
- **Location:** `.github/workflows/threadsworks-validation.yml`, `.github/workflows/cloud-run-release-inspection.yml`
- **Symptom:** `threadsworks-validation.yml` triggers `push` only on stale branch `feature/integrate-funnelworks`, not `main`. `cloud-run-release-inspection.yml` inspects only `us-west1` (`threadsworks`), leaving `us-west2` preview drift invisible.
- **Status:** Actionable in code (scheduled in P0 fix track).

### KI-006: Live Cloud Run Owner & ProductWorks Runtime Configuration Unverified
- **Location:** GCP Project `studio-6594275665-9cb0f` (`us-west1` and `us-west2`)
- **Symptom:** Owner access (`CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`), active serving revisions, Cloud Tasks queue, Cloud Scheduler sweep job, and Firestore indexes cannot be verified from the sandboxed VM without live GCP credentials.
- **Status:** Blocked by infrastructure/permissions (runbook & CI inspection workflow provided for 1-click verification).

---

## P1 — Core Application Issues & Unverified Implementations

### KI-007: ProductWorks Still Gated `In Development` Pending Live Certification
- **Location:** `src/data/contentPaysUsRegistry.ts:214`
- **Symptom:** ProductWorks remains labeled `In Development` until live background generation, checkpoint recovery, exports (PDF/DOCX/MD/JSON), mobile downloads, and all 5 ecosystem handoffs pass live verification.
- **Status:** Policy-gated; do not lift label until live acceptance passes.

### KI-008: Legacy ProductWorks Launch Kit vs. ProductWorks Studio Coexistence
- **Location:** `server/funnelworksRoutes.ts` (`/api/funnelworks/*`) + `src/components/ecosystem/ProductWorksEnhancedPanel.tsx` vs. `server/productworksRoutes.ts` (`/api/productworks/*`) + `src/components/ecosystem/ProductWorksStudio.tsx`
- **Symptom:** Two parallel product generation engines coexist. `funnelworksRoutes.ts` already reconciles `storefront` / `storefrontCopy` and `concept` / flat request payloads, but duplicate generation maintenance remains until Studio achieves full production certification.
- **Status:** Partially reconciled; defer removal of Launch Kit until Studio passes live production acceptance.

### KI-009: 24-Hour Post Performance Checks, Comment Response Workflow & >1,000-View Alerts Not Built
- **Location:** `server/analyticsService.ts`, `server/performanceIntelligenceService.ts`
- **Symptom:** No automated 24-hour post-publish performance check scheduler, 24-hour comment reply queue, or >1,000-view milestone notification pipeline exists in the codebase yet.
- **Status:** Not started (P1 Analytics track).

### KI-010: Application Color Theme Selector Only Supports Light/Dark
- **Location:** `src/context/ThemeContext.tsx`
- **Symptom:** `ThemeContext` supports only `"light" | "dark"` toggle, not multi-color accent/palette themes.
- **Status:** Partially implemented (P6 UX track).

### KI-011: Open PR Backlog Fragmentation (8 Open PRs, 80+ Remote Branches)
- **Location:** GitHub repository `henkedouglas1-star/ThreadsWorks1.0`
- **Symptom:** Ready fixes (#92, #93, #95) remain unmerged while superseded draft PRs (#86, #89) and conflicting branches (#91) clutter the repo.
- **Status:** Audited in `docs/CURRENT_STATE.md`; PR #92/#91 consolidated into P0 fix PR, PR #93 & #95 recommended for clean review/merge sequence.
