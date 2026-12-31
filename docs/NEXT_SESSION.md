# Next Session Entry Point
## Hybrid MCP writing · 2026-12-31
## Creator performance and conversations · 2026-12-31

Candidate feat/creator-feedback follows #221. Changed the creator workspace, feedback, metering, planning, Growth Operator, Smart Links, consented analytics, tagged lead and marketplace order metadata, MCP grants, creator interface and tests. Local Levels 1–2 use fixtures for payment status, replies, observed engagement, consent and UI. No actual rates or revenue asserted. Levels 3–6 pending. Verify approved Cloud Run release, optional conversation consent and real attribution on owned destinations.

## Creator campaigns · 2026-12-31

Candidate feat/creator-campaigns follows #220. Campaign planning, creator workspace, server sweep, MCP permissions and manifest, dashboard and campaign components, draft adapter and tests changed. Levels 1–2 local checks include an eight-post worker recovery, calendar and account isolation fixtures. Pending levels 3–6, protected deployment, real worker recovery, optional scope consent and production verification. No changes to price or publishing rights.


Candidate `feat/hybrid-mcp-engine` depends on #219 at 76db4ad. Changed the MCP registry, data adapter, generationSession, approval service, Gemini client, prompt composer, generation limit service, ConnectIntegrationsPage, manifest, integration guide and chatgptMcpServer tests. Levels 1–2 cover local build, offline writer and Firestore fixtures, exact import, edits, usage and scheduling. The provider is simulated in tests. Levels 3–6 pending. No deployment. Verify production trace timing, independent PR review, protected preview, connector rediscovery, real data isolation and publication receipts before rollout. Do not bypass environment approvals or use shared Preview for live scheduling.

## MCP bulk scheduling · 2026-12-31

Candidate `feat/mcp-bulk-50` updates the MCP registry, adapter, approval service, unified scheduling transaction, ConnectIntegrationsPage, integration guide and manifest, with chatgptMcpServer and intelligentScheduling regressions. One exact schedule supports up to 50 posts. Levels 1–2 passed locally (typecheck, build, 752 offline tests, focused native and transaction checks). Independent review and protected release pending. Levels 3–6 remain unverified. Preserve MCP activation gates, refresh tool discovery after deployment and verify calendar readback and cancellation with isolated credentials.

## OpenAI business profile verification · 2026-12-30

Added the founder-provided public verification file at `public/openai-business-profile-4439a8e27b394f506fb1cb23467fccda6c141ba6f814d843ea2d313fd36466ea.html`. Original upload was 267 bytes; removed its one terminal LF to meet the specified 266-byte requirement while keeping the verification token and HTML identical. SHA-256 of the served candidate: `339ecbe62c5fcbc1936d55bb14dd9d720cbc972f08c37a3bfafc86d7d4b5cf9a`. Vite copies public files to dist and the existing production static middleware serves them before the SPA; the Docker build preserves both directories. A focused byte-integrity test protects the exact candidate. CI and protected deployment pending; verify the canonical URL returns HTTP 200, Content-Type text/html, Content-Length 266 (request identity encoding), and the matching digest before selecting Verify website. Deadline supplied by founder: Dec 31, 2026, 3:34 AM. Do not treat an app-shell fallback as verification. The older Growth stage workflow was cancelled with founder authorization (run 52630545857); preserve preview/production approvals.

## Unified app consolidation · 2026-12-29 · PR #189

Seven primary app cards and nine ThreadsWorks studios implemented using existing legacy tools and routes. See `UNIFIED_CONSOLIDATION_V1_RELEASE.md`. Reconciled foundation with main; retain exact per-tool entitlements and keep experimental unified write endpoints offline-only. Next: validate latest PR revision, zero-traffic preview and protected founder production approval; follow up on canonical durable quota/handoff integration separately.

## Protected creator rollout

The creator activation candidate preserves the founder pilot, scoped consent and independent review. After successful founder acceptance on the serving main image, use the protected `activate-public-mcp` action and verify ordinary Free/Pro account parity before distributing. See [runbook](CHATGPT_MCP_INTEGRATION.md).

## Native ChatGPT scheduling · 2026-12-30

Candidate adds explicit native OAuth delegation, host-confirmed writes, exact transactional scheduling, cancellation and status receipts. Legacy independent website approval remains. Review the trust boundary and complete CI, merge, gated immutable release and founder MCP activation; then reconnect and verify native confirmation, cancellation and actual Meta publication. See [MCP integration runbook](CHATGPT_MCP_INTEGRATION.md). No production verification claimed.

## Universal writing provider V1 · 2026-12-30

