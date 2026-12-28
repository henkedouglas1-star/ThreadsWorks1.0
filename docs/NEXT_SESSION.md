# Next Session Entry Point

## Blog discovery and AI referrals · 2026-12-28

The public blog API and server-rendered HTML share server/relatedArticles.ts. Published manual selections win. The ten launch articles have three suggested next reads each, with a same-category fallback. If a slug changes, update the topic map and the reachability test in tests/blogDiscovery.test.ts.

Analytics uses the existing GA4 integration. The first recorded landing in a tab can supply ai_source from an explicit utm_source or, if absent, a recognized HTTPS referrer. Labels are chatgpt, gemini, perplexity, claude and copilot. Untagged app visits that hide referrers remain unknown. These labels are attribution hints, never proof of a recommendation. The article_click event distinguishes related, resource and cta via mode. No destination URL or article text is added. Existing privacy controls apply.

Before rollout compare the same published slug in initial HTML and the public API, then test public and editor-preview clicks. After release check GA4 DebugView with an opted-in browser landing on /blog/best-ai-tool-for-threads?utm_source=chatgpt.com and clicking a related article then the CTA. Expect the original landing_page and ai_source on both events and no editor preview clicks. Check for existing event-scoped custom dimensions before registering ai_source, landing_page and mode. Compare page_view and article_click counts by landing page and source. Do not report completed signups or revenue until verified conversion events are wired and independently tested.

Local validation used pinned main sources over an earlier local dependency checkout. TypeScript, production build and 28 focused tests passed. Full local suite blocked by review of possible Firestore access. CI, preview, GA4 reporting and production verification remain separate.

## Discovery phase 1 · 2026-12-28 · PR #179

Updated server.ts, src/marketing/marketingRoutes.ts and scripts/check_discovery.py. Production baseline found 39 public pages with readable HTML after redirects, three directory redirects and missing pricing offers. Simulated four crawler agents on three core pages. Generated offers passed a local comparison with production HTML and a wrong amount was detected. Level 1 full build and Level 2 full suite pending CI. Levels 3–6 unverified for this patch. No deployment. Next verify /tools, /academy and /guides directly return 200 on preview, then rerun python3 scripts/check_discovery.py after approved rollout. Check actual Google and Bing URL inspection reports separately.


**Updated:** 2026-12-12  
**Branch:** `roadmap/v2.1-integration` (reconciled with `main` `140b970`)  
**Continuous Roadmap Status:** **Prompts 14–31 ALL `engineering_complete`** (`544/544` tests PASS, `56/56` layout PASS). Remote execution lock released cleanly.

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
