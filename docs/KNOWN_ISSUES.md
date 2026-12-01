# ThreadsWorks & ContentPaysUs — Known Issues Register

**Last Updated:** 2026-12-01  
**Baseline Commit:** `main` @ `a82d319` (PRs #96, #97, #98, #93, #95 consolidated)

Issues are tracked by severity (`P0` = production/infrastructure blocker, `P1` = active core app bug/gap, `P2` = architectural debt).

---

## Active P0 — Production & Infrastructure Blockers

### KI-001: Stale Firebase Hosting `/api/**` Rewrite in `firebase.json` (Live Production Traffic Confirmed Safe)
- **Location:** `firebase.json` lines 52–59
- **Verified Live Routing (2026-12-01):** Direct DNS (`216.239.32/34/36/38.21`, `2001:4860:4802:32/34/36/38::15`) and HTTP origin parity (`server: Google Frontend`, `x-powered-by: Express`, identical ETag/Last-Modified as `https://threadsworks-w6rbim5tsa-uw.a.run.app/`) confirm `threadsworks.com` routes **directly to Cloud Run `threadsworks` (`us-west1`)**, NOT through Firebase Hosting (`studio-6594275665-9cb0f.web.app` returns `404` via Fastly CDN).
- **Residual Risk:** `firebase.json` still rewrites `/api/**` to nonexistent/GAS-sandbox service `ais-dev-wqabw2zr6tsvgudvy34ugu` in `us-west2`. Do not run `firebase deploy --only hosting` until `firebase.json` is updated to target `threadsworks` (`us-west1`) or stripped of unused hosting rewrites.
- **Status:** Live traffic verified safe; `firebase.json` cleanup deferred to dedicated PR per no-change constraint.

### KI-006: Remaining Live Cloud Run Runtime & IAM Gaps (Preview Revision `threadsworks-00292-rud` Deployed)
- **Location:** GCP Project `studio-6594275665-9cb0f` (`us-west1`)
- **Verified Findings (2026-12-01, Inspection Run `46747415784` & Preview Deploy Run `46761282870`):**
  1. **Preview deployed (0% prod traffic) while production remains on rollback baseline:** `threadsworks-00292-rud` (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, `timeout=1800s`, `sha256:69f9e08c...` → `linux/amd64` `sha256:45b5fcb7...`) passed 16/16 non-destructive smoke checks; live production remains unchanged on `threadsworks-00290-rl4` (`100%` traffic, `timeout=300s`) awaiting founder authenticated preview QA & production promotion approval.
  2. **Missing env vars:** `CONTENTPAYS_FOUNDER_UID` is **MISSING** (confirmed via `testIamPermissions` that `contentpaysus-deployer` lacks `firebaseauth.users.get`, so founder must set it once), `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` is intentionally unset until Tasks/Scheduler/IAM are verified, `BRAVE_SEARCH_API_KEY` is **MISSING**. All prior 30 env vars are plain values (`secretRef=0`).
  3. **Firebase Auth preview domain:** `contentpaysus-deployer` lacks `firebaseauth.configs.get`, so founder must confirm `preview---threadsworks-w6rbim5tsa-uw.a.run.app` is listed under Firebase Console → Authentication → Settings → Authorized domains for Google Sign-In (email/password sign-in works without it).
  4. **IAM audit gaps:** `contentpaysus-deployer` lacks `firebaseauth.users.get`, `firebaseauth.configs.get`, `logging.logEntries.list`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`, and `run.services.setIamPolicy`, so Cloud Tasks queue policy, Cloud Scheduler OIDC flags, and runtime SA roles (`roles/firebaseauth.viewer`, `roles/datastore.user`, `cloudtasks.tasks.create/get`, `roles/run.invoker`) must be confirmed in GCP Console by the founder.
- **Status:** Preview live & smoke-verified (16/16); remaining items require founder GCP/Firebase Console actions and authenticated preview sign-off before production promotion.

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
