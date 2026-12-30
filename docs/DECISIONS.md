# ContentPaysUs & ThreadsWorks — Architecture Decision Records (ADRs)

**Last Updated:** 2026-12-01

Every significant technical decision is recorded here so future AI agents and engineers understand *why* the architecture exists, not only what files exist.

---

## ADR-001: Single Named Firestore Database as Authoritative Durable State
- **Status:** Accepted (Active)
- **Problem:** Multi-container Cloud Run scaling caused divergence when scheduled posts or OAuth credentials were cached on local disk.
- **Options:** (1) Local filesystem cache, (2) Separate secondary database, (3) Single named Cloud Firestore database (`ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`) with strict security rules.
- **Selected Approach:** Single named Firestore database; local disk persistence (`loadScheduledPostsFromDisk`, `loadCredentialsFromDisk`) disabled as explicit no-ops in `server.ts`.
- **Rationale:** Guarantees horizontal Cloud Run scalability without introducing extra cloud database costs or synchronization bugs.
- **Tradeoffs:** Composite indexes (`firestore.indexes.json`) must be deployed ahead of queries; Firestore read/write quotas must be monitored.
- **Security Implications:** All sensitive billing, worker job, and credential writes are restricted to the Admin SDK via `firestore.rules`.
- **Reversal / Rollback:** Not recommended; stateless containers are required on Cloud Run.

---

