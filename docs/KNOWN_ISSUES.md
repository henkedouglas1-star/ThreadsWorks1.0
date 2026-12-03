# ThreadsWorks & ContentPaysUs — Known Issues Register

**Last Updated:** 2026-12-02  
**Baseline Commit:** `main` @ `f5f2655` (Hardened Prompt 12 Intelligent Scheduling Release LIVE on `threadsworks-00305-fer`)

Issues are tracked by severity (`P0` = production/infrastructure blocker, `P1` = active core app bug/gap, `P2` = architectural debt).

---

## Active P0 — Production & Infrastructure Blockers

### KI-001: Stale Firebase Hosting `/api/**` Rewrite in `firebase.json` (Live Production Traffic Confirmed Safe)
- **Location:** `firebase.json` lines 52–59
- **Verified Live Routing (2026-12-01):** Direct DNS (`216.239.32/34/36/38.21`, `2001:4860:4802:32/34/36/38::15`) and HTTP origin parity (`server: Google Frontend`, `x-powered-by: Express`, identical ETag/Last-Modified as `https://threadsworks-w6rbim5tsa-uw.a.run.app/`) confirm `threadsworks.com` routes **directly to Cloud Run `threadsworks` (`us-west1`)**, NOT through Firebase Hosting (`studio-6594275665-9cb0f.web.app` returns `404` via Fastly CDN).
- **Residual Risk:** `firebase.json` still rewrites `/api/**` to nonexistent/GAS-sandbox service `ais-dev-wqabw2zr6tsvgudvy34ugu` in `us-west2`. Do not run `firebase deploy --only hosting` until `firebase.json` is updated to target `threadsworks` (`us-west1`) or stripped of unused hosting rewrites.
- **Status:** Live traffic verified safe; `firebase.json` cleanup deferred to dedicated PR per no-change constraint.

### KI-006: Remaining Live GCP Console IAM / Tasks / Scheduler Verification (Production `threadsworks-00305-fer` Live)
- **Location:** GCP Project `studio-6594275665-9cb0f` (`us-west1`)
- **Verified Findings (2026-12-02, Promotion Run `46933813345` & Post-Promote Inspection Run `46933873065`):**
  1. **Hardened Prompt 12 production release is live:** `threadsworks-00305-fer` (`https://threadsworks.com`, **`100%` traffic**, `timeout=1800s`, OCI `sha256:f88552e5...` → `linux/amd64` `sha256:88f088c0...`, `commitSha=f5f2655`) passed **34/34** live non-destructive production smoke checks. Prior revision **`threadsworks-00301-biq`** is preserved for instant rollback.
  2. **Env var & worker status:** `CONTENTPAYS_FOUNDER_EMAIL=SET` and **`CONTENTPAYS_FOUNDER_UID=SET`** preserved across all 32 active production env vars; `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent so production background workers are enabled. `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` remains intentionally unset until Tasks/Scheduler/IAM are verified in GCP Console; `BRAVE_SEARCH_API_KEY` remains unset (DemandWorks). Prior West1 secrets remain plain env vars (`secretRef=0`; Secret Manager migration recommended post-QA).
  3. **IAM & Cloud Logging visibility gaps:** `contentpaysus-deployer` lacks `logging.logEntries.list` (`PERMISSION_DENIED` on `gcloud logging read`), `firebaseauth.users.get`, `firebaseauth.configs.get`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`, and `run.services.setIamPolicy`, so Cloud Logging runtime entries, Cloud Tasks queue policy, Cloud Scheduler OIDC flags, and runtime SA roles must be inspected in GCP Console by the founder.
- **Status:** Production live & non-destructively smoke-verified (34/34); pending founder authenticated acceptance tests (Level 5/6) and GCP Console IAM/Tasks/Scheduler checks.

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

## Resolved on `main` (Verified Locally, in GitHub CI & Deployed to Preview — Authenticated Live QA & Prod Rollout Pending)

