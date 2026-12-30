# Supervised development queue

## Reconciliation

| Capability | Current main and this increment |
| --- | --- |
| Approved specifications and persistent progress | The existing roadmap controller uses the GitHub-backed specification and checkpoint files, remote lease, stop branch, and frozen milestone PRs. Main already had the roadmap enabled. This change leaves its setting and triggers intact. |
| Bug and dependency intake | Open GitHub issues are the source for non-roadmap work. The report ranks approved security issues, bugs, dependencies, and specifications in that order. |
| Isolation and duplicate claims | The roadmap retains its existing lock. A supervised issue uses one canonical branch with Git's atomic create-if-absent check. The report also checks GitHub closing links and open PR head branches. Review shared files and dependencies before work spans multiple issues or crosses roadmap lanes. |
| Validation and corrections | Existing CI runs the dependency audit, regression tests, TypeScript, and build. The report flags failing PRs for correction. The roadmap already has a three-attempt correction budget. For a supervised issue, record each correction in the PR and stop after three failed corrections. This increment does not schedule retries. |
| Runtime diagnostics | The existing request context and structured log pipeline provide correlation IDs and redaction. Reuse those records for incident intake. Direct issue creation from production errors remains pending. |
| Preview and production | The existing digest-pinned zero-traffic preview and production workflows remain the release path. Independent PR review and founder environment approvals apply. |
| Reporting | The report combines GitHub issues, current PR head checks, review state, and roadmap progress. Acceptance criteria, test evidence, and decisions stay on the issue or PR. |

## Read and claim

Run `python3 scripts/roadmap/supervised_queue.py` from the existing checkout. It reads GitHub and refreshes the local main ref. The default command makes no GitHub writes and never executes issue content. An incomplete listing aborts the report and claim path.

An approved issue needs `dev-ready`, one of `security`, `bug`, `dependencies` or `spec-approved`, and a **## Acceptance criteria** section with a bullet. `blocked`, `duplicate`, `wontfix`, and `needs-founder-approval` prevent claims. Label application and scope review remain with authorized repository maintainers.

After a maintainer assigns one approved issue, an agent authenticated as `threadsworks-dev-bot` can run `python3 scripts/roadmap/supervised_queue.py --claim ISSUE_NUMBER` from a clean checkout of current protected `main`. The command checks the existing stop controls, refuses claims while a roadmap lease exists, rechecks the issue, and creates `work/issue-N` on GitHub. It leaves local checkout selection to the agent. Resume from an existing claim rather than opening another branch. The code does not start an agent, set a timer, or manage deployments.

Use the existing PR template, link the issue with a GitHub closing reference, and record exact check results and any authenticated preview gap. Pause for founder approval for production, sensitive permission changes, destructive operations, or material spending.

## First supervised validation

[Threads analytics sync and persistent disconnect, PR #138](https://github.com/henkedouglas1-star/ThreadsWorks1.0/pull/138) already contains the fix and acceptance evidence. At reconciliation its exact head `a40d81e` passed GitHub validation and remained open for independent review. After approved preview deployment, verify analytics synchronization and that disconnect survives reload, then reconnect through the existing OAuth flow. Keep production traffic and execution settings unchanged.
