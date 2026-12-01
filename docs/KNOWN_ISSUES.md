# ThreadsWorks & ContentPaysUs — Known Issues Register

**Last Updated:** 2026-12-01  
**Baseline Commit:** `main` @ `a82d319` (PRs #96, #97, #98, #93, #95 consolidated)

Issues are tracked by severity (`P0` = production/infrastructure blocker, `P1` = active core app bug/gap, `P2` = architectural debt).

---

## Active P0 — Production & Infrastructure Blockers

### KI-001: Firebase Hosting `/api/**` Rewrite Points to Preview Service (`us-west2`)
- **Location:** `firebase.json` lines 52–59
- **Symptom:** `hosting.rewrites` routes `/api/**` to `serviceId: "ais-dev-wqabw2zr6tsvgudvy34ugu"` in `us-west2` instead of production `threadsworks` in `us-west1`.
- **Impact:** If `threadsworks.com` serves through Firebase Hosting rather than direct Cloud Run domain mapping, production API calls are routed to the `us-west2` preview container.
- **Status:** Open — requires live DNS/Firebase Hosting verification before modifying `firebase.json`.

### KI-006: Live Cloud Run Owner & ProductWorks Runtime Configuration Unverified
- **Location:** GCP Project `studio-6594275665-9cb0f` (`us-west1` and `us-west2`)
- **Symptom:** Active serving revisions, `CONTENTPAYS_FOUNDER_UID`/`CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`, Cloud Tasks queue/IAM, Cloud Scheduler sweep OIDC flags, and deployed `firestore.indexes.json` cannot be verified from this VM without live GCP credentials.
- **Status:** Blocked by infrastructure/permissions. Run `Cloud Run release inspection` (`workflow_dispatch` on `main`, now checking both West1 & West2 after PR #97) and roll out a fresh image built from consolidated `main`.

---

## Active P1 — Production Bugs & Core Application Gaps

### KI-007: ProductWorks Still Gated `In Development` Pending Live Certification
- **Location:** `src/data/contentPaysUsRegistry.ts:214`
- **Symptom:** ProductWorks remains labeled `In Development` until live background generation, checkpoint recovery, exports (PDF/DOCX/MD/JSON), mobile downloads, and all 5 ecosystem handoffs pass Level 4/5 verification.
- **Status:** Policy-gated; do not lift label until live acceptance passes.

### KI-008: Legacy ProductWorks Launch Kit vs. ProductWorks Studio Coexistence
- **Location:** `server/funnelworksRoutes.ts` vs. `server/productworksRoutes.ts`
- **Symptom:** Two parallel product generation engines coexist. `funnelworksRoutes.ts` reconciles `storefront`/`storefrontCopy` and `concept`/flat payloads, and shares `getUserEntitlements`.
- **Status:** Deferred until Studio passes live production acceptance.

### KI-009: 24-Hour Post Performance Checks, Comment Response Workflow & >1,000-View Alerts Not Built
- **Location:** `server/analyticsService.ts`, `server/performanceIntelligenceService.ts`
- **Status:** Not started (P1 Analytics track).

### KI-010: Application Color Theme Selector Only Supports Light/Dark
- **Location:** `src/context/ThemeContext.tsx`
- **Status:** Partially implemented (P6 UX track).

---

## Resolved on `main` (Verified Locally & in GitHub CI — Live Rollout Pending)

| ID | Summary | Resolved By |
| --- | --- | --- |
| **KI-002 (code)** | ProductWorks OIDC audience origin fallback, trailing-slash normalization, non-secret 401 diagnostics, bounded transient Cloud Tasks retries, and open-tab checkpoint fallback | Merged **PR #97** (`ac9c852`) & **PR #93** (`b68b032`) |
| **KI-003** | Global `X-Request-Id`, redacted structured JSON error logging (`server/structuredLogger.ts`), global Express error handler, `/api/health` runtime identity | Merged **PR #97** (`ac9c852`) |
| **KI-004** | Membership inconsistencies in `postArtRouter.ts`, `generationLimitService.ts`, and legacy `stripeCheckoutHandler.ts` / `stripePortalHandler.ts` | Merged **PR #97** (`ac9c852`) & **PR #98** (`29cf7ca`) |
| **KI-005** | CI validation on `push` to `main` and dual-region (`us-west1` + `us-west2`) non-secret Cloud Run inspection | Merged **PR #97** (`ac9c852`) |
| **KI-011** | Open PR fragmentation (merged #96, #97, #98, #93, #95; verified & closed superseded #86, #89, #91, #92; only draft #87/#88 remain open) | Consolidated on `main` @ `91d326b` |
| **KI-012 (Task #331)** | Four-part thread scheduling 409 conflict: expanded `isLocalOnlyId()` for ephemeral `attention-`/`trust-`/`sales-`/`manual-`/`best_post_`/`post_v3_` IDs, added `isSingleScheduleEligible()` for unscheduled/reschedulable drafts while preserving ownership/published/canceled guards, and added transactional `clientRequestId` idempotency to prevent duplicates on retries | Branch `fix/tasks-331-332-scheduling-and-7post-generation` (`tests/tasks331And332Regression.test.ts`; live rollout L4/L5 pending) |
| **KI-013 (Task #332)** | Seven-post generation HTTP 504 `DEADLINE_EXCEEDED`: capped 4/7-post chunks at <= 2 posts/call (`[2,2,2,1]`, concurrency 2) via `computeBatchExecutionProfile`, added per-attempt `deadlineAtMs` clamping in `geminiClient`, added automatic single-slot split recovery (`executeChunkWithSplitRecovery`) & prefetched chunk preservation, wired expired-job reservation release, and surfaced structured `diagnostics` (`stage`, `timeoutSource`, `requestId`) | Branch `fix/tasks-331-332-scheduling-and-7post-generation` (`tests/tasks331And332Regression.test.ts`; live rollout L4/L5 pending) |
