# DO NOT MERGE — Stale Approval Dismissal & Restart Checkpoint Smoke Test

- **Purpose:** Verify GitHub branch protection automatically dismisses stale approvals when a new commit is pushed by `threadsworks-dev-bot`, and verify live atomic checkpoint persistence and restart recovery.
- **Author Identity:** `threadsworks-dev-bot` (non-admin `write` collaborator)
- **Checkpoint #1:** Initial harmless smoke commit pushed via atomic `--force-with-lease=<ref>:` lock.
- **Cleanup:** Close this PR without merging and delete the `smoke/stale-approval-dismissal-test` branch after stale-approval dismissal is confirmed.
- **Checkpoint #2:** Follow-up harmless commit pushed by `threadsworks-dev-bot` after founder approval (`PRR_kwDOV5Jia88AAAABb6o8eA`) to verify automatic stale-approval dismissal on `main`.
