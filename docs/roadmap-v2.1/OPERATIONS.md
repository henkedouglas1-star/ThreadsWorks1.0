# Operating the V2.1 queue

The import is disabled. Check a fresh checkout with:

    python3 scripts/roadmap/controller.py
    python3 -m unittest discover -s scripts/roadmap

## Antigravity setup

Open this repository in Antigravity. In a supervised conversation, enter the contents of SETUP_PROMPT.md in this directory. Run the read-only check first. Record the installed version, execution identity, approval policy, budget, machine/session behavior and harmless restart test in the installation PR. The Google Antigravity App documents Automations in its left sidebar, Create with Prompt and Run Now. Use Run Now for a read-only inspection before scheduling any work. Actual controls vary by installed version. See https://antigravity.google/docs/cli-features and https://antigravity.google/docs/cli/features . A timer is a trigger; GitHub holds the state.

Suggested read-only invocation:

> Open the ThreadsWorks repository and read AGENTS.md, docs/MASTER_CONTROLLER.md and docs/roadmap-v2.1/OPERATIONS.md. Check current main and run python3 scripts/roadmap/controller.py. Report the state and stop. Do not claim work or change files.

## Execution after verification and founder activation

Use a single development-only identity (`threadsworks-dev-bot`). Require protected `main` and independently reviewed merges for all milestone PRs, queue policy, CI, release evidence, and workflows. Keep `enabled: false` until Google Cloud WIF/IAM credential isolation is verified and the founder explicitly authorizes activation.

### Continuous sequential execution (Prompts 14–31 on `roadmap/v2.1-integration`)

Once the founder merges `"enabled": true` on `main`, start Antigravity once (in chat with `/goal` or via an Antigravity Desktop Automation) using this exact controller prompt:

> Read AGENTS.md, docs/MASTER_CONTROLLER.md, and docs/roadmap-v2.1/OPERATIONS.md. Run `python3 scripts/roadmap/controller.py --check-stop` — if stopped or disabled, report status and exit immediately without changing files. Otherwise acquire the exclusive remote lock with `python3 scripts/roadmap/controller.py --acquire-lock <UNIQUE_SESSION_ID>` and sync the isolated integration branch with `python3 scripts/roadmap/controller.py --sync-integration`. Loop continuously while `python3 scripts/roadmap/controller.py` returns `eligible` or `resume`: (1) run `--check-stop` and `--heartbeat <UNIQUE_SESSION_ID>`, (2) load the full prompt specification for the selected ID, (3) mark `--start-prompt <ID> --owner <UNIQUE_SESSION_ID>`, (4) implement all requirements cleanly, (5) run `npm run lint`, `THREADSWORKS_TEST_OFFLINE=1 npm run test:auth`, `THREADSWORKS_TEST_OFFLINE=1 npm run test:voice`, `THREADSWORKS_TEST_OFFLINE=1 npm test`, `npm run build`, `node --check dist/server.cjs`, and `npm run test:layout` plus prompt-specific regressions; on failure record `--record-attempt <ID> --reason ...`, push checkpoint, wait backoff (`30/60/120s`), and repair up to 3 attempts (stop if paused/blocked), (6) commit implementation and docs on `roadmap/v2.1-integration`, run `--complete-prompt <ID> --commit <SHA> --tests-json ...`, push `roadmap/v2.1-integration` (updating `docs/DEVELOPMENT_QUEUE.json` and `docs/roadmap-v2.1/PROGRESS.md`), (7) if `<ID>` is a milestone boundary (`15, 17, 23, 28, 31`), run `--open-milestone-pr <ID>` and push updated queue/progress, then (8) immediately continue to the next eligible prompt without asking for founder intervention unless stopped, blocked, or Prompt 31 finishes. On exit, always push the latest checkpoint and run `--release-lock <UNIQUE_SESSION_ID>`. Never push directly to `main`, never weaken tests/CI, and never promote production.

### Mobile monitoring, interruption recovery, and 2-tap emergency stop

