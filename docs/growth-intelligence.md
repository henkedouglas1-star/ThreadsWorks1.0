# Growth Intelligence: admin-only read integration (Phase 1)

Growth Operator → Results → Growth Intelligence is a private, read-only first-party marketing dashboard. It does not publish to YouTube or Threads, request indexing, or alter public pages. YouTube publishing is explicitly Phase 2, not part of this PR.

## Cloud Run setup

Use a controlled preview revision first, not production traffic. Configure the following server-only values. Store credentials in Secret Manager, grant access only to the runtime service account, and mount secret versions as Cloud Run environment variables. Do not place these values in repository files, Vite variables, client code, screenshots, or logs.

| Variable | Required value |
| --- | --- |
| `GROWTH_INTELLIGENCE_ADMIN_UID` | Exact Firebase UID of the authorized operator; that account must also have the server-issued boolean `admin: true` custom claim. Do not broaden the claim for ordinary users. |
| `GROWTH_GOOGLE_CLIENT_ID` | OAuth client ID associated with the authorized read-only grant. |
| `GROWTH_GOOGLE_CLIENT_SECRET` | Matching OAuth client secret (Secret Manager). |
| `GROWTH_GOOGLE_REFRESH_TOKEN` | Authorized offline refresh token (Secret Manager). |
| `GROWTH_GA4_PROPERTY_ID` | Numeric GA4 property ID, not the measurement ID. |
| `GROWTH_BING_API_KEY` | Bing Webmaster key for the verified site (Secret Manager). |
| `GROWTH_ARTICLE_URLS` | Comma-separated list of precisely the nine published HTTPS threadsworks.com/blog/ article URLs. Verify against the live published articles; do not add private routes. |

Use the least-privilege Google read-only scopes for the authorized account: Search Console webmasters.readonly, YouTube youtube.readonly, and Analytics analytics.readonly. The Google account needs access to the Search Console domain property sc-domain:threadsworks.com, the intended GA4 property, and channel UCLWcSIGhrCwcXtS5aiq2YnA. Enable the associated APIs for the OAuth project. Verify the Bing site exactly matches https://threadsworks.com/. The application's environment is read at startup; redeploy the revision after changes.

## Security and operations

- `GET /api/growth-intelligence/overview` uses an explicit Firebase bearer token, server-side token verification with revocation checking, exact UID plus admin claim. Cookie-only requests cannot authorize the endpoint; no CSRF-sensitive public mutation exists.
- OAuth tokens remain in the server process. The app does not persist them to Firestore or send them to the browser. Store the refresh token and keys in Secret Manager; revoke the Google grant and rotate secrets when needed. Revoke Firebase sessions/remove the admin claim when access is removed.
- Provider reads use fixed HTTPS endpoints and do not follow redirects. Provider exceptions never reach clients or the audit log. Explicit provider status differentiates missing configuration, partial indexing, quota/permission failures and successful reads. A successful status is returned only after that provider's read succeeds.
- Cache is process-local for five minutes with a shared in-flight request; every cache request is reauthorized. Multiple Cloud Run instances can each maintain a cache (not a global quota guarantee). The dashboard response is private/no-store.
- Structured runtime logs record only outcome codes for overview access. Configure Cloud Logging retention and IAM appropriately; no provider credentials, payloads or request URLs are logged by this code.
- Threads is an existing recorded account snapshot and Stripe totals are recorded paid invoices capped at 1,000, before fees/refunds. They are not current cash balance or net revenue.
- Search dates use a delayed 30-day UTC window to allow reporting lag. YouTube statistics are lifetime totals. GA4 source rows and Bing queries are limited views, not an assertion of total traffic.

## Release acceptance — record real results in the PR

1. Confirm current-head CI lint, auth/voice regression, all automated tests and production build pass; check required branch gates.
2. Deploy the exact candidate to a restricted preview; confirm anonymous, revoked, ordinary user and other-admin requests receive 401/403 and never return provider data. Verify owner with the correct custom claim gets 200, and cache access is still authorized.
3. On desktop and a narrow mobile viewport, open Growth Operator → Results, refresh the panel, and verify all enabled providers return plausible data or an accurate empty result. Compare Google Search Console clicks/impressions, GA4 source report, Bing queries and the YouTube channel ID against the source consoles. Compare recorded Threads and Stripe data with their existing views.
4. Confirm all nine published article inspections appear and compare indexing/coverage outcomes against Search Console; investigate the December 27 noindex alerts individually. Change neither intentional private-page exclusions nor indexing directives during this read-only validation.
5. Verify failure/missing-config states in an isolated preview, audit events present without sensitive fields, and cache behavior. Verify revocation on a test session without revoking the owner's primary account. Check existing Growth Operator, scheduling, Stripe and authentication workflows.
6. Record evidence (revision, commit, date, provider statuses, test outcome) without secrets or bearer tokens. Do not mark live providers verified from mocked responses, green CI or a successful HTTP status alone. Do not promote until the owner has authorized the release and acceptance is complete.

## Current scope

Phase 1 code and automated validation can be reviewed before live credential validation, but merge readiness is gated by the acceptance criteria above. Phase 2 authorized YouTube publishing requires a separate implementation, explicit channel confirmation, preview, idempotency and audit trail.

## Standalone pre-merge provider acceptance (no deployment)

The existing release pipeline intentionally only previews commits on `main`. Do not weaken that guard or merge just to verify provider credentials. From an authorized operator shell with access to this repository and Google Cloud, check out the exact reviewed PR commit in an isolated checkout, install dependencies, and run:

```bash
npm ci
npm run growth:live-smoke -- --cloud-run
```

This command does **not** deploy, change traffic, alter IAM, write provider data, publish content, request indexing, or access Stripe/Threads credentials. It reads the existing Cloud Run service's 100%-traffic revision configuration and retrieves only the six allowlisted Growth Intelligence settings. Secret values are read into process memory via existing Secret Manager access; plaintext credentials are deliberately rejected. If the operator has no access, it fails closed. It invokes the same provider-read implementation as the dashboard, but does not spin up an HTTP service or simulate Firebase auth. No provider data, credential values, or raw CLI failures are printed.

Alternatively, securely inject the six allowlisted settings into an isolated shell using an authorized secret store and use `npm run growth:live-smoke -- --env`. Do not paste secrets into chat, commit them, or include them in logs.

Exit code 0 means all four provider reads and all nine inspections succeeded. Exit 1 means at least one read/inspection failed; exit 2 means configuration, permission, or local execution setup failed. The JSON records the actual checked-out commit, optional source revision, provider statuses, and counts of successful article inspections, including PASS/non-PASS verdicts. A non-PASS verdict triggers investigation, not automatic index changes.

Attach only the sanitized JSON report to the PR. This resolves the dependency on deployment for pre-merge **provider** acceptance; it is not a substitute for authorized Firebase access checks, source-console comparison, dashboard/mobile smoke or production rollout approval. Those still require a separately authorized acceptance environment or a specifically approved change to the release sequence.
