# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 3 — Tasks #331 & #332 Repaired)  
**Authoritative Branch:** `main` (includes PRs #93, #95, #96, #97, #98, #99, and Tasks #331 & #332 repair PR)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **416/416 PASS** · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State

- **Merged into `main`:** PRs **#96**, **#97**, **#98**, **#93**, **#95**, **#99**, and **Tasks #331 & #332 Repair PR**
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Highest-Priority Next Autonomous Code Tasks (Start Here!)

Tasks **#331 (`KI-012`)** and **#332 (`KI-013`)** are now fixed in code and verified at Level 2 (`416/416` tests + build). Next autonomous priorities:

1. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) cleanly against latest `main` without regressing merged Shared Intelligence or ProductWorks repairs.
2. **Preview/Production Smoke Script (`scripts/smoke-test.ts`):** Add non-destructive L4/L5 verification script checking `/api/health`, prerendered SEO routes, `/marketplace`, and 401 enforcement on protected endpoints.
3. **Analytics 24-Hour Performance Checks (`KI-009`):** Implement scheduled 24-hour performance tracking and >1,000-view alerting once live preview/production rollout is verified.

---

## 3. Founder Manual GCP Actions Blocking Live Verification (Levels 4–6)

No live GCP (`gcloud`), Firebase CLI, or Stripe credentials exist in this VM:

1. **Inspect West1 vs West2:** Run `Cloud Run release inspection` (`workflow_dispatch` on `main`) to audit both `threadsworks` (`us-west1`) and `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`) revisions and env var presence (`SET`/`MISSING`).
2. **Verify `firebase.json` Hosting Rewrite (`KI-001`):** Confirm in Firebase/GCP Console whether `threadsworks.com` uses direct Cloud Run domain mapping (`us-west1`) or Firebase Hosting before modifying `firebase.json`.
3. **Confirm Owner & ProductWorks Runtime IAM/Env (`KI-006`):** Verify `CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`, Cloud Tasks queue/IAM, Cloud Scheduler sweep OIDC flags, and deployed `firestore.indexes.json`.
4. **Build & Promote Consolidated Image (when ready — do not deploy without approval):** Run `Cloud Run release image` on `main` → deploy to Preview (`us-west2`) → live-verify **1-part & 4-part thread scheduling (#331)** and **1/4/7-post generation (#332)** plus ProductWorks & Owner membership → obtain approval to promote same immutable digest to Production (`us-west1`) preserving previous revision for rollback.
