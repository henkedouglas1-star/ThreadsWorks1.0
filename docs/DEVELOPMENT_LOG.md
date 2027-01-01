# ThreadsWorks & ContentPaysUs — Development Log

## ThreadsWorks Beta OAuth callback · fix/registered-chatgpt-native-callback

Run 53163656229 activated founder MCP on a8f6d5d. A read-only native preview triggered an eight-scope request, then the server rejected the app-specific ChatGPT redirect. Updated mcpAuthService, chatgptMcpServer tests and the integration guide. All 54 focused tests passed locally. Independent review and protected deployment pending. Repeat founder activation and the read-only preview before considering broader rollout. No scheduling or publishing authorized.

## Native scheduling consent · fix/native-schedule-consent

Production run 53074452878 and founder activation 53075369068 passed. The corrected sign-in flow returned to ChatGPT, but reconnect requested only seven permissions. Updated MCP auth context, registry, HTTP tool descriptors, integration guide and chatgptMcpServer tests. Local consent, MCP and scheduling tests passed (31). Candidate pending review and deployment. Verify a fresh native preview prompts for optional consent and test decline before any explicitly authorized live write. Preserve separate activation and release gates.

## MCP bulk scheduling · 2026-12-31

Candidate `feat/mcp-bulk-50` updates the MCP registry, adapter, approval service, unified scheduling transaction, ConnectIntegrationsPage, integration guide and manifest, with chatgptMcpServer and intelligentScheduling regressions. One exact schedule supports up to 50 posts. Levels 1–2 passed locally (typecheck, build, 752 offline tests, focused native and transaction checks). Independent review and protected release pending. Levels 3–6 remain unverified. Preserve MCP activation gates, refresh tool discovery after deployment and verify calendar readback and cancellation with isolated credentials.

## OpenAI business profile verification · 2026-12-30

Added the founder-provided public verification file at `public/openai-business-profile-4439a8e27b394f506fb1cb23467fccda6c141ba6f814d843ea2d313fd36466ea.html`. Original upload was 267 bytes; removed its one terminal LF to meet the specified 266-byte requirement while keeping the verification token and HTML identical. SHA-256 of the served candidate: `339ecbe62c5fcbc1936d55bb14dd9d720cbc972f08c37a3bfafc86d7d4b5cf9a`. Vite copies public files to dist and the existing production static middleware serves them before the SPA; the Docker build preserves both directories. A focused byte-integrity test protects the exact candidate. CI and protected deployment pending; verify the canonical URL returns HTTP 200, Content-Type text/html, Content-Length 266 (request identity encoding), and the matching digest before selecting Verify website. Deadline supplied by founder: Dec 31, 2026, 3:34 AM. Do not treat an app-shell fallback as verification. The older Growth stage workflow was cancelled with founder authorization (run 52630545857); preserve preview/production approvals.

## Unified consolidation navigation · 2026-12-29 · PR #189

Implemented seven objective workspaces, nine ThreadsWorks studio groups and contextual navigation without deleting any legacy route. Kept the duplicate experimental write APIs offline-only to preserve established quota and handoff safeguards. Added inventory/route/render and authorization tests. Release status: branch implementation, pending CI and immutable Preview/Production verification; see `UNIFIED_CONSOLIDATION_V1_RELEASE.md`.

## Interactive creator guides · 2026-12-28

Added a ChatGPT voice prompt and replies per 1,000 views calculator on existing guide URLs. Focused TypeScript and all ten guide render and sitemap checks passed. Next, verify both guides in the release preview before publishing. No MCP connection required.

## Discovery phase 1 · 2026-12-28 · PR #179

Updated server.ts, src/marketing/marketingRoutes.ts and scripts/check_discovery.py. Production baseline found 39 public pages with readable HTML after redirects, three directory redirects and missing pricing offers. Simulated four crawler agents on three core pages. Generated offers passed a local comparison with production HTML and a wrong amount was detected. Level 1 full build and Level 2 full suite pending CI. Levels 3–6 unverified for this patch. No deployment. Next verify /tools, /academy and /guides directly return 200 on preview, then rerun python3 scripts/check_discovery.py after approved rollout. Check actual Google and Bing URL inspection reports separately.


Permanent chronological log maintained across all AI and human development sessions.

---

## Calendar and scheduling pages · 2026-12-28

Updated four existing URLs for the planner, scheduler, automation guide and Buffer comparison. Fixed the planner link and clarified the seven-idea signup limit. Calendar render and nine frequency checks passed locally. Verify signup and copying in preview.

## Session 18 — 2026-12-25 (Threads OAuth Credential Hardening — Live Validation Pending)

### Production OAuth failure repair

- Located the server-side short-lived and long-lived Threads token exchange in `server.ts` and extracted it into `server/threadsOAuth.ts`.
- Removed the hardcoded/fallback Meta App Secret and legacy parent App ID behavior. The server now requires the production `THREADS_APP_SECRET` environment variable and accepts only T-Works App ID `2270750866796278`.
- Preserved the approved scopes (`threads_basic`, `threads_content_publish`, `threads_manage_insights`) and the existing callback URL (`https://ThreadsWorks.com/auth/threads/callback`).
- Added safe configuration, provider-error, and diagnostic handling that never returns or logs secret/token values.
- Added OAuth exchange tests for success, missing secret, stale App ID, invalid credentials, and sensitive-value redaction. Production and preview promotion checks now refuse revisions missing the required OAuth variable names.

### Validation

