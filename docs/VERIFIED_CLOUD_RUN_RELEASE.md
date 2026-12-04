# Verified Cloud Run release

The automatic path extends the existing release workflows and is disabled until explicitly enabled. The public site and verified preview use the **same** Cloud Run service, `threadsworks` in `studio-6594275665-9cb0f`, region **us-west1**. Preview is a tagged revision with zero production traffic and background workers disabled. The West2 reference in `firebase.json` is a Hosting rewrite to an AI Studio service. It does not identify the verified release preview. The [recorded GitHub preview deployment](https://github.com/henkedouglas1-star/ThreadsWorks1.0/actions/runs/47168235243) passed zero-traffic, preserved configuration, and smoke checks. See [Deployment runbook](DEPLOYMENT_RUNBOOK.md) for the existing Cloud Run evidence and recovery steps.

## Release sequence

1. Merge a reviewed PR through the existing GitHub branch protections. **ThreadsWorks validation** must pass for the resulting push to `main`.
2. After the founder approves the existing **preview** environment, the pipeline checks the exact current main SHA, audits dependencies, builds the container, and publishes or reuses the reviewed digest. It deploys to the tagged preview using the existing WIF account, verifies revision configuration and traffic isolation, and runs the existing smoke suite.
3. **Production** pauses for a separate founder approval. The job checks the recorded review and rejects stale source commits, a changed preview target, and unverified image digests. Production uses the same published digest with workers enabled, verifies the candidate and live revision, and restores the prior traffic target if verification fails and no intervening operator change owns the traffic.
4. The manual **Cloud Run release image**, **Cloud Run preview deploy**, and **Cloud Run production promote and rollback** workflows remain usable. Manual promotion and rollback still require the founder to dispatch the workflow and type the existing confirmation phrase.

Both existing GitHub environments require the founder and disallow administrative bypass. Automatic release retains both gates because preview shares production infrastructure. Reducing this to one post-merge click would require a separately reviewed security change. An independent reviewer is required for the PR under the existing branch rules.

## Enable after review

1. In GitHub, go to **Settings → Environments → preview** and then **production**. Keep **Required reviewers** set to the founder, **Allow administrators to bypass configured protection rules** cleared, and **Deployment branches and tags** restricted to `main`.
2. If using native PR auto-merge, open **Settings → General → Pull Requests**, enable **Allow auto-merge**, and keep the protected branch's required approval and checks in place. The PR author can then choose **Enable auto-merge** on the pull request.
3. After this PR is merged and any in-flight release is complete, go to **Settings → Secrets and variables → Actions → Variables → New repository variable**. Set `CLOUD_RUN_AUTOMATION_ENABLED` to `true`. The next successfully validated push to `main` can start the automatic path. Leave it unset or `false` until ready.
4. Go to **Actions → Cloud Run preview deploy**. For each approved release, select **Review deployments**, then the waiting environment, and **Approve and deploy**. Inspect the run summary before approving production. If a newer merge supersedes the run, use the new run once its validation passes.

GitHub Actions uses the existing Workload Identity Federation configuration for the existing service. No static key or Cloud Run service needs to be added. For a failed automatic production verification, inspect the rollback step and the current Cloud Run traffic. If manual recovery is needed, use the existing founder-approved production rollback workflow and the recorded rollback revision.
