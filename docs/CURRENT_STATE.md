# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-03 (End of Session 13 — Prompt 13 StoreWorks Marketplace Improvements Preview LIVE on `threadsworks-00307-viw`)  
**Latest Code Commit (`main`):** `6a506a92652912e93e309fb3512d740379fdf2e8` (**PR #122** — Prompt 13 Marketplace Improvements & Approved Roadmap V2.1)  
**Active Production Revision (100% traffic, UNTOUCHED — Rollback Target for Prompt 13):** **`threadsworks-00305-fer`** (`https://threadsworks.com`, `us-west1`, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Active Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00307-viw`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, commit `6a506a92652912e93e309fb3512d740379fdf2e8`)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`

---

## 1. Consolidated `main` Verification & Prompt 13 Preview Release Artifact

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **480 / 480** tests passed, 0 failed (incl. **6 / 6** comprehensive suites in `tests/marketplaceImprovementsPrompt13.test.ts`, **9 / 9** in `tests/freeMarketplace.test.ts`, **18 / 18** in `tests/intelligentScheduling.test.ts`) |
| Reusable Browser Layout Audit (`npm run test:layout`) | **PASS (56/56)** | Headless Chromium CDP geometry verification across **7 widths** (`320`–`1440px`) × **3 membership states** × **2 themes** on App Hub + TopNav + StoreWorks MarketplaceShell (explicitly verifying `Publish & Import` & all 4 subnav links unclipped) |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,460 modules; 16 static SEO pages + `dist/app.html` + `dist/server.cjs` verified |
| GitHub Actions CI (`threadsworks-validation.yml`) | **PASS** | PR #122 Run `47064557113` (1m3s) + `main` push Run `47064810898` (1m41s) PASS |
| Prompt 13 Immutable Image (`cloud-run-build.yml`, Run `47064863398` @ `6a506a9`) | **PUBLISHED** | OCI Index: `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:7f746f6769e15736642cf5d04e1c8a6f03a595fa0fe5ce135eaae33a2bc65cf5` (`linux/amd64`: `sha256:291924f0b1991526e0912e0d1593cc01cbeba7831765fea6e8256cd8d5252254`) |
| Zero-Traffic Preview (`cloud-run-preview-deploy.yml`, Run `47065855995`) | **PASS (16/16 + 10/10)** | **`threadsworks-00307-viw`** (`0%` prod traffic) at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`; live Firestore read verified **5 / 5** listings with `zeroBytes: 0` & `withShortDesc: 5`; all 5 new `/me/*` creator/moderation endpoints return `401`; production **`threadsworks-00305-fer`** confirmed untouched at `100%` |
| Authenticated Preview & Production Promotion (Level 4/5) | **PENDING FOUNDER AUTHORIZATION** | Founder to test Prompt 13 on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app/marketplace` and authorize zero-rebuild promotion (`target_revision=threadsworks-00307-viw`, rollback `threadsworks-00305-fer`) |

---

## 2. Live Production Infrastructure State (`threadsworks-00305-fer`, `us-west1`, Untouched)

- **Production URL:** `https://threadsworks.com` (**`100%` traffic**, `Ready=True`, tag: `prod-candidate`, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`)
- **Preview Candidate Ready for Promotion (`0%` traffic):** **`threadsworks-00307-viw`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, commit `6a506a92652912e93e309fb3512d740379fdf2e8`, OCI `sha256:7f746f6769e15736642cf5d04e1c8a6f03a595fa0fe5ce135eaae33a2bc65cf5`)
- **Rollback Target Preserved:** **`threadsworks-00305-fer`** (current live production; prior rollback **`threadsworks-00301-biq`** remains in Cloud Run revision history)
- **Request Timeout:** **`1800s`** | **Runtime SA (Preserved):** `509495617419-compute@developer.gserviceaccount.com`
- **Env Vars Preserved (32 active prod vars / 33 preview vars incl. `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`):** `CONTENTPAYS_FOUNDER_EMAIL=SET`, **`CONTENTPAYS_FOUNDER_UID=SET`**, live Stripe (`mode=live`), Gemini, Meta Threads, and ProductWorks config preserved.
- **Hosting Routing (`KI-001`):** `threadsworks.com` maps directly to West1 Cloud Run; do not run `firebase deploy --only hosting` until stale `firebase.json` rewrite is cleaned up.

---

## 3. Pull Request Status

- **Merged into `main`:** PRs **#93**, **#95–#122** (Prompt 13 Marketplace Improvements & Roadmap V2.1 infrastructure), **#126** (`e434d81` — `threadsworks-dev-bot` identity & preview/WIF workflow guards)
- **Closed as Superseded / Retired / Smoke Tests:** PRs **#86**, **#89**, **#91**, **#92**, **#124** (superseded by #126), **#125** (retired unnecessary broker), **#127** (superseded by `threadsworks-dev-bot`-authored evidence PR), **#128** (live stale-approval dismissal verified & closed without merge)
- **Remaining Open Draft PRs:** **#87** (`productworks/intelligence-recovery`) and **#88** (`productworks/handoff-recovery`) — untouched

## Roadmap V2.1 execution

The disabled controller (`enabled: false`) tracks Prompt 13 at its authenticated preview QA and founder release gate. Dedicated non-admin `threadsworks-dev-bot` authentication, `preview` and `production` GitHub environment gates (`henkedouglas1-star` required reviewer, `can_admins_bypass: false`, `main`-only branch policy), live stale-approval dismissal (PR #128), and live atomic checkpoint/duplicate-claim/restart/stop-control checks are all verified. Keep autonomous execution disabled until founder-only GCP WIF/IAM verification, Antigravity Desktop UI one-shot `Run Now`, and authenticated Prompt 12/13 QA are recorded. See [controller operations](roadmap-v2.1/OPERATIONS.md).
