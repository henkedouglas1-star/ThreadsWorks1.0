# ThreadsWorks — ChatGPT Integration (Phases 1 & 2: Production Persistence & Services)

## Overview
Production-oriented remote MCP server built on the official `@modelcontextprotocol/sdk` TypeScript SDK and **Streamable HTTP** at `https://threadsworks.com/mcp`, backed by **atomic Firestore persistence** across multiple Cloud Run instances and wired directly into real ThreadsWorks services.

## Production Services Reused
- **Content Library & Calendar:** Firestore `posts` collection (`status`, `stage`, `singlePost`, `threadParts`, `scheduledFor`)
- **AI Content Engine:** `server/geminiClient.ts`, `server/aiCostOptimizationEngine.ts`, `server/writeContextGate.ts`, `server/writePromptComposer.ts`, `server/viralContentEngine.ts`
- **Scheduling & Publishing Pipeline:** `server/unifiedSchedulingService.ts` (`getCalendarAvailability`, `executeUnifiedSchedule`, `resolveSchedulingAllowance`)
- **Atomic Cancellation:** `server/scheduledDispatchGuard.ts` (`cancelScheduledPostTransaction`)
- **Billing & Entitlements:** `server/generationLimitService.ts` (`getGenerationUsage`, `checkAndReserveGeneration`, `commitGeneration`, `releaseReservation`), `server/entitlementService.ts`, `server/ownerEntitlement.ts`
- **Verified Analytics:** Firestore `analytics_account`, `analytics_posts`, `analytics_sync_state`

## Firestore Persistence Collections (Multi-Instance Safe)
All MCP collections are server-managed via Firebase Admin SDK (blocked from direct client access by `firestore.rules` default-deny):
- `mcp_oauth_clients` — Registered OAuth clients
- `mcp_oauth_requests` — Short-lived pending PKCE consent requests (10m TTL)
- `mcp_oauth_codes` — Hashed single-use authorization codes (5m TTL, consumed atomically in transaction)
- `mcp_oauth_tokens` — SHA-256 hashed access & refresh tokens (1h access / 30d refresh, instant revocation)
- `mcp_approvals` — SHA-256 hashed, payload-bound, independently user-confirmed single-use approvals (10m TTL)
- `mcp_rate_limits` — Atomic sliding-window per-user rate limit buckets
- `mcp_idempotency` — Atomic duplicate-prevention records
- `mcp_activity_logs` — Sanitized per-user MCP tool audit logs

### Recommended Firestore Indexes & TTL Policies
- Single-field indexes on `mcp_oauth_tokens.accessTokenHash`, `mcp_oauth_tokens.refreshTokenHash`, `mcp_oauth_tokens.uid`, and `mcp_activity_logs.uid` are created automatically by Firestore.
- Configure Firestore TTL policies on `expiresAtMs` (or periodic cleanup) for `mcp_oauth_requests`, `mcp_oauth_codes`, `mcp_approvals`, and `mcp_rate_limits`.

## Independent User Approval Flow (Scheduling & Cancellation)
A preview token alone is **never** accepted as evidence of user consent:
1. ChatGPT calls `preview_schedule` → receives `{ approvalToken, confirmationUrl }`.
2. User opens `confirmationUrl` (`/connect?approve_action=<token>`), signs into ThreadsWorks, reviews the exact proposed posts/timestamps, and clicks **Confirm Action** (`POST /api/mcp/approvals/:token/confirm`).
3. ChatGPT calls `schedule_posts` or `cancel_schedule` with `approvalToken` → verified & consumed atomically in a Firestore transaction. Any tampering, replay, expiration, or unconfirmed token fails closed.

## Environment Variables & Preview Deployment
| Variable | Production Default | Preview Verification | Purpose |
| --- | --- | --- | --- |
| `MCP_SERVER_ENABLED` | `false` (keep disabled until verified) | `true` | Enables `/mcp` and `/oauth/*` |
| `MCP_PREVIEW_TEST_UIDS` | unset | Colon-separated test-only Firebase UIDs | Restricts Preview access to dedicated test users |
| `MCP_PUBLIC_BASE_URL` | `https://threadsworks.com` | Preview Cloud Run URL | Canonical issuer & resource URL |

The Preview workflow explicitly configures the tagged URL as issuer and MCP endpoint. To enable Preview MCP, create a dedicated Firebase Authentication test account (never a customer or founder account) and configure its UID as the GitHub **preview** environment secret `MCP_PREVIEW_TEST_UIDS`. Without that setting Preview remains disabled. The Preview OAuth, approval, idempotency, audit and rate-limit collections use the `mcp_preview_` prefix. Content and Stripe infrastructure are still shared; do not test payments or use real customer accounts. Preview exposes ten tools for full-scope consent; actual schedule and cancellation mutations are omitted to protect live publishing. An isolated non-production environment is required for live testing those two tools. An MCP-enabled Preview will not auto-promote; production remains disabled until a separate approved activation.