- **Mobile progress dashboard:** Bookmark `https://github.com/henkedouglas1-star/ThreadsWorks1.0/blob/roadmap/v2.1-integration/docs/roadmap-v2.1/PROGRESS.md` in GitHub Mobile or mobile browser to track completed prompts (`X / 18`), active checkpoint, attempt counts, and milestone PR links.
- **2-tap mobile emergency stop (no PR required):** In GitHub Mobile, create a branch named **`roadmap/v2.1-stop`** from `main`. The controller checks `origin` before every prompt, checkpoint, and milestone PR and halts cleanly. Delete `roadmap/v2.1-stop` when ready to resume.
- **Permanent disable:** Set `"enabled": false` in `docs/DEVELOPMENT_QUEUE.json` on `main` (and disable any Antigravity Automation trigger).
- **Automatic interruption recovery:** If a session times out or disconnects mid-prompt, restarting the same prompt (or a scheduled Automation run) checks the remote lock (`roadmap/v2.1-lock`), recovers conservatively only after lease TTL expiry (`5400s`), syncs `origin/roadmap/v2.1-integration`, and resumes the `in_progress` prompt from its last committed checkpoint without resetting completed prompts or attempt counts.

### Milestone review and production release separation

- Development completion on `roadmap/v2.1-integration` is intentionally decoupled from production release verification (`release_status` stays `not_built` / `preview_ready` until separately verified).
- Frozen milestone PRs (`roadmap/v2.1-milestone-15`, `-17`, `-23`, `-28`, `-31`) let the founder independently review, run CI (`validate`, `roadmap`, `engineering`), approve, and merge into `main` on their own schedule without interrupting ongoing sequential development on `roadmap/v2.1-integration`.
- Only a separately authorized release operator (`henkedouglas1-star`) executes the immutable-image Cloud Run build, `preview`, and `production` promotion workflows.

## Pause, stop and resume

To pause immediately from mobile, create branch `roadmap/v2.1-stop` on GitHub. To disable permanently, disable any Antigravity trigger and set `"enabled": false` in `docs/DEVELOPMENT_QUEUE.json` on `main`. Cancel any active invocation for an immediate stop and inspect its last pushed checkpoint on `roadmap/v2.1-integration`. Never reset a completed or interrupted prompt back to `pending` to discard committed work.

In the Antigravity App, `/automation` (or **Automations → Create with Prompt**) starts the automation setup. Keep recurring execution off until the one-shot read-only `Run Now` check succeeds under `threadsworks-dev-bot` and GCP WIF/IAM credential isolation is verified. See https://antigravity.google/docs/commands/automation/ .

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
- **Google Cloud WIF & IAM Cloud Shell Evidence (`studio-6594275665-9cb0f`, project number `509495617419`):**
  - WIF provider `contentpaysus-github` → `github-actions` (only provider in pool, `ACTIVE`): issuer `https://token.actions.githubusercontent.com/`, attribute condition `assertion.repository_id == '1469211243' && assertion.repository == 'henkedouglas1-star/ThreadsWorks1.0' && assertion.ref == 'refs/heads/main'` (`1469211243` live-verified via GitHub API to match `henkedouglas1-star/ThreadsWorks1.0`), mapping `repository`, `repository_id`, `sub`. Non-`main` branches (`roadmap/v2.1-integration`, milestone/PR branches) are cryptographically blocked at GCP STS.
  - Deployer SA `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`: direct IAM policy contains **one binding only** (`roles/iam.workloadIdentityUser` strictly to `principalSet://iam.googleapis.com/projects/509495617419/locations/global/workloadIdentityPools/contentpaysus-github/attribute.repository_id/1469211243`), **`0` user-managed keys**, and project role `roles/run.developer` (cannot modify IAM).
  - Project ancestry: project-only (no parent organization or folder with inherited IAM grants); zero Cloud IAM grants to `threadsworks-dev-bot`.
  - Global Workload Identity Pool enumeration (`gcloud iam workload-identity-pools list --location=global --project=studio-6594275665-9cb0f --show-deleted`): **only** `projects/509495617419/locations/global/workloadIdentityPools/contentpaysus-github` (`STATE: ACTIVE`, `DISPLAY_NAME: ContentPaysUs GitHub`) exists — zero alternate identity pools.
  - Future post-activation least-privilege hygiene note (non-blocking): default compute SA (`509495617419-compute@developer.gserviceaccount.com`) holds `roles/editor`, `roles/run.admin`, `roles/iam.serviceAccountTokenCreator`, and `roles/iam.serviceAccountUser`, and Firebase Admin SDK SA holds `roles/iam.serviceAccountTokenCreator`.
- **Final Credential Isolation Verdict:** **`PASS`** — safe to merge PR #131 (`enabled: true`) and begin consecutive execution of Prompts 14–31 on `roadmap/v2.1-integration`.

### Separate Production Release Gate (Does Not Block Isolated Development)

- Authenticated Prompt 12 and Prompt 13 QA remain required before promoting `threadsworks-00307-viw` to live production; all merges into `main` and Cloud Run production promotions remain independently founder-approved.


