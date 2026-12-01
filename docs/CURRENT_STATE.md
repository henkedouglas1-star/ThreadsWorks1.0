# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 5 — Automated Preview Deployment & Release Pipeline)  
**Verified Release Code Commit:** `main` @ `bd92cb0a684e14757307e92d127343d9aaa83815` (app/container image) | Current `main` HEAD includes CI/release workflows (`PR #103`, `PR #104`, `PR #105`)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Production Target (Unchanged, 100% traffic):** `threadsworks.com` — Cloud Run `threadsworks` (`us-west1`), revision **`threadsworks-00290-rl4`** (rollback target)  
**Active Preview Target (0% production traffic, Founder Option A):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`** — revision **`threadsworks-00292-rud`** (tag `preview`, `timeout=1800s`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)

---

## 1. Consolidated `main` Verification & Published Release Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **420 / 420** tests passed, 0 failed (includes `tests/previewReleaseVerification.test.ts`) |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,440 modules; 16 static SEO pages + `dist/server.cjs` (2.6 MB) verified |
| GitHub Actions `push` CI on `bd92cb0` (run `46723367007`) | **PASS** | `ThreadsWorks validation` passed in `1m6s` |
| Published Release Image (`cloud-run-build.yml`, run `46745752910`) | **PUBLISHED** | OCI Index: `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6` (`linux/amd64` child manifest: `sha256:45b5fcb7444cbe875687398d4c8a44a078ec62fb124ba8804715962df28d246c`) |
| Automated Zero-Traffic Preview Deploy (`cloud-run-preview-deploy.yml`, run `46761282870`) | **PASS (16/16 SMOKE)** | Deployed `threadsworks-00292-rud` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (0% prod traffic; `threadsworks-00290-rl4` unchanged at 100%) |
| Production Promotion Workflow (`cloud-run-production-promote.yml`) | **READY (NOT EXECUTED)** | Requires explicit founder approval (`environment: production` + `PROMOTE_TO_PRODUCTION` / `ROLLBACK_PRODUCTION`); zero container rebuild |

---

## 2. Live Infrastructure & Preview Verification State (2026-12-01, Run `46761282870`)

### Active Preview Revision (`threadsworks-00292-rud`, `us-west1`)
- **Preview URL:** `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`tag: preview`, **`0%` production traffic**, `Ready=True`)
- **Resolved Image Digest (Cryptographically Verified Child of `sha256:69f9e08c...`):** `sha256:45b5fcb7444cbe875687398d4c8a44a078ec62fb124ba8804715962df28d246c`
- **Runtime Identity (`/api/health`):** `200 OK`, `service: "threadsworks"`, `revision: "threadsworks-00292-rud"`, `commitSha: "bd92cb0a684e14757307e92d127343d9aaa83815"`, `region: "us-west1"`, `X-Request-Id` present
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved:** `32` (`30` prior West1 vars preserved verbatim + `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` + `THREADSWORKS_COMMIT_SHA=bd92cb0a684e14757307e92d127343d9aaa83815`)
- **Phase 2 Preview Safety Guard:** `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` disables both startup and periodic (`30s`/`60s`) background sweeps so preview cannot independently publish scheduled posts or claim ProductWorks jobs. Preview still shares West1 Firestore & live Stripe credentials — **do NOT submit real Stripe payments or destructive mutations on the preview URL.**
- **Phase 4 Smoke Suite (`scripts/verify-preview-release.mjs`):** **16 / 16 PASS** — `/api/health`, `/`, `/pricing`, `/marketplace`, `/about`, `/api/billing/entitlements` (401), `/api/billing/config` (200, 5 plans), malformed-JSON structured error (400 + `requestId`, zero stack trace), `/api/posts/bulk-schedule` (401), `/api/generate-posts-jobs` (400 before AI/quota), `/api/generate-posts-jobs/latest` (401), `/api/productworks/status` (401), `/api/productworks/worker/sweep` (401), `/api/ecosystem/marketplace/listings` (200, live Firestore read OK), `/api/ecosystem/marketplace/me/profile` (401), and `https://threadsworks.com/api/health` unchanged.
- **Not Yet Verified (Requires Authenticated Founder Browser Session):** Owner Bundle UI/entitlements (pending `CONTENTPAYS_FOUNDER_UID`), live 1/4-part scheduling (#331), live 1/4/7-post Gemini generation (#332), and ProductWorks live job execution/sweep.

### Live Production Revision (`threadsworks-00290-rl4`, `us-west1` — Unchanged Rollback Target)
- **Serving Revision:** `threadsworks-00290-rl4` (**`100%` traffic**, `sha256:48c00b1b...`, `timeout=300s`, legacy pre-PR #97 `/api/health`)
- **Missing Env Vars (Production & Preview):** `CONTENTPAYS_FOUNDER_UID` (**blocks verified owner Bundle access**; `CONTENTPAYS_FOUNDER_EMAIL` is SET), `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` (keep unset until Tasks/Scheduler/IAM verified), `BRAVE_SEARCH_API_KEY` (DemandWorks).

### IAM & Hosting Summary
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run (`web.app` returns `404`); `firebase.json` stale `us-west2` rewrite remains untouched — do not run `firebase deploy --only hosting`.
- **Deployer SA (`contentpaysus-deployer`):** Automated `testIamPermissions` confirmed `granted=[]` for `firebaseauth.users.get` and `firebaseauth.configs.get` (cannot read founder UID or Firebase Auth authorized domains from CI), and `gcloud logging read` returned `PERMISSION_DENIED`. Also lacks `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332), **#101**, **#102**, **#103**, **#104**, **#105**
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`)
