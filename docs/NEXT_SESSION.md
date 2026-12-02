# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 8 — Prompt 09: Unified App Hub & Consolidated Release Prep)  
**Latest Code State:** Prompts 07 (PR #107 durable chunked 7-post generation) + 08 (PR #109 StoreWorks Connected Digital Marketplace) + 09 (Unified App Hub) validated & merging to `main`  
**Live Preview URL (0% production traffic, Founder Option A):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`** (`CONTENTPAYS_FOUNDER_UID=SET` preserved)  
**Production Traffic:** **UNCHANGED** (awaiting explicit founder promotion approval via `Cloud Run production promote and rollback`)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **441/441 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100**, **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Durable chunked 7-post generation), **#108**, **#109** (StoreWorks Connected Digital Marketplace), and Prompt 09 (Unified App Hub)
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Actions

1. **Founder-Approved Consolidated Production Promotion (`threadsworks.com`):**
   - Run `Cloud Run production promote and rollback` (`action=promote`, `target_revision=<consolidated preview revision>`, `confirm_action=PROMOTE_TO_PRODUCTION`) to promote Prompts 07 + 08 + 09 in one atomic release preserving `CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, all production data, scheduled posts, and instant rollback capability.
   - Execute the **15-item Mandatory Live Production Acceptance Test Checklist** (including 1, 4, and 7-post generation, 4-part scheduling, StoreWorks import/publish/promo, and Unified App Hub flows).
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
