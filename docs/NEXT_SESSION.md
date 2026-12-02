# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 10 — Prompt 11 Complete: Responsive Header, Reusable Layout Audit, 35 Canonical URLs & Generation Performance Optimization)  
**Live Production Revision (100% traffic — UNCHANGED pending authorization):** **`threadsworks-00298-how`** (`https://threadsworks.com`, commit `7e21a24152a1e6c88757247f3d02ace2a95644fa`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00290-rl4`**  
**Baseline Health (`main`):** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **456/456 PASS** · `npm run test:layout` **56/56 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107**, **#108**, **#109**, **#110**, **#111**, **#112** (Responsive header layout fix), **#113** (Reusable layout audit + 35 canonical URLs & shareable metadata), and **Prompt 11 Generation Performance Optimization**
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Actions

1. **Founder Preview Verification & Production Promotion Authorization (Prompt 11 Consolidated Release):**
   - Test the zero-traffic preview revision (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`) for:
     - Mobile/desktop responsive header (`320px`–`1440px`),
     - Direct navigation + refresh + shareable links across the 35 canonical URLs,
     - Live 1-post (target 5–15s), 4-post (target 15–30s), and 7-post (target 30–60s) generation wall-clock timings.
   - Once authorized, promote the verified Prompt 11 preview revision to production via `Cloud Run production promote and rollback` (`action=promote`, `confirm_action=PROMOTE_TO_PRODUCTION`), preserving `threadsworks-00298-how` as the instant rollback revision.
2. **Clean Up Stale `firebase.json` Rewrite (`KI-001`):** Small PR updating `firebase.json` `/api/**` away from `ais-dev-wqabw2zr6tsvgudvy34ugu`.
3. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against latest `main`.

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
2. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself.
3. **Optional Cloud Logging Read Access for CI Diagnostics:**
   - Grant `roles/logging.viewer` to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com` if automated Cloud Run log inspection is desired in future sessions.
