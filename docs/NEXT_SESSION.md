# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 5 — Automated Preview Deployment & Release Pipeline)  
**Verified Release Code Commit:** `bd92cb0a684e14757307e92d127343d9aaa83815` (container artifact) | Pipeline PRs #104–#105 merged on `main`  
**Live Preview URL (0% production traffic):** **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`**  
**Active Preview Revision:** **`threadsworks-00292-rud`** (Run `46761282870` **PASS**, **16/16** smoke checks, `timeout=1800s`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)  
**Production Rollback Target (Unchanged, 100% traffic):** **`threadsworks-00290-rl4`**  
**Immutable Image Digest (OCI Index):** `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6` (`linux/amd64` child: `sha256:45b5fcb7444cbe875687398d4c8a44a078ec62fb124ba8804715962df28d246c`)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **420/420 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332), **#101**, **#102**, **#103**, **#104**, **#105**
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Release & Verification Actions

1. **Founder Authenticated Preview Verification (Level 4) on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`:**
   - First complete the 2 quick manual items in Section 3 (`CONTENTPAYS_FOUNDER_UID` + Firebase Auth authorized domain for Google Sign-In, or sign in via email/password).
   - Verify: Owner ContentPaysBundle access, **1-part & 4-part thread scheduling (#331)** (cancel test drafts after confirming), **1/4/7-post generation (#332)**, and StoreWorks `/marketplace`.
   - **Safety Rule:** Do NOT submit real Stripe checkout payments on preview (shares live West1 Stripe keys).
2. **Founder-Approved Production Promotion (Level 5):**
   - Once authenticated preview QA passes, run GitHub Actions → **`Cloud Run production promote and rollback`** on `main` with:
     - `action`: `promote`
     - `target_revision`: `threadsworks-00292-rud` (or the newer preview revision if `CONTENTPAYS_FOUNDER_UID` was added via a new revision)
     - `confirm_action`: `PROMOTE_TO_PRODUCTION`
   - The workflow promotes the exact verified container digest (zero rebuild), automatically removes `THREADSWORKS_DISABLE_BACKGROUND_WORKERS`, health-checks `prod-candidate`, shifts 100% traffic, and verifies `https://threadsworks.com/api/health`. Instant rollback target remains `threadsworks-00290-rl4`.
3. **Clean Up Stale `firebase.json` Rewrite (`KI-001`):** Small PR updating `firebase.json` `/api/**` away from `ais-dev-wqabw2zr6tsvgudvy34ugu`.
4. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against latest `main`.

---

## 3. Exact Remaining Founder Manual Actions

1. **Configure `CONTENTPAYS_FOUNDER_UID` (Single Action for Owner Membership — deployer SA lacks `firebaseauth.users.get`):**
   - Copy your Firebase **User UID** for `henkedouglas1@gmail.com` from Firebase Console → **Authentication → Users** (`studio-6594275665-9cb0f`).
   - Add `CONTENTPAYS_FOUNDER_UID` on Cloud Run `threadsworks` (`us-west1`) without changing `CONTENTPAYS_FOUNDER_EMAIL` or billing vars (keep `--no-traffic --tag=preview` if applying before production promotion), and confirm runtime SA `509495617419-compute@developer.gserviceaccount.com` has `roles/firebaseauth.viewer`.
2. **Authorize Preview Host for Google Sign-In (Optional if using Email/Password):**
   - Firebase Console → **Authentication → Settings → Authorized domains** → Add `preview---threadsworks-w6rbim5tsa-uw.a.run.app` (and `threadsworks-w6rbim5tsa-uw.a.run.app`).
3. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
4. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself so `Cloud Run production promote and rollback` requires a native GitHub approval click in addition to `PROMOTE_TO_PRODUCTION`.