- Focused OAuth tests: **5/5 PASS**
- `npm run lint`: **PASS**
- Full offline suite: **602/602 PASS** (`THREADSWORKS_TEST_OFFLINE=1 node --import tsx --test ...`)
- Production build: **PASS** (Vite, prerender, esbuild, and `node --check dist/server.cjs`; the package wrapper's `tsx` IPC step is blocked by this sandbox's `EPERM` policy, so the same prerender step was run with Node's loader)
- Live production OAuth exchange: **pending Cloud Run credential rotation/update and authenticated validation**

### Required production action

Update the Cloud Run production variable/secret named `THREADS_APP_SECRET` with the current Meta App Secret matching T-Works App ID `2270750866796278`. Rotate the Meta App Secret first because the old fallback was present in the prior source. Do not place the secret in GitHub source, browser-visible configuration, logs, or chat.

---

## ChatGPT guides · 2026-12-28

Two guides cover Windsor.ai account linking and manual transfer of ChatGPT drafts to the ThreadsWorks calendar. Keep the distinction until native account linking and scheduling are verified. Check both guide URLs and setup links at preview.

## Session 1 — 2026-12-01 (Google Antigravity — Master Handoff, Phase 1 Audit & Phase 2 Persistent Memory)

### Running Report
| Metric | Value |
| --- | --- |
| **Total backlog tasks** | 330 |
| **Completed and verified** | 57 |
| **Implemented but unverified (live QA pending)** | 134 |
| **Partially implemented** | 73 |
| **Broken / actionable code defect** | 10 |
| **Not started** | 24 |
| **Blocked by infrastructure / permissions** | 23 (21 infra, 2 permissions) |
| **Deferred** | 9 |
| **Current development track** | Track 01 — P0 Infrastructure, Structured Logging, Worker OIDC/Retry & Membership Consistency |
| **Tests passed** | 395 / 395 (`THREADSWORKS_TEST_OFFLINE=1 npm test`) + `npm run lint` + `npm run build` |
| **Tests failed** | 0 |
| **Baseline commit** | `ea7f6f2f16da8431506dedc1d658b86770611570` (`main`) |
| **Latest published image digest** | `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:f1bc8d8ba739fd0d5c6b63447c863a37dbceb00a291eb415518cbafb1c2b5879` |
| **Deployment status** | Image published to Artifact Registry; live West1/West2 rollout & env verification pending GCP execution |

### Files Created (Branch: `docs/persistent-development-memory`)
- `docs/MASTER_BACKLOG.md`
- `docs/CURRENT_STATE.md`
- `docs/COMPLETED_TASKS.md`
- `docs/KNOWN_ISSUES.md`
- `docs/ARCHITECTURE.md`
- `docs/APPLICATION_READINESS.md`
- `docs/DEPLOYMENT_RUNBOOK.md`
- `docs/DEVELOPMENT_LOG.md`

### Key Audit Discoveries
1. **`firebase.json` API Rewrite Warning:** `/api/**` rewrite targets `ais-dev-wqabw2zr6tsvgudvy34ugu` in `us-west2` (preview). Logged as `KI-001`.
2. **8 Open PRs Reconciled:** PR #95 (Free Marketplace), PR #93 (ProductWorks foreground recovery), and PR #92 (ProductWorks OIDC audience resolution) are ready & CI-green; PR #86 and PR #89 are superseded on `main`; PR #91's transient retry logic & transactional dispatch guard remain missing on `main`.
3. **Membership Inconsistencies (`KI-004`):** `server/postArtRouter.ts` and `server/generationLimitService.ts` do not yet delegate to `getUserEntitlements(db, uid)`, causing drift with `membership_subscriptions` (ContentPaysBundle) and `livemode`.
4. **Structured Error Logging Gap (`KI-003`):** No global `X-Request-Id` middleware or redacted structured JSON error logger exists across Express routes.
5. **CI Workflow Gaps (`KI-005`):** `threadsworks-validation.yml` does not run on `push` to `main`; `cloud-run-release-inspection.yml` only inspects `us-west1`.

### Permanent Knowledge System Ratified (PR #96 — Complete 14-File System)
- Reconciled `AGENTS.md` with all 26 sections of the **ContentPaysUs Permanent Engineering & Product Constitution** while preserving all existing ThreadsWorks Core Engine Rules, 15 Development Prompt Protocols, and Standard Core Protocol.
- Completed the full 14-file repository intelligence suite: `AGENTS.md`, `docs/PRODUCT_VISION.md`, `docs/MASTER_BACKLOG.md`, `docs/CURRENT_STATE.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/KNOWN_ISSUES.md`, `docs/COMPLETED_TASKS.md`, `docs/APPLICATION_READINESS.md` (10-stage taxonomy + 6 validation levels), `docs/DEPLOYMENT_RUNBOOK.md`, `docs/DEVELOPMENT_LOG.md`, `docs/NEXT_SESSION.md`, `docs/SECURITY.md`, and `docs/COST_MANAGEMENT.md`.

### Immediate Next Actions (Executed & Queued)
- Completed in Session 2 below.

---

## Session 2 — 2026-12-01 (Google Antigravity — PR Consolidation, Validation & Production Bug Registration)

### Consolidation Summary
- **Consolidated `main` code commit:** `a82d3194645d5d64ac64e6d971b6f669582e491f`
- **Merged PRs (5):**
  - **PR #96** (`e94d246`) — ContentPaysUs Permanent Constitution (`AGENTS.md`) & 14-file Permanent Knowledge System
  - **PR #97** (`ac9c852`) — Structured redacted error logging, ProductWorks OIDC/retry hardening, unified entitlements, `push: main` CI & dual-region inspection
  - **PR #98** (`29cf7ca`) — SEC-004 legacy Stripe checkout & portal delegation to `server/billingCheckoutService.ts`
  - **PR #93** (`b68b032`) — ProductWorks open-tab checkpoint continuation during dispatch outages (updated against `main`, zero conflicts, CI passed)
  - **PR #95** (`a82d319`) — StoreWorks Free Digital Product Marketplace (updated against `main`, zero conflicts, CI passed)
- **Verified & Closed Superseded PRs (4):**
  - **PR #86** (billing field protection superseded by stricter `firestore.rules` & `entitlementService.ts` on `main`)
  - **PR #89** (calendar changes 100% identical to merged PR #90 on `main`)
  - **PR #91** (dispatch retry & transactional guard superseded by `46bc874` + PR #97)
  - **PR #92** (OIDC worker audience resolution superseded by PR #97)
- **Remaining Open PRs (2 Draft PRs):** **PR #87** (`productworks/intelligence-recovery`) and **PR #88** (`productworks/handoff-recovery`) left open for later semantic reconciliation.
- **New Production Bugs Registered (Not Fixed in This Session):**
  - **Task #331 (`KI-012`):** Scheduling fails after pressing Schedule on a four-part thread (`"A draft changed or is unavailable. Refresh and preview again."`).
  - **Task #332 (`KI-013`):** Seven-post generation fails with `HTTP 504`, `NETWORK_ERROR`, `DEADLINE_EXCEEDED` (`2026-12-01T16:44:20.483Z`).
- **Consolidated `main` Validation Results (`a82d319`):**
  - Local `THREADSWORKS_TEST_OFFLINE=1 npm run validate`: **PASS** (`tsc --noEmit` 0 errors, auth 23/23, voice 13/13, full suite **408 / 408 PASS**, Vite 2,440 modules + 16 prerendered pages + `dist/server.cjs` verified via `node --check`)
  - GitHub Actions `push` CI on `main` (run `46714573603`): **PASS (59s)**
- **Total Backlog Updated:** **332 tasks** (`docs/MASTER_BACKLOG.md`, `docs/KNOWN_ISSUES.md`, `docs/CURRENT_STATE.md`, `docs/COMPLETED_TASKS.md`, `docs/APPLICATION_READINESS.md`, `docs/SECURITY.md`, `docs/NEXT_SESSION.md`).
- **Deployment Status:** No production deployment performed (per assignment rule). Next step: fix Tasks #331 & #332 or run `Cloud Run release inspection` / `Cloud Run release image` when ready.

---

## Session 3 — 2026-12-01 (Google Antigravity — Critical ThreadsWorks Repairs: Tasks #331 & #332)

### Summary
- **Baseline:** `main` @ `91d326b` | **Branch:** `fix/tasks-331-332-scheduling-and-7post-generation`
- **Task #331 (`KI-012`) — Four-Part Thread Scheduling Repair:**
  - *Root Causes:* (1) Ephemeral client-generated post IDs (`attention-*`, `trust-*`, `sales-*`, `manual-*`, `best_post_*`, `post_v3_*`) were not recognized by `isLocalOnlyId()`, causing `ScheduleModal` and `AddAllToCalendarModal` to send unsaved client IDs as `single.id`, which `server/bulkScheduleRouter.ts` rejected as missing Firestore docs (`409: "A draft changed or is unavailable. Refresh and preview again."`). (2) Previously unscheduled drafts returned to `Draft`/`Ready`/`Planned` by `cancelScheduledPostTransaction` retained `isCanceled: true`, causing single-mode rescheduling to fail with the same 409 conflict. (3) Single-mode retries lacked transactional idempotency keys (`clientRequestId`).
  - *Fixes:* Expanded `isLocalOnlyId()` in `src/lib/canonicalContent.ts`, added `isSingleScheduleEligible()` + Firestore timestamp object normalization + bounded transactional `singleRequests` idempotency receipts in `server/bulkScheduleRouter.ts`, and wired per-session `clientRequestId` + stable success-state handling in `src/components/ScheduleModal.tsx` and `src/components/AddAllToCalendarModal.tsx`.
- **Task #332 (`KI-013`) — Seven-Post Generation HTTP 504 / `DEADLINE_EXCEEDED` Repair:**
  - *Root Causes:* (1) 7-post batches used heavy 3-post chunks (`[3,3,1]`) with `writerConcurrency = 3` and a tight 45s Gemini `httpOptions.timeout`, causing multi-part 3-post JSON calls (with `ThinkingLevel.LOW`) to exceed Gemini's deadline (`504 DEADLINE_EXCEEDED`). (2) `callGenerateContentWithRetry` did not dynamically re-clamp `httpOptions.timeout` per failover attempt against the remaining batch deadline. (3) No automatic single-slot split recovery existed when a multi-post chunk timed out, and chunk-0 timeout discarded already-completed prefetched chunks and accepted sibling drafts on repair timeout. (4) `classifyProviderOrNetworkError` missed gRPC `DEADLINE_EXCEEDED` strings without numeric 504, expired jobs in `ContentGenerationJobStore.pruneExpired` did not release unreleased quota handles, and failure responses lacked structured stage/timeoutSource diagnostics.
  - *Fixes:* Added `computeBatchExecutionProfile()` (caps 4 & 7-post chunks at <= 2 posts/call `[2,2,2,1]` with concurrency 2 and realistic deadlines: 1→90s, 4→150s, 7→210s), added `deadlineAtMs` per-attempt timeout clamping in `server/geminiClient.ts`, added `executeChunkWithSplitRecovery()` + sibling preservation in `server/contentBatchContract.ts` + prefetched chunk preservation in `server.ts`, wired `onJobExpired` reservation release in `server/contentGenerationJobs.ts`, aligned client timeouts & dedup local usage guards in `src/components/ContentEngineView.tsx`, and surfaced actionable structured `diagnostics` end-to-end (`server.ts` → `contentGenerationClient.ts` → `errorClassifier.ts`).
- **Validation Performed (Level 2):**
  - `npm run lint` (`tsc --noEmit`): **PASS** (0 errors)
  - `npm run test:auth`: **23 / 23 PASS**
  - `npm run test:voice`: **13 / 13 PASS**
  - `THREADSWORKS_TEST_OFFLINE=1 npm test`: **416 / 416 PASS** (8 new tests in `tests/tasks331And332Regression.test.ts`)
  - `npm run build` + `node --check dist/server.cjs`: **PASS** (2,440 modules, 16 prerendered pages, `dist/server.cjs` 2.6 MB verified)
- **Deployment Status:** No production deployment performed. Live Level 4/5 verification on Preview (`us-west2`) and Production (`us-west1`) required after image rollout.

---

## Session 4 — 2026-12-01 (Google Antigravity — Infrastructure & Release Preparation)

### Summary
- **Release Code Baseline:** `main` @ `bd92cb0a684e14757307e92d127343d9aaa83815` (`ThreadsWorks validation` push CI run `46723367007` PASS in 1m6s)
- **Published Release Artifact (`Cloud Run release image`, Run `46745752910`):**
  - `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6` (tagged `:bd92cb0a684e14757307e92d127343d9aaa83815`; production traffic untouched).
- **Live Read-Only Inspection (`Cloud Run release inspection`, Run `46747415784`, PRs #101–#102):**
  - **West1 (`threadsworks`):** Serving stale revision `threadsworks-00290-rl4` (`sha256:48c00b1b...`, 100% traffic), runtime SA `509495617419-compute@developer.gserviceaccount.com`, timeout **`300s`** (needs `1800s`), 30 plain env vars (`secretRef=0`). **Missing critical env vars:** `CONTENTPAYS_FOUNDER_UID`, `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH`, `BRAVE_SEARCH_API_KEY`. (`CONTENTPAYS_FOUNDER_EMAIL` and `PRODUCTWORKS_TASKS_*` / `PRODUCTWORKS_WORKER_*` are SET.)
  - **West2 (`us-west2`):** `0` Cloud Run services in `studio-6594275665-9cb0f` (`ais-dev-wqabw2zr6tsvgudvy34ugu` not found in project; lives in external GAS sandbox).
  - **`KI-001` Routing Verified Safe:** `threadsworks.com` DNS (`216.239.32/34/36/38.21`) + live HTTP parity confirm direct Cloud Run mapping to West1 `threadsworks` (`studio-6594275665-9cb0f.web.app` returns `404` via Fastly CDN). `firebase.json` still holds stale `us-west2` rewrite (do not run `firebase deploy --only hosting` before cleanup).
  - **Automated Preview Capability (`contentpaysus-deployer`):** Holds `run.services.create/update/get/list/getIamPolicy`, `run.revisions.get`, `iam.serviceAccounts.actAs` on `509495617419-compute@developer.gserviceaccount.com`, and Artifact Registry push. Lacks `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`. Can deploy `--no-traffic --tag=preview` candidate revisions to `threadsworks` (`us-west1`) automatically today, or update a pre-created preview service.
- **Deployment Status:** Artifact published and infrastructure findings documented; zero production traffic modified. Ready for preview deployment decision.

---

## Session 5 — 2026-12-01 (Google Antigravity — Automated Preview Deployment & Release Pipeline)

### Summary
- **Founder Decision Executed:** Option A — zero-production-traffic tagged preview revision on existing West1 `threadsworks` Cloud Run service.
- **Pipeline Delivered & Merged (`PR #104` `66c6215`, `PR #105` `ac082c4`):**
  - `.github/workflows/cloud-run-preview-deploy.yml` (reusable `workflow_dispatch` + `workflow_call`): WIF auth, `main` ancestor + passing CI check, Artifact Registry tag-to-digest & OCI index→`linux/amd64` child manifest verification, automatic rollback target capture, authoritative Firebase Auth `testIamPermissions` check, `--no-traffic --tag=preview --timeout=1800`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`, `THREADSWORKS_COMMIT_SHA`, post-deploy traffic isolation assertion, and 16-check smoke suite.
  - `scripts/verify-preview-release.mjs` + `tests/previewReleaseVerification.test.ts` (**420 / 420** offline tests + lint + build PASS).
  - `.github/workflows/cloud-run-production-promote.yml` (manual approval only; **not executed**): `environment: production` + typed `PROMOTE_TO_PRODUCTION` / `ROLLBACK_PRODUCTION`, zero container rebuild, automatic removal of preview-only `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` on health-checked `prod-candidate` before shifting 100% traffic, live `https://threadsworks.com/api/health` verification, and 1-command rollback.
- **Live Preview Deployment Executed (`Cloud Run preview deploy`, Run `46761282870` — PASS in 35s):**
  - **Preview URL:** `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`tag: preview`, **`0%` production traffic**)
  - **Preview Revision:** `threadsworks-00292-rud` (`Ready=True`, `timeout=1800s`, 32 env vars preserved, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)
  - **Production Rollback Target (Unchanged, 100% traffic):** `threadsworks-00290-rl4`
  - **Image Digest:** OCI Index `sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6` → cryptographically verified `linux/amd64` child `sha256:45b5fcb7444cbe875687398d4c8a44a078ec62fb124ba8804715962df28d246c` (`source_commit=bd92cb0a684e14757307e92d127343d9aaa83815`)
  - **Phase 3 Owner UID Check:** Authoritative `testIamPermissions` confirmed `contentpaysus-deployer` lacks `firebaseauth.users.get` and `firebaseauth.configs.get` (`granted=[]`); `CONTENTPAYS_FOUNDER_UID` was not guessed and requires a single founder Console update.
  - **Phase 4 Smoke Verification:** **16 / 16 PASS** (health & runtime identity, frontend routes, auth guards, billing catalog, structured error redaction, scheduling route auth, generation job validation, ProductWorks status & worker auth, StoreWorks marketplace live Firestore read, and unchanged production `/api/health`).
- **Deployment Status:** Preview live and smoke-verified (L4 unauthenticated/read-only PASS); production traffic untouched (100% on `threadsworks-00290-rl4`). Ready for founder `CONTENTPAYS_FOUNDER_UID` + authenticated preview QA → founder-approved production promotion.

---

## Session 6 — 2026-12-01 (Google Antigravity — Permanent Resolution of Live 7-Post Generation Timeout)

### Triggering Live Preview Failure
- **Error:** `HTTP 504`, `TimeoutError`, `Stage: network_request`, `"No server response after 260 seconds"` at `2026-12-01T23:28:11.647Z` on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`.
- **Cloud Logging IAM Finding:** `contentpaysus-deployer` lacks `logging.logEntries.list` (`PERMISSION_DENIED` on `gcloud logging read`), so raw Cloud Logging entries for `2026-12-01T23:28:11.647Z` could not be fetched from CI and remain viewable only in GCP Console Cloud Logging.

### Root Cause Analysis (Code & Cloud Run Lifecycle Trace)
1. **Primary Root Cause — Cloud Run Request-Based CPU Throttling Starvation:** `POST /api/generate-posts-jobs` returned `202 Accepted` immediately while running the entire 7-post `executeBatchGenerationCore` in an unawaited post-response `void (async () => ...)()` closure. Under Cloud Run's default request-based CPU allocation (`cpu-throttling: true`), Cloud Run throttles CPU to near-0% the instant the `202` response finishes, starving all 4 chunks between tiny 5ms `GET` poll requests until the client hit its 260s timer.
2. **Secondary Root Cause — Multi-Instance Stale In-Memory Cache Split-Brain:** `ContentGenerationJobStore.getJobAsync()` returned cached in-memory `status: "running"` records forever without refreshing from Firestore when Instance B served `GET` polls for a job running on Instance A.
3. **Tertiary Root Causes — Uncheckpointed Monolithic Execution, Hidden Partial Progress & Rigid 260s Client Kill-Switch:** Chunks were never durably checkpointed to Firestore, `contentGenerationClient.ts` ignored `partialPosts` during polling, and `ContentEngineView.tsx` enforced a rigid 260s global `AbortController` kill-switch that aborted actively progressing jobs and masked underlying server diagnostics.

### Permanent Architectural Fix (`PR #107` — `main` @ `a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6`)
- **`server/contentBatchContract.ts`:** Added per-chunk durable step budgets (`chunkStepBudgetMs`: 55s for 1-post / 75s for 2-post chunks, `durableWriterCallTimeoutMs`, `durableSingleSlotCallTimeoutMs`, `durableReviewCallTimeoutMs`, `durableRepairCallTimeoutMs`).
- **`server/contentGenerationJobs.ts`:** Added `stepMode: "durable_chunked" | "background"`, server-only Firestore-persisted `executionState` (stripped from `toPublicResponse()`), synchronous `persistJobNow()` before `202`, fresh cross-instance Firestore reads in `getJobAsync()`, transactional `acquireAdvanceLease(jobId, owner, 90_000)`, `checkpointAdvanceStep()`, `releaseAdvanceLease()`, `cancelJobAsync()`, and single-consume `consumeLimitHandle()` across memory + Firestore.
- **`server.ts`:** Eliminated post-`202` fire-and-forget generation. `POST /api/generate-posts-jobs` validates, deduplicates via `idempotencyKey`, reserves quota once, persists durable execution state, and immediately returns `202 Accepted` (`stepMode: "durable_chunked"`). Added `POST /api/generate-posts-jobs/:jobId/advance` + `executeDurableGenerationStep()`, executing exactly **one chunk (`<= 2` posts)** per active unthrottled Cloud Run HTTP request with Creator Context, `writeValidatedChunk`, editorial review/repair/replacement, split recovery, atomic Firestore checkpointing, incremental `partialPosts`, and single-commit/single-release quota accounting.
- **`src/lib/contentGenerationClient.ts` & `src/components/ContentEngineView.tsx`:** Implemented `driveDurableChunkedJob()` advancing one chunk at a time (`stepTimeoutMs: 95_000`), streaming `meta.partialPosts` live into the feed after every chunk, reconnecting via `GET` on transient 504/network drops without duplicating quota or losing saved drafts, resuming `durable_chunked` jobs across refreshes, and replacing the rigid 260s global kill-switch with progress-aware stall detection (`180s` stall limit + `timeoutSource: "durable_step_stall"` diagnostics).
- **`tests/durableChunkedGeneration.test.ts`:** Added 5 regression tests covering 1, 4, and 7-post durable chunked runs, cross-instance lease/cache freshness, single-consume quota, transient 504 mid-batch recovery, refresh resume with partial failure, stall diagnostics, and server route invariants.

### Validation & Release Evidence
- **Local Validation (`THREADSWORKS_TEST_OFFLINE=1 npm run validate && node --check dist/server.cjs`):** **PASS** (`tsc --noEmit` 0 errors, `test:auth` 23/23, `test:voice` 13/13, `npm test` **425 / 425 PASS**, Vite + 16 prerendered pages + `dist/server.cjs` verified).
- **GitHub Actions CI:** PR #107 (`46773013492`) **PASS (1m30s)**; `push` to `main` (`46773324500`) **PASS**.
- **Published Release Image (`Cloud Run release image`, Run `46773328458` — PASS):**
  - OCI Index: `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:70ea43201a4024f23a3ba07ff7e7eb6c5e01de6df8ec2ddf7be053c194c18efb`
  - Resolved `linux/amd64` child: `sha256:58b6ff3f54b1d06f67ce8e483b9b3d0a3b35a10ee6b83ba1132860af60e42fcf`
- **Zero-Traffic Preview Deploy (`Cloud Run preview deploy`, Run `46774202755` — PASS in 1m7s):**
  - **Preview URL:** `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`tag: preview`, **`0%` production traffic**)
  - **Preview Revision:** **`threadsworks-00296-nur`** (`Ready=True`, `timeout=1800s`, 33 env vars preserved including **`CONTENTPAYS_FOUNDER_EMAIL=SET` & `CONTENTPAYS_FOUNDER_UID=SET`**, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)
  - **Production Rollback Target (Unchanged, 100% traffic):** **`threadsworks-00290-rl4`**
  - **Live Verification:** **16 / 16** smoke checks PASS + direct live `GET /api/health` (`revision: threadsworks-00296-nur`, `commitSha: a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6`) + direct live `POST /api/generate-posts-jobs/job_12345678_smoke/advance` (`404` structured JSON, confirming `/advance` route live).
- **Remaining Verification:** Authenticated founder live test of 1, 4, and 7-post generation (and 1/4-part scheduling) on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, followed by founder-approved production promotion (`target_revision: threadsworks-00296-nur`).

---

## Session 7 — 2026-12-01 (Google Antigravity — Prompt 08: StoreWorks Connected Digital Marketplace)

### Summary
- **Branch:** `feat/connected-digital-marketplace` (based on `main` @ `577fd24`)
- **Account Integration:** Upgraded `server/freeMarketplace.ts` with `deriveAccountPublicDefaults()` reading verified Firebase Auth (`displayName`, `photoURL`), `business_profiles/{uid}__primary`, `users/{uid}`, and `connections/{uid}` (Threads handle) to auto-populate public creator profiles (`GET /me/profile`, `POST /me/profile/sync`, `PUT /me/profile`, `POST /me/profile/avatar`) while strictly stripping private account fields (`email`, `uid`, billing/Stripe IDs).
- **ProductWorks Direct Import:** Added `GET /me/productworks/eligible` and `POST /me/productworks/import` reusing `server/productworksService.ts` (`getProduct`, `createProductExport`) for PDF, DOCX, Markdown, and JSON exports. Preserves original ProductWorks projects and immutable version history, isolates exported files into `marketplace/` storage keys, prevents duplicate listings (`409 DUPLICATE_PRODUCT_LISTING`) with optional in-place updates (`updateExisting: true`), and requires explicit `publicationConfirmed` consent before public publishing. Added direct **"Publish to Marketplace"** links in `FinishStageView.tsx` and `MyProductsView.tsx`.
- **Publishing, Discovery, Storefronts & My Products Dashboard:** Added full `draft` / `published` / `unpublished` lifecycle (`PATCH /me/listings/:id`), cover image uploads (`POST /me/listings/:id/cover`, magic-byte validated PNG/JPEG/WebP <= 5 MB), dedicated public product detail pages (`/marketplace/products/:id`), public creator storefronts (`/marketplace/creators/:id`), My Products dashboard (`/marketplace/my-products`), real atomic download counting (`FieldValue.increment(1)`), and per-user/IP rate limiting (`429`) + structured error logging.
- **ThreadsWorks Promotional Handoff:** Created `src/lib/marketplacePromoHandoff.ts` and wired `ContentEngineView.tsx` to hydrate product title, description, target audience, and public listing URL into the existing durable chunked Content Engine (never auto-publishing; PR #107 untouched).
- **Complete Visual Redesign:** Wrapped `/marketplace` in global `ThemeProvider` (`src/main.tsx`), fixing the root cause of invisible light-mode inputs (`bg-zinc-900 text-white` rendered in `:root` light mode where `--zinc-900` is `#f1f5f9`), and rebuilt all views (`MarketplaceShell.tsx`, `marketplaceStyles.tsx`, `MarketplaceProductCard.tsx`, `MarketplaceDiscoveryView.tsx`, `MarketplaceProductDetailView.tsx`, `CreatorStorefrontView.tsx`, `MyProductsDashboardView.tsx`, `PublishAndImportView.tsx`, `FreeMarketplace.tsx`) using explicit WCAG-compliant Light/Dark ThreadsWorks design tokens and native navigation.
- **Validation (Level 1–2):** `npm run lint` PASS (0 errors), `npm run test:auth` **23/23 PASS**, `npm run test:voice` **13/13 PASS**, `THREADSWORKS_TEST_OFFLINE=1 npm test` **432 / 432 PASS** (including 9 end-to-end StoreWorks connected marketplace & security tests in `tests/freeMarketplace.test.ts`), `npm run build` + `node --check dist/server.cjs` PASS (2,450 modules, 16 prerendered pages).
- **Release Strategy:** Merged as **PR #109** (`b8154fe`). Per founder instructions, production traffic remained unchanged pending Prompt 09 consolidation.

---

## Session 8 — 2026-12-01 (Google Antigravity — Prompt 09: Unified App Hub & Application Experience)

### Summary
- **Branch:** `feat/unified-app-hub` (based on `main` @ `b8154fe`, preserving PR #107 durable 7-post generation & PR #109 StoreWorks Connected Digital Marketplace)
- **Unified App Hub Architecture & Centralized Registry:**
  - Created `src/data/appHubRegistry.ts` as single source of truth (`APP_HUB_REGISTRY`: **35** canonical unique entries deriving all **21** specialized apps dynamically from `CONTENT_PAYS_US_APPS` + 7 Quick Access + 7 Core Tools with `topic-sniper` deduplicated into Core Tools, dynamic counts via `getAppHubInventoryStats()`, zero duplicate IDs, and zero fake placeholder apps — `CRMWorks` maps via search to `SalesWorks` CRM and `IntelligenceWorks` maps to `Memory`/`Project Z`).
  - Built deterministic outcome-aware global search (`searchAppHubEntries`) supporting all creator goal queries (`"Create a product"`, `"Write a post"`, `"Find customers"`, `"Schedule content"`, `"Make my first sale"`, `"Affiliate marketing"`, `"Reply to posts"`).
  - Created `src/lib/appHubPreferences.ts` for lightweight per-UID `localStorage` Favorites, Recently Used, and Collapsible section state with stale ID pruning (zero new DB collections).
- **Mobile-First Creator OS Interface & Consolidation:**
  - Built `src/components/apphub/AppHubLauncher.tsx`, `AppHubIconTile.tsx`, `AppHubDetailSheet.tsx`, and `AppHubSettingsPanel.tsx` (compact Creator OS header, Light/Dark toggle, Settings shortcut, `"App Hub"` heading, `"Everything you need to build your creator business."`, featured **First Sale Engine** card `"Turn your knowledge into income."`, 3-column mobile / up to 6-column desktop icon grids across 5 collapsible categories, detail sheet with full descriptions/outputs/connected apps).
  - Upgraded `ContentPaysUsUnifiedWorkspace.tsx` to fetch server-authoritative entitlements via `fetchCommerceEntitlements()` (Founder `isOwner` and Bundle subscribers never see locks or upgrade nagging), host in-hub `PartnerHubView`, `PostResponder` (preserving screenshot support), `TheMessenger`, and consolidated `AppHubSettingsPanel` (Account, Meta Threads connection via `useOptionalThreadsConnection()`, Light/Dark appearance via `useOptionalTheme()`, Membership summary, Sign Out), and open StoreWorks directly at `/marketplace`.
  - Removed duplicate legacy Command Center grids & `creatorAppsList` from `DashboardView.tsx`, renamed `Workspace` → `App Hub` and `How To Start` → `Start` across `TopNav.tsx`, `MobileBottomNav.tsx`, and `MarketplaceShell.tsx`, preserved all legacy routes (`/workspace`, `/apps`, `/dashboard`, `/partner`, `/how-to-start`, `/marketplace`) alongside canonical routes (`/app-hub`, `/start`, `/share-earn`, `/post-responder`, `/messenger`), and replaced all user-facing `"Manuscripts"` wording with `"Posts"` (`DashboardView.tsx`, `LegalModals.tsx`).
- **Validation (Level 1–2):** `npm run lint` PASS (0 errors), `npm run test:auth` **23/23 PASS**, `npm run test:voice` **13/13 PASS**, `THREADSWORKS_TEST_OFFLINE=1 npm test` **441 / 441 PASS** (including 9 comprehensive tests in `tests/appHub.test.ts`), `npm run build` + `node --check dist/server.cjs` PASS (2,456 modules, 16 static SEO pages).
- **Consolidated Release Preparation:** Merged as **PR #110** (`7e21a24`). Consolidated immutable image (`46784399500`, `sha256:669ddab6...`) and zero-traffic preview (`46785173555`, `threadsworks-00297-quc`, 16/16 smoke PASS) executed cleanly.

---

## Session 9 — 2026-12-01 (Google Antigravity — Prompt 10: Consolidated Production Release)

### Release Execution Summary
- **Authorization:** Founder-authorized consolidated production release containing Prompts 07 (PR #107), 08 (PR #109), and 09 (PR #110).
- **Source Commit (`main`):** `7e21a24152a1e6c88757247f3d02ace2a95644fa`
- **Immutable Image Digest (Zero Rebuild):**
  - OCI Index: `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:669ddab61d6304c194aeee1ff3a676268b07e180c338169f9ec824715aa2dc6b`
  - Resolved `linux/amd64` Active Revision Digest: `sha256:ffc3f3c62e696d81fe5487467cfe49339179e3efa8de0ebb4410e70f9ea0ed1d`
- **Promotion Workflow (`Cloud Run production promote and rollback`, Run `46785679891` — PASS in 35s):**
  - Input: `action=promote`, `target_revision=threadsworks-00297-quc`, `confirm_action=PROMOTE_TO_PRODUCTION`
  - Promoted to active production revision **`threadsworks-00298-how`** (`100%` normal production traffic on `https://threadsworks.com`, `timeout=1800s`, `--remove-env-vars=THREADSWORKS_DISABLE_BACKGROUND_WORKERS`).
  - Preserved previous production revision **`threadsworks-00290-rl4`** as instant rollback target (`action=rollback`, `target_revision=threadsworks-00290-rl4`, `confirm_action=ROLLBACK_PRODUCTION`).
- **Post-Promotion Verification:**
  - `Cloud Run release inspection` (Run `46785844822` — PASS): Confirmed `100%` traffic on `threadsworks-00298-how`, `0%` on `threadsworks-00297-quc` (`preview`), `timeout=1800s`, `32` env vars preserved (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`, live Stripe/Gemini/Meta/ProductWorks vars), and `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent (production workers enabled).
  - Live non-destructive production smoke suite on `https://threadsworks.com`: **26 / 26 PASS** (`/api/health` identity match, 14 frontend/App Hub/StoreWorks routes, live billing config `mode=live`, live Firestore marketplace listings read, 7 auth guards + `/advance` route, structured error JSON redaction).
- **Pending Verification:** Authenticated founder live acceptance testing (one test at a time with ChatGPT) before claiming full Level 5/6 production readiness.

---

## Session 10 — 2026-12-01 (Google Antigravity — Prompt 11: Responsive Header, Reusable Layout Audit, 35 Canonical URLs & Generation Performance Optimization)

### Summary
- **Founder Live Baseline Confirmed on `threadsworks-00298-how` (`threadsworks.com`):** 1 post OK, 4 posts OK (slow), 7 posts OK in **100 seconds**, Calendar scheduling OK, ProductWorks download OK.
- **1. PR #112 Merged (`209a960`, CI Run `46807297202` PASS):** Merged shared `ResponsiveBrandHeader` (2-row mobile / 1-row desktop App Hub header, shortened `"Search apps or goals"` mobile search placeholder, global `TopNav` & `MarketplaceShell` overflow fixes).
- **2. PR #113 Merged (`c543fe1`, CI Run `46815489943` PASS):**
  - Saved reusable headless Chromium CDP responsive layout audit at `scripts/verify-responsive-layout.ts` (`npm run test:layout`) verifying **56 / 56** cases across 7 widths (`320, 375, 390, 430, 768, 1024, 1440`) × 3 membership states × 2 themes on App Hub + TopNav + StoreWorks MarketplaceShell.
  - Completed **35 unique, clean, path-based canonical URLs** across all 35 registered apps & tools in `APP_HUB_REGISTRY` + centralized `src/lib/appHubRouting.ts`, emitting unique `<title>`, `<meta name="description">`, OG/Twitter tags, and `<link rel="canonical">`, individual `PageShareButton` links, backward-compatible legacy route/query/hash aliases, account-switch URL reset, and full direct-navigation/auth/membership validation (`tests/appHubCanonicalRouting.test.ts`, 449/449 PASS).
- **3. Generation Performance Optimization (`perf/prompt11-generation-performance-optimization`):**
  - **Parallel Wave Execution (`durableWaveConcurrency = 2`, `planDurableWaveChunks`):** Cuts 4-post runs from 2 sequential waves → **1 parallel wave** (`[[1, 2], [3, 4]]`) and 7-post runs from 4 sequential waves → **2 parallel waves** (`[[1, 2], [3, 4]]` then `[[5, 6], [7]]`) inside active unthrottled Cloud Run `/advance` requests, with deterministic cross-wave duplicate-hook guard (`checkDraftNovelty`), exact slot ordering, split recovery, partial preservation, and single-consume quota.
  - **Per-Job Bounded Context Cache (`PreparedJobContextCache`):** Eliminates repeated multi-collection Firestore context & intelligence reads on Wave 2+ (0ms context fetch on warm instances, transparent cold-instance fallback, immediate eviction on completion/failure/cancel).
  - **Compact Review Payloads (`buildCompactReviewAssignment`):** Reduces editorial review payload size by **≥40%** while preserving 100% of verified grounding facts and hard policy rules.
  - **Parallel Failing-Slot Repair & Batched Revalidation (`writeValidatedChunk`):** Repairs/replaces multiple independent failing slots concurrently and revalidates in a single batched `reviewDrafts` call.
  - **Light Fallback Thinking Budget & Stage Telemetry:** Sets `thinkingBudget: 0` on `LEVEL_1_LIGHT` Gemini 2.5 fallbacks and records structured non-secret `stageTimings` (`waveCount`, `parallelWaves`, `contextCacheHits`, `resolveContextMs`, `writerMs`, `reviewMs`, `repairMs`, `checkpointMs`).
  - **Calibrated Benchmark & Regression Tests (`tests/generationPerformanceProfile.test.ts`):** Verified **456 / 456** tests PASS, **56 / 56** layout audit PASS, ≥45% faster 4-post & 7-post latency targeting **5–15s** (1 post), **15–30s** (4 posts), and **30–60s** (7 posts).
- **Consolidated Production Promotion (Authorized):**
  - **Source Commit (`main`):** `f721e7b9ea556257a973e34ee12cd3ad7afe1f43` (PR #112 + PR #113 + PR #114)
  - **Immutable Image Digest (Zero Rebuild):** OCI `sha256:cb4c09fdc360dc03569bd264fa689cedc7d247b5639ce7abe17269734074aafe` → `linux/amd64` `sha256:f869af9b5b111d132140d5e080ffd31c6eaa85d374ac0abe914e507c194984ce` (`cloud-run-build.yml` Run `46818056162`)
  - **Preview Verified (`46818656654`):** `threadsworks-00300-zul` (`0%` traffic, **16 / 16** smoke PASS)
  - **Production Promotion (`46820039000` — PASS in 29s):** Promoted `threadsworks-00300-zul` → **`threadsworks-00301-biq`** (`100%` production traffic on `https://threadsworks.com`, `timeout=1800s`, background workers re-enabled, instant rollback preserved on **`threadsworks-00298-how`**).
  - **Post-Promotion Inspection (`46820160090` — PASS):** Confirmed `100%` traffic on `threadsworks-00301-biq`, `timeoutSeconds=1800`, all `32` env vars preserved (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`), `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent.
  - **Live Non-Destructive Production Smoke Suite (`https://threadsworks.com`):** **44 / 44 PASS** (`/api/health` identity match, 31 HTML routes including canonical URLs across all 5 OS sections, live Stripe billing `mode=live` 5 plans, live Firestore marketplace read `items=4`, 7 auth guards, generation request validation, `/advance` route mounted, structured redacted JSON errors).

---

## Session 11 — 2026-12-01 (Google Antigravity — Prompt 12: Intelligent Scheduling & Approved Success Roadmap V2.0)

### Summary
- **Root Cause Audit (3 Reported Production Bugs — `KI-016`):**
  1. *Auto-schedule after generation only saved drafts:* `ContentEngineView.tsx` enforced a hidden blocking `"Preview available slots"` check, ran scheduling solely on the client after generation finished (invisible to durable job recovery), and aborted all scheduling whenever a 20-minute boundary ticked during a 30–100s generation run (`slot.scheduledFor !== approvedPreview.times[index]`).
  2. *Schedule All to Calendar appeared stale/nonfunctional:* `BulkSchedulePanel.tsx` never synced `selected` when drafts updated, rejected local-only IDs instead of resolving them, rejected Confirm on preview drift, and hid outside `stageFilter === "Draft"`; `AddAllToCalendarModal.tsx` ran N sequential HTTP calls, rendered gap-mode success inside the red error banner, and disabled its main submit button in gap mode; `ContentEngineView.tsx` displayed total batch length instead of remaining unscheduled count.
  3. *Daily Content Plan disconnected:* `DailyPlannerWorkspace.tsx` was a 39-line static read-only grid unaware of real Firestore reservations, membership daily limits, published/unavailable states, live refresh, or any Schedule All action.
- **Unified Server-Authoritative Scheduling Engine (`server/unifiedSchedulingService.ts`, `server/bulkScheduleRouter.ts`, `ADR-008`):**
  - Consolidated all scheduling (`auto_fill`, `bulk`, `weekly`) and live availability (`GET /api/posts/bulk-schedule/availability`) into one transactional engine using 20-minute gap slots (06:00–23:40 local time), DST-safe IANA timezone math (Spring Forward & Fall Back verified), server-authoritative membership limits (`Free` 5/day vs `Pro`/`ContentPaysBundle`/`Founder` up to Meta Threads 250/day ceiling), atomic `bulk_schedule_guards/{uid}` contention, idempotent `batchReceipts` replay, multipart thread preservation as single units, atomic persistent doc creation for generated/local drafts, and clean overflow draft saving with explicit explanations.
  - Connected automatic scheduling directly into durable generation (`POST /api/generate-posts-jobs` + `executeDurableGenerationStep` finalization + `ContentGenerationExecutionState.autoSchedule`) with non-blocking error recovery so generated posts are never lost and browser-closed/refreshed runs recover both posts and scheduling outcomes.
  - Added privacy-safe scheduling telemetry (`users/{uid}/telemetry/scheduling_metrics`) separating measured scheduling duration (`measuredSchedulingDurationMsTotal`, `measuredWorkflowSecondsSaved: null`) from heuristic time-savings estimates (`estimatedWorkflowSecondsSavedTotal`, `timeSavingsBasis: "estimate"`), ready for Prompt 15 (First Sale Engine & Success Score).
  - Reconciled legacy `"1-post-per-hour"` docs against actual Meta Threads 250/day API ceiling and 20-minute gap slots (`docs/DECISIONS.md` ADR-008, `docs/ARCHITECTURE.md`).
- **Frontend Consolidation (`src/lib/schedulingClient.ts`, `ContentEngineView.tsx`, `AddAllToCalendarModal.tsx`, `DailyPlannerWorkspace.tsx`, `BulkSchedulePanel.tsx`, `ContentLibraryWorkspace.tsx`, `CalendarView.tsx`):**
  - Removed blocking preview gate and fragile client scheduling loop; added non-blocking live availability pill, Light/Dark mobile-responsive Auto-Schedule Completion Summary (`"7 posts created. 5 scheduled. 2 saved as drafts."`, scheduled times, overflow reasons, View Calendar, View Remaining Drafts, Retry), live `CONTENT_UPDATED_EVENT` refresh, and working Schedule All across Content Engine, Content Library, Daily Plan, and Weekly Plan.
- **Permanent Roadmap V2.0 Saved:** Created `docs/SUCCESS_ROADMAP.md` (Prompts 12–31, product strategy, mission, 11 principles, `MASTER_BACKLOG.md` mapping) and referenced it in `AGENTS.md` and `docs/NEXT_SESSION.md`.
- **Validation Performed (Level 1 + Level 2):**
  - `npm run lint`: **PASS** (`tsc --noEmit` 0 errors)
  - `npm run test:auth`: **23 / 23 PASS**
  - `npm run test:voice`: **13 / 13 PASS**
  - `THREADSWORKS_TEST_OFFLINE=1 npm test`: **470 / 470 PASS** (including **14 / 14** new regression tests in `tests/intelligentScheduling.test.ts`, plus all Prompt 11 performance & legacy scheduling tests preserved)
  - `npm run build && node --check dist/server.cjs`: **PASS** (2,457 Vite modules, 16 SEO pages, `dist/server.cjs` verified)
  - `npm run test:layout`: **56 / 56 PASS** (headless Chromium CDP across 7 widths × 3 membership states × 2 themes)
- **Production Safety:** Live production **`threadsworks-00301-biq`** remains untouched at 100% traffic (`https://threadsworks.com`) and preserved as the rollback target pending explicit founder authorization after preview verification.

---

## Session 12 — 2026-12-02 (Google Antigravity — Prompt 12 Pre-Promotion Hardening, Zero-Rebuild Production Release & Roadmap Sync)

### Summary
- **Pre-Promotion Safety Audit & Hardening (`PR #117` — `main` @ `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`):**
  - Before promoting initial preview `threadsworks-00303-rol` (`77946b1`), an independent safety audit identified 4 gaps; promotion was held and all 4 were closed in **PR #117** (`f5f2655`):
    1. **Rolling 24-Hour Multipart Publish-Unit Ceiling:** Enforced Meta Threads' 250 publish-units / rolling 24h limit across both published and scheduled posts (counting multipart thread replies as individual publish units) consistently across single-post and bulk/auto-fill scheduling in `server/unifiedSchedulingService.ts` and `server/bulkScheduleRouter.ts`.
    2. **Durable Finalization & Scheduling Resume:** Added `checkpointFinalizationProgress()` in `server/contentGenerationJobs.ts` and `server.ts` so interrupted runs after generation completion resume quota commit + auto-scheduling cleanly without duplicating drafts, reservations, or generation charges.
    3. **Measured vs Estimated Telemetry Separation:** Strictly separated measured scheduling execution time (`measuredSchedulingDurationMsTotal`, `measuredWorkflowSecondsSaved: null`) from heuristic time-savings estimates (`estimatedWorkflowSecondsSavedTotal`, `timeSavingsBasis: "estimate"`).
    4. **Roadmap Alignment Guard:** Verified `docs/SUCCESS_ROADMAP.md` aligns with founder-approved order (Prompt 15 = First Sale Engine & Success Score) and added regression coverage (`tests/intelligentScheduling.test.ts` **18 / 18 PASS**; full offline suite **474 / 474 PASS**; `npm run test:layout` **56 / 56 PASS**; CI Runs `46932037878`, `46932426600`, `46932641548` PASS).
- **CI Provenance Lookup Resilience (`PR #118` `09bbefa`, `PR #119` `a60922d`):**
  - Fixed `.github/workflows/cloud-run-preview-deploy.yml` CI provenance verification to fall back from GitHub's secondary `?head_sha=` / `?status=completed` filtered REST index (which experienced index lag) to unfiltered `/runs?per_page=50` with exact Python `head_sha` + `status == "completed"` + `conclusion == "success"` matching.
- **Hardened Release Artifact & Preview Verification:**
  - **Immutable Image (`cloud-run-build.yml`, Run `46932292582` @ `f5f2655`):** OCI `sha256:f88552e58c3c8f94b5ee31dbfac5bf8192832dad06777f7c3e17aa39f8f0359d` → `linux/amd64` `sha256:88f088c0fcff681fc3310b3b64e9f9523317194275ce9e63f800c61d7f125813`.
  - **Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `46933558864` — PASS in 56s):** **`threadsworks-00304-xuq`** (`0%` traffic, **16 / 16** smoke PASS).
- **Zero-Rebuild Production Promotion (Founder-Authorized):**
  - **Workflow Run:** `cloud-run-production-promote.yml` Run **`46933813345`** (`action=promote`, `target_revision=threadsworks-00304-xuq`, `confirm_action=PROMOTE_TO_PRODUCTION`) — **PASS in 28s** with zero container rebuild.
  - **Active Production Revision (`100%` traffic):** **`threadsworks-00305-fer`** (`https://threadsworks.com`, tag `prod-candidate`, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`).
  - **Previous Production / Instant Rollback Revision:** **`threadsworks-00301-biq`**.
- **Post-Promotion Verification:**
  - **Release Inspection (`cloud-run-release-inspection.yml`, Run `46933873065` — PASS in 27s):** Confirmed `100%` traffic on `threadsworks-00305-fer`, `0%` on `threadsworks-00304-xuq` (`preview`), `timeoutSeconds=1800`, all **32 production env vars preserved** (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`, live Stripe/Gemini/Meta/ProductWorks vars), and `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent (production background workers enabled).
  - **Live Non-Destructive Production Smoke Tests (`https://threadsworks.com`):** **34 / 34 PASS** (`scripts/verify-preview-release.mjs` 15/15 live production checks + 18 HTML & canonical routes + 3 additional scheduling/marketplace/shared-intelligence auth guards = all expected `200`/`401`/`400` responses with live Stripe `mode=live` 5 plans, live Firestore marketplace `items=5`, and redacted JSON errors).
- **Permanent Documentation & Approved Roadmap Sync:**
  - Aligned `docs/SUCCESS_ROADMAP.md` (without reordering the approved sequence) to confirm: **Prompt 13** Marketplace Improvements, **Prompt 14** Shared Intelligence & Memory, **Prompt 15** First Sale Engine & Success Score, **Prompt 16** OfferWorks & SalesWorks, and **Prompt 17** Paid Marketplace & DeliveryWorks.
  - Updated `docs/CURRENT_STATE.md`, `docs/NEXT_SESSION.md`, `docs/COMPLETED_TASKS.md`, `docs/KNOWN_ISSUES.md`, and `docs/DEVELOPMENT_LOG.md`.
- **Next Gate:** Awaiting authenticated Level 5/6 founder QA on `https://threadsworks.com` and complete founder development instructions before starting Prompt 13.

---

## Session 13 — 2026-12-03 (Google Antigravity — Prompt 13: StoreWorks Marketplace Improvements & Approved Roadmap V2.1)

### Summary
- **Critical Production Bug Root Causes Resolved (`KI-017`):**
  1. *Description Validation Failure (`"Check the title, category, description, and file."`):* `server/freeMarketplace.ts` hard-capped descriptions at raw UTF-16 `2,000` chars (which also drifted under multipart `\r\n` expansion vs browser `<textarea maxLength={2000}>`) and lumped title, category, description, and file into a single generic 400 error.
  2. *PDF `0 KB` Display Bug:* `PublishAndImportView.tsx` preview used `uploadFile?.size || 0` (rendering `0 KB` in ProductWorks mode), `POST /listings` stored client-reported `upload.size` without signature checks, and legacy zero-byte Firestore docs never repaired `bytes` from stored object metadata.
  3. *Clipped `Publish & Import` Mobile Button:* `MarketplaceShell.tsx` rendered 4 `whitespace-nowrap` links inside an `overflow-x-auto` row without reusing `ResponsiveBrandHeader`, clipping `Publish & Import` at the right viewport edge on mobile widths.
- **Delivered Capabilities (`PR #122` — `main` @ `6a506a92652912e93e309fb3512d740379fdf2e8`):**
  - **10,000-Char Unicode & XSS-Safe Rich Text (`src/lib/marketplaceText.ts`, `SafeRichText.tsx`):** Consistent `Intl.Segmenter` grapheme counting + `\r\n`→`\n` normalization across client and server; supports emojis (including ZWJ sequences), `™ © ®`, currency, arrows, math, accented & international scripts, curly quotes, headings, bold, italic, bullets, numbered lists, line breaks, and safe `https://` links; strips malicious HTML/scripts/event handlers/unsafe URIs with zero `dangerouslySetInnerHTML`; field-specific validation errors + automatic scroll/focus + full input preservation.
  - **Connected Short + Full Descriptions (`POST /me/short-description`):** Auto-derived 240-char mobile card summary + optional AI generation reusing `server/geminiClient.ts` (`LEVEL_1_LIGHT`) with deterministic fallback, never overwriting manual edits, fully backward-compatible with older listings.
  - **Standardized 1600×1000 (16:10) Covers (`CoverImageStudio.tsx`, `marketplaceStyles.tsx`, `server/marketplaceMediaAndFiles.ts`):** Fit (preserve full artwork with safe margins) & Fill (edge-to-edge) modes, focal X/Y sliders, live safe-margin guide, PNG/JPEG/WebP dimension inspection, zero badges embedded onto artwork, and cover replacement without recreating listings.
  - **File Upload & Metadata Reliability (`POST /me/uploads`, `server/marketplaceMediaAndFiles.ts`):** Magic-byte file signature checks (`%PDF-`, ZIP/DOCX `PK`, non-binary UTF-8 text), exact stored `buffer.length`, SHA-256, lazy `0 KB` metadata repair from object storage, XHR upload progress bar, persistent staged uploads so retries never re-upload files, and idempotent publication (`requestId`).
  - **Mobile UX, Storefronts, Discovery, Measured Analytics & Moderation:** Reused `ResponsiveBrandHeader` with unclipped wrapping sub-nav in `MarketplaceShell`; creator storefront category filters & real download stats; deterministic `relatedListings` & `moreFromCreator`; bot-filtered deduplicated `views`/`downloads`/`shares`/`storefrontVisits`/`promoHandoffs` synced to `users/{uid}/telemetry/marketplace_metrics` for Prompt 15; minimal reporting (`POST /listings/:id/report`, rate-limited, duplicate-blocked, never auto-removing) + server-authoritative admin moderation queue (`hasOwnerEntitlement`); enriched `Promote in ThreadsWorks` payload.
  - **Approved Roadmap V2.1 (`docs/SUCCESS_ROADMAP.md`):** Updated with expanded Prompt 13 scope while preserving the exact Prompts 12–31 order and mission (`1,000 creators. 1,000 first sales.`).
- **Validation & Preview Delivery:**
  - Local: `npm run lint` PASS (0 errors), `test:auth` **23/23**, `test:voice` **13/13**, `THREADSWORKS_TEST_OFFLINE=1 npm test` **480/480 PASS**, `npm run build && node --check dist/server.cjs` PASS, `npm run test:layout` **56/56 PASS** (explicitly verifying StoreWorks `Publish & Import` unclipped across 320–1440px × Light/Dark).
  - CI: PR #122 (`47064557113`) PASS + `main` push (`47064810898`) PASS.
  - Immutable Release Image (`cloud-run-build.yml`, Run `47064863398`): OCI `sha256:7f746f6769e15736642cf5d04e1c8a6f03a595fa0fe5ce135eaae33a2bc65cf5` (`linux/amd64`: `sha256:291924f0b1991526e0912e0d1593cc01cbeba7831765fea6e8256cd8d5252254`).
  - Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `47065855995` — PASS in 51s): **`threadsworks-00307-viw`** (`0%` prod traffic, `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, **16/16** smoke PASS + **5/5** live Firestore listings verified `zeroBytes: 0` & `withShortDesc: 5` + **5/5** new creator/moderation auth guards `401`).
  - **Production Untouched:** **`threadsworks-00305-fer`** confirmed active at `100%` traffic on `https://threadsworks.com` and preserved as rollback target pending explicit founder promotion approval.

---

## Session 14 — 2026-12-03 (Google Antigravity — Restricted `threadsworks-dev-bot` Identity, Preview/WIF Guards & Live Activation Verification)

### Summary
- **Dedicated Non-Admin Development Identity (`threadsworks-dev-bot`, `id: 364348556`):**
  - Confirmed Antigravity Desktop executes in a Google-managed remote Linux VM without platform caller-secret/OIDC injection; stopped before provisioning Cloud Run/Secret Manager broker infrastructure and retired unnecessary PR #125 after preserving its repository-list validation hardening (`6f61a03`) in `docs/roadmap-v2.1/OPERATIONS.md`.
  - Revoked founder (`henkedouglas1-star`) GitHub App authorization (`HTTP 401` verified) and reconnected Antigravity exclusively to `threadsworks-dev-bot` (`write` collaborator on `ThreadsWorks1.0` only; `admin: false`, `maintain: false`, `HTTP 403` on `branches/main/protection`, zero access to other founder repos, zero GCP/Firebase/Stripe/Gemini credentials in VM).
- **Preview Approval & WIF Workflow Hardening (`PR #126` — merged at `e434d81` via independent founder approval):**
  - Audited all 8 workflows in `.github/workflows/`; removed unused `workflow_call` from `cloud-run-preview-deploy.yml`; enforced `environment: preview` + `github.actor == 'henkedouglas1-star' && github.triggering_actor == 'henkedouglas1-star'` across `cloud-run-preview-deploy.yml`, `cloud-run-build.yml` (`publish`), `cloud-run-connection.yml`, and `cloud-run-release-inspection.yml`; added founder actor guard to `cloud-run-production-promote.yml` and `repair-lockfile.yml`; locked invariants in `tests/previewReleaseVerification.test.ts`.
  - Retired PR #124 (superseded by PR #126) and PR #125 (retired broker).
  - Verified live GitHub Environments: both `preview` and `production` enforce `henkedouglas1-star` required reviewer, `can_admins_bypass: false`, and explicit `main`-only deployment branch policy.
- **Live Activation Verifications Under `threadsworks-dev-bot`:**
  - **Stale-Approval Dismissal (PR #128, closed without merging):** Opened harmless smoke PR #128 (`smoke/stale-approval-dismissal-test`, commit `38bd46e9191c0b72d1333e83247f920c4c5f3efb`; `roadmap` PASS 7s, `validate` PASS 58s). `henkedouglas1-star` approved (`PRR_kwDOV5Jia88AAAABb6o8eA`, `reviewDecision: APPROVED`). `threadsworks-dev-bot` pushed follow-up commit `500ab8216d4cdce40e1a58e959c3436f71c6a8de`; GitHub automatically transitioned `PRR_kwDOV5Jia88AAAABb6o8eA` to `DISMISSED` and `reviewDecision` to `REVIEW_REQUIRED`. PR #128 was closed without merge and `smoke/stale-approval-dismissal-test` deleted.
  - **Identity Persistence, Stop Controls, Checkpoint Recovery & Duplicate Claim Prevention:** Verified `threadsworks-dev-bot` persisted across session restart and two clean clones; `controller.py` returned `disabled`, `--claim` exited `1` (`Claim refused: disabled`), `test_controller.py` **4/4 PASS**, `gh pr checks 126 --required` passed under `threadsworks-dev-bot`, Invocation #1 atomically created `38bd46e` via `--force-with-lease=<ref>:`, Invocation #2 competing duplicate claim (`fa8aae2`) was rejected by GitHub (`stale info`), and Invocation #2 recovered exact checkpoint `38bd46e`.
- **PR #127 Replacement & Continuous Sequential Development Upgrade:**
  - Merged `threadsworks-dev-bot`-authored PR #129 (`2ced6f9`) preserving all PR #127 evidence and recording PR #128 live stale-approval dismissal proof; closed PR #127 as superseded.
  - Adapted `scripts/roadmap/controller.py`, `docs/DEVELOPMENT_QUEUE.json`, `docs/MASTER_CONTROLLER.md`, `docs/roadmap-v2.1/OPERATIONS.md`, and added mobile dashboard `docs/roadmap-v2.1/PROGRESS.md` for continuous sequential development of Prompts 14–31 on isolated integration branch `roadmap/v2.1-integration` with release separation (Prompt 13 `engineering_complete`, `release_status: preview_ready`), frozen milestone PRs (`15, 17, 23, 28, 31`), atomic remote lock/stale-lease recovery (`roadmap/v2.1-lock`), bounded retries (`30/60/120s`, pause at 3), and dual emergency stops (`enabled: false` on `main` + 2-tap mobile `roadmap/v2.1-stop`). Merged in PR #130 (`90d469e`, **8/8** controller unit tests PASS).
  - **Google Cloud WIF & IAM Cloud Shell Evidence — FINAL VERDICT `PASS` (PR #131):** Verified `studio-6594275665-9cb0f` (`509495617419`): `projects/509495617419/locations/global/workloadIdentityPools/contentpaysus-github` (`ACTIVE`, `ContentPaysUs GitHub`) is the sole global Workload Identity Pool; `github-actions` is the sole provider (`https://token.actions.githubusercontent.com/`, `assertion.repository_id == '1469211243' && assertion.repository == 'henkedouglas1-star/ThreadsWorks1.0' && assertion.ref == 'refs/heads/main'`, repo ID `1469211243` live-verified via GitHub API); `contentpaysus-deployer` single `workloadIdentityUser` binding + `0` user-managed keys + `roles/run.developer`; project-only ancestry (no parent org/folder); zero Cloud IAM grants to `threadsworks-dev-bot`. Ready to merge PR #131 (`enabled: true`) and begin Prompts 14–31 on `roadmap/v2.1-integration`.
  - Production **`threadsworks-00305-fer`** remains untouched.

---

## Session 15 — 2026-12-03 (Continuous Sequential Execution — Milestone 14–15 on `roadmap/v2.1-integration`)

### Summary
- **Prompt 14 — Shared Intelligence & Memory (`engineering_complete`, commit `bc0f5c8`):**
  - Added versioned domain event contracts & redacted idempotent event service (`src/types/domainEvents.ts`, `server/domainEventService.ts`).
  - Built consent-aware deterministic 4-tier context resolver (`server/sharedIntelligenceResolver.ts`: `explicit_instruction > approved_project > approved_profile > default`), freshness classification, traceable `sourceIds`, prompt-injection neutralization (`<untrusted_creator_context>`), bounded character budgets, sensitive/inferred `pending_review` approval gating, and idempotent legacy `users/{uid}` backfill with dry-run & reversible snapshot rollback.
  - Wired `/api/intelligence/resolve`, `PATCH /api/intelligence/contributions/:id`, `GET/PUT /api/intelligence/consent`, `POST /api/intelligence/backfill`, and `GET /api/intelligence/events` in `server.ts`, plus full Consent/Review/Edit/Delete/Backfill controls in `SharedIntelligenceMemoryPanel` (`OperationalAppModules.tsx`) and privacy boundaries in `docs/SECURITY.md`.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **484/484 PASS** (`tests/sharedIntelligencePrompt14.test.ts` 4/4) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 15 — First Sale Engine & Success Score (`engineering_complete`):**
  - Built 5-stage First Sale journey (`foundation`, `build`, `attract`, `convert`, `operate`), versioned explainable Success Score rubric (`v1.0`, 0–100 separating verified vs self-reported points with zero follower/income prediction), compact 4-field baseline onboarding synced to Business Profile, skip/unskip/self-report overrides (strictly blocking fake/skipped `verified_first_sale`), weekly reviews, canonical `/apps/*` + Academy deep links, and ThreadsWorks/Marketplace draft handoffs (`server/firstSaleSuccessService.ts`, `server/ecosystemRoutes.ts`, `src/components/ecosystem/FirstSaleEnginePanel.tsx`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **487/487 PASS** (`tests/firstSaleEnginePrompt15.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Milestone 14–15 PR:** Frozen snapshot branch `roadmap/v2.1-milestone-15` opened for independent founder review and CI while `roadmap/v2.1-integration` continues consecutively to Prompt 16.





- **Prompt 16 — OfferWorks & SalesWorks (`engineering_complete`):**
  - Audited OfferWorks/SalesWorks & CRM aliases: confirmed single canonical customer/lead collection `crm_contacts` across CRM, GrowthWorks, AutomationWorks, and First Sale Engine (zero duplicate CRM collections).
  - Created `server/offerSalesService.ts` + `src/components/ecosystem/OfferWorksModule.tsx`, wired into `server/ecosystemRoutes.ts`, `src/components/contentpaysus/ContentPaysUsUnifiedWorkspace.tsx`, `src/components/ecosystem/OperationalAppModules.tsx`, and `src/types/domainEvents.ts`:
    - **OfferWorks:** Guided problem, audience, realistic outcome, honest evidence, positioning, offer scope, pricing rationale, objections; grounded editable AI/deterministic drafts rejecting fabricated proof or guaranteed-result claims; versioned `offerworks_offers` preserving immutable prior revision snapshots (`revisions[]`) + non-destructive restore; project/product association; validation checklist; copy/Markdown export; draft-only handoffs to ProductWorks, ThreadsWorks, and StoreWorks (`store_listings` created strictly with `status: "draft"`). Connected `offerworks_offers` into `/first-sale-status`.
    - **SalesWorks CRM:** Canonical 6-stage pipeline (`discovered`, `conversation`, `qualified`, `offer_sent`, `won`, `lost` + backward-compatible legacy aliases), consent/source tracking, privacy-minimized fields, follow-up due dates, outcomes, user-confirmed value (rejecting client `transaction_verified` spoofing with `403`), per-user contact deduplication, edit/archive/export, strict opt-out/suppression enforcement (`409 contact_suppressed`), draft-only contextual discovery/reply/follow-up drafts (`deliveryMode: "draft_only"`, `sent: false` — AI never sends messages), and strictly idempotent `sales.deal_won` milestone events.
  - Also isolated `scripts/roadmap/test_controller.py` state-machine fixture from live progressing `docs/DEVELOPMENT_QUEUE.json` (while preserving strict live queue validation) so Milestone PRs pass the `roadmap` CI job cleanly (`8/8 PASS`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **490/490 PASS** (`tests/offerSalesPrompt16.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS** · `test_controller.py` **8/8 PASS**.
- **Prompt 17 — Paid Marketplace & DeliveryWorks (`engineering_complete`, Milestone 16–17):**
  - Verified current official Stripe Connect documentation (`docs.stripe.com/connect/accounts`, `account-capabilities`, `destination-charges`): legacy `standard/express/custom` types are deprecated; implemented modern controller-based Connect capability tracking (`card_payments`, `transfers`, `chargesEnabled`, `payoutsEnabled`, `detailsSubmitted`, `requirementsCurrentlyDue`).
  - Created `server/paidMarketplaceService.ts`, `src/components/ecosystem/PaidMarketplacePanels.tsx`, `docs/PAID_MARKETPLACE_READINESS.md`, and wired raw-body webhook `POST /api/ecosystem/marketplace/paid/webhook` in `server.ts` plus StoreWorks/DeliveryWorks routes in `server/ecosystemRoutes.ts` and UI panels in `OperationalAppModules.tsx`:
    - Default-off server feature flags (`PAID_MARKETPLACE_CHECKOUT_ENABLED=false`, `PAID_MARKETPLACE_LIVE_APPROVED=false`) strictly block live money movement (`sk_live_*`) until separate founder approval and legal/tax review.
    - Server-authoritative paid checkout rejects client `priceCents`/`currency` overrides (`400`), stale listing versions/prices (`409`), self-purchases (`400`), and `$0` free listings (`400`, leaving `server/freeMarketplace.ts` completely untouched).
    - HMAC-SHA256 `Stripe-Signature` verification with replay window rejects forged/tampered webhooks (`400`), deduplicates by `event.id`, grants single idempotent entitlement only after confirmed payment, handles failed/expired sessions without access, revokes active entitlements on refund/dispute (including out-of-order tombstones), and stores zero card details.
    - DeliveryWorks buyer library exposes purchase history and short-lived HMAC-signed expiring download tokens (`60–900s`, re-verifying live entitlement status on every download, zero public paid URLs) + seller-isolated fulfillment & buyer support/refund workflow.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **493/493 PASS** (`tests/paidMarketplacePrompt17.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS** · `test_controller.py` **8/8 PASS**.
- **PR #135 & PR #134 Reconciliation (2026-12-03):**
  - Reconciled merged PR #135 (Meta Business Verification legal operator in footer/Privacy/Terms) cleanly into `roadmap/v2.1-integration` (`2d509fa`).
  - Independently audited PR #134 (`fix/core-threads-oauth-scopes`): confirmed `graph.threads.net/debug_token` + `TH|<APP_ID>|<APP_SECRET>` against official Meta Threads API docs; fixed callback open-redirect/unsigned-state (`sanitizeOAuthOrigin` + HMAC-SHA256 signed state) and Firestore dotted-key `.set({ merge: true })` bug (`tokenMetadata` nested map); reconciled `main` (PR #135); validated (`487/487` tests PASS, CI `validate` & `roadmap` PASS) and marked PR #134 ready for founder review (`416b532`).
- **Prompt 19 — FunnelWorks (`engineering_complete`):**
  - Created `server/funnelPagesService.ts`, `server/funnelPagesRoutes.ts`, `src/components/ecosystem/FunnelWorksModule.tsx`, mounted `/api/ecosystem/funnel-pages` (public) & `/api/ecosystem/funnels` (authenticated) in `server/ecosystemRoutes.ts`, and wired `case "funnelworks":` in `ContentPaysUsUnifiedWorkspace.tsx`:
    - Editable landing page, lead magnet, thank-you, and draft follow-up sequence templates with unique immutable slugs, revision history, XSS-safe sanitization, and mobile-friendly responsive HTML preview (`viewport`, `44px` touch targets, `16px` inputs).
    - Minimal consent-logged lead capture deduplicated into canonical `crm_contacts`, honeypot + per-visitor/per-page rate limits, owner-only lead isolation (`403`), permanent unsubscribe/suppression honored across resubmissions, honest disabled/test email provider status (`liveSendsEnabled: false`), and truthful stats (`pageViews: null`, `conversionRate: null`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **504/504 PASS** (`tests/funnelworksPrompt19.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 20 — Content Intelligence (`engineering_complete`):**
  - Created `server/contentIntelligenceService.ts`, mounted 4 authenticated routes in `server/ecosystemRoutes.ts` (`/content-intelligence/templates`, `/content-intelligence/campaigns`, `/content-intelligence/quality-feedback`, `/content-intelligence/campaigns/:id/image-attempt`):
    - Goal-driven weekly plans & reusable campaign templates with deterministic `idempotencyKey` deduplication (`autoScheduled: false`, `deliveryMode: "draft_only"`).
    - Shared Intelligence integration strictly honoring `optedOutAll`/`optedOutApp` and topic exclusions.
    - Subjective content quality feedback (`specificity`, `usefulness`, `voice`, `variety`, `hooks`, `cta`) explicitly separated from measured analytics (`measuredPerformance: null`, zero fake virality scores).
    - Centralized per-channel constraint checking (Threads 500-char parts, optional Instagram draft-only with `externalPublishingSupported: false`, X 280, LinkedIn 3000) and reusable brand art prompts with album reuse & bounded image/retry caps (`429` on cap breach, `403` owner isolation).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **509/509 PASS** (`tests/contentIntelligencePrompt20.test.ts` 5/5) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.


### Verified release automation reconciliation

Recovered the original local implementation and integrated its publishing, freshness, and rollback safeguards into the existing West1 preview and production workflows. The release path remains disabled by default and retains both founder approval gates. Resolved dependency audit findings using compatible lockfile updates and scoped Firestore gRPC and Express query-parser overrides. See [Verified Cloud Run release](VERIFIED_CLOUD_RUN_RELEASE.md) for setup and recovery.

### Threads analytics sync and disconnect

Preview QA found a generic sync transport error and a disconnect that did not persist. Disconnect now removes both credential records in one authenticated batch, and connection verification treats a confirmed missing connection as authoritative. Analytics honors its post limit, bounds Meta requests, and distinguishes temporary failures from missing Insights permission. Authenticated preview retesting remains pending.
- **Prompt 21 — DemandWorks & TopicSniper (`engineering_complete`):**
  - Created `server/demandTopicService.ts`, mounted 4 authenticated routes in `server/ecosystemRoutes.ts` (`/demand/opportunities`, `/demand/opportunities/:id`, `/demand/opportunities/:id/outreach-draft`):
    - Honest empty external-source state (`scrapingDisabled: true`, manual input fallback).
    - Opportunity records strictly separating observed evidence from inferred intent signals, with explainable relevance/freshness ranking (zero fabricated purchase probability) and automatic stale evidence labeling (> 14 days).
    - Per-user URL/text deduplication, keyword exclusions, search/filter/save/dismiss, owner isolation (`403`), rate limiting (`429`), draft-only contextual replies (`sent: false`), and optional explicit CRM promotion into canonical `crm_contacts`.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **523/523 PASS** (`tests/demandTopicPrompt21.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 22 — Analytics & GrowthWorks (`engineering_complete`):**
  - Created `server/analyticsGrowthService.ts`, mounted 4 authenticated routes in `server/ecosystemRoutes.ts` (`/analytics-growth/snapshots-24h`, `/analytics-growth/alert-preferences`, `/analytics-growth/experiments`):
    - Normalized nullable post metrics (missing provider values stay `null`, never `0`) and honest dashboard summary with sample-size and non-causation disclaimers (`attributedRevenuePerPost: null`).
    - Idempotent 24-hour post performance snapshots handling revoked tokens (`reauthorization_required`) and rate limits (`retryAfterSeconds`) with zero extra publish calls.
    - Opt-in (`alertsEnabled: false` by default), deduplicated high-performer alerts and First-Sale-linked user growth experiments.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **526/526 PASS** (`tests/analyticsGrowthPrompt22.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 23 — Connected Application Workflows (`engineering_complete`, Milestone 18–23):**
  - Created `server/connectedWorkflowsService.ts`, mounted 3 authenticated routes in `server/ecosystemRoutes.ts` (`/workflows/handoffs`, `/workflows/handoffs/:id/:action`):
    - Versioned typed cross-app handoff envelope (`schemaVersion: 1`) preserving `sourceAppId`, `destinationAppId`, `projectId`, `entityType`, `entityId`, `entityVersion`, `contextSourceIds`, `actorUserId`, and `idempotencyKey`.
    - Strictly draft-by-default (`deliveryMode: "draft_only"`, rejecting `autoPublishExternal: true` with `403`), canonical alias deep-link resolution, shared project activity history, destination owner isolation (`403`), and retry/cancel recovery state machine.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **528/528 PASS** (`tests/connectedWorkflowsPrompt23.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 24 — Academy (`engineering_complete`):**
  - Created `server/academyProgressService.ts`, mounted `/academy-v2/paths` and `/academy-v2/lessons/:lessonId/complete` in `server/ecosystemRoutes.ts`, preserving existing `src/data/academy.ts` courses untouched:
    - First-sale-staged lessons with canonical `/apps/*` assignment deep links, cross-device progress persistence (`academy_user_progress/{userId}`), server-side entitlement checks (`free`/`pro`/`club`/`bundle`/`owner`), and explicit `countsAsVerifiedSale: false` separation.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **530/530 PASS** (`tests/academyPrompt24.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 25 — Community (`engineering_complete`):**
  - Created `server/communitySafetyService.ts`, mounted 7 authenticated routes in `server/ecosystemRoutes.ts` (`/community-v2/posts*`, `/community-v2/safety`, `/community-v2/posts/:id/report`, `/community-v2/moderation/reports/:reportId/review`):
    - Explicit visibility (`public`/`members`/`private_group`) stripping private emails from public display names, blocking private drafts, and enforcing `404`/`403` on deleted/private posts.
    - Per-user block/mute controls, report queue that never auto-sanctions (`autoSanctioned: false`), role-gated audited moderator review, spam rate limits (`429`), and opt-in deduplicated notifications.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **532/532 PASS** (`tests/communityPrompt25.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 26 — Partner Hub & AffiliateWorks (`engineering_complete`):**
  - Created `server/partnerAffiliateService.ts`, mounted `/partner-v2/earnings` and `/partner-v2/attribution` in `server/ecosystemRoutes.ts`:
    - Unified idempotent first-touch attribution requiring explicit consent and blocking self-referrals (`400`) & hijack replays.
    - Verified-billing-only sandbox commission calculation reading approved config rate (never hardcoding new percentages), clean refund reversals (`status: "reversed"`), strict partner data isolation (`403`), and zero automatic payout execution (`payoutExecutionEnabled: false`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **534/534 PASS** (`tests/partnerAffiliatePrompt26.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 27 — Unified Account & Mobile Experience (`engineering_complete`):**
  - Created `server/accountPreferencesService.ts`, mounted `/account/preferences`, `/account/preferences/migrate`, and `/account/pwa-auth-audit` in `server/ecosystemRoutes.ts`:
    - Cross-device preferences (`theme`, `favoriteAppIds`, `recentAppIds`, `timezone`, opt-in `notifications`) with non-destructive local migration & version-conflict merging, strict owner isolation (`403`), safe auth return-path validation, and honest PWA device OAuth status (`installedPwaDeviceOAuthVerified: false`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **536/536 PASS** (`tests/accountMobilePrompt27.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 28 — AutomationWorks (`engineering_complete`, Milestone 24–28):**
  - Created `server/automationEngineService.ts`, mounted 4 authenticated routes in `server/ecosystemRoutes.ts` (`/automations-v2/templates`, `/automations-v2/rules`, `/automations-v2/rules/:id/status`, `/automations-v2/rules/:id/trigger`):
    - Versioned rules (`schemaVersion: 1`), 4 safe default templates with zero external side effects, default-off external publish/send/payment actions (`403 external_action_disabled`), duplicate trigger idempotency, pause/disable enforcement (`409`), bounded retries (max 3) transitioning to visible `dead_letter` state, and timezone-aware daily budgets (`429`).
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **538/538 PASS** (`tests/automationworksPrompt28.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 29 — MeetingWorks & TeamWorks (`engineering_complete`):**
  - Created `server/meetingTeamService.ts`, mounted 7 authenticated routes in `server/ecosystemRoutes.ts` (`/meeting-team/media-status`, `/meeting-team/workspaces*`, `/meeting-team/meetings*`):
    - Links/agenda/notes/tasks workflow with honestly disabled WebRTC media status (`liveWebRtcMediaEnabled: false`), explicit participant recording consent (`403 recording_consent_required` when unconsented), clearly labeled editable AI summaries (`aiGenerated: true`), and least-privilege TeamWorks roles (`owner`/`admin`/`member`/`viewer`) with invite/revoke/audit and zero implicit access to personal memory or billing.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **540/540 PASS** (`tests/meetingTeamPrompt29.test.ts` 2/2) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 30 — FinanceWorks (`engineering_complete`):**
  - Created `server/financeLedgerService.ts`, mounted `/finance-v2/summary`, `/finance-v2/entries`, and `/finance-v2/entries/:id/correct` in `server/ecosystemRoutes.ts`:
    - Owner-only ledger separating revenue, expenses, refunds, fees, and payouts per ISO currency & `YYYY-MM` period, deduplicating external Stripe events, preserving immutable correction history, tracking pending vs settled & actuals vs estimates, enforcing `403` across accounts, and preventing public-profile or default AI-context leakage.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **541/541 PASS** (`tests/financeworksPrompt30.test.ts` 1/1) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS**.
- **Prompt 31 — AdsWorks & Final Roadmap Audit (`engineering_complete`, Milestone 29–31):**
  - Created `server/adsWorksService.ts`, mounted 4 authenticated routes in `server/ecosystemRoutes.ts` (`/ads-v2/provider-status`, `/ads-v2/drafts`, `/ads-v2/drafts/:id`, `/ads-v2/metrics/normalize`):
    - Editable campaign briefs, ad copy, and creative variants (`status: "draft"`, `liveLaunched: false`, `spendExecutedCents: 0`), sensitive protected-class targeting guard (`422`), default-off live ad launch/spend (`403 live_ad_spend_disabled`), read-only authorized metrics normalization with attribution windows, missing-permission clarity, and token-revocation handling.
    - Final roadmap audit verified all 18 Prompts (14–31) regression test suites present and passing.
  - Validation: `npm run lint` PASS · `test:auth` 23/23 · `test:voice` 13/13 · `npm test` **544/544 PASS** (`tests/adsworksPrompt31.test.ts` 3/3) · `npm run build` & `node --check dist/server.cjs` PASS · `npm run test:layout` **56/56 PASS** · `python3 scripts/roadmap/test_controller.py` PASS.


## Creator acquisition pages · 2026-12-28

Added /30-days-of-threads-posts with the existing draft generator and /compare/threadsworks-vs-windsor-ai. Both server-rendering tests and focused TypeScript checks passed. Next, check the generator and signup flow in preview. No ChatGPT integration is advertised for ThreadsWorks.

## 2026-12-30 — Universal writing provider V1

- Scope: verified founder-only selectable OpenAI writer/reviewer/repair for existing sync and durable post generation; additive server-owned preference; Gemini unchanged for other users/tools.
- Files: `server.ts`, `server/writingProvider.ts`, `server/contentGenerationJobs.ts`, `src/components/SettingsModal.tsx`, `src/components/WritingProviderSettings.tsx`, `tests/writingProvider.test.ts`, `docs/WRITING_PROVIDER_PILOT.md` and decision/session notes.
- Branch: `feat/universal-writing-provider-v1`; focused Node test suite 7/7 passed (offline, mocked provider); full Level 1/2 and live Levels 3–6 pending. No production change. Follow pilot checklist and independent release gates.

### Public eligibility amendment
Founder explicitly requested immediate public eligibility. Removed founder-only authorization, retained verified signed-in authentication and server-owned job selection, added transactional service-wide 20-call daily cap across all accounts, and exposed OpenAI automatically when the key is mounted unless explicitly disabled. PR #203. Eight focused tests passed; full CI and live release remain unverified.


## Native ChatGPT scheduling candidate · 2026-12-30

Implemented exact scheduling in the shared transaction and optional account native scope, host-confirmed tools, ownership/time/content cancellation guard, status receipt and regression tests. Legacy approvals retained. See MCP integration runbook for the trust boundary and acceptance checklist. CI, independent review and production acceptance pending. No production data or configuration changed.

## Preview verification race (PR #156)

Retry a temporarily missing preview tag for up to 12 observations. Unexpected production traffic, duplicate tags, nonzero preview traffic or a preview tag on production fail immediately. Existing MCP configuration and protected deployment gates remain unchanged. Live verification pending CI and protected deployment.

## Serving revision evidence after inspection 52768385842

The approved inspection reported 100% traffic to threadsworks-00359-nqx and a service template image of `scratch`. The inspection now reads the resolved digest from the serving revision status and reports only the MCP flag state and a comparison against the reviewed monthly Stripe price. Secret-backed values remain unknown. All 29 local release tests passed on fix/serving-revision-inspection. After review, run the protected read-only inspection again. No deployment or secret access was performed by this change.
## Release audit follow-up (fix/verified-release-audit)

Preview and production now archive separate verified records for each run attempt. The audit workflow validates their fields and links to the triggering run. Missing email configuration generates a warning. Eleven release tests and actionlint passed locally. After review, verify the artifacts and authenticated notification on the next founder-approved release. No deployment was dispatched for this change.


## Native confirmation contract · 2027-01-01 · fix/native-confirmation-contract
Founder reported no separate approval card after exact conversational authorization. Live read-only status confirmed the test post remains scheduled, not published. Existing native write risk annotations are correct; host permission policy controls prompts. Candidate clarifies tool wording, explicitly marks native preview non-destructive, extends isolated regression coverage for 50 single-post cancellations and no-write preview, and documents the host-policy acceptance procedure in CHATGPT_MCP_INTEGRATION.md. CI, independent review, protected deployment, and a real deny/approve UI test remain pending. No additional production writes authorized or performed by this audit. Do not claim public rollout acceptance.
