# ThreadsWorks & ContentPaysUs — Current State

**Last Updated:** 2026-12-01  
**Authoritative Branch:** `main` @ `ea7f6f2f16da8431506dedc1d658b86770611570` (PR #94 merged)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Firestore Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Production Target:** `threadsworks.com` — Cloud Run service `threadsworks` (`us-west1`)  
**Preview Target:** Cloud Run service `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`)

---

## 1. Local & CI Verification Baseline (`main` @ `ea7f6f2`)

| Check | Status | Details |
| --- | --- | --- |
| TypeScript (`npm run lint`) | **PASS** | `tsc --noEmit` — 0 errors |
| Automated Test Suite (`THREADSWORKS_TEST_OFFLINE=1 npm test`) | **PASS** | **395 / 395** tests passed, 0 failed (82.8s) |
| Production Build (`npm run build`) | **PASS** | Vite built 2,438 modules; 16 static marketing/academy HTML pages + `app.html` + `sitemap.xml` + `robots.txt` prerendered; `dist/server.cjs` (2.5 MB) verified with `node --check` |
| Cloud Run Image Publish (`cloud-run-build.yml`, run `46680560932`) | **PASS** | Published `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed:ea7f6f2f16da8431506dedc1d658b86770611570` (`sha256:f1bc8d8ba739fd0d5c6b63447c863a37dbceb00a291eb415518cbafb1c2b5879`). **Note:** Workflow publishes image only; live Cloud Run rollout requires explicit deploy. |

---

## 2. Open Pull Request Audit (as of 2026-12-01)

There are **8 open pull requests** and **80+ stale remote branches** in `henkedouglas1-star/ThreadsWorks1.0`.

| PR | Branch | State / CI | Mergeable | Disposition & Evidence |
| --- | --- | --- | --- | --- |
| **#95** | `feat/storeworks-free-marketplace` | Open / CI PASS | `MERGEABLE` | **High-value P2 feature.** Implements public `/marketplace`, creator pages, authenticated `/marketplace/publish`, PDF/ZIP/TXT/MD up to 10 MiB on Firebase Storage, and StoreWorks integration. Ready for review & merge after P0 blockers settle. |
| **#93** | `fix/productworks-foreground-recovery` | Open / CI PASS | `MERGEABLE` | **High-value P0 resilience.** Allows ProductWorks Studio to step through checkpoints from an open authenticated tab if Cloud Tasks dispatch fails, preserving background worker behavior when healthy. |
| **#92** | `fix/productworks-worker-audience-resolution` | Open / CI PASS | `MERGEABLE` | **P0 worker fix.** Resolves `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` fallback to `PRODUCTWORKS_WORKER_BASE_URL` origin and parses comma-separated allowlists cleanly. Consolidated with OIDC diagnostics & transient retries in the P0 fix track. |
| **#91** | `fix/productworks-dispatch-retry` | Draft / CI PASS | `CONFLICTING` | Partially superseded by `46bc874` on `main`, but its bounded transient Cloud Tasks retry loop (408/429/5xx/network) and transactional dispatch-metadata guard are still missing on `main` and carried forward into the P0 fix track. |
| **#89** | `threadsworks/calendar-simplification` | Draft / Validation only | `CONFLICTING` | **Superseded by merged PR #90** (`release/productworks-calendar-integration`). Keep closed/archived once calendar verification passes. |
| **#88** | `productworks/handoff-recovery` | Draft (base: `#87`) | `MERGEABLE` | Recovers native ecosystem handoffs and 1/4/7 campaign drafts. Requires semantic reconciliation against `main` (`server/productworksService.ts`, `server/ecosystemRoutes.ts`) before merging. |
| **#87** | `productworks/intelligence-recovery` | Draft | `MERGEABLE` | Recovers business-scoped Shared Intelligence and historical content index. Needs diff audit against `main` (which already contains `server/historicalContentBackfillService.ts` and `server/sharedIntelligenceService.ts`). |
| **#86** | `productworks/security-recovery` | Draft | `CONFLICTING` | **Superseded on `main`.** `main`'s `firestore.rules` already enforces a stricter `protectedUserBillingFields()` list and user-scoped `stripe_subscriptions` reads, and `server/funnelworksUsageService.ts` already delegates to `getUserEntitlements()`. |

---

## 3. Infrastructure & Live Production Verification Gaps

This development environment has authenticated GitHub access (`gh`) and local Node 22 / Docker build tooling, but **does not hold live Google Cloud (`gcloud`), Firebase CLI, or Stripe live credentials**. Live GCP inspections and deployments are performed via GitHub Actions Workload Identity Federation (`contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`) or by the founder in Google Cloud Console.

Key live verification items still open:
1. Confirm exact serving revision and container digest in `us-west1` (`threadsworks`) vs `us-west2` (`ais-dev-wqabw2zr6tsvgudvy34ugu`).
2. Confirm `CONTENTPAYS_FOUNDER_UID` and `CONTENTPAYS_FOUNDER_EMAIL` are set and runtime service accounts hold `roles/firebaseauth.viewer` (`firebaseauth.users.get`) in both `us-west1` and `us-west2`.
3. Confirm `firebase.json` Hosting rewrite (`serviceId: "ais-dev-wqabw2zr6tsvgudvy34ugu"`, `region: "us-west2"`) is NOT misrouting production `threadsworks.com/api/**` traffic to preview.
4. Confirm Cloud Tasks queue (`PRODUCTWORKS_TASKS_*`), Cloud Scheduler sweep job (`POST /api/productworks/worker/sweep`), OIDC audience, IAM permissions (`cloudtasks.tasks.create`, `cloudtasks.tasks.get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and Firestore composite indexes are deployed in `studio-6594275665-9cb0f`.
5. Run live end-to-end acceptance tests (ProductWorks generation/recovery, ThreadsWorks 1/4/7 generation + scheduling, Stripe test/live checkout + webhooks) against the deployed candidate revision before lifting ProductWorks' `In Development` label.

---

## 4. Existing Repository Documentation Preserved

All pre-existing docs remain intact and are cross-linked from the new persistent memory system:
- `docs/OWNER_MEMBERSHIP_CLOUD_RUN.md` — Owner entitlement setup for `us-west1` and `us-west2`
- `docs/PRODUCTWORKS_WORKER_OPERATIONS.md` — Cloud Tasks, Cloud Scheduler, OIDC, and retry operations
- `docs/RELEASE_BACKLOG.md` — 2026-11-30 release baseline and gate checklist
- `docs/PRODUCTWORKS_TECHNICAL_AUDIT.md` — Deep ProductWorks technical audit
- `docs/PRODUCTWORKS_BASELINE_RECONCILIATION.md` — Baseline reconciliation ledger
- `docs/ai-writer-acceptance-test.md` — AI writer acceptance criteria
- `COMMERCIAL_ROADMAP.md` & `MEMBERSHIP_RELEASE.md` — Commercial phases and billing gates
