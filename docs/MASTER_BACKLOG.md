# ThreadsWorks & ContentPaysUs — Master Backlog (Reconciled)

**Last Updated:** 2026-12-01  
**Baseline Commit:** `main` @ `91d326b` (+ Tasks #331 & #332 repair PR)  
**Total Reconciled Tasks:** 332

### Status Legend
- **Completed and verified** — Verified in codebase and passing local/CI checks.
- **Implemented but unverified** — Coded on `main`, requires live production/preview/device QA.
- **Partially implemented** — Core piece exists; missing specific sub-capabilities or open PR reconciliation.
- **Broken** — Verified defect or production bug (actionable in code).
- **Not started** — Not yet present in the repository.
- **Blocked by infrastructure** — Requires live GCP/Cloud Run/Cloud Tasks/Scheduler/Firebase Console verification or config.
- **Blocked by permissions** — Requires owner IAM/billing/OAuth provider credentials outside this VM.
- **Deferred** — Intentionally held behind higher-priority gates.
- **Duplicate** / **No longer applicable** — Superseded or covered by another canonical item.

---

## Summary Counts

| Status | Count |
| --- | ---: |
| Completed and verified | 68 |
| Implemented but unverified | 152 |
| Partially implemented | 53 |
| Broken | 1 |
| Not started | 24 |
| Blocked by infrastructure | 23 |
| Blocked by permissions | 2 |
| Deferred | 9 |
| **Total** | **332** |

---

## Priority 0 — Infrastructure and Critical Repairs (1–56)

### GitHub and Deployment System (1–19)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 1 | Audit entire GitHub repository and establish current state | Completed and verified | Audited `main` @ `a82d319`; documented in `docs/CURRENT_STATE.md`. |
| 2 | Identify unfinished branches, open PRs, unmerged changes, conflicts | Completed and verified | PRs #96, #97, #98, #93, #95 merged; #86, #89, #91, #92 verified & closed; only draft #87/#88 remain open. |
| 3 | Verify all intended fixes have been merged into `main` | Partially implemented | PRs #90, #93, #94, #95, #96, #97, #98 merged; draft PR #87/#88 left open for later reconciliation. |
| 4 | Verify latest Cloud Run release workflow published correct container image | Completed and verified | Run `46745752910` published `bd92cb0` (`sha256:69f9e08c55aaaedd13859fa7487cbb1edbabe43043e6e8be7a78c1922e1914c6`); ready for preview deploy. |
| 5 | Establish reliable workflow: Antigravity → GitHub → tests → Cloud Run | Completed and verified | PR #97 (`ac9c852`) enabled `push: main` validation (verified run `46723367007`); WIF image build & runbook active. |
| 6 | Automate code review, validation, and merging where appropriate | Partially implemented | PR & `push: main` validation runs automatically; branch protection/auto-merge rules managed in GitHub settings. |
| 7 | Automate preview deployments following successful validation | Not started | Deployer SA verified to hold `run.services.update` + `actAs` on runtime SA (missing `run.services.setIamPolicy`); preview workflow not yet added. |
| 8 | Establish controlled production deployment workflow | Partially implemented | Image publish via WIF exists; runbook documented in `docs/DEPLOYMENT_RUNBOOK.md`. |
| 9 | Eliminate unnecessary manual deployment steps | Partially implemented | Automated image build exists; Cloud Run revision deploy still manual (`gcloud run deploy`). |
| 10 | Establish reliable production rollback procedures | Completed and verified | Revision traffic rollback procedure documented in `docs/DEPLOYMENT_RUNBOOK.md`. |
| 11 | Verify West1 and West2 are running intended code versions | Blocked by infrastructure | Inspected (run `46747415784`): West1 serves stale `threadsworks-00290-rl4` (`sha256:48c00b1b...`, pre-PR #97/#100); `us-west2` has 0 services in `studio-6594275665-9cb0f`. |
| 12 | Investigate Firebase Hosting / API rewrites directing prod to wrong env | Broken | Verified read-only (`KI-001`): live `threadsworks.com` routes directly to West1 Cloud Run (safe; `web.app` is 404), but `firebase.json` still holds stale `us-west2` rewrite pending cleanup. |
| 13 | Establish single source of truth for app config and deployment docs | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` + `.env.example` reconciled. |
| 14 | Implement permanent application error logging | Completed and verified | Merged in PR #97 (`ac9c852`): `server/structuredLogger.ts` + global Express middleware (`tests/p0InfraWorkerMembership.test.ts`). |
| 15 | Make production errors easier to diagnose without manual log downloads | Completed and verified | Merged in PR #97 (`ac9c852`): Cloud Logging JSON severity logs + `/api/health` runtime identity. |
| 16 | Create structured error reporting (request IDs, app, job IDs, failure reasons) | Completed and verified | Merged in PR #97 (`ac9c852`): global `X-Request-Id`, `app`, `jobId`, and `failureReason` fields. |
| 17 | Ensure sensitive credentials and customer info never appear in logs | Completed and verified | Merged in PR #97 (`ac9c852`): deep secret/token/email redaction in `server/structuredLogger.ts`. |
| 18 | Resolve remaining production infrastructure configuration problems | Blocked by infrastructure | Verified gaps on West1: `CONTENTPAYS_FOUNDER_UID` MISSING, timeout `300s` (need `1800s`), `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` MISSING, `secretRef=0`. |
| 19 | Document complete deployment process for future development agents | Completed and verified | Documented in `docs/DEPLOYMENT_RUNBOOK.md`. |

### Owner Membership and Entitlement (20–31)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 20 | Verify merged owner membership fix from PR #94 | Completed and verified | Merged at `ea7f6f2` (`server/ownerEntitlement.ts`, `server/membershipAccessService.ts`, `server/entitlementService.ts`). |
| 21 | Verify complimentary ContentPaysBundle access for `henkedouglas1@gmail.com` in West1 | Blocked by infrastructure | Blocked until `CONTENTPAYS_FOUNDER_UID` is set on West1 and `bd92cb0` image is rolled out. |
| 22 | Verify complimentary ContentPaysBundle access for same account in West2 | Blocked by infrastructure | `us-west2` currently has 0 services in `studio-6594275665-9cb0f`; verify once preview revision/service is deployed. |
| 23 | Configure `CONTENTPAYS_FOUNDER_UID` correctly in both environments | Blocked by infrastructure | Verified **MISSING** on West1 (run `46747415784`); must be set in West1 and preview. |
| 24 | Configure `CONTENTPAYS_FOUNDER_EMAIL` correctly in both environments | Blocked by infrastructure | Verified **SET** on West1 (run `46747415784`); must also be set on preview service when provisioned. |
| 25 | Verify required Firebase Auth permissions for both Cloud Run runtime SAs | Blocked by permissions | Both runtime SAs need `roles/firebaseauth.viewer` (`firebaseauth.users.get`). |
| 26 | Ensure verified owner receives access to every registered premium app | Implemented but unverified | PR #97 unified `postArtRouter` & `generationLimitService` onto `getUserEntitlements`; live rollout verify pending. |
| 27 | Ensure preview and production use consistent server-authoritative entitlement logic | Implemented but unverified | Shared `getUserEntitlements` + `hasOwnerEntitlement`; verify both serving revisions match `main`. |
| 28 | Ensure Stripe test mode does not incorrectly remove verified owner access | Completed and verified | `readMembershipAccess` evaluates `hasOwnerEntitlement` before `MEMBERSHIP_STRIPE_MODE` check. |
| 29 | Resolve remaining inconsistencies between application membership systems | Completed and verified | PR #97 (`ac9c852`) unified `postArtRouter.ts` & `generationLimitService.ts`; PR #98 (`29cf7ca`) unified legacy Stripe handlers. |
| 30 | Verify regular users cannot exploit owner entitlement system | Completed and verified | `hasOwnerEntitlement` requires UID match + live Admin Auth `emailVerified === true` + exact email; `firestore.rules` blocks client billing writes. |
| 31 | Verify existing customer subscriptions, products, and billing records unchanged | Implemented but unverified | Code preserves all existing collections (`stripe_subscriptions`, `membership_subscriptions`, `productworks_*`); confirm after live deploy. |

### ProductWorks Critical Repairs (32–56)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 32 | Resolve background product generation worker unavailable error | Blocked by infrastructure | Code fixes merged in PR #97 (OIDC fallback + transient retries) & PR #93 (open-tab recovery); live GCP queue/env verify pending. |
| 33 | Resolve Cloud Scheduler worker sweep authentication failure | Blocked by infrastructure | Trailing-slash OIDC normalization & 401 diagnostics merged in PR #97; verify live Cloud Scheduler job config in GCP. |
| 34 | Investigate reported OIDC audience mismatch causing 401 UNAUTHENTICATED | Completed and verified | Root cause fixed in PR #97 (`ac9c852`): `resolveProductWorksWorkerTarget`, trailing-slash normalization, and non-secret rejection logs. |
| 35 | Verify Cloud Tasks configuration | Blocked by infrastructure | Queue policy & env vars (`PRODUCTWORKS_TASKS_*`) must be verified in GCP `studio-6594275665-9cb0f`. |
| 36 | Verify all required ProductWorks worker environment variables | Blocked by infrastructure | Listed in `docs/DEPLOYMENT_RUNBOOK.md` and audited via `cloud-run-release-inspection.yml`. |
| 37 | Verify worker authentication and service account permissions | Blocked by permissions | Runtime SA needs `cloudtasks.tasks.create/get` + `actAs`; worker SA needs `roles/run.invoker`. |
| 38 | Verify scheduled worker sweeps execute successfully | Blocked by infrastructure | Requires live Cloud Scheduler invocation against deployed `threadsworks` revision. |
| 39 | Verify background generation continues after user closes application | Implemented but unverified | Durable Cloud Tasks worker + Firestore checkpoints implemented; needs live end-to-end test. |
| 40 | Verify generation survives Cloud Run instance replacement | Implemented but unverified | Lease expiry + Cloud Scheduler sweep designed for instance replacement; needs live verification. |
| 41 | Verify interrupted jobs resume from saved checkpoints | Implemented but unverified | Verified in unit tests (`productworksPhase1Recovery.test.ts`); needs live verification. |
| 42 | Fix Retry Project workflow wherever it remains broken | Implemented but unverified | PR #82/#83/#84 and PR #93 (`b68b032`, open-tab checkpoint recovery) merged on `main`; needs live QA. |
| 43 | Complete existing unfinished products without regenerating completed sections | Implemented but unverified | `retryFailedOnly: true` preserves completed section checkpoints; needs live test on unfinished product. |
| 44 | Verify retrying a project does not charge generation allowance twice | Implemented but unverified | Single-charge transaction verified in `tests/productworksPhase2Security.test.ts`; confirm live. |
| 45 | Verify failed generation does not consume allowance incorrectly | Implemented but unverified | Verified in `tests/productworksPhase2Security.test.ts`; confirm live. |
| 46 | Resolve infinite loading states in ProductWorks | Implemented but unverified | Bounded polling in `src/components/ecosystem/productworks/pollingState.ts`; verify on live dispatch failures. |
| 47 | Replace silently swallowed API errors with actionable error messages | Partially implemented | `ProductWorksInfrastructureError` surfaces actionable copy; audit remaining client catch blocks in P1 pass. |
| 48 | Verify durable job processing, heartbeat leases, stale-job recovery, idempotency | Completed and verified | Tested in `productworksPhase1Recovery.test.ts` & `productworksPhase2Security.test.ts`; live test pending infra. |
| 49 | Resolve remaining incompatibilities between Gemini model config and SDK | Implemented but unverified | `geminiClient.ts` strips `thinkingLevel` for non-3/4 models and routes `gemini-4-hydrogen` -> `gemini-2.5-flash`; needs live Gemini call check. |
| 50 | Verify AI request timeout and retry handling | Completed and verified | `callGenerateContentWithRetry` enforces `timeoutMs` abort + bounded retry budget (tested in `geminiBatchClient.test.ts`). |
| 51 | Verify Firestore indexes and production database requirements | Partially implemented | All 12 composite indexes declared in `firestore.indexes.json` and tested locally; live deployment to named DB must be confirmed. |
| 52 | Complete real end-to-end ProductWorks generation testing | Blocked by infrastructure | Requires live deployed Cloud Run + Gemini + Cloud Tasks. |
| 53 | Resolve embedded Launch Kit request payload mismatch | Completed and verified | `server/funnelworksRoutes.ts:250` accepts both `body.concept` and flat payloads. |
| 54 | Resolve Launch Kit storefront field mismatch | Completed and verified | `server/funnelworksRoutes.ts:221-229` accepts both `body.storefront` and `body.storefrontCopy`. |
| 55 | Reconcile original ProductWorks implementation with newer ProductWorks Studio | Partially implemented | Both share `getUserEntitlements`; Launch Kit retained for backwards compatibility until Studio passes live QA (`KI-008`). |
| 56 | Remove unnecessary duplicate generation logic without removing working functionality | Deferred | Hold removal of legacy Launch Kit generator until Studio passes full production acceptance. |

---

## Priority 1 — Finish the Core Applications (57–126)

### ProductWorks Studio (57–90)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 57 | Complete production acceptance checklist for ProductWorks | Blocked by infrastructure | Checklist tracked in `docs/RELEASE_BACKLOG.md` & `docs/APPLICATION_READINESS.md`. |
| 58 | Verify all seven supported digital product creation options | Implemented but unverified | Formats defined in `src/types/productworks.ts` (`guide`, `ebook`, `workbook`, `playbook`, `checklist`, `template`, `course`). |
| 59 | Verify complete Idea → Strategy → Blueprint → Create → Finish workflow | Implemented but unverified | All 5 stage views present in `src/components/ecosystem/productworks/`. |
| 60 | Improve product creation form layout on mobile devices | Partially implemented | Responsive Tailwind classes exist; requires mobile viewport audit & polish. |
| 61 | Fix overlapping progress indicators and difficult-to-use input fields | Partially implemented | `WorkflowProgressBar.tsx` uses horizontal scroll (`overflow-x-auto`); verify mobile widths. |
| 62 | Verify Guided Questions and Quick Create workflows | Implemented but unverified | Supported via `ProductCreationMode` (`quick`, `guided`, `discover`, `improve`). |
| 63 | Verify knowledge uploads and pasted source material | Implemented but unverified | Endpoints `/api/productworks/knowledge` implemented and unit-tested. |
| 64 | Verify Shared Intelligence integration | Implemented but unverified | `/api/productworks/context` + `sharedIntelligenceService.ts` wired. |
| 65 | Verify AI-generated product blueprint | Implemented but unverified | `/api/productworks/blueprint` implemented and unit-tested. |
| 66 | Verify section-by-section product generation | Implemented but unverified | Checkpointed per-section generation implemented; live test pending. |
| 67 | Verify product editor on desktop and mobile | Implemented but unverified | `ProductWorksEditorWorkspace.tsx` (109 KB) implemented; needs live device QA. |
| 68 | Verify section reordering, duplication, deletion, creation | Implemented but unverified | Implemented in `ProductWorksEditorWorkspace.tsx` & `productworksService.ts`. |
| 69 | Verify block editing and block locking | Implemented but unverified | Implemented and unit-tested in `productworksPhase3Completion.test.ts`. |
| 70 | Verify undo, redo, autosave, and version restoration | Implemented but unverified | Implemented (`productworks_versions`, `restoreProductVersion`); needs live QA. |
| 71 | Verify AI revision commands and revision previews | Implemented but unverified | `reviseProductContent` implemented and unit-tested. |
| 72 | Verify product quality validation and completion requirements | Implemented but unverified | `runAndSaveProductValidation` implemented and unit-tested. |
| 73 | Verify all four product design themes | Implemented but unverified | 4 presets defined in `src/types/productworks.ts`. |
| 74 | Verify custom colors and live document previews | Implemented but unverified | Implemented in `ProductWorksEditorWorkspace.tsx`. |
| 75 | Verify PDF exports | Implemented but unverified | Multi-page vector PDF 1.4 export in `server/productworksExportService.ts`; visual QA pending. |
| 76 | Verify DOCX exports | Implemented but unverified | Real OOXML `.docx` generator in `server/productworksExportService.ts`; visual QA pending. |
| 77 | Verify Markdown exports | Implemented but unverified | Implemented in `server/productworksExportService.ts`. |
| 78 | Verify JSON exports | Implemented but unverified | Implemented in `server/productworksExportService.ts`. |
| 79 | Verify mobile file downloads | Implemented but unverified | `buildSafeContentDisposition` in `productworksRoutes.ts`; needs iOS/Android test. |
| 80 | Verify exported products contain correct completed version | Implemented but unverified | Versioned exports in `productworks_exports`; needs live check. |
| 81 | Verify free membership generation restrictions | Implemented but unverified | Unit-tested in `productworksPhase2Security.test.ts`; needs live check. |
| 82 | Verify ProductWorks Pro unlimited generation access within operational limits | Implemented but unverified | Unit-tested; needs live check. |
| 83 | Verify ContentPaysBundle generation access | Implemented but unverified | Unit-tested; needs live check. |
| 84 | Verify generation rate limits and cost controls | Implemented but unverified | Hourly/daily safety caps and cost telemetry implemented; needs live check. |
| 85 | Verify ProductWorks-to-ThreadsWorks promotional content handoffs | Partially implemented | Base handoff exists; PR #88 has recovered campaign drafts pending reconciliation. |
| 86 | Verify ProductWorks-to-StoreWorks product listing handoffs | Partially implemented | Base handoff exists; PR #88 has receiver updates pending reconciliation. |
| 87 | Verify ProductWorks-to-DeliveryWorks digital delivery handoffs | Partially implemented | Base handoff exists; PR #88 has receiver updates pending reconciliation. |
| 88 | Verify ProductWorks-to-OfferWorks handoffs | Partially implemented | Base handoff exists; PR #88 has receiver updates pending reconciliation. |
| 89 | Verify ProductWorks-to-FunnelWorks handoffs | Partially implemented | Base handoff exists; PR #88 has receiver updates pending reconciliation. |
| 90 | Remove `In Development` label only after live production acceptance passes | Blocked by infrastructure | Kept `In Development` in `src/data/contentPaysUsRegistry.ts:214` per gate policy. |

### ThreadsWorks Content Engine (91–108)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 91 | Verify reliable generation of 1, 4, and 7 posts | Implemented but unverified | `contentBatchConfig.ts` & `tests/contentEngineReliabilityUpgrade.test.ts` pass; live QA needed. |
| 92 | Resolve remaining content generation connection failures | Partially implemented | Resumable jobs (`/api/generate-posts-jobs`) exist; monitor live Cloud Run timeouts. |
| 93 | Improve generation reliability without reintroducing large-batch timeouts | Implemented but unverified | Adaptive chunking + job polling implemented (`tests/parallelContentBatch.test.ts`). |
| 94 | Verify Creator Context consistently influences generated content | Implemented but unverified | `server/writeContextGate.ts` unit-tested; live QA needed. |
| 95 | Verify content length controls operate independently from Creator Context | Completed and verified | Tested in `tests/unifiedWritingLength.test.ts` & `tests/explicitWritingSettings.test.ts`. |
| 96 | Verify generated hooks are integrated naturally into posts | Implemented but unverified | `integrateHookIntoPost` in `src/lib/contentSanitizer.ts`; live QA needed. |
| 97 | Verify Create Post and Post Responder navigation | Implemented but unverified | Implemented in `ContentEngineView.tsx` & `PostResponder.tsx`. |
| 98 | Preserve drafts and generated results when switching modes | Implemented but unverified | `ContentPersistenceContext.tsx` & `usePersistentDraft.ts` implemented; live QA needed. |
| 99 | Verify voice-to-text functionality | Completed and verified | `src/hooks/useVoiceToText.ts` + `tests/voiceToText.test.ts` passing; device mic QA recommended. |
| 100 | Complete image upload support for Post Responder (screenshots) | Implemented but unverified | Implemented in `src/components/PostResponder.tsx` (PNG/JPEG/WebP <= 5 MB) & `server/postResponderInput.ts`. |
| 101 | Verify screenshot understanding and response accuracy | Implemented but unverified | Multimodal `/api/post-responder` wired; live Gemini vision QA needed. |
| 102 | Verify individual response copy buttons | Implemented but unverified | `CopyableResult.tsx` renders copy button; live QA needed. |
| 103 | Verify Post Responder clears appropriate inputs after generation | Implemented but unverified | `PostResponder.tsx:38` clears `post` and `image` on submit and restores on error. |
| 104 | Resolve artwork generation server errors | Partially implemented | `postArtRouter.ts` has model `gemini-nano-banana-2.1` + storage write; adding structured error logs & unified entitlements in P0 track, then live verify. |
| 105 | Verify per-post AI image generation | Implemented but unverified | `server/postArtRouter.ts` & `src/components/PostArt.tsx` implemented; live QA needed. |
| 106 | Verify image generation progress, retry behavior, duplicate prevention | Implemented but unverified | SHA-256 `postId` dedup + transaction pending lock in `postArtRouter.ts`. |
| 107 | Verify generated artwork is saved to correct album | Implemented but unverified | Saved under `users/{uid}/art/{id}/{attempt}.png` and listed via `GET /api/post-art`. |
| 108 | Establish and enforce image generation membership allowances | Completed and verified | Merged in PR #97 (`ac9c852`): `postArtRouter.ts` delegates to `getUserEntitlements` (owner, Pro, Bundle, `livemode`). |
| 109 | Improve workflow for generating images alongside ongoing content requests | Partially implemented | `PostArt.tsx` supports per-post requests; UX refinement pending. |
| 110 | Complete Analyze My Business feature and resolve its load failure | Implemented but unverified | `businessDiscoveryRoutes.ts`, `businessDiscoveryService.ts`, `BusinessDiscoveryModal.tsx`, & `tests/businessDiscovery.test.ts` pass; live failure check needed. |

### Calendar and Publishing (111–122)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 111 | Verify Schedule All to Calendar from saved drafts | Implemented but unverified | Integrated via PR #90 (`AddAllToCalendarModal.tsx`, `bulkScheduleRouter.ts`). |
| 112 | Add or repair Schedule All to Calendar for 7-day content plan | Implemented but unverified | `bulkSchedulePlan.ts` & `calendarGapPlanner.ts` merged in PR #90; live QA needed. |
| 113 | Verify bulk scheduling into available calendar slots | Completed and verified | Tested in `tests/bulkSchedulePlan.test.ts`, `tests/bulkScheduleRouter.test.ts`, `tests/calendarGapPlanner.test.ts`. |
| 114 | Respect 1-post-per-hour automated publishing constraint | Implemented but unverified | Enforced in `bulkScheduleRouter.ts` & `scheduleReservation.test.ts`; live QA needed. |
| 115 | Verify scheduling does not create duplicate posts | Completed and verified | Transactional slot reservation tested in `tests/scheduleReservation.test.ts`. |
| 116 | Verify cancellation protection | Completed and verified | `server/scheduledDispatchGuard.ts` tested in `tests/schedulerCancellation.test.ts`. |
| 117 | Verify atomic cancellation behavior | Completed and verified | `cancelScheduledPostTransaction` tested in `tests/schedulerCancellation.test.ts`. |
| 118 | Verify retry handling for transient publishing failures | Completed and verified | `requeueTransientFailureTransaction` tested in `tests/schedulerCancellation.test.ts`. |
| 119 | Verify external publishing checks immediately before publishing | Completed and verified | `verifyBeforeExternalPublish` tested in `tests/schedulerCancellation.test.ts`. |
| 120 | Verify scheduled content publishes without application remaining open | Blocked by infrastructure | `/api/cron/publish` + 60s server loop exist; verify Cloud Scheduler hits `/api/cron/publish` in prod. |
| 121 | Verify scheduled posts containing images | Implemented but unverified | `server/threadsMediaPublish.ts` implemented; live Meta Threads media publish QA needed. |
| 122 | Verify calendar functionality across mobile and desktop | Implemented but unverified | `CalendarView.tsx` & `Planner/*` implemented; cross-device QA needed. |

### Analytics and Engagement (123–132)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 123 | Complete automated 24-hour post performance checks | Not started | No 24-hour post-publish check scheduler in `server/analyticsService.ts` (`KI-009`). |
| 124 | Complete proposed 24-hour comment response workflow with user controls | Not started | Not yet built (`KI-009`). |
| 125 | Complete notifications for posts exceeding 1,000 views | Not started | No >1,000-view notification trigger yet (`KI-009`). |
| 126 | Verify analytics accuracy against Threads platform data | Implemented but unverified | `/api/threads/analytics/sync` exists; live comparison against Threads Insights needed. |
| 127 | Improve analytics overview | Partially implemented | `AnalyticsView.tsx` & `PerformanceTrendsChart.tsx` exist; enhancements pending. |
| 128 | Connect performance insights to future content generation | Implemented but unverified | `buildViralFlywheelPromptContext` & `performanceRecommendationService.ts` wired (`tests/verifiedPerformanceSignals.test.ts`). |
| 129 | Complete TopicSniper for discovering business conversations & buyers | Implemented but unverified | `server/topicSniper.ts` & `src/components/TopicSniper.tsx` (`tests/topicSniper.test.ts`). |
| 130 | Integrate TopicSniper into Applications workspace | Completed and verified | Registered in `src/data/contentPaysUsRegistry.ts:521`. |
| 131 | Improve audience discovery based on customer problems and purchase intent | Partially implemented | Generates Threads search links from Shared Intelligence; live query refinement pending. |
| 132 | Connect audience discovery to Post Responder | Not started | Direct handoff from TopicSniper results into Post Responder not yet wired. |

---

## Priority 2 — Digital Product Marketplace (133–160)

*Note: **Prompt 08 — Connected Digital Marketplace** (`feat/connected-digital-marketplace`) upgraded StoreWorks into a full account-connected digital marketplace integrated with ProductWorks (`createProductExport`), ThreadsWorks promotional draft handoff, cover/avatar uploads with magic-byte validation, draft/publish/unpublish lifecycle, My Products dashboard, real download tracking, rate limiting, and full Light/Dark native ThreadsWorks design system (`432/432` tests PASS). Live production verification is queued for the consolidated post-Prompt-09 release.*

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 133 | Audit StoreWorks to determine reusable marketplace functionality | Completed and verified | Audited `server/ecosystemRoutes.ts:859-950` (`/api/ecosystem/store/listings`) & `OperationalAppModules.tsx`. |
| 134 | Create centralized digital product marketplace inside ThreadsWorks | Implemented but unverified | Upgraded on `main` (Prompt 08, `/marketplace` wrapped in `ThemeProvider` + native `MarketplaceShell`); live L5 QA queued in consolidated release. |
| 135 | Start with free digital products only | Implemented but unverified | Enforced across `FreeMarketplace.tsx` & `server/freeMarketplace.ts` (zero paid checkout or seller payouts). |
| 136 | Allow creators to create public marketplace profiles | Implemented but unverified | Account-connected auto-sync (`GET/POST /me/profile`, `PUT /me/profile`) from Auth + BusinessProfile + Threads handle with strict private-field stripping. |
| 137 | Allow creators to upload profile images and business descriptions | Implemented but unverified | Added `POST /me/profile/avatar` (PNG/JPEG/WebP magic-byte validated <= 5 MB) and public `bio` field (<= 600 chars) in Prompt 08. |
| 138 | Allow creators to add social media links | Implemented but unverified | Auto-populates connected Threads handle + up to 6 validated `https://` links. |
| 139 | Allow creators to add website links | Implemented but unverified | Auto-populates BusinessProfile website with `webLink` URL validation. |
| 140 | Allow creators to upload digital product files | Implemented but unverified | PDF, DOCX, ZIP, TXT, MD up to 10 MiB on Firebase Storage with sanitized filenames & idempotent `requestId`. |
| 141 | Allow creators to add product titles, descriptions, categories, cover images | Implemented but unverified | Added cover image upload/replace/remove (`POST /me/listings/:id/cover`, `PATCH /me/listings/:id`, magic-byte validated PNG/JPEG/WebP <= 5 MB) + live preview card. |
| 142 | Allow creators to publish and unpublish marketplace listings | Implemented but unverified | Full `draft` / `published` / `unpublished` lifecycle (`PATCH /me/listings/:id`) with explicit `publicationConfirmed` consent guard and My Products dashboard. |
| 143 | Create public product detail pages | Implemented but unverified | Dedicated `/marketplace/products/:id` (`MarketplaceProductDetailView.tsx`) with cover art, description, download, share link, and creator card. |
| 144 | Create downloadable free product listings | Implemented but unverified | Server-streamed download (`application/octet-stream`, `nosniff`, published-only gate, atomic real `downloadCount` increment). |
| 145 | Create marketplace search bar | Implemented but unverified | Live keyword search across title, description, target audience, category, product type, and creator name. |
| 146 | Create marketplace category filters | Implemented but unverified | Category quick pills + category, product type, and file format selectors (`Guide`, `Workbook`, `Template`, `Course`, `Checklist`, `Toolkit`, `Other`). |
| 147 | Create relevant product discovery and sorting options | Implemented but unverified | Added `Newest`, `Most downloaded` (real download counts only), and `Relevance` sorting (`sortMarketplaceListings`). |
| 148 | Create public creator profile pages displaying their products | Implemented but unverified | Dedicated `/marketplace/creators/:id` (`CreatorStorefrontView.tsx`) showing approved public profile, bio, links, share button, and published products only. |
| 149 | Track product views and downloads | Partially implemented | Real atomic `downloadCount` tracking (`FieldValue.increment(1)`) implemented in Prompt 08; dedicated view analytics counter remains optional follow-up. |
| 150 | Establish secure file storage and download authorization | Implemented but unverified | Isolated `marketplace/` keys (never exposing private ProductWorks source collections), published-only public cover/download gates, owner-only draft access. |
| 151 | Prevent unauthorized editing of creator profiles and listings | Implemented but unverified | Server-authoritative SHA-256 owner ID & cross-account isolation verified in `tests/freeMarketplace.test.ts`. |
| 152 | Establish basic file validation and marketplace abuse protection | Partially implemented | Extension/size/10 MiB limits, magic-byte image validation, sanitized filenames, and per-user/IP rate limiting (`429`) implemented in Prompt 08; abuse reporting endpoint/UI remains in #157. |
| 153 | Allow ProductWorks users to publish completed products into marketplace | Implemented but unverified | Added `GET /me/productworks/eligible`, `POST /me/productworks/import` (reusing `createProductExport` for PDF/DOCX/MD/JSON with duplicate protection & version pinning), and "Publish to Marketplace" buttons in `FinishStageView.tsx` & `MyProductsView.tsx`. |
| 154 | Allow manually created products to be uploaded independently | Implemented but unverified | Direct external upload flow at `/marketplace/publish?source=upload` with draft/publish workflow and cover image support. |
| 155 | Connect marketplace listings to ThreadsWorks promo content generation | Implemented but unverified | Added "Promote in ThreadsWorks" action (`marketplacePromoHandoff.ts` → `ContentEngineView.tsx`) pre-populating title, description, audience, and public listing URL into the existing durable Content Engine without auto-publishing. |
| 156 | Make marketplace accessible and usable on mobile devices | Implemented but unverified | Complete mobile-first Light/Dark visual redesign (`MarketplaceShell` + mobile bottom bar + responsive 1/2/3-col grid + WCAG high-contrast inputs); live mobile viewport QA pending. |
| 157 | Establish moderation and reporting system | Not started | Add report listing / admin takedown endpoint and UI. |
| 158 | Allow founder to publish existing digital products and freebies | Implemented but unverified | Ready on `main` (founder entitlement preserved, free marketplace requires no paid plan); live rollout queued after Prompt 09. |
| 159 | Prepare marketplace architecture for future paid digital products | Implemented but unverified | Isolated `marketplace_freebies` & `marketplace_profiles` schema with `sourceType`, `status`, and `isFree` flags ready for future Stripe Connect phase. |
| 160 | Defer real marketplace payments, seller payouts, and commissions | Deferred | Intentionally deferred until free marketplace passes live validation. |

---

## Priority 3 — Content Brain and Shared Intelligence (161–190)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 161 | Audit current Creator Context system | Completed and verified | Audited `src/types/businessProfile.ts`, `server/sharedIntelligenceService.ts`, `server/writeContextGate.ts`, `MyBusinessView.tsx`. |
| 162 | Expand Creator Context into a comprehensive Content Brain | Partially implemented | Rich `BusinessProfile` + `sharedIntelligenceService.ts` exist; PR #87 has additional business-scoped backfill updates. |
| 163 | Support structured brand identity information | Implemented but unverified | Supported in `BusinessProfile` & `/api/extract-identity`. |
| 164 | Support brand voice and communication rules | Implemented but unverified | Supported in `BusinessProfile` & CreatorWorks `voice_guidelines`. |
| 165 | Support detailed customer profiles | Implemented but unverified | Supported in `BusinessProfile` & `/api/buyer-intelligence/understand`. |
| 166 | Support customer problems, desires, and buying motivations | Implemented but unverified | Supported in Buyer Intelligence & DemandWorks. |
| 167 | Support product and service knowledge | Implemented but unverified | Supported in `/api/offer-intelligence/understand` & Shared Intelligence assets. |
| 168 | Support competitive differentiation | Partially implemented | Partial fields in `BusinessProfile` / DemandWorks; formalize dedicated Content Brain section. |
| 169 | Support content pillars | Implemented but unverified | `/api/generate-content-pillars` & `CONTENT_PILLARS_DEFINITIONS`. |
| 170 | Support reusable content frameworks | Implemented but unverified | Learned strategies (`/api/strategy/deconstruct-external`) + `contentMemoryService.ts`. |
| 171 | Support hook libraries | Implemented but unverified | `server/hookLibrary.json` + `saved_hooks` collection. |
| 172 | Support CTA libraries | Partially implemented | `myLinksService.ts` + CTA transform exist; dedicated reusable CTA library pending. |
| 173 | Support customer objection handling | Partially implemented | Exists in SalesWorks tools; wire into core Content Brain schema. |
| 174 | Support platform-specific content rules | Partially implemented | Threads rules in `rulebook.ts`; multi-platform rule schema pending. |
| 175 | Support prohibited claims and brand restrictions | Partially implemented | Grounding rules in `ecosystemToolRegistry.ts` & `contentIntegrityService.ts`; add explicit user-editable prohibited claims list. |
| 176 | Support customer awareness levels | Partially implemented | Present in DemandWorks question finder; formalize in Content Brain schema. |
| 177 | Support industry-specific targeting | Partially implemented | Supported via free-text niche/audience fields; structured targeting pending. |
| 178 | Support lead qualification questions | Not started | Add structured qualification questions to Content Brain schema. |
| 179 | Support customer conversation strategies | Partially implemented | `salesCommunicatorService.ts` exists; unify into Content Brain. |
| 180 | Connect Content Brain to Shared Intelligence | Implemented but unverified | `sharedIntelligenceService.ts` reads profile + canonical assets (`PR #73/#74/#85`). |
| 181 | Connect Content Brain to ThreadsWorks content generation | Implemented but unverified | Wired via `writeContextGate.ts` & `generationIntelligenceService.ts`. |
| 182 | Connect Content Brain to Post Responder | Implemented but unverified | `/api/post-responder` retrieves Shared Intelligence context. |
| 183 | Connect Content Brain to TopicSniper | Implemented but unverified | `/api/topic-sniper` uses creator/business intelligence. |
| 184 | Connect Content Brain to ProductWorks | Implemented but unverified | `/api/productworks/context` retrieves approved Shared Intelligence. |
| 185 | Connect Content Brain to other apps without duplicating customer info | Implemented but unverified | `/api/ecosystem/run-tool` injects `autoContextDomains` automatically. |
| 186 | Improve onboarding so website & social profile populate Creator Context | Implemented but unverified | `businessDiscoveryService.ts` & `websiteRetrievalService.ts` implemented (`tests/businessDiscovery.test.ts`). |
| 187 | Allow users to review and correct AI-generated business information | Implemented but unverified | `applyBusinessDiscoveryReview` in `businessDiscoveryRoutes.ts`. |
| 188 | Establish reusable Content Brain template for different businesses | Partially implemented | Multi-business `businessId` scoping exists; formal exportable template pending. |
| 189 | Use expanded CanDoPrints Content Brain as real-world test case | Not started | No CanDoPrints test fixture in repo yet. |
| 190 | Finish Orion's 21 content requests as reusable generation instructions | Not started | No Orion 21-request instruction template in repo yet. |

---

## Priority 4 — Memberships, Monetization, and Customer Access (191–210)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 191 | Audit every existing membership and application entitlement | Completed and verified | Audited `billingRegistry.ts`, `entitlementService.ts`, `membershipAccessService.ts`, `generationLimitService.ts`, `postArtRouter.ts`, `funnelworksUsageService.ts`. |
| 192 | Verify ThreadsWorks Pro pricing and access ($7/mo, $59/yr) | Implemented but unverified | Configured in `billingRegistry.ts:74-87`; live Stripe verification needed. |
| 193 | Verify ProductWorks Pro pricing and access ($9/mo) | Implemented but unverified | Configured in `billingRegistry.ts:116-131`; live Stripe verification needed. |
| 194 | Verify $100/month ContentPaysBundle membership | Implemented but unverified | Configured in `billingRegistry.ts:101-111` & `membershipCatalog.ts:17`; live test needed. |
| 195 | Verify individual applications can be purchased separately | Implemented but unverified | Registry defines `app-<id>` plans; ProductWorks enabled, others `coming_soon` pending price IDs. |
| 196 | Simplify app entitlement management without duplicate Stripe products | Completed and verified | `billingRegistry.ts` centralizes plans; PR #98 (`29cf7ca`) delegated legacy `stripeCheckoutHandler.ts` & `stripePortalHandler.ts` to `server/billingCheckoutService.ts`. |
| 197 | Verify Stripe checkout functionality | Implemented but unverified | Unit-tested in `universalBilling.test.ts`; live Stripe test-mode check needed. |
| 198 | Verify successful payment activation | Implemented but unverified | `billingWebhookService.ts` + `membershipWebhookService.ts` unit-tested; live check needed. |
| 199 | Verify subscription cancellation handling | Implemented but unverified | Tested in PR #64/#67/#68; live Stripe webhook test needed. |
| 200 | Verify Stripe webhook processing | Implemented but unverified | `stripeWebhookHandler.ts` verifies signature on raw body; live endpoint test needed. |
| 201 | Verify membership restoration following sign-in | Implemented but unverified | Server-authoritative `/api/billing/entitlements` fetches on auth; live QA needed. |
| 202 | Verify membership access across devices | Implemented but unverified | Backed by Firestore `stripe_subscriptions` & `membership_subscriptions`; live multi-device QA needed. |
| 203 | Verify distinction between free, individual Pro, and Bundle access | Completed and verified | Unit-tested in `tests/universalBilling.test.ts` & `tests/membershipAccessTransaction.test.ts`. |
| 204 | Verify intended 50% affiliate commission configuration | Implemented but unverified | `commissionRate: 0.50` in `server/partnerService.ts:91` & `membershipCatalog.ts:26`. |
| 205 | Complete or verify affiliate tracking and attribution | Implemented but unverified | `partnerService.ts` & `partnerRoutes.ts` implemented; live checkout attribution test needed. |
| 206 | Verify membership upgrades unlock correct applications | Implemented but unverified | `resolvePlanAccess` unit-tested; live Stripe upgrade test needed. |
| 207 | Verify expired memberships remove premium access appropriately | Implemented but unverified | Webhook deletion/status transitions unit-tested; live test needed. |
| 208 | Verify users retain access to existing products where promised | Implemented but unverified | ProductWorks read/edit/export remain accessible after free quota used; live verify. |
| 209 | Audit pricing consistency across website and application interfaces | Partially implemented | `PricingView.tsx`, `membershipCatalog.ts`, and `billingRegistry.ts` aligned on $7/$9/$29/$100; audit static marketing copy. |
| 210 | Establish complete purchase-to-activation acceptance test | Blocked by infrastructure | Requires Stripe test-mode keys & webhook delivery to Preview (`us-west2`). |

---

## Priority 5 — ContentPaysUs Application Ecosystem (211–244)

### Shared Workspace (211–220)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 211 | Audit all registered applications | Completed and verified | All 21 apps audited in `docs/APPLICATION_READINESS.md`. |
| 212 | Identify functional, partially functional, or placeholder applications | Completed and verified | Mapped in `docs/APPLICATION_READINESS.md`. |
| 213 | Ensure every application has an accurate development status | Completed and verified | Verified in `src/data/contentPaysUsRegistry.ts` (ProductWorks, DemandWorks, FunnelWorks, StoreWorks, MeetingWorks, AdsWorks honestly labeled `In Development`). |
| 214 | Complete shared project management system | Implemented but unverified | `sharedProjectsService.ts` & `tests/sharedCreatorProjects.test.ts` pass. |
| 215 | Support project names, objectives, descriptions, statuses | Implemented but unverified | Schema in `src/types/sharedProjects.ts`. |
| 216 | Connect relevant application outputs to shared projects | Implemented but unverified | Project lineage merged in PR #71/#72. |
| 217 | Complete centralized business intelligence and shared user goals | Implemented but unverified | `sharedIntelligenceService.ts` + `/api/ecosystem/intelligence/hub-summary`. |
| 218 | Prevent apps from requiring repeated business info entry | Implemented but unverified | `autoContextDomains` injects Shared Intelligence on every `/api/ecosystem/run-tool` call. |
| 219 | Standardize cross-application draft handoffs | Partially implemented | Base handoffs exist; reconcile PR #88 & unify payload schemas. |
| 220 | Standardize app navigation, loading states, errors, membership controls | Partially implemented | `UniversalToolWorkspace.tsx` standardizes AI tools; operational modules vary. |

### Create & Sell Applications (221–227)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 221 | Audit and complete CreatorWorks | Implemented but unverified | 11 tools live in registry; live QA needed. |
| 222 | Complete ProductWorks | Blocked by infrastructure | Blocked by P0 worker infra + live certification. |
| 223 | Audit and complete FunnelWorks | Partially implemented | Builders + lead capture live; outbound ESP/SMTP missing. |
| 224 | Audit and complete OfferWorks | Implemented but unverified | 11 tools live; reconcile PR #88 receiver. |
| 225 | Audit and complete SalesWorks | Implemented but unverified | Persistent CRM (`/api/ecosystem/crm/contacts`) + sales tools live; live QA needed. |
| 226 | Audit and complete DeliveryWorks | Implemented but unverified | Persistent delivery/course items live; reconcile PR #88 receiver. |
| 227 | Verify digital product creation, promotion, listing, delivery as one workflow | Blocked by infrastructure | End-to-end live verification blocked on ProductWorks worker + StoreWorks PR #95. |

### Connect & Grow Applications (228–234)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 228 | Complete ThreadsWorks production verification | Blocked by infrastructure | Live check on `threadsworks.com` pending. |
| 229 | Upgrade CommunityWorks | Implemented but unverified | Feed, groups, DMs, moderation live in `/api/ecosystem/community/*`. |
| 230 | Complete proposed buyers and sellers community | Not started | Dedicated buyer/seller directory & marketplace bridge not built yet. |
| 231 | Audit and complete MeetingWorks | Partially implemented | Rooms/agendas/chat/AI summaries live; live media requires WebRTC. |
| 232 | Resolve outstanding MeetingWorks WebRTC requirements | Not started | TURN/SFU media infrastructure not provisioned. |
| 233 | Audit and complete ProofWorks | Implemented but unverified | Verification-tagged proof library live (`/api/ecosystem/proof`). |
| 234 | Audit and complete TeamWorks | Implemented but unverified | Shared team workspaces live (`/api/ecosystem/team/workspaces`). |

### Automate & Scale Applications (235–244)
| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 235 | Complete DemandWorks market discovery and data collection | Partially implemented | Brave Search API route exists (`BRAVE_SEARCH_API_KEY` required); `live_market_scrape` gated. |
| 236 | Audit and complete GrowthWorks | Implemented but unverified | Real Firestore summary live (`/api/ecosystem/growth/summary`). |
| 237 | Complete AdsWorks advertising account integration and OAuth | Not started | Planning tools live; Meta/Google Ads OAuth not implemented. |
| 238 | Complete StoreWorks marketplace functionality | Partially implemented | Storefront listings live; Free Marketplace ready in PR #95. |
| 239 | Defer StoreWorks Stripe Connect seller payouts until paid phase | Deferred | Explicitly deferred per commercial roadmap. |
| 240 | Audit and complete CRMWorks | Implemented but unverified | Implemented as SalesWorks CRM (`/api/ecosystem/crm/contacts`). |
| 241 | Audit and complete FinanceWorks | Implemented but unverified | Expense/revenue ledger & invoices live (`/api/ecosystem/finance/entries`). |
| 242 | Audit and complete AutomationWorks | Implemented but unverified | Trigger-condition-action engine with approval gates live (`/api/ecosystem/automations`). |
| 243 | Audit and complete IntelligenceWorks | Implemented but unverified | Implemented as Shared Intelligence Hub (`sharedIntelligenceService.ts`). |
| 244 | Audit current state of Project Z | Implemented but unverified | Isolated experimental sandbox live in `ecosystemToolRegistry.ts`. |
| 245 | Complete FunnelWorks outbound email service integration | Not started | Requires ESP/SMTP provider selection and credentials. |

---

## Priority 6 — User Experience and Mobile Improvements (246–265)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 246 | Fix Google Authentication issue when ThreadsWorks is installed as PWA | Implemented but unverified | `src/lib/standaloneAuth.ts` + `tests/standaloneAuth.test.ts` implemented; live iOS/Android PWA test needed. |
| 247 | Verify PWA installation and authentication on iOS | Blocked by infrastructure | Requires physical iOS Safari home-screen test against live HTTPS domain. |
| 248 | Verify authentication on Android and desktop | Blocked by infrastructure | Requires live browser/PWA QA. |
| 249 | Complete application color theme selector | Partially implemented | `ThemeContext.tsx` supports only `light`/`dark` (`KI-010`); multi-color accents not yet built. |
| 250 | Verify theme persistence | Implemented but unverified | Persisted via `localStorage("threadsworks-theme")`. |
| 251 | Resolve mobile header overflow | Partially implemented | Needs mobile viewport audit of `TopNav.tsx` & `ContentPaysUsLayout.tsx`. |
| 252 | Resolve horizontally clipped application navigation | Partially implemented | Audit `PermanentCategoryBar.tsx` & workspace tabs at 360px–390px widths. |
| 253 | Improve mobile ProductWorks navigation | Partially implemented | Audit `WorkflowProgressBar.tsx` and stage headers on mobile. |
| 254 | Verify bottom navigation remains consistent across applications | Implemented but unverified | `MobileBottomNav.tsx` implemented; cross-route QA needed. |
| 255 | Verify share icon on relevant application pages | Implemented but unverified | `PageShareButton.tsx` implemented; live QA needed. |
| 256 | Verify unique application URLs | Implemented but unverified | Marketing & workspace routes exist; verify deep-linking for every app. |
| 257 | Verify SEO metadata for public application pages | Completed and verified | 16 static pages prerendered + tested in `tests/seoMarketingPrerender.test.ts`. |
| 258 | Improve connection status indicators | Partially implemented | `ThreadsConnectionContext.tsx` & `ThreadsConnectButton.tsx` exist; polish offline/token states. |
| 259 | Standardize empty states | Partially implemented | Varies across modules; standardize in UX pass. |
| 260 | Standardize error states | Partially implemented | `errorClassifier.ts` exists; unify banner components in UX pass. |
| 261 | Standardize retry buttons | Partially implemented | ProductWorks has Retry Project; standardize across ThreadsWorks/Ecosystem tools. |
| 262 | Standardize generation progress indicators | Partially implemented | Different progress indicators across ContentEngine, ProductWorks, BusinessDiscovery. |
| 263 | Preserve user inputs when navigating between application sections | Implemented but unverified | `ContentPersistenceContext.tsx` & `usePersistentDraft.ts`; cross-tab QA needed. |
| 264 | Improve mobile form usability | Partially implemented | Needs mobile touch-target & keyboard audit across ProductWorks & Ecosystem forms. |
| 265 | Audit accessibility and responsive layouts across all applications | Not started | Formal a11y + responsive pass scheduled for P6. |

---

## Priority 7 — Academy, Community, and Public Website (266–283)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 266 | Verify Academy course delivery system | Implemented but unverified | `AcademyHub.tsx`, `AcademyLessonPlayer.tsx`, `/api/ecosystem/academy/*`, `tests/academyCurriculum.test.ts`. |
| 267 | Verify access to Advanced *How to Make Your First Sale* course | Implemented but unverified | `src/data/academy/courseFirstSale.ts` (135 KB) present & prerendered at `/academy/first-sale`. |
| 268 | Verify access to *How to Get Your First 1,000 Followers* | Implemented but unverified | `src/data/academy/courseFirst1000Followers.ts` (80 KB) present & prerendered at `/academy/first-1000-followers`. |
| 269 | Complete weekly *How to Get Your First Sale* course experience | Partially implemented | Course modules exist; weekly pacing/Club cohort cadence pending. |
| 270 | Verify course membership restrictions | Implemented but unverified | Free vs ContentPaysClub access rules need live verification. |
| 271 | Connect educational resources to relevant applications | Implemented but unverified | AI Intelligence Accelerators & First Sale Engine link Academy to apps. |
| 272 | Complete community experience for creators | Implemented but unverified | `CommunityWorks` feed/groups/DMs implemented; live QA needed. |
| 273 | Establish buyers and sellers community | Not started | Planned alongside StoreWorks marketplace rollout. |
| 274 | Connect creator profiles to marketplace and community activity | Not started | Wire after PR #95 (Free Marketplace) merges. |
| 275 | Verify public homepage messaging | Implemented but unverified | `ContentPaysUsHome.tsx` & `PublicMarketingPage.tsx` prerendered; live review needed. |
| 276 | Verify ten creator goals experience | Implemented but unverified | Present in `ContentPaysUsHome.tsx` / `howToStartGuide.ts`; live QA needed. |
| 277 | Verify eight-stage creator journey | Implemented but unverified | Present in `ContentPaysUsHome.tsx:380` & `ContentPaysUsAbout.tsx:1101`. |
| 278 | Verify *It Started With a Thread* brand story | Implemented but unverified | Present in `ContentPaysUsAbout.tsx` & `aboutWorkContent.ts` (`tests/aboutWork.test.ts`). |
| 279 | Verify Google Analytics integration | Implemented but unverified | `VITE_GA_TRACKING_ID` & `src/utils/analytics.ts` wired; verify live events. |
| 280 | Complete public website SEO validation | Completed and verified | 16 prerendered pages, `sitemap.xml`, `robots.txt` verified in `tests/seoMarketingPrerender.test.ts`. |
| 281 | Prepare future ContentPaysUs.com ecosystem website without disrupting ThreadsWorks.com | Deferred | Deferred until ThreadsWorks.com P0/P1/P2 stabilize. |
| 282 | Establish clear public explanation of ThreadsWorks vs ContentPaysUs | Implemented but unverified | Present in `ContentPaysUsAbout.tsx:725` & `ContentPaysUsHome.tsx`. |
| 283 | Align platform around mission: *1,000 creators. 1,000 first sales.* | Completed and verified | Present across `ContentPaysUsHome.tsx:654`, `ContentPaysUsAbout.tsx:1150`, `businessProfile.ts:760`. |

---

## Priority 8 — Future Content Capabilities (284–290)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 284 | Develop proposed Instagram post generator | Deferred | Future expansion; do not prioritize over P0–P4. |
| 285 | Evaluate reusable cross-platform content generation architecture | Deferred | Future expansion. |
| 286 | Explore AI video advertising creation | Deferred | Future expansion. |
| 287 | Develop reusable image generation workflows for ongoing content requests | Deferred | Future expansion (after PostArt P1 stabilization). |
| 288 | Connect digital product creation to promotional campaign generation | Partially implemented | Base promo transfer exists; PR #88 adds 1/4/7 campaigns. |
| 289 | Establish repeatable content campaigns for different creator goals | Deferred | Future expansion. |
| 290 | Connect business intelligence to personalized content recommendations | Implemented but unverified | `strategyIntelligenceService.ts` & `performanceRecommendationService.ts` wired; live QA needed. |

---

## Priority 9 — Testing and Development Management (291–330)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 291 | Run complete regression test suite against current `main` branch | Completed and verified | 395 / 395 tests passed (`THREADSWORKS_TEST_OFFLINE=1 npm test`). |
| 292 | Run TypeScript validation | Completed and verified | `npm run lint` (`tsc --noEmit`) — 0 errors. |
| 293 | Run production build | Completed and verified | `npm run build` + `node --check dist/server.cjs` passed. |
| 294 | Verify Docker image build and container startup | Completed and verified | Verified in CI run `46680560932` (`cloud-run-build.yml` runs `docker build` + `node --check dist/server.cjs`). |
| 295 | Audit mocked tests versus real integration tests | Completed and verified | All 58 files in `tests/` run offline with in-memory mocks (`THREADSWORKS_TEST_OFFLINE=1`); live integration harness is still needed. |
| 296 | Establish real Firebase integration testing | Not started | Needs Firebase Emulator Suite CI job or staging project credentials. |
| 297 | Establish real Gemini integration testing | Not started | Needs budgeted staging `GEMINI_API_KEY` smoke job. |
| 298 | Establish real Stripe test-mode integration testing | Not started | Needs Stripe test-mode keys & webhook secret in Preview (`us-west2`). |
| 299 | Establish real Cloud Tasks and Cloud Scheduler integration testing | Blocked by infrastructure | Requires staging GCP queue + scheduler target. |
| 300 | Establish production smoke tests | Not started | Create non-destructive `/api/health` + public route smoke script. |
| 301 | Establish preview smoke tests | Not started | Run smoke script against Preview (`us-west2`) post-deploy. |
| 302 | Verify application authentication and authorization | Completed and verified | `tests/authRegression.test.ts` & `tests/productworksPhase2Security.test.ts` pass. |
| 303 | Verify database security rules | Implemented but unverified | Static rule assertions pass in `productworksPhase2Security.test.ts`; live Firebase Emulator rule tests still needed. |
| 304 | Verify client-side writes cannot grant premium memberships | Completed and verified | `protectedUserBillingFields()` enforced in `firestore.rules:16-51` and asserted by tests. |
| 305 | Verify user data isolation | Implemented but unverified | Enforced across `firestore.rules` & server routes; emulator verification pending. |
| 306 | Verify application rate limits | Implemented but unverified | Tested in `productworksPhase2Security.test.ts` & `generationLimitService.ts`; live load check pending. |
| 307 | Verify AI cost telemetry | Implemented but unverified | `aiCostOptimizationEngine.ts` + `/api/ai-telemetry` implemented. |
| 308 | Verify application errors do not expose sensitive information | Completed and verified | Merged in PR #97 (`ac9c852`): `server/structuredLogger.ts` redacts secrets/tokens/emails and masks internal 500 errors (`tests/p0InfraWorkerMembership.test.ts`). |
| 309 | Verify failed job recovery | Implemented but unverified | Unit-tested in `productworksPhase1Recovery.test.ts`; live recovery pending. |
| 310 | Verify duplicate request protection | Completed and verified | Idempotency keys & transactional locks tested across ProductWorks, PostArt, BulkSchedule, Billing. |
| 311 | Verify existing customer data survives deployments | Implemented but unverified | Stateless container + Firestore named DB preserves data; confirm on live rollout. |
| 312 | Create permanent repository development backlog | Completed and verified | `docs/MASTER_BACKLOG.md`. |
| 313 | Create permanent completed-task history | Completed and verified | `docs/COMPLETED_TASKS.md`. |
| 314 | Create permanent known-issues register | Completed and verified | `docs/KNOWN_ISSUES.md`. |
| 315 | Create permanent deployment history | Completed and verified | Tracked in `docs/DEVELOPMENT_LOG.md` & `docs/CURRENT_STATE.md`. |
| 316 | Create permanent application readiness matrix | Completed and verified | `docs/APPLICATION_READINESS.md`. |
| 317 | Establish acceptance criteria for every application | Completed and verified | Documented in `docs/APPLICATION_READINESS.md` & `ecosystemToolRegistry.ts`. |
| 318 | Create automated repository health audit | Not started | Planned script `scripts/repo-health-audit.ts` checking rules, indexes, registry, and build. |
| 319 | Create reusable development-agent instruction system | Completed and verified | `AGENTS.md` + `docs/` persistent memory suite. |
| 320 | Consolidate duplicated documentation | Completed and verified | Reconciled in `docs/DEPLOYMENT_RUNBOOK.md` & `docs/CURRENT_STATE.md` while preserving originals. |
| 321 | Document architecture of every major application | Completed and verified | `docs/ARCHITECTURE.md`. |
| 322 | Document all required env var names without exposing secret values | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` Section 2 + `.env.example`. |
| 323 | Document infrastructure dependencies | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` Section 3 + `docs/ARCHITECTURE.md`. |
| 324 | Document remaining manual configuration requirements | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` Section 3. |
| 325 | Establish release checklist | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` Section 4. |
| 326 | Establish rollback checklist | Completed and verified | `docs/DEPLOYMENT_RUNBOOK.md` Section 5. |
| 327 | Establish process for prioritizing bugs over unnecessary new features | Completed and verified | Enforced in `AGENTS.md`, `docs/MASTER_BACKLOG.md`, and `docs/KNOWN_ISSUES.md`. |
| 328 | Complete proposed automated development and validation workflow | Completed and verified | Merged in PR #97 (`ac9c852`): `push: main` validation active (run `46714573603`) + dual-region Cloud Run inspection. |
| 329 | Establish parallel development tracks without conflicting changes | Completed and verified | Isolated feature branches per track (`docs/*`, `fix/p0-*`, `feat/*`) documented in `docs/DEPLOYMENT_RUNBOOK.md`. |
| 330 | Maintain one authoritative development roadmap across all AI tools | Completed and verified | `docs/MASTER_BACKLOG.md` is the authoritative GitHub-hosted roadmap. |

---

## Newly Registered Production Bugs (Priority 1 — Registered 2026-12-01, 331–332)

| # | Task | Status | Evidence / Notes |
| ---: | --- | --- | --- |
| 331 | Scheduling fails after pressing Schedule on a four-part thread. Error: "A draft changed or is unavailable. Refresh and preview again." | Implemented but unverified | Fixed (`KI-012`): expanded `isLocalOnlyId()` for ephemeral client IDs, added `isSingleScheduleEligible()` + transactional `clientRequestId` retry idempotency (`tests/tasks331And332Regression.test.ts`). Needs live L4/L5 verification after rollout. |
| 332 | Seven-post generation fails with HTTP 504, NETWORK_ERROR, DEADLINE_EXCEEDED. Timestamp: `2026-12-01T16:44:20.483Z`. | Implemented but unverified | Fixed (`KI-013`): `computeBatchExecutionProfile()` (<=2 posts/chunk, concurrency 2, aligned deadlines), `deadlineAtMs` clamping, `executeChunkWithSplitRecovery()`, sibling/prefetched preservation, expired-job quota release, structured diagnostics (`tests/tasks331And332Regression.test.ts`). Needs live L4/L5 verification after rollout. |