### MCP Inspector Testing Runbook (Preview or Local)
```bash
npx @modelcontextprotocol/inspector https://<PREVIEW_URL>/mcp
```
Verify:
1. `GET /.well-known/oauth-protected-resource` returns `resource: https://<PREVIEW_URL>/mcp`.
2. Complete OAuth 2.1 PKCE login via `/connect`.
3. Confirm `tools/list` returns 10 tools on shared Preview (13 for an isolated ChatGPT client with the seven original grants) with full consent. Reconnect granting only `drafts:read` and verify only `list_drafts` is visible. Restore full consent for the following steps.
4. Call `save_draft` and verify the draft appears immediately in the ThreadsWorks website Content Library.
5. Call `preview_schedule` and review the exact confirmation payload. Only in an isolated non-production environment, confirm `schedule_posts` fails with `APPROVAL_NOT_CONFIRMED_BY_USER` before clicking Confirm on `/connect`, then confirm and verify scheduling and cancellation.
6. Disconnect on `/connect` and confirm subsequent `/mcp` requests return `401`.

### Draft verification before preview
Deploy the posts index on userId, status and descending updatedAt from firestore.indexes.json and wait for it to become ready. Only canonical Draft records with an updatedAt value appear in recent results. Check legacy data for missing timestamps before rollout.

Use a new idempotency key for each distinct save and reuse it for retries. Older keys without a payload hash are rejected. Check the library before retrying an older save. Confirm the same ID returns from two instances, changing content with the same key fails, and a scheduled post cannot be edited via update_draft. Run THREADSWORKS_TEST_OFFLINE=1 npx tsx --test tests/chatgptMcpServer.test.ts before preview. The in-process Firestore fake does not establish real transaction contention behavior.

## Verified founder production pilot (separate from shared Preview)

The configured founder account already receives complimentary Bundle membership via the live Firebase UID + verified email owner check. Dedicated Preview MCP test UIDs receive complimentary ThreadsWorks Pro only while the tagged Preview MCP feature is enabled and workers are disabled; no Stripe records or owner privileges are created. Keep the platform scheduling, approval and rate limits. Preview continues to omit actual scheduling and cancellation.

After this PR passes CI, merge and release normally (MCP disabled). Verify the reviewed main commit is serving 100% on production and the founder UID and email settings are present. In **Cloud Run production promote and rollback**, manually select **activate-founder-mcp**, set **target_revision** to the currently serving production revision, **source_commit** to its reviewed main commit, leave **image_digest** empty, and enter **ACTIVATE_FOUNDER_MCP**. Complete the production environment approval. The workflow creates a new zero-traffic candidate with the same immutable image, verifies canonical MCP metadata, unauthenticated rejection and health, then promotes it and repeats live checks. Roll back to the preceding disabled production revision if validation fails. Normal releases continue to disable production MCP; repeat explicit activation after each reviewed production release until broader rollout is approved.

Create a separate custom MCP connector at **https://threadsworks.com/mcp** with OAuth. Sign in to the verified founder account (sign out of the Preview test account first). Confirm profile and subscription, then use `preview_schedule` with an exact approved test post and future time, independently confirm on ThreadsWorks, call `schedule_posts`, check the real calendar, and verify the published status on Meta after the worker completes. Do not use the test account or existing live customer data for production pilot. The public rollout requires separate review and app distribution verification; existing free/pro customers must not receive an owner-only entitlement.

Acceptance: Preview generation is unlimited for configured test UID only; production rejects nonfounder at consent, code exchange, refresh and tool requests; founder receives canonical Bundle entitlement, 13 tools with the seven original ChatGPT grants and can only schedule through the website until separately opting in. Actual publish remains unverified until the founder completes the live test.


## Native ChatGPT scheduling candidate (account opt-in; not yet live-verified)

**Problem and MVP:** The founder needs to create, schedule, confirm and cancel text or multipart Threads posts without repeated website confirmation. Reuse the existing OAuth, daily and rolling publish allowances, Firestore schedule guard, cancellation transaction, and publishing worker. No new infrastructure or paid provider. Success metric: one in-chat round trip from reviewed preview to exact schedule receipt, then a direct check of Meta publication.

