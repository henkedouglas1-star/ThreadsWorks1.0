# Next Session Entry Point

**Updated:** 2026-12-23  
**Branch:** `fix/preview-tag-verification-race` (PR #156, based on `main` `1e5ae8334c5d832e3d73ec1c230771ab39202d46`)  
**Current release status:** Preview deploy run #37 reached Cloud Run deployment but failed verification because the `preview` tag was temporarily absent from the status response. PR #156 adds bounded verification retry.

## Immediate Next Actions
1. Obtain independent approval and merge [PR #156](https://github.com/henkedouglas1-star/ThreadsWorks1.0/pull/156).
2. Re-run Cloud Run preview deploy with the published image digest and source commit from release run #24.
3. Verify the preview revision and smoke checks, then use the production promotion workflow only after preview approval.

## Frozen Milestone Review PRs
- **Milestone 14–15 (PR #132):** MERGED on `main`
- **Milestone 16–17 (PR #133):** MERGED on `main`
- **Milestone 18–23 (PR #142):** OPEN — awaiting founder review & approval
- **Milestone 24–28 (PR #143):** OPEN — awaiting founder review & approval
- **Milestone 29–31:** OPEN (see `docs/roadmap-v2.1/PROGRESS.md`) — awaiting founder review & approval

## Live Verification & Founder Actions Still Required (Not Claimed Verified by Offline CI)
1. Review and merge open Milestone PRs (#142, #143, and Milestone 29–31 PR) into protected `main` via independent founder approval.
2. Deploy immutable reviewed artifact to preview (`us-west1` zero-traffic preview) for authenticated live QA, then promote to production only after founder approval.
3. Live external verifications still pending outside CI:
   - Live Stripe Connect sandbox/live checkout & webhook verification (default-off flags remain off until founder approval).
   - Live GCP Cloud Tasks OIDC worker execution for ProductWorks (remains in honest client-driven advance fallback until verified).
   - Live physical iOS Safari / Android Chrome installed-PWA Google OAuth verification (Prompt 27).
   - Meta App Review live approval & post-approval OAuth verification.
