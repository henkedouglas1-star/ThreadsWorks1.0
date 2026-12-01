# ThreadsWorks & ContentPaysUs — Deployment & Operations Runbook

**Last Updated:** 2026-12-01 (Verified via Inspection Run `46747415784` & Release Build Run `46745752910`)  
**Single Source of Truth:** GitHub (`henkedouglas1-star/ThreadsWorks1.0`, `main` branch)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Production Service:** `threadsworks` (`us-west1`, `threadsworks.com` via direct Cloud Run domain mapping → `https://threadsworks-w6rbim5tsa-uw.a.run.app`, runtime SA `509495617419-compute@developer.gserviceaccount.com`)  
**Preview Service:** None currently provisioned in `studio-6594275665-9cb0f` (`us-west2` services = `[]`; `ais-dev-wqabw2zr6tsvgudvy34ugu` is an external Google AI Studio sandbox). Preview can be served via `--no-traffic --tag=preview` on `threadsworks` (`us-west1`) or a dedicated preview service created once with public invoker IAM.  
**Artifact Registry:** `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed`  
**Latest Verified Release Digest (`bd92cb0`):** `sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6`

Cross-references preserved in repo:
- `docs/OWNER_MEMBERSHIP_CLOUD_RUN.md`
- `docs/PRODUCTWORKS_WORKER_OPERATIONS.md`
- `docs/RELEASE_BACKLOG.md`

---

## 1. End-to-End Development & Release Workflow

```
Google Antigravity (feature branch)
  → Local Validation (`THREADSWORKS_TEST_OFFLINE=1 npm run validate`)
  → Push Branch + Open PR against `main`
  → GitHub Actions (`ThreadsWorks validation` + `Cloud Run release image` build check)
  → Reviewed Merge to `main`
  → Trigger `Cloud Run release image` (`workflow_dispatch` on `main`) → Immutable Digest Published
  → Deploy Candidate Digest to Preview (`--no-traffic --tag=preview` on `threadsworks` or dedicated preview service) & Smoke Test
  → Deploy Verified Digest to Production (`us-west1`, `--no-traffic --tag=candidate`)
  → Smoke Test Candidate URL → Shift 100% Traffic (preserve previous revision for instant rollback)
```

**Strict Rules:**
- Never push unvalidated code directly to `main`.
- Never claim deployment success until the live revision URL and `/api/health` are verified.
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
| `THREADS_APP_ID` / `VITE_THREADS_APP_ID` | Server / Build | No | Meta Threads OAuth App ID |
| `THREADS_APP_SECRET` | Server | **Yes** | Meta Threads OAuth App Secret |
| `VITE_GA_TRACKING_ID` | Build | No | Google Analytics Measurement ID |

### Owner Entitlement & Universal Commerce (Stripe)
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `CONTENTPAYS_FOUNDER_UID` | Server (West1 & Preview) | No | Authoritative Firebase Auth UID for verified owner (`henkedouglas1@gmail.com`) — currently **MISSING** on West1! |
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

Verified via `Cloud Run release inspection` (run `46747415784`):
- **GitHub Actions Deployer SA (`contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`):**
  - **GRANTED:** `run.services.get`, `run.services.list`, `run.services.create`, `run.services.update`, `run.services.getIamPolicy`, `run.revisions.get`, `iam.serviceAccounts.actAs` on `509495617419-compute@developer.gserviceaccount.com`, Artifact Registry push.
  - **MISSING:** `run.services.setIamPolicy`, `cloudtasks.queues.list`, `cloudscheduler.jobs.list`, `resourcemanager.projects.getIamPolicy`.
  - **Automated Preview Deployment Verdict:** GitHub Actions **CAN** deploy a `--no-traffic --tag=preview` candidate revision to `threadsworks` (`us-west1`, 0% production traffic) or update an existing preview service. It cannot grant public invoker (`--allow-unauthenticated`) to a brand-new Cloud Run service without `run.services.setIamPolicy`.

