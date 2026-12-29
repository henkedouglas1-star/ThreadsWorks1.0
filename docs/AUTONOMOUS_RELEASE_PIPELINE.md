# ThreadsWorks Autonomous Production Release Pipeline

## Architecture & Guardrails
This pipeline extends the existing guarded Cloud Run release workflows (`.github/workflows/threadsworks-validation.yml`, `cloud-run-preview-deploy.yml`, and `cloud-run-production-promote.yml`) without bypassing GitHub branch protection, required CI checks, or environment approval rules.

### Antigravity Completion Protocol
For future development prompts:
`Implement -> Validate -> Commit -> Push -> Open PR -> Mark ready -> Apply auto-release label`

Never apply the `auto-release` label to draft, incomplete, or failing PRs.

### Pipeline Flow
1. **Guarded Auto-Merge (`.github/workflows/autonomous-auto-merge.yml`):**
   - Triggers when an open, non-draft PR targeting `main` carries the `auto-release` label.
   - Runs `scripts/release/check-auto-release-pr.sh` (verifies emergency stop is off, PR is non-draft, same-repo, conflict-free, and has no failing checks).
   - Enables native GitHub `gh pr merge --auto --squash` so GitHub branch protection enforces all required checks and reviews.
2. **Preview Deploy, Smoke Verification, Promote & Auto-Rollback (`.github/workflows/autonomous-release-pipeline.yml` + existing Cloud Run workflows):**
   - Strict concurrency lock prevents concurrent or duplicate releases.
   - Verifies Preview with `scripts/release/smoke-check.sh` (`/api/health`, `/`, `/pricing`, `/robots.txt`, `/sitemap.xml`).
   - Promotes the exact immutable image digest (`sha256:...`) without rebuilding.
   - Re-verifies Production health; if verification fails, automatically rolls back to the previous healthy revision via `scripts/release/production-traffic.sh rollback`.
   - Publishes structured release audit logs (`release-audit.json` artifact + `GITHUB_STEP_SUMMARY`) and sends authenticated notifications to `henkedouglas1@gmail.com` via `scripts/release/notify-release.py`.

## Required GitHub Repository Variables & Secrets
- **Repository Settings -> General:** Enable **Allow auto-merge**.
- **Repository Variables:**
  - `CLOUD_RUN_AUTOMATION_ENABLED=true` (existing opt-in switch)
  - `AUTO_RELEASE_EMERGENCY_STOP=false` (set to `true` for instant manual emergency stop!)
- **Notification Secrets (choose one provider to activate email delivery to `henkedouglas1@gmail.com`):**
  - **Option A (Resend):** `RESEND_API_KEY`, optional `RELEASE_NOTIFY_FROM`
  - **Option B (SMTP):** `RELEASE_SMTP_HOST`, `RELEASE_SMTP_PORT`, `RELEASE_SMTP_USER`, `RELEASE_SMTP_PASS`, optional `RELEASE_NOTIFY_FROM`

## Manual Emergency Stop
Set repository variable `AUTO_RELEASE_EMERGENCY_STOP=true` in **Settings → Secrets and variables → Actions → Variables**. Both `autonomous-auto-merge.yml` and `autonomous-release-pipeline.yml` will fail closed immediately until reset to `false`.
