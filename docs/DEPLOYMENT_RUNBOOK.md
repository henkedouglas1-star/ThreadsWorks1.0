# ThreadsWorks & ContentPaysUs — Deployment & Operations Runbook

**Last Updated:** 2026-12-01 (Verified via Production Promotion Run `46785679891`, Post-Promote Inspection Run `46785844822`, Preview Deploy Run `46785173555`, and Release Build Run `46784399500`)  
**Single Source of Truth:** GitHub (`henkedouglas1-star/ThreadsWorks1.0`, `main` branch)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Active Production Service (100% traffic):** `threadsworks` (`us-west1`, `https://threadsworks.com`, active revision **`threadsworks-00298-how`**, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Rollback Target):** **`threadsworks-00290-rl4`**  
**Active Preview Revision (0% production traffic, Founder Option A):** **`threadsworks-00297-quc`** → **`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`** (`tag: preview`, `timeout=1800s`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`)  
**Artifact Registry:** `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed`  
**Live Consolidated Release Digest (`7e21a24`):** OCI Index `sha256:669ddab61d6304c194aeee1ff3a676268b07e180c338169f9ec824715aa2dc6b` (`linux/amd64` active revision digest: `sha256:ffc3f3c62e696d81fe5487467cfe49339179e3efa8de0ebb4410e70f9ea0ed1d`)

Cross-references preserved in repo:
- `docs/OWNER_MEMBERSHIP_CLOUD_RUN.md`
- `docs/PRODUCTWORKS_WORKER_OPERATIONS.md`
- `docs/RELEASE_BACKLOG.md`

---

## 1. End-to-End Automated Development & Release Pipeline

```
Google Antigravity (feature branch)
  → Local Validation (`THREADSWORKS_TEST_OFFLINE=1 npm run validate`)
  → Push Branch + Open PR against `main`
  → GitHub Actions (`ThreadsWorks validation` + `Cloud Run release image` build check)
  → Reviewed Merge to `main`
  → Trigger `Cloud Run release image` (`cloud-run-build.yml` on `main`) → Immutable Digest Published
  → Trigger `Cloud Run preview deploy` (`cloud-run-preview-deploy.yml` on `main`)
      • Verifies CI pass on source_commit + Artifact Registry tag→digest provenance
      • Captures current 100%-traffic production revision as rollback target
      • Deploys `--no-traffic --tag=preview --timeout=1800` with `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`
      • Cryptographically verifies resolved `linux/amd64` digest & 100% prod / 0% preview traffic isolation
      • Runs 16-check non-destructive `scripts/verify-preview-release.mjs` smoke suite
  → Founder Authenticated Preview QA on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`
  → Trigger `Cloud Run production promote and rollback` (`cloud-run-production-promote.yml` on `main`)
      • Requires `environment: production` approval + typed `PROMOTE_TO_PRODUCTION`
      • Zero container rebuild: promotes exact verified preview digest with background workers re-enabled (`--remove-env-vars=THREADSWORKS_DISABLE_BACKGROUND_WORKERS`), verifies `prod-candidate` `/api/health`, shifts 100% traffic, and verifies `https://threadsworks.com/api/health`
      • Instant rollback via same workflow (`action=rollback`, `target_revision=<prior-rev>`, `confirm_action=ROLLBACK_PRODUCTION`)
```

**Strict Rules:**
- Never push unvalidated code directly to `main`.
- Never submit real Stripe payments or destructive mutations on the tagged West1 preview URL (shares production Firestore & live Stripe keys; `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` prevents autonomous background sweeps).
- Never claim authenticated workflows verified until actually tested in an authenticated session.
- Never paste API keys, Firebase ID tokens, Stripe secrets, or service account keys into commits, docs, or chat logs.

---

## 2. Complete Environment Variable Inventory (Names Only — Zero Secret Values)

### Core Runtime & AI
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Runtime | No | `production` (set in `Dockerfile`) |
| `PORT` | Runtime | No | `3000` (set in `Dockerfile`) |
| `APP_URL` / `VITE_APP_URL` | Server / Build | No | Canonical HTTPS app origin for OAuth & links |
| `GEMINI_API_KEY` | Server | **Yes** | Google Gemini API credential (currently plain env on West1; migrate to Secret Manager) |
| `GEMINI_MODEL` / `PRODUCTWORKS_MODEL` / `FUNNELWORKS_MODEL` / `ECOSYSTEM_AI_MODEL` / `POST_ART_MODEL` / `DEMAND_GROUNDING_MODEL` | Server | No | Optional model overrides |
| `BRAVE_SEARCH_API_KEY` | Server | **Yes** | DemandWorks public web research (currently **MISSING** on West1) |
| `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` | Server | No | Unset in prod; `1` disables background sweeps during release smoke tests |
| `THREADSWORKS_COMMIT_SHA` | Build/Runtime | No | Optional commit identifier exposed safely via `/api/health` |

### Meta Threads & Analytics
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `THREADS_APP_ID` | Server | No | Meta Threads OAuth App ID; production must be T-Works App ID `2270750866796278` |
| `THREADS_APP_SECRET` | Server | **Yes** | Meta Threads OAuth App Secret |
| `VITE_GA_TRACKING_ID` | Build | No | Google Analytics Measurement ID |

#### Threads OAuth credential invariant

The server reads `THREADS_APP_ID` and `THREADS_APP_SECRET` only. `THREADS_APP_SECRET` must be the current Meta App Secret for T-Works App ID `2270750866796278`; it must never be placed in a `VITE_*` variable, source code, browser bundle, logs, or chat. The application fails closed when the secret is missing and rejects the legacy parent App ID. Update the Cloud Run production environment (or its Secret Manager reference) for `THREADS_APP_SECRET` directly; do not paste the value into the repository or a conversation. Because the previous implementation contained a fallback credential, rotate the Meta App Secret before updating production, then validate the live OAuth exchange.

### Owner Entitlement & Universal Commerce (Stripe)
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `CONTENTPAYS_FOUNDER_UID` | Server (West1 & Preview) | No | Authoritative Firebase Auth UID for verified owner (`henkedouglas1@gmail.com`) — **SET** & preserved on West1 |
| `CONTENTPAYS_FOUNDER_EMAIL` | Server (West1 & Preview) | No | `henkedouglas1@gmail.com` (**SET** on West1) |
| `STRIPE_SECRET_KEY` | Server | **Yes** | Stripe secret key (`sk_live_...` in West1, `sk_test_...` in Preview) |
| `STRIPE_WEBHOOK_SECRET` | Server | **Yes** | Stripe webhook signing secret |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Client | No | Stripe publishable key |
| `MEMBERSHIP_STRIPE_MODE` | Server | No | `live` (West1) or `test` (Preview) |
| `MEMBERSHIP_CHECKOUT_ENABLED` | Server | No | Enables membership checkout flows |
| `MEMBERSHIP_PORTAL_CONFIGURATION_ID` | Server | No | Optional Stripe Billing Portal config ID |
| `STRIPE_MONTHLY_PRICE_ID` / `STRIPE_YEARLY_PRICE_ID` | Server | No | ThreadsWorks Pro ($7/mo, $59/yr) |
| `STRIPE_APP_PRODUCTWORKS_PRICE_ID` | Server | No | ProductWorks Pro ($9/mo) |
| `STRIPE_CLUB_PRICE_ID` | Server | No | ContentPaysClub ($29/mo) |
| `STRIPE_BUNDLE_PRICE_ID` | Server | No | ContentPaysBundle ($100/mo) |

### ProductWorks Durable Worker (Cloud Tasks & Cloud Scheduler)
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `PRODUCTWORKS_TASKS_PROJECT` | Server | No | `studio-6594275665-9cb0f` (**SET** on West1) |
| `PRODUCTWORKS_TASKS_REGION` | Server | No | Cloud Tasks queue region (**SET** on West1) |
| `PRODUCTWORKS_TASKS_QUEUE` | Server | No | Queue ID only (**SET** on West1) |
| `PRODUCTWORKS_WORKER_BASE_URL` | Server | No | HTTPS Cloud Run service origin (**SET** on West1) |
| `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` | Server | No | Exact OIDC token audience (**SET** on West1) |
| `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` | Server | No | Exact OIDC signer SA email (**SET** on West1; `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` also SET) |
| `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` | Server | No | `true` in production (currently **MISSING** on West1) |
| `PRODUCTWORKS_ALLOW_INLINE_FALLBACK` | Server | No | Leave unset in production (confirmed **MISSING** on West1) |
| `PRODUCTWORKS_WORKER_SECRET` / `CRON_SECRET_KEY` | Server | **Yes** | Optional fallback shared secret (`PRODUCTWORKS_WORKER_SECRET` **SET**, `CRON_SECRET_KEY` **MISSING**) |

### Integrations
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `CASH_MACHINE_AI_URL` / `CASH_MACHINE_AI_TOKEN` | Server | **Yes** | Optional Cash Machine AI server-to-server integration (**SET** on West1) |

---

## 3. Verified Deployer Capabilities & Remaining Manual GCP Configuration

Verified via `Cloud Run release inspection` (run `46747415784`) and `Cloud Run preview deploy` (run `46774202755`):
- **GitHub Actions Deployer SA (`contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`):**
  - **GRANTED:** `run.services.get`, `run.services.list`, `run.services.create`, `run.services.update`, `run.services.getIamPolicy`, `run.revisions.get`, `iam.serviceAccounts.actAs` on `509495617419-compute@developer.gserviceaccount.com`, Artifact Registry push & manifest inspection.
  - **MISSING:** `firebaseauth.users.get`, `firebaseauth.configs.get`, `logging.logEntries.list`, `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`.
  - **Automated Pipeline Status:** Zero-traffic tagged preview deployment (`--no-traffic --tag=preview --timeout=1800`) is **LIVE & AUTOMATED** via `.github/workflows/cloud-run-preview-deploy.yml` (Run `46774202755` **PASS**, **16/16** smoke checks + live `/advance` route verified, `CONTENTPAYS_FOUNDER_UID=SET` preserved). Manual-approval production promotion and instant rollback are ready in `.github/workflows/cloud-run-production-promote.yml`.

### Remaining Founder Manual Actions
1. **Owner Entitlement Status (Configured & Preserved):**
   - `CONTENTPAYS_FOUNDER_EMAIL=SET` and `CONTENTPAYS_FOUNDER_UID=SET` are both preserved on preview revision `threadsworks-00296-nur` (33 env vars preserved). No further founder UID changes are needed; keep `509495617419-compute@developer.gserviceaccount.com` assigned `roles/firebaseauth.viewer`.
2. **ProductWorks Cloud Tasks, Scheduler & Durable Dispatch (West1):**
   - Request timeout is already upgraded to **`1800s`** on preview revision `threadsworks-00296-nur` (and carried forward on production promotion).
   - Keep `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` unset until you confirm in GCP Console: Cloud Tasks queue exists with bounded retries (`--max-attempts=12 --min-backoff=10s --max-backoff=300s --max-doublings=5`), runtime SA has `cloudtasks.tasks.create`, `cloudtasks.tasks.get`, `iam.serviceAccounts.actAs`, `roles/datastore.user`, OIDC SA has `roles/run.invoker`, and Cloud Scheduler sweep job targets `POST https://threadsworks-w6rbim5tsa-uw.a.run.app/api/productworks/worker/sweep` with matching OIDC flags.
3. **GitHub `production` Environment Protection (Recommended Hardening):**
   - In GitHub Repo → **Settings → Environments → `production`**, enable **Required reviewers** and add yourself so `Cloud Run production promote and rollback` requires a GitHub approval click in addition to typing `PROMOTE_TO_PRODUCTION`.
4. **Firestore Indexes & Rules:**
   - Deploy `firestore.indexes.json` and `firestore.rules` to named DB `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d` via:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes --project studio-6594275665-9cb0f
     ```
5. **Firebase Hosting Cleanup (`KI-001`):**
   - Confirmed `threadsworks.com` maps directly to Cloud Run `threadsworks` (`us-west1`) (NOT Firebase Hosting). Do NOT run `firebase deploy --only hosting` until `firebase.json` lines 52–59 are updated away from `ais-dev-wqabw2zr6tsvgudvy34ugu`.
6. **Secret Manager Hardening (Post-Rollout Hygiene):**
   - Migrate sensitive plain env vars on West1 (`GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `THREADS_APP_SECRET`, `PRODUCTWORKS_WORKER_SECRET`) from plain env (`secretRef=0`) to Secret Manager references.