## ADR-002: Server-Authoritative Owner & Membership Entitlement Resolution
- **Status:** Accepted (Active — PR #94 merged; PR #97 completing PostArt & GenerationLimit parity)
- **Problem:** Earlier routes checked email lists, client-writable `/users/{uid}` fields, or separate Stripe collections inconsistently, causing owner access drift between West1 (`live`) and West2 (`test`) and risking client privilege escalation.
- **Options:** (1) Grant owner via synthetic Stripe test subscription, (2) Per-route Firestore checks, (3) Centralized server-side `getUserEntitlements()` + `hasOwnerEntitlement()` backed by Firebase Admin Auth and mode-isolated Stripe ledgers.
- **Selected Approach:** Centralized `server/entitlementService.ts`, `server/membershipAccessService.ts`, and `server/ownerEntitlement.ts`. Owner access requires `CONTENTPAYS_FOUNDER_UID` match plus live `getAuth().getUser(uid)` verification (`!disabled`, `emailVerified === true`, exact `CONTENTPAYS_FOUNDER_EMAIL`), independent of Stripe `live`/`test` mode.
- **Rationale:** Eliminates fake billing records, keeps preview/production Stripe modes strictly isolated, and prevents client-side billing escalation.
- **Tradeoffs:** Cloud Run runtime service accounts in both `us-west1` and `us-west2` must hold `roles/firebaseauth.viewer` (`firebaseauth.users.get`).
- **Migration / Rollback:** Zero database schema migration; existing `stripe_subscriptions` and `membership_subscriptions` collections remain untouched.

---

## ADR-003: Durable Cloud Tasks + Cloud Scheduler Worker Architecture for ProductWorks
- **Status:** Accepted (Active — hardened in `46bc874` and PR #97; open-tab recovery in PR #93)
- **Problem:** Long-running multi-section digital product generation failed when users closed tabs or Cloud Run recycled instances.
- **Options:** (1) Synchronous HTTP generation, (2) In-process `setImmediate` worker only, (3) Checkpointed Firestore state machine driven by Cloud Tasks (`POST /api/productworks/worker/run/:jobId`) + Cloud Scheduler recovery sweep (`POST /api/productworks/worker/sweep`) with OIDC auth, heartbeat leases, and `dispatchGeneration` fencing.
- **Selected Approach:** Durable Cloud Tasks + Scheduler sweep with OIDC audience verification (`PRODUCTWORKS_WORKER_OIDC_AUDIENCE` defaulting to `PRODUCTWORKS_WORKER_BASE_URL` origin), bounded transient retries reusing stable task names, and transactional single-charge allowance reservation.
- **Rationale:** Survives tab closures, transient network faults, and Cloud Run container restarts without regenerating completed sections or double-charging allowances.
- **Tradeoffs:** Requires Cloud Tasks queue, Cloud Scheduler job, `1800s` Cloud Run timeout, and runtime IAM (`cloudtasks.tasks.create/get`, `actAs`, `run.invoker`).
- **Reversal / Rollback:** Setting `PRODUCTWORKS_ALLOW_INLINE_FALLBACK=true` (non-production only) allows local inline execution without Cloud Tasks; PR #93 provides safe authenticated foreground stepping if dispatch is temporarily degraded.

---

## ADR-004: Centralized Gemini AI Routing & Cost Optimization Layer
- **Status:** Accepted (Active)
- **Problem:** Direct uncoordinated LLM calls across 21 applications risk runaway API costs, duplicate bursts on remount, and provider/model lock-in.
- **Options:** (1) Direct SDK calls per feature, (2) Centralized `server/geminiClient.ts` + `server/aiCostOptimizationEngine.ts`.
- **Selected Approach:** Route AI calls through `callGenerateContentWithRetry` with concurrency semaphore, quota circuit breaker, deterministic caching, in-flight deduplication, per-request timeout abort, tiered complexity routing (`LEVEL_1_LIGHT`, `LEVEL_2_STANDARD`, `LEVEL_3_ADVANCED`), fallback models, and `/api/ai-telemetry`.
- **Tradeoffs:** New AI callers must integrate with `geminiClient.ts` rather than instantiating raw `GoogleGenAI` clients directly (legacy `postArtRouter.ts` image calls are noted for future consolidation).

---

## ADR-005: Free Digital Product Marketplace Before Paid Seller Payouts
- **Status:** Accepted (Implemented in open PR #95)
- **Problem:** Paid creator-to-creator commerce requires Stripe Connect onboarding, tax/KYC compliance, disputes, and payout ledgers, which would delay creator distribution.
- **Options:** (1) Build full Stripe Connect marketplace immediately, (2) Launch free digital product marketplace first with isolated catalog projection (`marketplace_freebies`, `marketplace_profiles`, Firebase Storage) and defer seller payouts.
- **Selected Approach:** Option 2 (PR #95). Launches public `/marketplace` discovery and free downloads immediately while cleanly separating future paid commerce from ThreadsWorks SaaS billing.
- **Security Implications:** Downloads served as `application/octet-stream` with `X-Content-Type-Options: nosniff`, strict 10 MiB file size + extension allowlist, and owner-scoped writes/deletes.

---

## ADR-006: GitHub-First Immutable Container Digest Release Pipeline
- **Status:** Accepted (Active — `.github/workflows/cloud-run-build.yml`, PR #97 inspection upgrade)
- **Problem:** Distributed edits across AI Studio, ChatGPT, and manual Cloud Run deploys caused West1/West2 drift and made regressions hard to trace.
- **Selected Approach:** GitHub `main` is the sole source of truth. Validation runs via GitHub Actions (`threadsworks-validation.yml`), immutable images are published via WIF to Artifact Registry (`threadsworks-reviewed:$GITHUB_SHA` with `sha256:...` digest), and the same digest is promoted Preview (`us-west2`) → Production (`us-west1`) while preserving the prior revision for instant traffic rollback.
- **Reversal / Rollback:** Single `gcloud run services update-traffic` command restores previous revision in under 2 minutes.

---

## ADR-007: Structured Redacted Application Error Logging (`server/structuredLogger.ts`)
- **Status:** Accepted (Implemented in PR #97)
- **Problem:** Production errors required manually downloading unstructured Cloud Run logs and lacked request correlation or guaranteed secret/PII stripping.
- **Selected Approach:** Global `X-Request-Id` middleware, structured JSON logs (`severity`, `event`, `requestId`, `app`, `route`, `statusCode`, `jobId`, `failureReason`) compatible with Cloud Logging severity filters, automatic deep redaction of secrets/tokens/emails, and safe `/api/health` revision identity.
- **Tradeoffs:** Minimal per-request overhead; logs are emitted on 5xx responses, worker auth rejections, and handled API errors without flooding normal 200 traffic.

---

## ADR-008: Unified Server-Authoritative Scheduling Engine & 20-Minute Cadence Reconciliation
- **Status:** Accepted (Active — Prompt 12)
- **Problem:** Three production defects stemmed from fragmented, client-driven scheduling logic:
  1. Auto-scheduling after generation required an extra client preview click, ran solely in the browser after generation finished, and aborted the entire batch whenever a 20-minute boundary ticked during a 30–100s generation run — saving posts only as drafts.
  2. `Schedule All to Calendar` across Content Engine, Content Library, and Weekly Plan used divergent loops, stale local selection state, and local-ID hard rejections.
  3. The Daily Content Plan rendered a static local grid disconnected from Firestore reservations, membership limits, and scheduling actions.
  4. Legacy docs (`docs/ARCHITECTURE.md`) referenced a `"1-post-per-hour"` cadence, whereas Meta Threads Publishing API allows **250 posts per 24 hours**, the background dispatcher polls every **60 seconds**, and `calendarGapPlanner.ts` / `bulkScheduleRouter.ts` / `DailyPlannerWorkspace.tsx` all used **20-minute gap slots (06:00–23:40 local time, 54 gap slots/day)** with Free = 5/day.
- **Options:** (1) Patch each UI independently on the client, (2) Enforce a strict 1-post-per-hour ceiling across all schedulers, (3) Consolidate all scheduling into one transactional server-authoritative engine (`server/unifiedSchedulingService.ts`) using 20-minute gap slots (06:00–23:40), Free = 5/day, and Pro/Bundle/Founder = unlimited up to the Meta Threads 250/day operational safety ceiling, connected directly to durable generation finalization.
- **Selected Approach:** Option 3 (`server/unifiedSchedulingService.ts` + `GET /api/posts/bulk-schedule/availability` + unified `POST /api/posts/bulk-schedule` + `executeDurableGenerationStep` finalization hook).
- **Rationale:** Guarantees identical timezone/DST-safe slot computation, atomic Firestore contention via `bulk_schedule_guards/{uid}` shared across individual and bulk scheduling, rolling 24-hour multipart publish-unit enforcement (counting each thread part toward Meta's 250/24h rolling ceiling across published + scheduled posts), durable pre-scheduling & post-quota checkpoints so interrupted scheduling resumes with zero repeated AI calls, idempotent `batchReceipts` replay, multipart thread preservation as a single unit, automatic creation of persistent Firestore records for newly generated/local drafts, and non-blocking overflow draft preservation.
- **Tradeoffs:** Legacy `slots`/`single`/`fillGaps` contracts in `server/bulkScheduleRouter.ts` remain supported for backward compatibility alongside the canonical unified `mode` API and now share the exact same `bulk_schedule_guards/{uid}` transaction and rolling 24-hour multipart publish-unit ceiling.
- **Security Implications:** All membership tier checks (`Free` 5/day vs `Pro`/`ContentPaysBundle`/`Founder` rolling 250 publish-units/24h) and post ownership checks run exclusively on the server via `readMembershipAccess` (`hasOwnerEntitlement`). Privacy-safe telemetry (`users/{uid}/telemetry/scheduling_metrics`) records only aggregate counts and explicitly separates measured scheduling duration (`measuredSchedulingDurationMsTotal`, `measuredWorkflowSecondsSaved: null`) from heuristic time-savings estimates (`estimatedWorkflowSecondsSavedTotal`, `timeSavingsBasis: "estimate"`) — never post text, tokens, or PII.
- **Reversal / Rollback:** Standard Cloud Run traffic rollback to previous production revision (`threadsworks-00301-biq`); Firestore schema is 100% additive and forward-compatible.


## Universal writing provider V1 — 2026-12-30
- **Problem:** Creators need better generation quality while retaining the existing context, validation and scheduling workflow.
- **Options:** Duplicate the generator; plug provider APIs into the existing writer; or use a separate ChatGPT connector. Selected a single adapter in the existing writer, preserving the connector's separate purpose.
- **Tradeoffs:** Initial founder-only flag and daily call cap prevent unapproved broad API spending; quality, cost and live integration must be evaluated before public eligibility. The provider is pinned in server-owned durable job state. A disabled selected provider fails closed rather than switching silently. Existing jobs default to Gemini.
- **Reversal:** Switch preference to Gemini, disable the pilot flag, or restore the previous reviewed Cloud Run digest. No destructive data migration.
- **Release acceptance:** See [writing provider pilot](WRITING_PROVIDER_PILOT.md).

### Founder-approved public eligibility amendment (2026-12-30)
The founder expressly requested immediate public eligibility, superseding founder-only access. Any signed-in account may select OpenAI when the server key is configured; anonymous users remain on Gemini. Preserve the previous daily total exposure with a shared default of 20 provider calls across all users plus the existing per-user cap. The operator may configure higher capacity after budget approval. Keep the explicit false kill switch, verified job ownership, independent review and release approvals.


## ADR — Opt-in native ChatGPT scheduling and exact allocation (candidate)

**Problem:** Repeated website confirmation and auto-shifted scheduling times break in-chat review.

**Options:** Remove all independent checks (rejected), keep the existing external-only path (retained as default), or separately grant ChatGPT-host-managed write confirmation for the founder pilot.

**Decision:** New optional scope with explicit unchecked OAuth consent and identical capabilities for every authorized account; preserve independent legacy confirmations and share the existing exact transactional scheduler, guard and publisher. Host confirmation is supported but not independently attested at the server; this is a distinct, review-required delegation boundary. Never label a direct tool call as Firebase-confirmed. No new infrastructure or billing. Revoking the OAuth connection disables the grant; rollback to the prior production revision restores the previous tools. Reconnect and review native tool confirmation in ChatGPT before live acceptance.


### Creator parity activation amendment
Add explicit public MCP activation after the reviewed founder pilot on the same immutable image. Live active Firebase-account verification preserves authorization for ordinary creators; no founder privilege, subscription grant, or billing change. Protected approval, zero-traffic candidate verification and rollback remain required. This is deployment plumbing, not public release approval or proof of server-attested ChatGPT confirmation.