- Existing grants and `preview_schedule` / `schedule_posts` / `cancel_schedule` still require independent Firebase-authenticated website consent. Legacy preview now binds the exact timezone, content and times. Existing outstanding preview tokens from earlier versions must be recreated.
- Native execution is separately authorized with optional `schedule:native` plus `schedule:write`, restricted to the exact registered ChatGPT OAuth callback and the existing verified founder production gate. The consent checkbox is **unchecked by default**. The user must grant it at account linking and can revoke the connection. This explicitly delegates action confirmation to the ChatGPT host; do not select remembered approval if every operation should be individually confirmed. MCP tool annotations inform the host approval policy; they do not force a separate approval card and are **not signed evidence of a separate click at the server**. Direct authenticated clients holding this additional delegated scope can execute native writes. Review this changed trust boundary before merging/activation. Users who need independent server-attested confirmation must leave the scope off.
- New tools: `preview_native_schedule` (read-only), `schedule_posts_native` (write, exact destination username, 1–50 text or multipart posts, timestamps, timezone), `cancel_schedule_native` (write, exact post ID/time/content), `get_post_status` (read-only). Shared preview omits all actual mutation tools. Existing OAuth and founder verification remain enforced on every request.
- The exact scheduling path checks future times, duplicate IDs/minutes, current draft ownership/content, free daily limits and Meta rolling limits inside the shared per-user transaction. It rejects conflicts atomically rather than shifting proposed times. New post IDs and batch receipt keys derive from normalized content and time; retries do not create duplicate posts. Legacy web bulk allocation behavior is unchanged.
- Publishing continues through the existing due-post worker, not an alternate publisher. To publish soon, select an explicit near-future time; the schedule receipt does not claim publication. `get_post_status` checks persisted worker status, Meta media ID, publication timestamp and permalink. Confirm the permalink externally before recording Level 6 acceptance.
- Preview and production approval gates are unchanged. Run full CI; then use the reviewed immutable release and founder activation workflows above. Shared Preview can't establish native mutation behavior. After approval and activation, refresh ChatGPT tool definitions, reconnect as the founder (grant both scheduling scopes), verify profile and account, then preview and approve a new test schedule. Cancel it from ChatGPT and verify draft status. Schedule a separately approved test post near-term, wait for dispatch and verify its real published ID/permalink and live Threads post. Test that the old grant cannot discover native tools and that declining ChatGPT's confirmation produces no queued post. Record concrete evidence before claiming completion.

**Status:** implementation candidate; automated CI, independent review, deployment, ChatGPT confirmation behavior and authorized live publication pending. No direct unreviewed production changes.

**Founder/creator capability parity:** Native tools are available to every authorized account that chooses the additional consent scope, not as a special owner entitlement. The current founder-only production access gate remains a launch-stage security control; a broader rollout is a separately reviewed production activation. Free/Pro limits, Meta rolling limits, ownership and rate limits remain server-authoritative.


## Protected creator rollout — implementation candidate

Canonical production remains fail-closed unless exactly one activation mode is present: `MCP_PRODUCTION_FOUNDER_ONLY=true` or `MCP_PUBLIC_ROLLOUT_ENABLED=true`, together with `MCP_SERVER_ENABLED=true`. Preview remains isolated. Public authorization, token exchange, refresh and tool calls additionally check that the Firebase account still exists and is not disabled; a failed lookup denies access. Every authorized creator receives identical scoped tools as the founder, while existing membership allowances, owner isolation, Meta rolling limits and revocation remain mandatory.

After independent security review (including the explicit native host-confirmation delegation), passing CI, deployment of the reviewed immutable main image, and successful founder pilot acceptance on that same image, dispatch **Cloud Run production promote and rollback** with:
- action: `activate-public-mcp`
- target_revision: exact currently serving, 100%-traffic founder-pilot revision
- source_commit: the reviewed current main SHA on that revision
- image_digest: leave empty
- confirm_action: `ACTIVATE_PUBLIC_MCP`

The protected production environment approval remains required. The workflow creates a zero-traffic candidate using the same immutable image, validates canonical discovery and unauthorized rejection, and restores prior traffic if post-promotion verification fails. Normal promotions stay fail-closed; neither activation flag is carried forward silently. This action is not a substitute for documented founder acceptance.

After activation, separately verify real ordinary Free and Pro accounts can authorize the same tools as the founder, see only their own content, and observe their actual subscription allowance. Verify declined native confirmation, exact scheduling and cancellation, and a separately approved live publication. Confirm the public plugin submission and business approval in OpenAI. No public availability claim until these real checks and distribution approval pass.


### One schedule approval for up to 50 posts

