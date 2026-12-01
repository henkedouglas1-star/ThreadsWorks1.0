# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01  
**Authoritative Branch:** `main` @ `91d326b` (+ Tasks #331 & #332 repair PR)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Production Target:** `threadsworks.com` — Cloud Run service `threadsworks` (`us-west1`)  
**Preview Target:** Cloud Run service `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`)

---

## 1. Consolidated `main` Verification Baseline

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Auth Regression Lock (`npm run test:auth`) | **PASS** | **23 / 23** tests passed |
| Voice-to-Text Regression (`npm run test:voice`) | **PASS** | **13 / 13** tests passed |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **416 / 416** tests passed, 0 failed (includes 8 new Task #331 & #332 regression tests) |
| Production Build (`npm run build` + `node --check dist/server.cjs`) | **PASS** | Vite 2,440 modules (including lazy `FreeMarketplace` chunk); 16 static SEO pages + `dist/server.cjs` (2.6 MB) verified |
| Latest Published Cloud Run Image (`cloud-run-build.yml`, run `46680560932`) | **STALE vs `main`** | Last published from `ea7f6f2` (`sha256:f1bc8d8ba...`). Trigger `Cloud Run release image` on `main` when ready for preview rollout. |

---

## 2. Pull Request Consolidation Status (as of 2026-12-01)

### Merged Into `main`
- **PR #96** (`e94d246`) — ContentPaysUs Permanent Constitution (`AGENTS.md`) & 14-file Permanent Knowledge System
- **PR #97** (`ac9c852`) — Structured redacted error logging (`server/structuredLogger.ts`), ProductWorks OIDC audience normalization & transient Cloud Tasks retries, unified PostArt & GenerationLimit entitlements, `push: main` CI trigger, dual-region (`us-west1`/`us-west2`) Cloud Run inspection
- **PR #98** (`29cf7ca`) — SEC-004 hardening: delegated legacy `/api/stripe/create-checkout-session` and `/api/stripe/create-portal-session` to `server/billingCheckoutService.ts`
- **PR #93** (`b68b032`) — ProductWorks open-tab checkpoint continuation during Cloud Tasks dispatch outages
- **PR #95** (`a82d319`) — StoreWorks Free Digital Product Marketplace (`/marketplace`, `/marketplace/publish`)
- **PR #99** (`91d326b`) — Permanent documentation consolidation & bug registration (332 tasks)
- **Tasks #331 & #332 Repair PR** (`fix/tasks-331-332-scheduling-and-7post-generation`) — Four-part thread scheduling repair + reliable 1/4/7-post generation with adaptive split recovery & structured diagnostics

### Verified & Closed as Superseded
- **PR #86** — Superseded by stricter `firestore.rules`, `entitlementService.ts`, and `funnelworksUsageService.ts` on `main`
- **PR #89** — Superseded by merged PR #90 (all 12 calendar files byte-for-byte identical on `main`)
- **PR #91** — Superseded by `46bc874` + merged PR #97 (`ac9c852`)
- **PR #92** — Superseded by merged PR #97 (`ac9c852`)

### Remaining Open Pull Requests (2 Draft PRs)
| PR | Branch | State / CI | Disposition |
| --- | --- | --- | --- |
| **#87** | `productworks/intelligence-recovery` | Draft / CI PASS | Left open for dedicated semantic reconciliation against `main` |
| **#88** | `productworks/handoff-recovery` | Draft (stacked on `#87`) | Left open for dedicated semantic reconciliation after `#87` |

---

## 3. Recently Repaired Production Bugs (Locally Validated L2 — Live Rollout Pending)

1. **Task #331 (`KI-012`):** Fixed four-part & single-part thread scheduling 409 conflicts (`isLocalOnlyId`, `isSingleScheduleEligible`, transactional `clientRequestId` retry idempotency). Requires live preview/production rollout verification.
2. **Task #332 (`KI-013`):** Fixed 7-post generation HTTP 504 `DEADLINE_EXCEEDED` (safe <=2-post chunks + concurrency 2 via `computeBatchExecutionProfile`, per-attempt `deadlineAtMs` clamping, `executeChunkWithSplitRecovery`, prefetched chunk & sibling preservation, expired-job reservation release, structured diagnostics). Requires live Gemini/preview/production rollout verification.

---

## 4. Infrastructure & Live Production Verification Gaps

This VM has authenticated GitHub access (`gh`) but **no live GCP (`gcloud`), Firebase CLI, or live Stripe credentials**:
1. Run `Cloud Run release inspection` (`workflow_dispatch` on `main`) to inspect `us-west1` and `us-west2` revisions and critical env var presence.
2. Confirm whether `threadsworks.com` uses direct Cloud Run domain mapping or Firebase Hosting before editing `firebase.json` (`KI-001`).
3. Confirm `CONTENTPAYS_FOUNDER_UID`, `CONTENTPAYS_FOUNDER_EMAIL`, `roles/firebaseauth.viewer`, Cloud Tasks queue/IAM, Cloud Scheduler sweep OIDC flags, and deployed `firestore.indexes.json` in `studio-6594275665-9cb0f`.
4. Build a fresh reviewed image from consolidated `main` via `Cloud Run release image`, validate Preview (`us-west2`), and obtain production approval before promoting to `us-west1`.
