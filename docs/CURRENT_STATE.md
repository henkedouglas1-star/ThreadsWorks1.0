# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01 (End of Session 10 — Prompt 11: Responsive Header, Reusable Layout Audit, 35 Canonical URLs & Content Generation Performance Optimization)  
**Active Production Revision (100% traffic — UNCHANGED pending authorization):** **`threadsworks-00298-how`** (`https://threadsworks.com`, `us-west1`, source commit `7e21a24152a1e6c88757247f3d02ace2a95644fa`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Rollback Target):** **`threadsworks-00290-rl4`**  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`

---

## 1. Consolidated `main` Verification (Prompt 11 Ready for Consolidated Release Build)

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **456 / 456** tests passed, 0 failed (includes 7 canonical URL/routing tests in `tests/appHubCanonicalRouting.test.ts` and 7 generation performance profiling/regression tests in `tests/generationPerformanceProfile.test.ts`) |
| Reusable Browser Layout Audit (`npm run test:layout`) | **PASS (56/56)** | Headless Chromium CDP geometry verification across **7 widths** (`320, 375, 390, 430, 768, 1024, 1440`) × **3 membership states** (Free Plan, Pro Active, Founder Access) × **2 themes** (light, dark) on App Hub + TopNav + StoreWorks MarketplaceShell |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,458+ modules; 16 static SEO pages + `dist/app.html` + `dist/server.cjs` verified |
| Live Production Acceptance Baseline (`threadsworks-00298-how`, Founder Verified) | **PASS (Baseline)** | Founder confirmed on `threadsworks.com`: 1 post OK, 4 posts OK (slow), 7 posts OK in **100s**, Calendar scheduling OK, ProductWorks download OK. Prompt 11 optimizes 4-post & 7-post generation by cutting waves in half (`2→1` for 4-post, `4→2` for 7-post), caching per-job Firestore context, compacting review payloads (~40%+ smaller), and parallelizing failing-slot repairs. |
| Production Promotion of Prompt 11 | **HELD PENDING FOUNDER AUTHORIZATION** | Consolidated Prompt 11 release image & 0%-traffic preview revision prepared; **live production traffic remains untouched on `threadsworks-00298-how`**. |

---

## 2. Live Production Infrastructure State (`threadsworks-00298-how`, `us-west1`)

- **Production URL:** `https://threadsworks.com` (**`100%` traffic**, `Ready=True`, tag: `prod-candidate`, commit `7e21a24152a1e6c88757247f3d02ace2a95644fa`)
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved (32 active vars, zero secret values exposed):** `CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, `GEMINI_API_KEY=SET`, `THREADS_APP_ID=SET`, `THREADS_APP_SECRET=SET`, `STRIPE_SECRET_KEY=SET`, `STRIPE_WEBHOOK_SECRET=SET`, `MEMBERSHIP_STRIPE_MODE=SET` (`mode=live`), `MEMBERSHIP_CHECKOUT_ENABLED=SET`, `PRODUCTWORKS_TASKS_*=SET`, `PRODUCTWORKS_WORKER_*=SET`, `THREADSWORKS_COMMIT_SHA=SET`.
- **Background Workers:** Enabled on production (`THREADSWORKS_DISABLE_BACKGROUND_WORKERS` absent).
- **Instant Rollback Target:** **`threadsworks-00290-rl4`**.
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run; do not run `firebase deploy --only hosting` until stale `firebase.json` rewrite is cleaned up.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Prompt 07 durable chunked 7-post generation), **#108**, **#109** (Prompt 08 StoreWorks Connected Marketplace), **#110** (Prompt 09 Unified App Hub), **#111** (Prompt 10 docs), **#112** (Responsive header layout fix), **#113** (Reusable responsive layout audit + 35 canonical URLs & shareable metadata), and **Prompt 11 Generation Performance Optimization** (`perf/prompt11-generation-performance-optimization`)
- **Closed as Superseded:** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`) — untouched