| ID | Summary | Resolved By |
| --- | --- | --- |
| **KI-002 (code)** | ProductWorks OIDC audience origin fallback, trailing-slash normalization, non-secret 401 diagnostics, bounded transient Cloud Tasks retries, and open-tab checkpoint fallback | Merged **PR #97** (`ac9c852`) & **PR #93** (`b68b032`) |
| **KI-003** | Global `X-Request-Id`, redacted structured JSON error logging (`server/structuredLogger.ts`), global Express error handler, `/api/health` runtime identity | Merged **PR #97** (`ac9c852`) |
| **KI-004** | Membership inconsistencies in `postArtRouter.ts`, `generationLimitService.ts`, and legacy `stripeCheckoutHandler.ts` / `stripePortalHandler.ts` | Merged **PR #97** (`ac9c852`) & **PR #98** (`29cf7ca`) |
| **KI-005** | CI validation on `push` to `main` and dual-region (`us-west1` + `us-west2`) non-secret Cloud Run inspection | Merged **PR #97** (`ac9c852`) |
| **KI-011** | Open PR fragmentation (merged #96, #97, #98, #93, #95; verified & closed superseded #86, #89, #91, #92; only draft #87/#88 remain open) | Consolidated on `main` @ `91d326b` |
| **KI-012 (Task #331)** | Four-part thread scheduling 409 conflict: expanded `isLocalOnlyId()` for ephemeral `attention-`/`trust-`/`sales-`/`manual-`/`best_post_`/`post_v3_` IDs, added `isSingleScheduleEligible()` for unscheduled/reschedulable drafts while preserving ownership/published/canceled guards, and added transactional `clientRequestId` idempotency to prevent duplicates on retries | Merged **PR #100** (`bd92cb0`, live on Preview `threadsworks-00296-nur`; authenticated L4/L5 QA pending) |
| **KI-013 (Task #332)** | Seven-post generation HTTP 504 (`TimeoutError`, `Stage: network_request`, `"No server response after 260 seconds"` at `2026-12-01T23:28:11.647Z`): Phase 1 (**PR #100**) shrunk chunks to `[2,2,2,1]` + split recovery, but live preview still failed at 260s because (1) Cloud Run's default request-based CPU throttling throttled post-`202` unawaited `void (async () => ...)()` work to near-0% CPU between tiny `GET` polls, (2) `getJobAsync()` cached stale in-memory `"running"` records across multi-instance Cloud Run without refreshing from Firestore, (3) chunks were uncheckpointed and partial posts weren't streamed to UI, and (4) a rigid 260s client `AbortController` killed active jobs. **Permanent Fix (PR #107 `a3e3b43`):** Replaced post-`202` fire-and-forget background work with Cloud-Run-native durable chunked execution (`POST /api/generate-posts-jobs` persists durable execution state & returns `202` immediately; `POST /api/generate-posts-jobs/:jobId/advance` executes exactly one `<=2`-post chunk per active unthrottled HTTP request with transactional Firestore lease protection, checkpointing, single-consume quota, cross-instance fresh `getJobAsync` reads, incremental `partialPosts` streaming to UI, transient 504 reconnect recovery, and progress-aware stall diagnostics). | Merged **PR #107** (`a3e3b43`, 425/425 tests PASS, deployed to Preview `threadsworks-00296-nur`; live 1/4/7-post acceptance test queued in consolidated production release) |
| **KI-014 (Prompt 08)** | StoreWorks Marketplace invisible white-on-light-grey inputs (`bg-zinc-900 text-white` rendered outside `ThemeProvider` in `:root` light mode), duplicate manual profile setup, manual download/reupload from ProductWorks, and missing ThreadsWorks promotional handoff. **Resolved:** Wrapped `/marketplace` in global `ThemeProvider` (`src/main.tsx`), redesigned all marketplace views using explicit high-contrast light/dark ThreadsWorks tokens (`marketplaceStyles.tsx`), connected account profile sync, direct ProductWorks export import (`createProductExport`), My Products dashboard, real download tracking, and ThreadsWorks promotional draft handoff (`marketplacePromoHandoff.ts`). | Merged **PR #109** (`b8154fe`, 432/432 tests PASS; included in consolidated post-Prompt-09 image) |
| **KI-015 (Prompt 09)** | Fragmented duplicate Workspace/Applications directory and legacy Command Center grids (`DashboardView.tsx`), inconsistent Light/Dark settings placement, and legacy user-facing `"Manuscripts"` terminology. **Resolved:** Consolidated into one mobile-first Creator OS App Hub driven by canonical `src/data/appHubRegistry.ts` (35 unique entries, dynamic counts), renamed Workspace → App Hub & How To Start → Start globally, consolidated Settings reusing `ThemeProvider` & `ThreadsConnectionContext`, removed legacy Command Center duplicate grids and `"Manuscripts"` wording, and preserved all legacy routes. | Prompt 09 (`feat/unified-app-hub`, 441/441 tests PASS; live in production `threadsworks-00301-biq`) |
| **KI-016 (Prompt 12)** | Three connected scheduling failures: (1) enabling `"Fill today's available Calendar gaps after generation"` only saved posts to drafts because of a hidden preview gate, client-only scheduling, and exact-timestamp drift abort during 30–100s generation; (2) `Schedule All to Calendar` appeared stale/nonfunctional across Content Engine, Content Library, and Weekly Plan due to stale selection state, local-ID hard rejections, N-request sequential loops, and red-error-banner-on-success rendering; (3) `DailyPlannerWorkspace` displayed a disconnected static local grid. **Resolved:** Built one canonical server-authoritative scheduling engine (`server/unifiedSchedulingService.ts`) with `GET /api/posts/bulk-schedule/availability` + unified `POST /api/posts/bulk-schedule`, connected auto-scheduling directly to durable generation finalization (`POST /api/generate-posts-jobs` + `executeDurableGenerationStep` + `checkpointFinalizationProgress`) with atomic Firestore contention, rolling 24h multipart Meta Threads 250-unit ceiling across published + scheduled posts and single + bulk modes, idempotent receipts, multipart thread preservation, DST/timezone safety, measured vs estimated telemetry separation, and overflow draft saving, and rewired `ContentEngineView`, `AddAllToCalendarModal`, `DailyPlannerWorkspace`, `BulkSchedulePanel`, `ContentLibraryWorkspace`, and `CalendarView` onto the single engine (`ADR-008`). | Merged **PR #116** (`77946b1`) & **PR #117** (`f5f2655`, **18/18** intelligent scheduling tests PASS, **474/474** total PASS); **LIVE on `https://threadsworks.com` (`threadsworks-00305-fer`, Run `46933813345`, 34/34 smoke PASS; authenticated L5/L6 founder QA pending)** |
| **KI-017 (Prompt 13)** | Three StoreWorks Marketplace production defects: (1) publishing an 80-page course failed with opaque `"Check the title, category, description, and file."` because `server/freeMarketplace.ts` hard-capped descriptions at raw UTF-16 `2,000` chars (also broken by multipart CRLF expansion) and lumped all fields into one error; (2) PDF preview and legacy records displayed misleading `0 KB`; (3) mobile `Publish & Import` sub-nav button clipped past the right edge. **Resolved:** Created shared `src/lib/marketplaceText.ts` (`Intl.Segmenter` 10,000-char Unicode/emoji/rich-text validation, CRLF→LF normalization, XSS sanitization, field-specific errors & auto-scroll), `SafeRichText`, `CoverImageStudio` (1600×1000 16:10 Fit/Fill, zero embedded badges), `server/marketplaceMediaAndFiles.ts` (magic-byte signature checks, actual stored bytes, lazy 0 KB repair, AI + deterministic short description), `POST /me/uploads` zero-reupload staged uploads with XHR progress, `ResponsiveBrandHeader` + wrapping unclipped `MarketplaceShell`, deterministic discovery recommendations, bot-filtered measured analytics (`users/{uid}/telemetry/marketplace_metrics`), and minimal reporting + server-authorized admin moderation. | Merged **PR #122** (`6a506a9`, **480/480** tests + **56/56** Chrome layout audit PASS); **LIVE on Preview `threadsworks-00307-viw`** (Run `47065855995`, 16/16 smoke + 5/5 live Firestore `zeroBytes: 0` PASS; awaiting founder production approval) |
