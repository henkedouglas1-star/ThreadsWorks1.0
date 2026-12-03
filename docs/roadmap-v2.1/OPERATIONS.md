# Operating the V2.1 queue

The import is disabled. Check a fresh checkout with:

    python3 scripts/roadmap/controller.py
    python3 -m unittest discover -s scripts/roadmap

## Antigravity setup

Open this repository in Antigravity. In a supervised conversation, enter the contents of SETUP_PROMPT.md in this directory. Run the read-only check first. Record the installed version, execution identity, approval policy, budget, machine/session behavior and harmless restart test in the installation PR. The Google Antigravity App documents Automations in its left sidebar, Create with Prompt and Run Now. Use Run Now for a read-only inspection before scheduling any work. Actual controls vary by installed version. See https://antigravity.google/docs/cli-features and https://antigravity.google/docs/cli/features . A timer is a trigger; GitHub holds the state.

Suggested read-only invocation:

> Open the ThreadsWorks repository and read AGENTS.md, docs/MASTER_CONTROLLER.md and docs/roadmap-v2.1/OPERATIONS.md. Check current main and run python3 scripts/roadmap/controller.py. Report the state and stop. Do not claim work or change files.

## Execution after verification and founder activation

Use one project automation with a development-only identity. Require protected main and independently reviewed changes to queue policy, CI, release evidence and workflows. Confirm the identity cannot approve production, access cloud credentials, dispatch production workflows, bypass reviews or change the protections. Verify exact-head required checks include application validation. With any prerequisite unavailable, keep execution supervised and disabled. Prompt 12 authenticated QA is pending; record actual evidence before marking verified. Before claiming Prompt 13, reconcile current PRs/branches and any existing Antigravity workspace with the assigned developer.

After separate activation, use this invocation:

> Fetch current main. Read the master controller and these operations. Run the read-only check. If eligible, inspect existing work for the assignment, then use python3 scripts/roadmap/controller.py --claim OWNER with a unique invocation ID in a clean checkout. If the remote branch exists, stop and reconcile its owner, checkpoint and PR. Never automatically delete or take over a claim. Load the selected full specification. Implement, validate and document only this assignment. Recheck main's enabled flag and blockers before each external action. Stop for production approval, failed checks, exceeded budget or lost ownership.

The claim commit persists on the canonical task branch. Keep it through review and queue reconciliation. Push checkpoints by normal fast-forward updates. Record owner, spec digest, starting SHA, attempts, current checkpoint, blockers, tests and PR in the task branch's queue record. Resume only by reconciling the original branch, its latest remote SHA and owner. A failed push ends the invocation. Do not start a second assignment while reconciling a pending completion.

Run npm ci, repository validation (npm run validate), node --check dist/server.cjs, responsive layout checks and the specification's feature/authorization regressions. Document actual commands/results and linked CI evidence. Allow at most three repair cycles per assignment with 30/60/120-second delays; persist the attempt before execution, pause on exhaustion, and never reset it on restart. Separate implementation from completion reconciliation: after a verified merge, use a reviewed metadata PR recording merged implementation PR number, merge SHA and evidence for every gate in the tests map (keys in scripts/roadmap/controller.py). Never accept a self-reported pass in lieu of reviewing the CI check and revision. GitHub must enforce required approvals and green checks. If an item is genuinely inapplicable, document why in the reviewed evidence. Keep development log, next session and current state aligned.

Pause at release groups ending at 13, 15, 17, 23, 28 and 31. Only a separately authorized release operator uses the existing immutable-image Cloud Run preview, promote and rollback workflows. Record founder approval for the exact digest/revision and independent live verification before changing release_status to verified. The coordinator has no deployment operation. Access enforcement must be verified in GitHub/GCP before unattended use.

## Pause, stop and resume

Disable the Antigravity trigger and set enabled to false in the main queue through review. Cancel the active invocation for an immediate stop and inspect its last pushed checkpoint. Preserve task branches and existing records. To pause one assignment set its status to paused or blocked with a reason. To resume, reconcile branch, owner, open PR, exact commit, CI and remaining repair budget, clear the resolved blocker through review, and re-enable only under founder authorization. Never reset an interrupted task to pending to acquire a new branch.

In the Antigravity App, /automation starts the documented setup conversation. Each scheduled run starts a fresh conversation. Point it at the same repository and controller on every run. Keep recurring execution off until Run Now succeeds with the development identity and a second harmless invocation reads the first invocation's committed checkpoint. See https://antigravity.google/docs/commands/automation/ . The installation PR runs the roadmap tests and configures application validation and the existing responsive audit on installation and canonical task PRs. Attach any additional feature-specific layout and access-control results before marking complete.

## Restricted development identity

GitHub confirmed installation of the private ThreadsWorks Antigravity Dev App on ThreadsWorks1.0 only (installation 188567726). Its installation screen listed Actions and Metadata read access plus Contents and Pull requests read/write. Runtime authentication and the App-authored smoke test remain pending. Grant Contents and Pull requests read/write, Actions read, and the mandatory Metadata read. Leave all other repository, organization and account permissions unset, including Workflows, Administration, Environments, Deployments and Secrets. Leave webhooks disabled. Keep the App off bypass lists and production reviewer lists. A dedicated user would add another interactive login and repository role to maintain.

Keep the signing key in an administrator-controlled broker outside the agent workspace. Give the isolated Antigravity process a short-lived installation token through its credential helper or process environment. Keep owner credentials, cloud CLI sessions, cloud metadata credentials and signing keys out of that environment. Record only the App slug, installation ID, selected repository, effective permission names, expiry interval and verification results.

Reviewed workflow definitions: ThreadsWorks validation runs on PRs targeting main without a path filter. Roadmap installation validation runs its roadmap job on pull requests and its engineering job on the installation branch and roadmap/v2.1-* branches. The release build obtains cloud identity on manual dispatch from main. Preview and promotion are manual main-branch jobs; promotion declares the production environment. Live GitHub rules and cloud IAM are separate enforcement points.

GitHub confirmed saving stale approval dismissal on main. The main rule also displayed required reviews, up-to-date branches, required checks `validate` and `roadmap`, conversation resolution, and no bypass. A live review-dismissal smoke test remains outstanding. The conditional `engineering` job is configured in the workflow and is not listed among this rule's required checks.

Activation evidence outstanding:

1. An administrator checks the effective main rules, required check names and sources, bypass actors, production environment reviewers and deployment branch restrictions. Verify a new code-changing commit dismisses approval on a harmless PR.
2. A cloud administrator verifies the production workload identity provider conditions and all service account IAM bindings restrict the specific repository, trusted refs and authorized release workflows. Audit all privileged triggers, reusable workflows and scripts executed with secrets or OIDC. Confirm PR-controlled code and artifacts cannot reach privileged jobs before review. Record redacted configuration evidence without requesting cloud tokens.
3. In the isolated Antigravity runtime, verify the effective installation grants and repository selection. Use the App to push a harmless documentation commit on an isolated branch, open a PR and read Actions runs and jobs for its exact head. Check protected-branch rules and production permissions with read-only administrator evidence. Exercise the controller's actual CI lookup under the App grant before activation. Record the PR and run IDs. A successful operation using the founder's connection does not validate the App.
4. Keep the queue disabled until the supervised identity and restart tests, existing roadmap gates, and founder activation are recorded.
