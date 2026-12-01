# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (End of Session 1 — Google Antigravity)  
**Authoritative Branch:** `main` @ `ea7f6f2`  
**Baseline Health:** `npm run lint` PASS · `THREADSWORKS_TEST_OFFLINE=1 npm test` **400 / 400 PASS** (on PR #97) · `npm run build` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/CURRENT_STATE.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Active Open Pull Requests (Action Required)

| PR | Branch | Purpose | CI Status | Recommended Action |
| --- | --- | --- | --- | --- |
| **#96** | `docs/persistent-development-memory` | Permanent Knowledge System (13 docs in `docs/` + Constitution in `AGENTS.md`) | Passing | **Merge first** so `main` holds the permanent memory & constitution |
| **#97** | `fix/p0-infra-logging-worker-membership` | P0 structured error logging, ProductWorks OIDC/retry hardening, unified PostArt & GenerationLimit entitlements, dual-region CI inspection | Running / Validated locally (400/400) | **Merge second** to resolve `KI-002`, `KI-003`, `KI-004`, `KI-005` |
| **#93** | `fix/productworks-foreground-recovery` | Open-tab checkpoint continuation if Cloud Tasks dispatch fails | Passing | **Review & merge** after #97 (re-check mergeability on `productworksService.ts`) |
| **#95** | `feat/storeworks-free-marketplace` | StoreWorks Free Digital Product Marketplace (`/marketplace`, `/marketplace/publish`) | Passing | **Review & merge** once P0 infra settles |
| **#87 / #88** | `productworks/intelligence-recovery` + `productworks/handoff-recovery` | Draft: Shared Intelligence backfill + native 5-app handoffs & 1/4/7 campaigns | #87 Passing | Semantically reconcile against `main` before promoting from draft |
| **#86, #89, #91, #92** | Superseded branches | Security rules (#86), Calendar (#89), Dispatch retry (#91), OIDC audience (#92) | N/A | **Close** after #97 merges (all valid changes are on `main` or in #97) |

---

## 2. Founder Manual GCP Actions Blocking Live Verification

The remote VM has GitHub access (`gh`) but **no live GCP/Stripe credentials**. Until these are verified in GCP Console / GitHub Actions, live verification items remain `Blocked by infrastructure`:

1. **Run GitHub Action `Cloud Run release inspection` on `main`** (after merging PR #97) to inspect West1 (`threadsworks`) and West2 (`ais-dev-wqabw2zr6tsvgudvy34ugu`) revisions, service accounts, timeouts, and critical env var presence (`SET`/`MISSING`).
2. **Verify `firebase.json` Hosting Rewrite (`KI-001`):** Confirm in Firebase/GCP Console whether `threadsworks.com` uses direct Cloud Run domain mapping (`us-west1`) or Firebase Hosting before changing `firebase.json`.
3. **Verify Owner & Worker IAM/Env Vars:** Follow `docs/OWNER_MEMBERSHIP_CLOUD_RUN.md` and `docs/PRODUCTWORKS_WORKER_OPERATIONS.md` (`CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`, Cloud Tasks queue & IAM, Cloud Scheduler sweep OIDC flags, `firestore.indexes.json`).
4. **Publish & Promote Container Digest:** Run `Cloud Run release image` (`workflow_dispatch` on `main`) after PR #97 merges → deploy digest to Preview (`us-west2`) → verify → deploy to Production (`us-west1`) with rollback revision recorded.

---

## 3. Highest-Priority Next Autonomous Code Tasks (Track 02)

Start the next coding session in this exact order (per Constitution Section 16 Prioritization):

1. **SEC-004 (Priority #1 Security — Legacy Stripe Endpoints):** Harden or delegate legacy `/api/stripe/create-checkout-session` (`stripeCheckoutHandler.ts`) and `/api/stripe/create-portal-session` (`stripePortalHandler.ts`) to `server/billingCheckoutService.ts` so email-only Stripe customer lookup and arbitrary `Origin`/`Referer` redirect URLs are eliminated without breaking backwards compatibility. Add regression tests.
2. **PR #93 & PR #95 Integration Follow-up:** Reconcile PR #93 cleanly on top of PR #97 if needed; after PR #95 merges, add view/download tracking, abuse reporting, and "Promote in ThreadsWorks" bridge.
3. **PR #87 & PR #88 Semantic Reconciliation:** Diff `productworks/intelligence-recovery` (#87) and `productworks/handoff-recovery` (#88) against `main` so native ProductWorks → ThreadsWorks / StoreWorks / DeliveryWorks / OfferWorks / FunnelWorks handoffs are clean and tested.
4. **Production & Preview Smoke Test Script (`scripts/smoke-test.ts`):** Add a non-destructive CLI smoke test validating `/api/health`, prerendered SEO routes, and auth rejection on protected routes for Level 4/5 verification.
5. **P1 Core App Polish:** Mobile ProductWorks form/progress polish (`WorkflowProgressBar.tsx`, `IdeaStageView.tsx`), PostArt live error diagnosis, and Analytics 24-hour check design.