Public authenticated OpenAI writing candidate added to existing sync and durable post generation at founder request. Eight focused offline tests passed. Full CI, independent review, real provider acceptance and approved preview/production remain pending. Existing server-mounted key activates the public option; shared 20-call daily cap and explicit false kill switch protect spend. See [pilot checklist](WRITING_PROVIDER_PILOT.md).

## Interactive creator guides · 2026-12-28

Added a ChatGPT voice prompt and replies per 1,000 views calculator on existing guide URLs. Focused TypeScript and all ten guide render and sitemap checks passed. Next, verify both guides in the release preview before publishing. No MCP connection required.

## Discovery phase 1 · 2026-12-28 · PR #179

Updated server.ts, src/marketing/marketingRoutes.ts and scripts/check_discovery.py. Production baseline found 39 public pages with readable HTML after redirects, three directory redirects and missing pricing offers. Simulated four crawler agents on three core pages. Generated offers passed a local comparison with production HTML and a wrong amount was detected. Level 1 full build and Level 2 full suite pending CI. Levels 3–6 unverified for this patch. No deployment. Next verify /tools, /academy and /guides directly return 200 on preview, then rerun python3 scripts/check_discovery.py after approved rollout. Check actual Google and Bing URL inspection reports separately.


**Updated:** 2026-12-12  
**Branch:** `roadmap/v2.1-integration` (reconciled with `main` `140b970`)  
**Continuous Roadmap Status:** **Prompts 14–31 ALL `engineering_complete`** (`544/544` tests PASS, `56/56` layout PASS). Remote execution lock released cleanly.

## Calendar and scheduling pages · 2026-12-28

Updated four existing URLs for the planner, scheduler, automation guide and Buffer comparison. Fixed the planner link and clarified the seven-idea signup limit. Calendar render and nine frequency checks passed locally. Verify signup and copying in preview.

## Frozen Milestone Review PRs
- **Milestone 14–15 (PR #132):** MERGED on `main`
- **Milestone 16–17 (PR #133):** MERGED on `main`
- **Milestone 18–23 (PR #142):** OPEN — awaiting founder review & approval
- **Milestone 24–28 (PR #143):** OPEN — awaiting founder review & approval
- **Milestone 29–31:** OPEN (see `docs/roadmap-v2.1/PROGRESS.md`) — awaiting founder review & approval

## ChatGPT guides · 2026-12-28

Two guides cover Windsor.ai account linking and manual transfer of ChatGPT drafts to the ThreadsWorks calendar. Keep the distinction until native account linking and scheduling are verified. Check both guide URLs and setup links at preview.

## Live Verification & Founder Actions Still Required (Not Claimed Verified by Offline CI)
1. Review and merge open Milestone PRs (#142, #143, and Milestone 29–31 PR) into protected `main` via independent founder approval.
2. Deploy immutable reviewed artifact to preview (`us-west1` zero-traffic preview) for authenticated live QA, then promote to production only after founder approval.
3. Live external verifications still pending outside CI:
   - Live Stripe Connect sandbox/live checkout & webhook verification (default-off flags remain off until founder approval).
   - Live GCP Cloud Tasks OIDC worker execution for ProductWorks (remains in honest client-driven advance fallback until verified).
   - Live physical iOS Safari / Android Chrome installed-PWA Google OAuth verification (Prompt 27).
   - Meta App Review live approval & post-approval OAuth verification.


## Creator acquisition pages · 2026-12-28

Added /30-days-of-threads-posts with the existing draft generator and /compare/threadsworks-vs-windsor-ai. Both server-rendering tests and focused TypeScript checks passed. Next, check the generator and signup flow in preview. No ChatGPT integration is advertised for ThreadsWorks.

## Preview verification race (PR #156)

Retry a temporarily missing preview tag for up to 12 observations. Unexpected production traffic, duplicate tags, nonzero preview traffic or a preview tag on production fail immediately. Existing MCP configuration and protected deployment gates remain unchanged. Live verification pending CI and protected deployment.

## Serving revision evidence after inspection 52768385842

The approved inspection reported 100% traffic to threadsworks-00359-nqx and a service template image of `scratch`. The inspection now reads the resolved digest from the serving revision status and reports only the MCP flag state and a comparison against the reviewed monthly Stripe price. Secret-backed values remain unknown. All 29 local release tests passed on fix/serving-revision-inspection. After review, run the protected read-only inspection again. No deployment or secret access was performed by this change.
## Release audit follow-up (fix/verified-release-audit)

Preview and production now archive separate verified records for each run attempt. The audit workflow validates their fields and links to the triggering run. Missing email configuration generates a warning. Eleven release tests and actionlint passed locally. After review, verify the artifacts and authenticated notification on the next founder-approved release. No deployment was dispatched for this change.
