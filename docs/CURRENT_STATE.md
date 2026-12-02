# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 9 — Prompt 10: Consolidated Production Release Live on `threadsworks.com`)  
**Production Release Source Commit:** `main` @ `7e21a24152a1e6c88757247f3d02ace2a95644fa` (consolidated Prompts 07 + 08 + 09)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Active Production Revision (100% traffic):** **`threadsworks-00298-how`** (`https://threadsworks.com`, `us-west1`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Rollback Target):** **`threadsworks-00290-rl4`**  
**Active Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00297-quc`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)

---

## 1. Consolidated `main` Verification & Live Production Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **441 / 441** tests passed, 0 failed (includes 9 Prompt 09 App Hub tests, 9 Prompt 08 StoreWorks connected marketplace tests, and 5 PR #107 durable chunked generation tests) |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,456 modules; 16 static SEO pages + `dist/server.cjs` verified |
| Consolidated Release Image (`cloud-run-build.yml`, Run `46784399500` @ `7e21a24`) | **PUBLISHED** | OCI Index: `sha256:669ddab61d6304c194aeee1ff3a676268b07e180c338169f9ec824715aa2dc6b` (`linux/amd64`: `sha256:ffc3f3c62e696d81fe5487467cfe49339179e3efa8de0ebb4410e70f9ea0ed1d`) |
| Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `46785173555`) | **PASS (16/16 SMOKE)** | `threadsworks-00297-quc` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`0%` prod traffic) |
| Production Promotion (`cloud-run-production-promote.yml`, Run `46785679891`) | **PASS (LIVE)** | Zero-rebuild promotion of `threadsworks-00297-quc` digest → **`threadsworks-00298-how`** (`100%` prod traffic, workers re-enabled, `timeout=1800s`) |
| Post-Promotion Inspection (`cloud-run-release-inspection.yml`, Run `46785844822`) | **PASS** | Verified `100%` traffic on `threadsworks-00298-how`, `32` env vars preserved (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`), `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent |
| Live Non-Destructive Production Smoke Tests (`https://threadsworks.com`) | **PASS (26/26)** | Health identity (`threadsworks-00298-how` / `7e21a24`), 14 HTML routes (App Hub + legacy + StoreWorks), live Stripe billing config (`mode=live`, 5 plans), live Firestore marketplace read, 7 auth guards, `/advance` route, structured JSON error redaction |
| Authenticated Live Production Acceptance Tests (Level 5 / Level 6) | **PENDING FOUNDER QA** | Founder to run authenticated live tests one at a time (1/4/7-post generation, 4-part scheduling, StoreWorks import/publish/promo, Unified App Hub, founder entitlement) |

---

## 2. Live Production Infrastructure State (2026-12-01, Run `46785844822`)

### Active Production Revision (`threadsworks-00298-how`, `us-west1`)
- **Production URL:** `https://threadsworks.com` (**`100%` traffic**, `Ready=True`, tag: `prod-candidate`)
- **Verified Image Digest:** OCI Index `sha256:669ddab61d6304c194aeee1ff3a676268b07e180c338169f9ec824715aa2dc6b` → active `linux/amd64` digest `sha256:ffc3f3c62e696d81fe5487467cfe49339179e3efa8de0ebb4410e70f9ea0ed1d` (exact digest promoted without container rebuild)
- **Runtime Identity (`/api/health`):** `200 OK`, `service: "threadsworks"`, `revision: "threadsworks-00298-how"`, `commitSha: "7e21a24152a1e6c88757247f3d02ace2a95644fa"`, `region: "us-west1"`, `X-Request-Id` present
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved (32 active vars, zero secret values exposed):** `CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, `GEMINI_API_KEY=SET`, `THREADS_APP_ID=SET`, `THREADS_APP_SECRET=SET`, `STRIPE_SECRET_KEY=SET`, `STRIPE_WEBHOOK_SECRET=SET`, `MEMBERSHIP_STRIPE_MODE=SET` (`mode=live`), `MEMBERSHIP_CHECKOUT_ENABLED=SET`, `PRODUCTWORKS_TASKS_*=SET`, `PRODUCTWORKS_WORKER_*=SET`, `THREADSWORKS_COMMIT_SHA=SET`.
- **Background Workers:** **`THREADSWORKS_DISABLE_BACKGROUND_WORKERS` removed** — production background workers are enabled. During revision transitions, scheduled post publishing is fenced via atomic Firestore transactions (`claimScheduledPostTransaction` + `verifyBeforeExternalPublish`) and ProductWorks workers are fenced via transactional leases + `dispatchGeneration`. Note: `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` remains intentionally unset until Cloud Tasks/Scheduler/IAM are verified in GCP Console (`KI-006`).
- **Instant Rollback Target:** **`threadsworks-00290-rl4`** (`Cloud Run production promote and rollback` → `action=rollback`, `target_revision=threadsworks-00290-rl4`, `confirm_action=ROLLBACK_PRODUCTION`).

### IAM & Hosting Summary
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run (`web.app` returns `404`); `firebase.json` stale `us-west2` rewrite remains untouched — do not run `firebase deploy --only hosting`.
- **Deployer SA (`contentpaysus-deployer`):** Lacks `logging.logEntries.list` (so raw Cloud Run container startup logs remain viewable in GCP Console Cloud Logging), `firebaseauth.users.get`, `firebaseauth.configs.get`, `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, and `resourcemanager.projects.getIamPolicy`.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Prompt 07 durable chunked 7-post generation), **#108**, **#109** (Prompt 08 StoreWorks Connected Marketplace), **#110** (Prompt 09 Unified App Hub)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`) — untouched