Creators can review 1–50 posts in one mobile schedule instead of opening five links. Send all exact posts and one IANA time zone to preview_schedule. Resolve conflicts and request a fresh preview if necessary. Open the single confirmationUrl, review every part and time, then return to ChatGPT for one schedule_posts call with the same content, zone and approvalToken. Never split or truncate an oversized request. A post may still have at most ten parts.

The ten-minute approval binds the owner, destination, ordered posts and instants. A changed connection or an older preview requires fresh consent. The existing scheduling transaction rechecks the account, drafts, active content, minutes, allowance and rolling Meta units. Preview does not reserve slots. The native tools retain separate opt-in and host confirmation. No new worker or collection is needed. After protected deployment and authorized activation, refresh the connector and check maxItems on all four tools. Verify 50 distinct calendar IDs and unchanged times on an isolated account, retry without duplicates, and cancel before dispatch.

### Reconnecting after sign-in

Start from Connect in ThreadsWorks Beta. Keep the same tab open while signing in. The connection page waits for Firebase and reloads the original request for the signed-in account. Only explicit approval follows the callback returned by the OAuth server. A plain /connect visit has no grant to approve. For an expired request, start again in ChatGPT. Never share the request URL or a callback containing a code.

For mobile acceptance, start signed out, sign in, verify the account and permissions, and confirm that schedule:native is optional and initially off. Verify deselecting schedule:write clears it. If the client omitted schedule:native, refresh tools and invoke preview_native_schedule to request additional permission. Check return to ChatGPT after approval and run a read-only native preview before any authorized scheduling test.


### Native scheduling permission request

A normal reconnect may repeat the original seven scopes. After refreshing tools, request an in-chat preview with exact future timestamps. For a ChatGPT connection with schedule:write alone, the native preview returns an insufficient_scope challenge without loading posts, issuing a website approval or writing anything. The tool advertises both required permissions. See [OpenAI tool-level authorization](https://developers.openai.com/plugins/build/auth).

Verify the new request includes schedule:native and that it starts unchecked. Declining must leave native writes unavailable. If accepted, refresh tools after the callback and verify that 50 items can be previewed with no approval URL. Test decline and explicit confirmation separately using an isolated account before rollout. A client that ignores the challenge must continue using the website. Never grant additional permissions through token refresh.

### ThreadsWorks Beta callback

The live ChatGPT native preview requests both scheduling permissions with an app-specific OAuth callback. The exact callback must be registered to the requesting OAuth client and included in NATIVE_CHATGPT_CALLBACKS at authorization and consent. Keep the stable callbacks for older clients. If ChatGPT assigns a new callback ID, verify the exact URI with the app owner before changing the allowlist. Never wildcard the callback path.

After deployment and founder activation, refresh the tools and retry the native preview in ChatGPT. Check the optional permission starts unchecked, then verify the return to ChatGPT and a 50-post preview. No write or publication is needed for this check.


### Native confirmation acceptance — 2027-01-01

Founder test: native preview returned one conflict-free post for @contentpaysyou on February 20, 2027 at 09:00 PST. A subsequent exact conversational authorization led to a scheduled receipt and read-only status verification. The founder reported no separate approval card. The test demonstrates native scheduling, not a popup, a server-attested consent event, or actual publication. A previous interface-only request was denied before execution. Do not infer the reason for the missing card from either observation.

The current write descriptors are already explicitly non-read-only and destructive-risk; scheduling targets a public destination, while cancellation updates a bounded private calendar. The [OpenAI MCP server guide](https://developers.openai.com/plugins/build/mcp-server) explains that annotations inform host safeguards. [Managing app permissions](https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt) describes per-app, connection, account and workspace overrides. No documented annotation forces a separate popup. A delegated native grant is not per-operation proof of consent. Do not weaken annotations, invent approval receipts or promise a host UI the server cannot control.

Before public rollout, on ChatGPT web open ThreadsWorks Beta preferences, review **Ask permission**, choose **Allow read-only tools** (or **Always ask**, if available), and review effective workspace/connection policy. Refresh tool discovery after a reviewed deployment. In a fresh chat, preview one future QA post on an isolated account; ask for scheduling through the host approval flow. If a real card appears, deny it, then read back the calendar and verify no new post or publishing receipt. Repeat with explicit approval and verify exact calendar contents; test cancellation and unchanged draft text. Repeat for 50 distinct posts with one schedule request, then cancel each using the existing single-post cancellation tool (respect request limits). Denied cancellation must leave the original schedule intact. If no card appears, record the exact client, policy, and observation; do not label the test as passed, execute a request conditional on a separate approval, or fabricate the interface. Keep public launch gated until the confirmation requirement is resolved or an explicitly reviewed supported consent model is accepted. A server test can establish no writes after preview and reject unauthorized scope; it cannot prove host denial behavior.
