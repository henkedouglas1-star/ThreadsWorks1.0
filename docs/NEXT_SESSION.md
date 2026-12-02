# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 9 — Prompt 10: Consolidated Production Release Live on `threadsworks.com`)  
**Live Production Revision (100% traffic):** **`threadsworks-00298-how`** (`https://threadsworks.com`, commit `7e21a24152a1e6c88757247f3d02ace2a95644fa`, OCI digest `sha256:669ddab6...` / `linux/amd64` `sha256:ffc3f3c6...`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00290-rl4`**  
**Live Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00297-quc`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **441/441 PASS** · `npm run build` PASS · Production Smoke **26/26 PASS**

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Prompt 07 durable chunked 7-post generation), **#108**, **#109** (Prompt 08 StoreWorks Connected Marketplace), **#110** (Prompt 09 Unified App Hub)
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Actions

1. **Founder Authenticated Live Acceptance Testing on `https://threadsworks.com` (Required Before Claiming Full Production Readiness):**
   - Founder completes authenticated live tests one at a time (1/4/7-post durable generation, 4-part thread scheduling, Founder entitlement verification, StoreWorks profile sync / ProductWorks import / publish / download / promo handoff, and Unified App Hub mobile & desktop flows).
   - If any critical production issue occurs, trigger instant rollback via `Cloud Run production promote and rollback`: `action=rollback`, `target_revision=threadsworks-00290-rl4`, `confirm_action=ROLLBACK_PRODUCTION`.
2. **Clean Up Stale `firebase.json` Rewrite (`KI-001`):** Small PR updating `firebase.json` `/api/**` away from `ais-dev-wqabw2zr6tsvgudvy34ugu`.
3. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against latest `main`.

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
2. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself so `Cloud Run production promote and rollback` requires a native GitHub approval click in addition to `PROMOTE_TO_PRODUCTION`.
3. **Optional Cloud Logging Read Access for CI Diagnostics:**
   - If you want future automated incident investigations to read Cloud Run logs directly, grant `roles/logging.viewer` (`logging.logEntries.list`) to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`. (Not required for deployments.)
