# ThreadsWorks & ContentPaysUs — Completed Tasks History

**Last Updated:** 2026-12-01  
**Baseline Commit:** `main` @ `a82d319`

Only tasks backed by verifiable commits, code inspection, and passing automated checks are listed here. Tasks requiring live GCP/production verification are marked `Implemented but unverified` in `docs/MASTER_BACKLOG.md`.

---

## 2026-12-01 — PR Consolidation & P0/Security Hardening (Google Antigravity)

| Task / Track | Description | Files Changed | Commit / PR | Validation Performed | Deployment Status | Limitations / Follow-ups |
| --- | --- | --- | --- | --- | --- | --- |
| **Permanent Knowledge System & Constitution** (#1, #2, #10, #13, #19, #312–#327, #329–#330) | Ratified 26-section ContentPaysUs Constitution in `AGENTS.md` and established complete 14-file GitHub memory system | `AGENTS.md`, 13 files in `docs/` | **PR #96** (`e94d246`) | L1–L2 (`validate` CI PASS) | Merged on `main`; docs only | Update docs every session per Section 20 |
| **P0 Observability, Worker OIDC/Retries, Unified Entitlements & CI** (#5, #14–#17, #29, #34, #108, #308) | Global `X-Request-Id` & redacted structured JSON logger; `/api/health` runtime identity; ProductWorks OIDC origin fallback, trailing-slash normalization, 401 diagnostics & 3-attempt transient Cloud Tasks retries; unified `getUserEntitlements` in `postArtRouter` & `generationLimitService`; `push: main` CI & dual-region Cloud Run inspection | `server/structuredLogger.ts`, `server.ts`, `server/productworksService.ts`, `server/productworksRoutes.ts`, `server/postArtRouter.ts`, `server/generationLimitService.ts`, `.github/workflows/*`, `tests/p0InfraWorkerMembership.test.ts` | **PR #97** (`ac9c852`) | L1–L2 (400/400 local + CI PASS) | Merged on `main`; awaiting image build & preview/prod rollout | Live Cloud Run env/IAM & Cloud Tasks/Scheduler check still required (`KI-006`) |
| **SEC-004 Legacy Stripe Hardening** (#196) | Delegated legacy `/api/stripe/create-checkout-session` and `/api/stripe/create-portal-session` to `server/billingCheckoutService.ts`, eliminating email-only customer lookup & unvalidated redirect URLs | `stripeCheckoutHandler.ts`, `stripePortalHandler.ts`, `tests/legacyStripeSecurity.test.ts` | **PR #98** (`29cf7ca`) | L1–L2 (20/20 billing tests + CI PASS) | Merged on `main`; awaiting image rollout | Live Stripe test-mode check on Preview (`us-west2`) pending |
| **ProductWorks Foreground Recovery** (#42) | Updated against latest `main` and merged open-tab checkpoint continuation when Cloud Tasks dispatch is degraded | `server/productworksRoutes.ts`, `server/productworksService.ts`, `ProductWorksStudio.tsx`, `CreateProgressStageView.tsx`, `productworksClient.ts`, `tests/productworks.test.ts` | **PR #93** (`b68b032`) | L1–L2 (53/53 PW tests + CI PASS) | Merged on `main`; awaiting image rollout | Live L4/L5 ProductWorks certification still required |
| **StoreWorks Free Digital Product Marketplace** (#134–#148, #150–#152, #154, #159) | Updated against latest `main` and merged public `/marketplace`, creator pages, and authenticated `/marketplace/publish` (PDF/ZIP/TXT/MD <= 10 MiB) | `server/freeMarketplace.ts`, `src/components/storeworks/FreeMarketplace.tsx`, `src/types/freeMarketplace.ts`, `server.ts`, `server/ecosystemRoutes.ts`, `OperationalAppModules.tsx`, `src/main.tsx`, `tests/freeMarketplace.test.ts` | **PR #95** (`a82d319`) | L1–L2 (408/408 full suite + CI run `46714573603` PASS) | Merged on `main`; awaiting image rollout | View/download counters, abuse reporting, promo bridge & L4/L5 mobile QA pending |
| **Superseded PR Cleanup** (#2) | Verified zero unique outstanding changes against `main` and closed PRs #86, #89, #91, #92 with audit comments | GitHub PR metadata only | Closed **#86, #89, #91, #92** | Exact git diff & file parity verified | N/A | Draft PRs #87 & #88 remain open for later reconciliation |

---

## Pre-Handoff Verified Merges on `main` (Nov 29 – Dec 1, 2026)

| Commit / PR | Description | Verified In Repo |
| --- | --- | --- |
| `ea7f6f2` / PR #94 | Unify verified owner membership across production and preview (`server/ownerEntitlement.ts`, `server/membershipAccessService.ts`, `server/entitlementService.ts`, `docs/OWNER_MEMBERSHIP_CLOUD_RUN.md`) | Code & tests verified; live Cloud Run env/IAM confirmation pending |
| `46bc874` | Make ProductWorks worker retries durable and idempotent (`server/productworksService.ts`, `server/productworksRoutes.ts`, `docs/PRODUCTWORKS_WORKER_OPERATIONS.md`) | Code & unit tests verified; live Cloud Tasks/Scheduler verification pending |
| `518898e` / PR #90 | Integrate synchronized ProductWorks and Calendar (`server/bulkScheduleRouter.ts`, `AddAllToCalendarModal.tsx`, `CalendarView.tsx`, `Planner/*`, `tests/calendarGapPlanner.test.ts`) | Merged and passing full suite |
| PR #85, #74, #73, #72, #71, #69 | Canonical Shared Brain / Intelligence asset lineage, pagination, live asset reads, and project authorization | Merged into `server/sharedIntelligenceService.ts` and verified in tests |
| PR #81–#84 | ProductWorks 34% section checkpoint serialization & saved project retry recovery | Merged and verified in `tests/productworksPhase1Recovery.test.ts` |
| PR #76–#80 | Independent Cloud Run container build (`Dockerfile`), GitHub WIF connectivity, release inspection, and worker smoke-test guard (`THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`) | Merged and CI-verified |
| PR #64–#68, #70 | Universal Commerce billing hardening: signed webhook deletion guard, customer ownership isolation, checkout clock precision, cancellation ordering, ProductWorks billing lifecycle | Merged and verified in `tests/universalBilling.test.ts` and `tests/universalCommerce.test.ts` |
| Firestore Rules & Indexes (`firestore.rules`, `firestore.indexes.json`) | Global default-deny, `protectedUserBillingFields()`, user-scoped `stripe_subscriptions` reads, 12 composite indexes | Verified in `tests/productworksPhase2Security.test.ts` |
| Legacy Launch Kit reconciliation (`server/funnelworksRoutes.ts`) | Accepts both `concept`/flat payloads and `storefront`/`storefrontCopy`; shares `getUserEntitlements` | Verified in `tests/launchKitEntitlements.test.ts` |
| Post Responder screenshot upload & input reset (`PostResponder.tsx`, `postResponderInput.ts`) | PNG/JPEG/WebP <= 5 MB upload, clears inputs on submit with restore on error | Verified in `tests/postResponderInput.test.ts` |
| Standalone PWA detection (`standaloneAuth.ts`) & Preview Auth Handoff (`previewAuthHandoff.ts`) | Standalone display mode detection + preview bridge handoff | Verified in `tests/standaloneAuth.test.ts` & `tests/authRegression.test.ts` |
| Academy curriculum & SEO prerendering (`src/data/academy/*`, `scripts/prerender-marketing.ts`) | *How to Get Your First Sale* + *How to Get Your First 1,000 Followers* + 16 prerendered pages | Verified in `tests/academyCurriculum.test.ts` & `tests/seoMarketingPrerender.test.ts` |
