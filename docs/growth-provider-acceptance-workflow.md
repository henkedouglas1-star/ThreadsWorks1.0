# Growth Intelligence: protected GitHub provider acceptance

This operations-only workflow is independent of PR #182 and does not merge or deploy it. It is manually dispatched from protected `main` by the owner, uses the existing `preview` environment and founder approval guard, and uses the existing Google Cloud Workload Identity Federation identity. No new IAM grants, long-lived keys, service creation, traffic changes, production promotion or automatic action.

The workflow currently pins PR #182 candidate `9c62012e3ab27bab40ddc3c0dbdbbc43aa333a8d`. It verifies the current PR head and both exact-commit successful CI workflows, then reads only its reviewed provider CLI and six server source files. It neither executes arbitrary PR package lifecycle scripts nor checks out a mutable branch in a credentialed step. It runs the exact pinned provider smoke using the Cloud Run service's existing allowlisted secret references. The result is filtered to commit, revision, status enums, approved configuration names and numeric inspection counts; upstream output is never uploaded or logged.

## To operate

1. Review and merge this **operations-only** PR after CI passes. Do not add the auto-release label and do not approve any unrelated deployment or production promotion.
2. In Actions → **Growth Intelligence provider acceptance** → Run workflow, select **main**. Approve only the requested `preview` environment review after confirming the workflow and pinned commit. If foundation permissions are missing, the run fails without modifying IAM.
3. Read the job's sanitized summary. Success requires all four providers and nine inspection responses. If config is missing, configure only the Growth allowlisted variables from authorized Secret Manager references on the intended service. If the existing identity has no access to those exact provider secrets, prefer a separately reviewed least-privilege identity or a one-time authorized operator shell; do not grant broad project Secret Manager access.
4. Review actual indexing verdict counts and compare with provider consoles. Live Firebase/dashboard/mobile/Threads/Stripe acceptance still needs an authorized isolated environment. Do not claim the PR or production release is validated only from this workflow.

If PR #182 changes, the workflow deliberately fails before cloud authentication. A reviewed operations PR must update the pinned SHA; do not accept arbitrary candidate refs or weaken branch / actor / preview approval checks.

