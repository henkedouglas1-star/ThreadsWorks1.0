# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 7 — Prompt 08: Connected Digital Marketplace Complete)  
**Latest Code State:** Prompt 07 (PR #107 durable chunked 7-post generation) + Prompt 08 (StoreWorks Connected Digital Marketplace) validated & merging to `main`  
**Live Preview URL (0% production traffic, last built @ `a3e3b43`):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`** (`threadsworks-00296-nur`, `CONTENTPAYS_FOUNDER_UID=SET` preserved)  
**Production Rollback Target (Unchanged, 100% traffic):** **`threadsworks-00290-rl4`**  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **432/432 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Durable chunked 7-post generation), **#108**, and Prompt 08 (Connected Digital Marketplace)
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Actions (Consolidated Release Plan)

1. **Execute Prompt 09 — App Hub Redesign** (do not start until founder sends Prompt 09).
2. **Consolidated Production Release (After Prompt 09 Merges to `main`):**
   - Build one consolidated reviewed container image (`Cloud Run release image` on `main`) containing Prompts 07 + 08 + 09.
   - Deploy & promote to `threadsworks.com` preserving all founder membership vars (`CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`), production data, scheduled posts, and rollback target (`threadsworks-00290-rl4`).
   - **Mandatory Production Acceptance Test:** Verify live 1-post, 4-post, and 7-post durable chunked generation (plus StoreWorks Connected Marketplace & App Hub flows).
3. **Clean Up Stale `firebase.json` Rewrite (`KI-001`):** Small PR updating `firebase.json` `/api/**` away from `ais-dev-wqabw2zr6tsvgudvy34ugu`.
4. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against latest `main`.

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
2. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself so `Cloud Run production promote and rollback` requires a native GitHub approval click in addition to `PROMOTE_TO_PRODUCTION`.
3. **Optional Cloud Logging Read Access for CI Diagnostics:**
   - If you want future automated incident investigations to read Cloud Run logs directly, grant `roles/logging.viewer` (`logging.logEntries.list`) to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`. (Not required for deployments.)
