# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-02 (End of Session 12 — Prompt 12 Hardened Intelligent Scheduling Release LIVE on `threadsworks.com`)  
**Production Release Source Commit:** `main` @ `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c` (PR #116 Prompt 12 Intelligent Scheduling & Roadmap V2.0 + PR #117 Pre-Promotion Hardening: rolling 24h multipart limits, durable finalization resume, measured vs estimated telemetry, Prompt 15 alignment)  
**Active Production Revision (100% traffic):** **`threadsworks-00305-fer`** (`https://threadsworks.com`, `us-west1`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00301-biq`**  
**Active Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00304-xuq`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`

---

## 1. Consolidated `main` Verification & Live Production Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **474 / 474** tests passed, 0 failed (incl. **18 / 18** in `tests/intelligentScheduling.test.ts`) |
| Reusable Browser Layout Audit (`npm run test:layout`) | **PASS (56/56)** | Headless Chromium CDP geometry verification across **7 widths** (`320`–`1440px`) × **3 membership states** × **2 themes** on App Hub + TopNav + StoreWorks MarketplaceShell |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,457 modules; 16 static SEO pages + `dist/app.html` + `dist/server.cjs` verified |
| Hardened Release Image (`cloud-run-build.yml`, Run `46932292582` @ `f5f2655`) | **PUBLISHED** | OCI Index: `sha256:f88552e58c3c8f94b5ee31dbfac5bf8192832dad06777f7c3e17aa39f8f0359d` (`linux/amd64`: `sha256:88f088c0fcff681fc3310b3b64e9f9523317194275ce9e63f800c61d7f125813`) |
| Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `46933558864`) | **PASS (16/16 SMOKE)** | `threadsworks-00304-xuq` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`0%` prod traffic) |
| Production Promotion (`cloud-run-production-promote.yml`, Run `46933813345`) | **PASS (LIVE)** | Zero-rebuild promotion of `threadsworks-00304-xuq` → **`threadsworks-00305-fer`** (`100%` prod traffic, workers re-enabled, `timeout=1800s`, rollback preserved on **`threadsworks-00301-biq`**) |
| Post-Promotion Inspection (`cloud-run-release-inspection.yml`, Run `46933873065`) | **PASS** | Confirmed `100%` traffic on `threadsworks-00305-fer`, `0%` on `threadsworks-00304-xuq` (`preview`), `timeoutSeconds=1800`, all `32` env vars preserved (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`), `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent |
| Live Non-Destructive Production Smoke Tests (`https://threadsworks.com`) | **PASS (34/34)** | Health identity (`threadsworks-00305-fer` / `f5f2655`), 18 HTML & canonical routes, live Stripe billing config (`mode=live`, 5 plans), live Firestore marketplace read (`items=5`), 9 server auth guards (incl. `/api/posts/bulk-schedule/availability` & `/api/posts/bulk-schedule` = `401`), generation request validation (`400`, zero AI/quota), `/advance` mounted, structured JSON error redaction |
| Authenticated Live Production Acceptance Tests (Level 5 / Level 6) | **PENDING FOUNDER QA** | Founder to verify authenticated 1/4/7-post auto-scheduling, Schedule All to Calendar, and live Daily/Weekly Content Plan flows on `https://threadsworks.com` |

---

## 2. Live Production Infrastructure State (`threadsworks-00305-fer`, `us-west1`, Run `46933873065`)

- **Production URL:** `https://threadsworks.com` (**`100%` traffic**, `Ready=True`, tag: `prod-candidate`, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`)
- **Verified Image Digest (Zero Rebuild):** OCI Index `sha256:f88552e58c3c8f94b5ee31dbfac5bf8192832dad06777f7c3e17aa39f8f0359d` → active `linux/amd64` `sha256:88f088c0fcff681fc3310b3b64e9f9523317194275ce9e63f800c61d7f125813`
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved (32 active vars, zero secret values exposed):** `CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, `GEMINI_API_KEY=SET`, `THREADS_APP_ID=SET`, `THREADS_APP_SECRET=SET`, `STRIPE_SECRET_KEY=SET`, `STRIPE_WEBHOOK_SECRET=SET`, `MEMBERSHIP_STRIPE_MODE=SET` (`mode=live`), `MEMBERSHIP_CHECKOUT_ENABLED=SET`, `PRODUCTWORKS_TASKS_*=SET`, `PRODUCTWORKS_WORKER_*=SET`, `THREADSWORKS_COMMIT_SHA=SET`.
- **Background Workers:** Enabled on production (`THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent); scheduled post publishing fenced by `claimScheduledPostTransaction` + `verifyBeforeExternalPublish`, ProductWorks fenced by transactional leases + `dispatchGeneration`.
- **Instant Rollback Target:** **`threadsworks-00301-biq`** (`Cloud Run production promote and rollback` → `action=rollback`, `target_revision=threadsworks-00301-biq`, `confirm_action=ROLLBACK_PRODUCTION`).
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run; do not run `firebase deploy --only hosting` until stale `firebase.json` rewrite is cleaned up.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107**, **#108**, **#109**, **#110**, **#111**, **#112**, **#113**, **#114**, **#115**, **#116** (Prompt 12 Intelligent Scheduling & Roadmap V2.0), **#117** (Prompt 12 Pre-Promotion Hardening), **#118** & **#119** (CI provenance fallback)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`) — untouched

## Roadmap V2.1 execution

The V2.1 installation defaults to disabled. The selector, checksum manifest, exclusive Git branch claim and dry-run tests are included. Unattended Antigravity execution and live permission boundaries require environment verification. Prompt 13 implementation was not started by this installation.
