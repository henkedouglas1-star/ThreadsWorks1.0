# ThreadsWorks & ContentPaysUs — Deployment & Operations Runbook

**Last Updated:** 2026-12-01  
**Single Source of Truth:** GitHub (`henkedouglas1-star/ThreadsWorks1.0`, `main` branch)  
**Google Cloud Project:** `studio-6594275665-9cb0f`  
**Production Service:** `threadsworks` (`us-west1`, `threadsworks.com`)  
**Preview Service:** `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`)  
**Artifact Registry:** `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed`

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
  → Deploy Candidate Digest to Preview (`us-west2`) & Smoke Test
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
| `GEMINI_API_KEY` | Server | **Yes** | Google Gemini API credential (Secret Manager) |
| `GEMINI_MODEL` / `PRODUCTWORKS_MODEL` / `FUNNELWORKS_MODEL` / `ECOSYSTEM_AI_MODEL` / `POST_ART_MODEL` / `DEMAND_GROUNDING_MODEL` | Server | No | Optional model overrides |
| `BRAVE_SEARCH_API_KEY` | Server | **Yes** | DemandWorks public web research |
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
| `CONTENTPAYS_FOUNDER_UID` | Server (West1 & West2) | No | Authoritative Firebase Auth UID for verified owner (`henkedouglas1@gmail.com`) |
| `CONTENTPAYS_FOUNDER_EMAIL` | Server (West1 & West2) | No | `henkedouglas1@gmail.com` |
| `STRIPE_SECRET_KEY` | Server | **Yes** | Stripe secret key (`sk_live_...` in West1, `sk_test_...` in West2) |
| `STRIPE_WEBHOOK_SECRET` | Server | **Yes** | Stripe webhook signing secret |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Client | No | Stripe publishable key |
| `MEMBERSHIP_STRIPE_MODE` | Server | No | `live` (West1) or `test` (West2) |
| `MEMBERSHIP_CHECKOUT_ENABLED` | Server | No | Enables membership checkout flows |
| `MEMBERSHIP_PORTAL_CONFIGURATION_ID` | Server | No | Optional Stripe Billing Portal config ID |
| `STRIPE_MONTHLY_PRICE_ID` / `STRIPE_YEARLY_PRICE_ID` | Server | No | ThreadsWorks Pro ($7/mo, $59/yr) |
| `STRIPE_APP_PRODUCTWORKS_PRICE_ID` | Server | No | ProductWorks Pro ($9/mo) |
| `STRIPE_CLUB_PRICE_ID` | Server | No | ContentPaysClub ($29/mo) |
| `STRIPE_BUNDLE_PRICE_ID` | Server | No | ContentPaysBundle ($100/mo) |

### ProductWorks Durable Worker (Cloud Tasks & Cloud Scheduler)
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `PRODUCTWORKS_TASKS_PROJECT` | Server | No | `studio-6594275665-9cb0f` |
| `PRODUCTWORKS_TASKS_REGION` | Server | No | Cloud Tasks queue region (e.g., `us-west1`) |
| `PRODUCTWORKS_TASKS_QUEUE` | Server | No | Queue ID only (not full resource path) |
| `PRODUCTWORKS_WORKER_BASE_URL` | Server | No | HTTPS Cloud Run service origin (`https://<service>.run.app`) |
| `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` | Server | No | Exact OIDC token audience (defaults to `PRODUCTWORKS_WORKER_BASE_URL` origin when unset after P0 fix) |
| `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` | Server | No | Exact OIDC signer service account email (`AUTHORIZED_SERVICE_ACCOUNT_EMAIL` fallback) |
| `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` | Server | No | `true` in production |
| `PRODUCTWORKS_ALLOW_INLINE_FALLBACK` | Server | No | Leave unset in production |
| `PRODUCTWORKS_WORKER_SECRET` / `CRON_SECRET_KEY` | Server | **Yes** | Optional fallback shared secret; prefer OIDC for Tasks & Scheduler |

### Integrations
| Variable | Scope | Secret? | Purpose |
| --- | --- | --- | --- |
| `CASH_MACHINE_AI_URL` / `CASH_MACHINE_AI_TOKEN` | Server | **Yes** | Optional Cash Machine AI server-to-server integration |

---

## 3. Infrastructure Dependencies & Remaining Manual GCP Configuration

Because this development VM does not hold live GCP credentials, the founder (or authorized GitHub Actions WIF runner) must confirm/apply these one-time GCP settings:

1. **Inspect West1 vs West2 via GitHub Actions:**
   - Run workflow `Cloud Run release inspection` (`workflow_dispatch` on `main`) to compare serving revisions, container digests, and non-secret env var presence across `us-west1` and `us-west2`.
2. **Owner Entitlement IAM & Env Vars (West1 + West2):**
   - Set `CONTENTPAYS_FOUNDER_UID` and `CONTENTPAYS_FOUNDER_EMAIL=henkedouglas1@gmail.com` on both `threadsworks` (`us-west1`) and `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`).
   - Grant both Cloud Run runtime service accounts `roles/firebaseauth.viewer` (`firebaseauth.users.get`) in `studio-6594275665-9cb0f`.
3. **ProductWorks Cloud Tasks & Scheduler (West1):**
   - Confirm Cloud Tasks queue exists with bounded retries (`--max-attempts=12 --min-backoff=10s --max-backoff=300s --max-doublings=5`).
   - Grant Cloud Run runtime SA: `cloudtasks.tasks.create`, `cloudtasks.tasks.get` on the queue, `iam.serviceAccounts.actAs` on the OIDC worker SA, and `roles/datastore.user` on Firestore.
   - Grant OIDC worker SA `roles/run.invoker` on the target Cloud Run service.
   - Ensure Cloud Scheduler sweep job calls `POST $WORKER_ORIGIN/api/productworks/worker/sweep` with `--oidc-service-account-email="$WORKER_SA"` and `--oidc-token-audience="$WORKER_AUDIENCE"` matching `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` (or `PRODUCTWORKS_WORKER_BASE_URL` origin).
   - Set Cloud Run request timeout to `1800s`.
4. **Firestore Indexes & Rules:**
   - Deploy `firestore.indexes.json` and `firestore.rules` to named DB `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d` via:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes --project studio-6594275665-9cb0f
     ```
5. **Firebase Hosting Rewrite Verification (`firebase.json`):**
   - **WARNING:** `firebase.json` currently rewrites `/api/**` to `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`). Verify in GCP/Firebase Console whether `threadsworks.com` uses direct Cloud Run domain mapping (`us-west1`) or Firebase Hosting. Do NOT run `firebase deploy --only hosting` to production until the rewrite target is explicitly split into preview vs. production hosting targets.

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
