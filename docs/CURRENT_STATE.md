# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 6 — Permanent Durable Chunked 7-Post Generation Fix & Preview Release)  
**Verified Release Code Commit:** `main` @ `a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6` (PR #107 — Cloud-Run-native durable chunked `/advance` generation + incremental UI streaming)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Production Target (Unchanged, 100% traffic):** `threadsworks.com` — Cloud Run `threadsworks` (`us-west1`), revision **`threadsworks-00290-rl4`** (rollback target)  
**Active Preview Target (0% production traffic, Founder Option A):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`** — revision **`threadsworks-00296-nur`** (tag `preview`, `timeout=1800s`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`, `CONTENTPAYS_FOUNDER_UID=SET` preserved)

---

## 1. Consolidated `main` Verification & Published Release Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **425 / 425** tests passed, 0 failed (includes `tests/durableChunkedGeneration.test.ts`) |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite bundle; 16 static SEO pages + `dist/server.cjs` verified |
| GitHub Actions `push` CI on `a3e3b43` (run `46773324500`) | **PASS** | `ThreadsWorks validation` passed |
| Published Release Image (`cloud-run-build.yml`, run `46773328458`) | **PUBLISHED** | OCI Index: `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:70ea43201a4024f23a3ba07ff7e7eb6c5e01de6df8ec2ddf7be053c194c18efb` (`linux/amd64` child manifest: `sha256:58b6ff3f54b1d06f67ce8e483b9b3d0a3b35a10ee6b83ba1132860af60e42fcf`) |
| Automated Zero-Traffic Preview Deploy (`cloud-run-preview-deploy.yml`, run `46774202755`) | **PASS (16/16 SMOKE + `/advance` LIVE)** | Deployed `threadsworks-00296-nur` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (0% prod traffic; `threadsworks-00290-rl4` unchanged at 100%; `POST /api/generate-posts-jobs/:jobId/advance` live & verified) |
| Production Promotion Workflow (`cloud-run-production-promote.yml`) | **READY (NOT EXECUTED)** | Requires explicit founder approval (`environment: production` + `PROMOTE_TO_PRODUCTION` / `ROLLBACK_PRODUCTION`); zero container rebuild |

---

## 2. Live Infrastructure & Preview Verification State (2026-12-01, Run `46774202755`)

### Active Preview Revision (`threadsworks-00296-nur`, `us-west1`)
- **Preview URL:** `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`tag: preview`, **`0%` production traffic**, `Ready=True`)
- **Resolved Image Digest (Cryptographically Verified Child of `sha256:70ea4320...`):** `sha256:58b6ff3f54b1d06f67ce8e483b9b3d0a3b35a10ee6b83ba1132860af60e42fcf`
- **Runtime Identity (`/api/health`):** `200 OK`, `service: "threadsworks"`, `revision: "threadsworks-00296-nur"`, `commitSha: "a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6"`, `region: "us-west1"`, `X-Request-Id` present
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved:** **`33`** (`CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, all prior West1 vars preserved verbatim + `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` + `THREADSWORKS_COMMIT_SHA=a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6`)
- **Phase 2 Preview Safety Guard:** `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` disables both startup and periodic (`30s`/`60s`) background sweeps so preview cannot independently publish scheduled posts or claim ProductWorks jobs. Preview still shares West1 Firestore & live Stripe credentials — **do NOT submit real Stripe payments or destructive mutations on the preview URL.**
- **Phase 4 Smoke Suite (`scripts/verify-preview-release.mjs`):** **16 / 16 PASS** + direct live `POST /api/generate-posts-jobs/job_12345678_smoke/advance` returned HTTP 404 structured JSON (`"Generation job not found"`), confirming the durable chunked `/advance` endpoint is mounted and serving on `threadsworks-00296-nur`.
- **Not Yet Verified (Requires Authenticated Founder Browser Session):** Live authenticated 1, 4, and 7-post durable chunked Gemini generation with incremental post streaming (`KI-013` / Task #332), live 1/4-part thread scheduling (`KI-012` / Task #331), and ProductWorks live job execution/sweep.

### Live Production Revision (`threadsworks-00290-rl4`, `us-west1` — Unchanged Rollback Target)
- **Serving Revision:** `threadsworks-00290-rl4` (**`100%` traffic**, `sha256:48c00b1b...`, `timeout=300s`, legacy pre-PR #97 `/api/health`)
- **Env Vars Status:** `CONTENTPAYS_FOUNDER_EMAIL=SET` and `CONTENTPAYS_FOUNDER_UID=SET` (preserved across preview deployments); `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` intentionally unset until Tasks/Scheduler/IAM verified; `BRAVE_SEARCH_API_KEY` remains unset (DemandWorks).

### IAM & Hosting Summary
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run (`web.app` returns `404`); `firebase.json` stale `us-west2` rewrite remains untouched — do not run `firebase deploy --only hosting`.
- **Deployer SA (`contentpaysus-deployer`):** Confirmed `PERMISSION_DENIED` on `gcloud logging read` (`logging.logEntries.list` missing — raw Cloud Logging entries around `2026-12-01T23:28:11.647Z` could not be fetched from CI), `firebaseauth.users.get`, `firebaseauth.configs.get`, `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, and `resourcemanager.projects.getIamPolicy`.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332 phase 1), **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Permanent durable chunked 7-post generation fix)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`)
