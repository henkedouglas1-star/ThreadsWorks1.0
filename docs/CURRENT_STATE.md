# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 10 — Prompt 11 Consolidated Production Release Live on `threadsworks.com`)  
**Production Release Source Commit:** `main` @ `f721e7b9ea556257a973e34ee12cd3ad7afe1f43` (PR #112 Responsive Header + PR #113 Reusable Layout Audit & 35 Canonical URLs + PR #114 Generation Performance Optimization)  
**Active Production Revision (100% traffic):** **`threadsworks-00301-biq`** (`https://threadsworks.com`, `us-west1`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00298-how`**  
**Active Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00300-zul`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`

---

## 1. Consolidated `main` Verification & Live Production Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **456 / 456** tests passed, 0 failed |
| Reusable Browser Layout Audit (`npm run test:layout`) | **PASS (56/56)** | Headless Chromium CDP geometry verification across **7 widths** (`320`–`1440px`) × **3 membership states** × **2 themes** on App Hub + TopNav + StoreWorks MarketplaceShell |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,458 modules; 16 static SEO pages + `dist/app.html` + `dist/server.cjs` verified |
| Consolidated Release Image (`cloud-run-build.yml`, Run `46818056162` @ `f721e7b`) | **PUBLISHED** | OCI Index: `sha256:cb4c09fdc360dc03569bd264fa689cedc7d247b5639ce7abe17269734074aafe` (`linux/amd64`: `sha256:f869af9b5b111d132140d5e080ffd31c6eaa85d374ac0abe914e507c194984ce`) |
| Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `46818656654`) | **PASS (16/16 SMOKE)** | `threadsworks-00300-zul` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (`0%` prod traffic) |
| Production Promotion (`cloud-run-production-promote.yml`, Run `46820039000`) | **PASS (LIVE)** | Zero-rebuild promotion (`exact_digest_workers_reenabled`) of `threadsworks-00300-zul` → **`threadsworks-00301-biq`** (`100%` prod traffic, workers re-enabled, `timeout=1800s`, rollback preserved on `threadsworks-00298-how`) |
| Post-Promotion Inspection (`cloud-run-release-inspection.yml`, Run `46820160090`) | **PASS** | Confirmed `100%` traffic on `threadsworks-00301-biq`, `0%` on `threadsworks-00300-zul` (`preview`), `timeoutSeconds=1800`, all `32` env vars preserved (`CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`), `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent |
| Live Non-Destructive Production Smoke Tests (`https://threadsworks.com`) | **PASS (44/44)** | Health identity (`threadsworks-00301-biq` / `f721e7b`), 31 HTML routes (marketing + StoreWorks + App Hub + legacy + canonical URLs across all 5 OS sections), live Stripe billing config (`mode=live`, 5 plans), live Firestore marketplace read (`items=4`), 7 auth guards, generation request validation, `/advance` route mounted, structured JSON error redaction |
| Authenticated Live Production Acceptance Tests (Level 5 / Level 6) | **PENDING FOUNDER QA** | Founder to verify live mobile/desktop header, canonical URLs + share links, and timed 1/4/7-post generation on `threadsworks.com` |

---

## 2. Live Production Infrastructure State (`threadsworks-00301-biq`, `us-west1`, Run `46820160090`)

- **Production URL:** `https://threadsworks.com` (**`100%` traffic**, `Ready=True`, tag: `prod-candidate`, commit `f721e7b9ea556257a973e34ee12cd3ad7afe1f43`)
- **Verified Image Digest (Zero Rebuild):** OCI Index `sha256:cb4c09fdc360dc03569bd264fa689cedc7d247b5639ce7abe17269734074aafe` → active `linux/amd64` `sha256:f869af9b5b111d132140d5e080ffd31c6eaa85d374ac0abe914e507c194984ce`
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved (32 active vars, zero secret values exposed):** `CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, `GEMINI_API_KEY=SET`, `THREADS_APP_ID=SET`, `THREADS_APP_SECRET=SET`, `STRIPE_SECRET_KEY=SET`, `STRIPE_WEBHOOK_SECRET=SET`, `MEMBERSHIP_STRIPE_MODE=SET` (`mode=live`), `MEMBERSHIP_CHECKOUT_ENABLED=SET`, `PRODUCTWORKS_TASKS_*=SET`, `PRODUCTWORKS_WORKER_*=SET`, `THREADSWORKS_COMMIT_SHA=SET`.
- **Background Workers:** Enabled on production (`THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent); scheduled post publishing fenced by `claimScheduledPostTransaction` + `verifyBeforeExternalPublish`, ProductWorks fenced by transactional leases + `dispatchGeneration`.
- **Instant Rollback Target:** **`threadsworks-00298-how`** (`Cloud Run production promote and rollback` → `action=rollback`, `target_revision=threadsworks-00298-how`, `confirm_action=ROLLBACK_PRODUCTION`).
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run; do not run `firebase deploy --only hosting` until stale `firebase.json` rewrite is cleaned up.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107**, **#108**, **#109**, **#110**, **#111**, **#112** (Responsive header), **#113** (Layout audit + 35 canonical URLs), **#114** (Generation performance optimization)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`) — untouched