### Remaining Founder Manual GCP Actions
1. **Owner Entitlement Env Var & IAM (West1 + Preview):**
   - Set `CONTENTPAYS_FOUNDER_UID` on `threadsworks` (`us-west1`) (and on any preview service) to the Firebase Auth UID for `henkedouglas1@gmail.com`. (`CONTENTPAYS_FOUNDER_EMAIL` is already SET on West1.)
   - Confirm runtime SA `509495617419-compute@developer.gserviceaccount.com` has `roles/firebaseauth.viewer` (`firebaseauth.users.get`) in `studio-6594275665-9cb0f`.
2. **ProductWorks Timeout, Env, Cloud Tasks & Scheduler (West1):**
   - Increase `threadsworks` (`us-west1`) request timeout from **`300s`** to **`1800s`**.
   - Set `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true` once Cloud Tasks + Cloud Scheduler delivery is verified.
   - Verify Cloud Tasks queue exists with bounded retries (`--max-attempts=12 --min-backoff=10s --max-backoff=300s --max-doublings=5`), runtime SA has `cloudtasks.tasks.create`, `cloudtasks.tasks.get`, `iam.serviceAccounts.actAs`, `roles/datastore.user`, and OIDC SA has `roles/run.invoker`.
   - Verify Cloud Scheduler sweep job targets `POST https://threadsworks-w6rbim5tsa-uw.a.run.app/api/productworks/worker/sweep` with `--oidc-service-account-email` and `--oidc-token-audience` matching `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`.
3. **Preview Service Choice (West2 vs Tagged West1 Candidate):**
   - Because `us-west2` has 0 Cloud Run services in `studio-6594275665-9cb0f`, either:
     - **Option A (zero new resources):** Deploy `sha256:69f9e08c...` to `threadsworks` (`us-west1`) with `--no-traffic --tag=preview` (0% live traffic impact) for preview verification; OR
     - **Option B (dedicated `us-west2` preview):** Create a `threadsworks-preview` service in `us-west2` once in GCP Console (with Stripe test mode + `CONTENTPAYS_FOUNDER_UID`/`EMAIL` + public invoker IAM) so GitHub Actions can update it automatically on future commits.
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

- [ ] Feature branch rebased/merged cleanly onto latest `main`
- [ ] `THREADSWORKS_TEST_OFFLINE=1 npm run validate` passes (lint + auth + voice + full tests + build)
- [ ] PR reviewed and merged to `main`
- [ ] `Cloud Run release image` workflow run on `main` succeeds; record exact commit SHA and `sha256:...` digest
- [ ] Deploy immutable digest to Preview (`us-west2`) and run preview smoke checks (`/api/health`, owner entitlements, core flows)
- [ ] Record current live Production (`us-west1`) revision name for rollback
- [ ] Deploy immutable digest to Production (`us-west1`) with `--no-traffic --tag=candidate`
- [ ] Verify candidate `/api/health`, zero startup errors in Cloud Logging, and non-destructive endpoint checks
- [ ] Shift traffic to candidate revision and verify live `threadsworks.com`
- [ ] Record deployment in `docs/DEVELOPMENT_LOG.md`

---

## 5. Rollback Checklist (Under 2 Minutes)

If a newly promoted production revision exhibits elevated 5xx errors, auth failures, or worker regressions:

1. Identify the last known-good revision recorded in the release checklist (or list revisions):
   ```bash
   gcloud run revisions list --service=threadsworks --region=us-west1 --project=studio-6594275665-9cb0f --limit=5
   ```
2. Route 100% traffic back to the previous healthy revision immediately (no rebuild needed):
   ```bash
   gcloud run services update-traffic threadsworks \
     --project=studio-6594275665-9cb0f --region=us-west1 \
     --to-revisions="$PREVIOUS_HEALTHY_REVISION=100"
   ```
3. Verify `https://threadsworks.com/api/health` returns `200 OK` with the restored revision ID.
4. Capture structured error logs (`requestId`, `jobId`, `failureReason`) from Cloud Logging and log the incident in `docs/KNOWN_ISSUES.md` and `docs/DEVELOPMENT_LOG.md`.
5. Never delete customer Firestore collections or Stripe billing records during rollback.
