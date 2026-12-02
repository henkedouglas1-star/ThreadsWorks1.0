# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 6 — Permanent Durable Chunked 7-Post Generation Fix & Preview Release)  
**Verified Release Code Commit:** `a3e3b43aba76c5c85960b5f7f4e620b3ee44daa6` (PR #107 — Cloud-Run-native durable chunked `/advance` generation + incremental UI streaming)  
**Live Preview URL (0% production traffic):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`**  
**Active Preview Revision:** **`threadsworks-00296-nur`** (Run `46774202755` **PASS**, **16/16** smoke checks + live `/advance` route verified, `timeout=1800s`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`, `CONTENTPAYS_FOUNDER_UID=SET` preserved)  
**Production Rollback Target (Unchanged, 100% traffic):** **`threadsworks-00290-rl4`**  
**Immutable Image Digest (OCI Index):** `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:70ea43201a4024f23a3ba07ff7e7eb6c5e01de6df8ec2ddf7be053c194c18efb` (`linux/amd64` child: `sha256:58b6ff3f54b1d06f67ce8e483b9b3d0a3b35a10ee6b83ba1132860af60e42fcf`)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **425/425 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332 phase 1), **#101**, **#102**, **#103**, **#104**, **#105**, **#106**, **#107** (Permanent durable chunked 7-post generation fix)
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Release & Verification Actions

1. **Founder Authenticated Preview Verification (Level 4) on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`:**
   - Sign in with the founder account (`CONTENTPAYS_FOUNDER_EMAIL` and `CONTENTPAYS_FOUNDER_UID` are both **SET** and preserved on `threadsworks-00296-nur`).
   - Verify **1-post, 4-post, and 7-post generation (`KI-013` / Task #332):** confirm instant job acknowledgement, live chunk progress (`Generated 2/7 (chunk 2/4)...`), incremental post streaming into the feed as each chunk finishes, full completion without any 504 timeout, and single allowance deduction.
   - Verify **1-part & 4-part thread scheduling (`KI-012` / Task #331)** (cancel test drafts after confirming), Owner ContentPaysBundle access, and StoreWorks `/marketplace`.
   - **Safety Rule:** Do NOT submit real Stripe checkout payments on preview (shares live West1 Stripe keys).
2. **Founder-Approved Production Promotion (Level 5):**
   - Once authenticated preview QA passes, run GitHub Actions → **`Cloud Run production promote and rollback`** on `main` with:
     - `action`: `promote`
     - `target_revision`: **`threadsworks-00296-nur`**
     - `confirm_action`: `PROMOTE_TO_PRODUCTION`
   - The workflow promotes the exact verified container digest (zero rebuild), automatically removes `THREADSWORKS_DISABLE_BACKGROUND_WORKERS`, preserves `CONTENTPAYS_FOUNDER_UID` & `CONTENTPAYS_FOUNDER_EMAIL`, health-checks `prod-candidate`, shifts 100% traffic, and verifies `https://threadsworks.com/api/health`. Instant rollback target remains **`threadsworks-00290-rl4`**.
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