---

## 4. Release Checklist

- [x] Feature branch rebased/merged cleanly onto latest `main` (`a3e3b43` — PR #107)
- [x] `THREADSWORKS_TEST_OFFLINE=1 npm run validate` passes (lint + auth + voice + 425/425 tests + build)
- [x] `Cloud Run release image` workflow run on `main` succeeded (`46773328458` → `sha256:70ea4320...` / `linux/amd64` `sha256:58b6ff3f...`)
- [x] `Cloud Run preview deploy` workflow run on `main` succeeded (`46774202755` → `threadsworks-00296-nur` at `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, 0% prod traffic, **16/16** smoke checks PASS + live `/advance` route verified; `CONTENTPAYS_FOUNDER_UID=SET` preserved; rollback target unchanged: `threadsworks-00290-rl4`)
- [ ] Founder verifies authenticated Level 4 flows on Preview (1, 4, and 7-post durable chunked generation + incremental posts streaming, 1/4-part scheduling, Owner Bundle membership)
- [ ] Founder triggers `Cloud Run production promote and rollback` (`action=promote`, `target_revision=threadsworks-00296-nur`, `confirm_action=PROMOTE_TO_PRODUCTION`)
- [ ] Post-promotion live `https://threadsworks.com/api/health` + Level 5 customer checks verified
- [ ] Record promotion in `docs/DEVELOPMENT_LOG.md`

---

## 5. Rollback Checklist (Under 2 Minutes)

If a newly promoted production revision exhibits elevated 5xx errors, auth failures, or worker regressions:

1. **Automated 1-Click Rollback (Recommended — Zero Rebuild):**
   - Open GitHub Actions → **`Cloud Run production promote and rollback`** → **Run workflow** on `main`:
     - `action`: `rollback`
     - `target_revision`: `threadsworks-00290-rl4` (or last recorded known-good revision)
     - `confirm_action`: `ROLLBACK_PRODUCTION`
2. **CLI Fallback (if GitHub Actions is unavailable):**
   ```bash
   gcloud run services update-traffic threadsworks \
     --project=studio-6594275665-9cb0f --region=us-west1 \
     --to-revisions="threadsworks-00290-rl4=100"
   ```
3. Verify `https://threadsworks.com/api/health` returns `200 OK` with the restored revision ID.
4. Capture structured error logs (`requestId`, `jobId`, `failureReason`) from Cloud Logging and log the incident in `docs/KNOWN_ISSUES.md` and `docs/DEVELOPMENT_LOG.md`.
5. Never delete customer Firestore collections or Stripe billing records during rollback.
