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

## Restricted development identity (`threadsworks-dev-bot`)

Antigravity Desktop executes inside a Google-managed remote Linux VM without platform caller-secret or OIDC injection for external brokers. Rather than deploying additional cloud broker infrastructure, autonomous development runs under the dedicated non-administrator GitHub account `threadsworks-dev-bot` (`id: 364348556`), connected directly to Antigravity after revoking `henkedouglas1-star`'s GitHub App user authorization.

Verified runtime isolation under `threadsworks-dev-bot`:

- **Active GitHub identity:** `threadsworks-dev-bot` only (`henkedouglas1-star` OAuth authorization revoked and verified `HTTP 401` prior to reconnect; zero local `~/.config/gh` cache; git author pinned to `threadsworks-dev-bot`).
- **Repository grant:** Collaborator `write` (`admin: false`, `maintain: false`, `push: true`, `triage: true`, `pull: true`) on `henkedouglas1-star/ThreadsWorks1.0` exclusively; zero access to other founder repositories.
- **Confirmed restrictions:** Cannot read or modify `main` branch protection (`HTTP 403 Forbidden`), off all bypass lists, and excluded from `production` and `preview` environment reviewer lists.
- **Confirmed capabilities:** Can push feature/task branches, open independently reviewable PRs for `henkedouglas1-star` to approve, read Actions runs/jobs for exact head commits, and run `python3 scripts/roadmap/controller.py` and `scripts/roadmap` unit tests.
- **No cloud credentials in VM:** No `gcloud`, Firebase, Stripe, or Gemini credentials exist in the remote VM runtime.

### Preserved security findings (retired PR #124 and PR #125)

- **Why PR #125 (custom GitHub App credential broker) was retired:** Antigravity's remote Linux VM does not expose platform caller-secret/OIDC injection across conversations, and wrapper scripts inside a VM cannot isolate founder OAuth credentials if the founder's GitHub account remains connected. Switching the platform GitHub connection to `threadsworks-dev-bot` provides real platform-level founder credential isolation with zero additional infrastructure or recurring cost.
- **Preserved App-broker hardening rule (if a GitHub App token broker is ever adopted later):** Always fail closed on missing, empty, malformed, or `repository_selection != "selected"` installation token responses; never accept tokens granting `actions:write`, `administration`, `environments`, `workflows`, `secrets`, or `deployments`; and never store signing keys inside the repository workspace.
- **Optional GitHub App cleanup:** The private `ThreadsWorks Antigravity Dev` App (App ID `6039086`, Installation ID `188567726`) is not used by Antigravity remote VMs and may be left inactive or uninstalled by the founder if not needed for future GitHub Actions automation.

### Workflow and cloud credential isolation audit

Every workflow in `.github/workflows/` was audited for alternative production credential (`contentpaysus-deployer` WIF) and write-token execution paths:

