# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 4 — Infrastructure & Release Preparation)  
**Verified Release Code Commit:** `main` @ `bd92cb0a684e14757307e92d127343d9aaa83815` (+ CI inspection PRs #101/#102 + docs update)  
**Published Immutable Release Image (Run `46745752910`):**  
`us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed@sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6`  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **416/416 PASS** · `npm run build` PASS · GitHub `push` CI run `46723367007` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#93**, **#95**, **#96**, **#97**, **#98**, **#99**, **#100** (Tasks #331 & #332), **#101**, **#102**
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Immediate Next Release & Verification Actions

1. **Deploy Preview Candidate (`sha256:69f9e08c...`) & Verify Live (Levels 4–5):**
   - `contentpaysus-deployer` **CAN** deploy `--no-traffic --tag=preview` to `threadsworks` (`us-west1`, 0% production traffic) automatically, OR update a founder-created `threadsworks-preview` service in `us-west2`.
   - Before/during rollout, apply the verified missing West1 settings: `CONTENTPAYS_FOUNDER_UID`, timeout `300s → 1800s`, and (once worker delivery passes) `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`.
   - Live-verify: `/api/health` runtime identity, owner Bundle access, **1-part & 4-part thread scheduling (#331)**, **1/4/7-post generation (#332)**, ProductWorks durable worker/sweep, and StoreWorks `/marketplace`.
2. **Clean Up Stale `firebase.json` Rewrite (`KI-001`):** Confirmed live `threadsworks.com` routes directly to West1 Cloud Run (`web.app` is `404`); safe to update `firebase.json` `/api/**` away from `ais-dev-wqabw2zr6tsvgudvy34ugu` in a small PR.
3. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against latest `main`.
4. **Preview/Production Smoke Script (`scripts/smoke-test.ts`):** Add non-destructive L4/L5 verification script checking `/api/health`, SEO routes, `/marketplace`, and 401 protection.

---

## 3. Verified Founder Manual GCP Console Actions

1. **Add `CONTENTPAYS_FOUNDER_UID`** (Firebase Auth UID for `henkedouglas1@gmail.com`) on `threadsworks` (`us-west1`) and confirm `509495617419-compute@developer.gserviceaccount.com` has `roles/firebaseauth.viewer`.
2. **Increase `threadsworks` (`us-west1`) request timeout** from `300s` to `1800s` and verify Cloud Tasks queue, Cloud Scheduler OIDC sweep flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`).
3. **Deploy Firestore rules & indexes** (`firebase deploy --only firestore:rules,firestore:indexes --project studio-6594275665-9cb0f`).
4. **Decide Preview Strategy:** Approve either automated `--no-traffic --tag=preview` on `threadsworks` (`us-west1`) OR create `threadsworks-preview` once in `us-west2` with public invoker IAM (since `contentpaysus-deployer` lacks `run.services.setIamPolicy`).
