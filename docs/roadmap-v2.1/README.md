# ThreadsWorks Roadmap V2.1 — one-time import package

19 separate implementation specifications (13–31), persistent queue and master controller. The existing repository remains authoritative for code, security rules, and historical documentation. This package is a proposed implementation specification, not a code release or active automation.

## Install once
1. Review all specifications, especially financial/auth/provider boundaries. Keep the current Prompt 13 run if already active.
2. Extract the ZIP. Add the `docs/MASTER_CONTROLLER.md`, `docs/DEVELOPMENT_QUEUE.json` and `docs/prompts/` files to the existing repository via a branch/PR. Do not replace the repository or existing documentation. If a same-named file exists, merge/reconcile rather than overwrite. Review and merge the import PR.
3. In Antigravity, open the existing repository and submit `SETUP_PROMPT.md` once. The agent must verify supported automation capabilities in current documentation and test safeguards before activating. No need to paste the individual prompts.
4. Review setup report and explicitly approve enabling the queue. Keep production approval separate. To stop, disable queue and disable the configured trigger; confirm running task checkpoints and exits. Use the actual reported stop mechanism.

## Baseline
Prompt 12 reported live on threadsworks-00305-fer; 474 regression and 34 production smoke checks reported passing, authenticated scheduling QA pending. Verify current baseline at import. Prompt 13 may already be underway. Prompts 14–31 expand approved roadmap objectives into proposed detailed acceptance criteria. The user has not separately approved every new implementation choice. Review before activation. No real payment, ad spend, production auth changes or destructive migrations authorized by this package.

The queue intentionally begins disabled. No automation is installed, no GitHub files are changed by extracting this package, and no cloud deployment is performed. Antigravity capabilities and actual unattended operation must be verified in its environment.