| Workflow | Trigger & Branch Guard | Permissions / Cloud Identity | Protection Applied |
| --- | --- | --- | --- |
| `threadsworks-validation.yml` | PR / push (`main`) / manual | `contents: read`; no GCP/WIF | Safe (required check `validate`) |
| `roadmap-validation.yml` | PR (`roadmap` always; `engineering` on `roadmap/v2.1-*`) | `contents: read`; no GCP/WIF | Safe (required check `roadmap`) |
| `cloud-run-build.yml` (`build`) | PR (Docker/workflow paths) / manual | `contents: read`; no GCP/WIF | Safe (PR code never reaches WIF) |
| `cloud-run-build.yml` (`publish`) | `workflow_dispatch` on `refs/heads/main` | `id-token: write` → `contentpaysus-deployer` | Requires `environment: preview` + `actor == triggering_actor == henkedouglas1-star` |
| `cloud-run-preview-deploy.yml` | `workflow_dispatch` on `refs/heads/main` (`workflow_call` removed) | `id-token: write` → `contentpaysus-deployer` | Requires `environment: preview` + `actor == triggering_actor == henkedouglas1-star` |
| `cloud-run-connection.yml` | `workflow_dispatch` on `refs/heads/main` | `id-token: write` → `contentpaysus-deployer` | Requires `environment: preview` + `actor == triggering_actor == henkedouglas1-star` |
| `cloud-run-release-inspection.yml` | `workflow_dispatch` on `refs/heads/main` | `id-token: write` → `contentpaysus-deployer` | Requires `environment: preview` + `actor == triggering_actor == henkedouglas1-star` |
| `cloud-run-production-promote.yml` | `workflow_dispatch` on `refs/heads/main` | `id-token: write` → `contentpaysus-deployer` | Requires `environment: production` (`henkedouglas1-star`, `can_admins_bypass: false`), `actor == triggering_actor == henkedouglas1-star`, typed confirmation, immutable digest |
| `repair-lockfile.yml` | Legacy `feature/integrate-funnelworks` / manual | `contents: write`; no GCP/WIF | Restricted to `actor == triggering_actor == henkedouglas1-star`; candidate for deletion once legacy branch is retired |

### Completed activation evidence (`threadsworks-dev-bot`)

- **GitHub Environments (`preview` and `production`):** Both enforce `henkedouglas1-star` as required reviewer, `can_admins_bypass: false`, and an explicit deployment branch policy for `main` only.
- **Independent review & merge (PR #126):** Authored by `threadsworks-dev-bot`, independently approved by `henkedouglas1-star`, and merged at `e434d81bcecd07c61027b90677d7a2ed75cbd449`.
- **Live stale-approval dismissal (PR #128, closed without merging):** Founder approval (`PRR_kwDOV5Jia88AAAABb6o8eA`) on `38bd46e` was automatically `DISMISSED` (`reviewDecision: REVIEW_REQUIRED`) when `threadsworks-dev-bot` pushed follow-up commit `500ab82`. Smoke branch `smoke/stale-approval-dismissal-test` was deleted.
- **Live identity persistence, stop controls, atomic checkpointing, duplicate prevention & restart recovery:** Verified across session restart and two separate fresh clones (`controller.py --claim` refused while `enabled: false`; `test_controller.py` 4/4 PASS; `gh pr checks 126 --required` succeeded; Invocation #1 atomic lease push `38bd46e` succeeded; Invocation #2 competing duplicate claim `fa8aae2` rejected by GitHub with `stale info`; Invocation #2 recovered exact checkpoint `38bd46e`).

### Remaining founder verification gates before activating autonomous execution

Keep `enabled: false` in `docs/DEVELOPMENT_QUEUE.json` until all remaining founder-only checks are verified and recorded:

1. **Verify Google Cloud Workload Identity Federation & IAM isolation (`studio-6594275665-9cb0f`):** In Google Cloud Console → IAM & Admin → Workload Identity Federation → `contentpaysus-github` → `github-actions`, verify the provider issuer, attribute mapping and conditions (`assertion.repository == 'henkedouglas1-star/ThreadsWorks1.0'` and `assertion.ref == 'refs/heads/main'`), and deployer service-account plus inherited project IAM bindings. Confirm no other providers, impersonation grants, or active keys provide an alternate path, and record redacted policy evidence.
2. **Antigravity Desktop UI one-shot `Run Now` check (recurring OFF):** Configure one Antigravity Desktop automation pointing to `henkedouglas1-star/ThreadsWorks1.0` with the read-only verification prompt above and recurring execution disabled; run `Run Now` once and confirm the fresh conversation executes under `threadsworks-dev-bot`, reports `{"specifications": 19, "state": "disabled", "prompt": null}`, and changes zero files.
3. **Authenticated release QA & explicit queue activation:** Complete authenticated Prompt 12 and Prompt 13 QA before promoting `threadsworks-00307-viw` or enabling `docs/DEVELOPMENT_QUEUE.json` via a separately reviewed PR.

