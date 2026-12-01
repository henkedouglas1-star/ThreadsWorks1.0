# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 4 — Infrastructure & Release Preparation)  
**Verified Release Code Commit:** `main` @ `bd92cb0a684e14757307e92d127343d9aaa83815` (PRs #93, #95, #96, #97, #98, #99, #100)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Production Target:** `threadsworks.com` — Cloud Run service `threadsworks` (`us-west1`, `https://threadsworks-w6rbim5tsa-uw.a.run.app`)  
**Preview Target:** No `us-west2` Cloud Run service currently exists in `studio-6594275665-9cb0f` (`ais-dev-wqabw2zr6tsvgudvy34ugu` is an external Google AI Studio sandbox service); preview can run via `--no-traffic --tag=preview` on `threadsworks` (`us-west1`) or a newly provisioned preview service.

---

## 1. Consolidated `main` Verification & Published Release Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **416 / 416** tests passed, 0 failed |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,440 modules; 16 static SEO pages + `dist/server.cjs` (2.6 MB) verified |
| GitHub Actions `push` CI on `bd92cb0` (run `46723367007`) | **PASS** | `ThreadsWorks validation` passed in `1m6s` |
| Published Release Image (`cloud-run-build.yml`, run `46745752910`) | **PUBLISHED (READY FOR PREVIEW)** | Commit `bd92cb0a684e14757307e92d127343d9aaa83815` → `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6` (production traffic unchanged) |
| Live Read-Only Infrastructure Inspection (run `46747415784`) | **VERIFIED** | Inspected West1, West2, env var names (no values), and `contentpaysus-deployer` IAM capabilities |

---

## 2. Live Infrastructure Findings (Verified 2026-12-01, Run `46747415784`)

### West1 (`threadsworks`, `us-west1`) — Live Production State
- **Ready / Serving Revision:** `threadsworks-00290-rl4` (`100%` traffic, `latestRevision: True`, `tag: None`)
- **Currently Serving Digest:** `sha256:48c00b1bdf4a9eb255e019ee4a2f6c41fd22da23937bbf6d9c4cbbfa07067ad7` (**STALE vs `bd92cb0` `sha256:69f9e08c...`**; live `/api/health` still returns pre-PR #97 payload `{"status":"ok","timestamp":...}` and `last-modified: Tue, 01 Dec 2026 08:17:03 GMT`)
- **Runtime Service Account:** `509495617419-compute@developer.gserviceaccount.com`
- **Container Port:** `3000` | **Request Timeout:** **`300s`** (needs `1800s` for ProductWorks durable worker tasks)
- **Env Var Count:** `30` (`plain=30`, `secretRef=0`)
- **Missing Critical Env Var Names:** `CONTENTPAYS_FOUNDER_UID` (**blocks complimentary owner Bundle access**; `CONTENTPAYS_FOUNDER_EMAIL` is SET), `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` (recommended `true` once worker is certified), `BRAVE_SEARCH_API_KEY` (DemandWorks), `CRON_SECRET_KEY` (optional fallback; `PRODUCTWORKS_WORKER_SECRET` is SET). (`PRODUCTWORKS_ALLOW_INLINE_FALLBACK` is intentionally unset.)

### West2 (`us-west2`) — Preview State
- **Services in `studio-6594275665-9cb0f` (`us-west2`):** `[]` (none).
- **`ais-dev-wqabw2zr6tsvgudvy34ugu`:** `Cannot find service` in `studio-6594275665-9cb0f` (lives in external Google AI Studio sandbox).

### Hosting Routing (`KI-001`) — Verified Read-Only
- `threadsworks.com` DNS resolves to Google Cloud Run Custom Domain Mapping IPs (`216.239.32/34/36/38.21` and `2001:4860:4802:32/34/36/38::15`) and returns byte-for-byte identical headers/ETag/Last-Modified (`server: Google Frontend`, `x-powered-by: Express`, `etag: W/"988e-1a230adc018"`) as `https://threadsworks-w6rbim5tsa-uw.a.run.app/`.
- `https://studio-6594275665-9cb0f.web.app/` returns `HTTP 404` via Fastly CDN (`x-served-by: cache-...`, `vary: x-fh-requested-host`).
- **Verdict:** Live production traffic is **NOT** misrouted to `us-west2`; it hits West1 `threadsworks` directly. `firebase.json` still contains a stale `/api/**` rewrite to `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`) — do not run `firebase deploy --only hosting` until `firebase.json` is cleaned up.

### Automated Preview Deployment Capability & IAM Blockers
- **Deployer Identity:** `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`
- **Verified GRANTED permissions:** `run.services.get`, `run.services.list`, `run.services.create`, `run.services.update`, `run.services.getIamPolicy`, `run.revisions.get`, `iam.serviceAccounts.actAs` on `509495617419-compute@developer.gserviceaccount.com`, and Artifact Registry push.
- **Verified MISSING / BLOCKED permissions:** `run.services.setIamPolicy` (cannot set `--allow-unauthenticated` on a newly created preview service), `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy` (cannot audit runtime SA roles such as `roles/firebaseauth.viewer` or Cloud Tasks/Scheduler jobs from CI).
- **Capability:** GitHub Actions **CAN** automatically deploy a `--no-traffic --tag=preview` candidate revision to existing `threadsworks` (`us-west1`, 0% production traffic) or update an existing pre-created preview service once the founder creates it and grants public invoker IAM.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332), **#101**, **#102** (read-only inspection enhancement)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`)
