# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 2 — PR Consolidation & Bug Registration)  
**Authoritative Branch:** `main` @ `a82d319` (+ docs PR updating totals to 332)  
**Baseline Health:** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **408/408 PASS** · `npm run build` PASS · GitHub CI run `46714573603` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request State (Consolidated)

- **Merged into `main`:** PRs **#96**, **#97**, **#98**, **#93**, **#95**
- **Verified & Closed (superseded):** PRs **#86**, **#89**, **#91**, **#92**
- **Remaining Open PRs (2 Draft PRs only):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing) — held for semantic reconciliation against `main`
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87) — held for semantic reconciliation after #87

---

## 2. Highest-Priority Next Autonomous Code Tasks (Start Here!)

Per Constitution Section 16 (Core Customer Workflow Failures first), resolve these two newly registered live production bugs before starting any new features:

1. **Task #331 (`KI-012` — Broken):** Scheduling fails after pressing **Schedule** on a four-part thread with error `"A draft changed or is unavailable. Refresh and preview again."`
   - *Starting points:* Inspect `server/bulkScheduleRouter.ts`, `src/components/ScheduleModal.tsx`, `src/components/AddAllToCalendarModal.tsx`, and `src/components/CalendarView.tsx` for draft fingerprint/hash/version comparison on multi-part threads.
2. **Task #332 (`KI-013` — Broken):** Seven-post generation fails with `HTTP 504`, `NETWORK_ERROR`, `DEADLINE_EXCEEDED` (observed `2026-12-01T16:44:20.483Z`).
   - *Starting points:* Inspect `/api/generate-posts-batch` and `/api/generate-posts-jobs` in `server.ts`, `src/lib/contentGenerationClient.ts`, `server/contentBatchContract.ts`, and `server/geminiClient.ts` for synchronous 7-post request deadline vs resumable job polling and Cloud Run / proxy timeout limits.
3. **PR #87 & PR #88 Semantic Reconciliation:** Reconcile `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against consolidated `main`.
4. **Preview/Production Smoke Script (`scripts/smoke-test.ts`):** Add non-destructive L4/L5 verification script checking `/api/health`, prerendered SEO routes, `/marketplace`, and 401 enforcement on protected endpoints.

---

## 3. Founder Manual GCP Actions Blocking Live Verification

No live GCP (`gcloud`), Firebase CLI, or Stripe credentials exist in this VM:

1. **Inspect West1 vs West2:** Run `Cloud Run release inspection` (`workflow_dispatch` on `main`) to audit both `threadsworks` (`us-west1`) and `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`) revisions and env var presence (`SET`/`MISSING`).
2. **Verify `firebase.json` Hosting Rewrite (`KI-001`):** Confirm in Firebase/GCP Console whether `threadsworks.com` uses direct Cloud Run domain mapping (`us-west1`) or Firebase Hosting before modifying `firebase.json`.
3. **Confirm Owner & ProductWorks Runtime IAM/Env:** Verify `CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`, Cloud Tasks queue/IAM, Cloud Scheduler sweep OIDC flags, and deployed `firestore.indexes.json`.
4. **Build & Promote Consolidated Image (when ready — do not deploy without approval):** Run `Cloud Run release image` on `main` → validate on Preview (`us-west2`) → promote to Production (`us-west1`) preserving previous revision for rollback.
