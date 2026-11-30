# PW-00 — ProductWorks Baseline Reconciliation Report

**Date:** 2026-11-30  
**Scope:** Read-only baseline reconciliation for ProductWorks within the ThreadsWorks / ContentPaysUs ecosystem (zero application code, dependency, security rule, configuration, or test changes)  
**Repository:** `https://github.com/henkedouglas1-star/ThreadsWorks1.0`  
**Firebase Project:** `studio-6594275665-9cb0f`  
**Named Firestore Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**ProductWorks Availability Status:** **In Development** (preserved; not production-ready without live verified acceptance)

---

## Documentation Inventory & Availability

| Required Document | Availability | Source Inspected |
|---|---|---|
| `docs/PRODUCTWORKS_TECHNICAL_AUDIT.md` | **Available (local)** | Local workspace `/docs/PRODUCTWORKS_TECHNICAL_AUDIT.md` |
| `docs/brain-completion-scorecard.md` | **Missing locally & on `main`; Available on GitHub `dev`** | Fetched from `productworks/studio-membership-experience` (`3727a1c7`) |
| `docs/contentpaysus-brain-implementation-plan.md` | **Missing locally & on `main`; Available on GitHub `dev`** | Fetched from `productworks/studio-membership-experience` (`e826d1df`) |
| `docs/productworks-handoff-release-gates.md` | **Missing locally & on `main`; Available on GitHub `dev`** | Fetched from `productworks/studio-membership-experience` (`9370e232`) |
| `ProductWorks Master File` | **Available (local)** | `/public/assets/aistudio/ProductWorks_Master_Specification_f2c1657a.pdf` (10 pages, 94,211 bytes) |
| `ThreadsWorks Engineering & QA` | **UNAVAILABLE** | Not present in local workspace, `main`, or `productworks/studio-membership-experience` (no contents invented) |
| `ThreadsWorks AI & Content Intelligence` | **UNAVAILABLE** | Not present in local workspace, `main`, or `productworks/studio-membership-experience` (no contents invented) |
| Supplemental docs verified | **Available** | `MEMBERSHIP_RELEASE.md` (local + GitHub), `docs/cloud-run-release.md` (GitHub `dev`), `.github/workflows/cloud-run-*.yml` (local + `main`) |

---

## 1. Workspace Identity and Synchronization Status

Local `.git` metadata is absent in `/app/applet`. Workspace identity was established mathematically by computing Git blob SHA-1 digests (`sha1("blob " + size + "\0" + bytes)`) for all workspace files and comparing them against the live GitHub Git Trees for `main`, `productworks/studio-membership-experience`, and their common ancestor.

### Exact Blob Match Summary
| Reference | Commit SHA | Total Files in Tree | Exact Byte-for-Byte Matches | Differing / Missing |
|---|---|---:|---:|---:|
| **GitHub `main`** | `c1ff7563e48cba313541b95d66e40f030125f8c0` | 450 | **432** | **18 modified** (+7 local-only) |
| **Common Ancestor** | `71dfeda160c1d1b91a3fc46448799853186dfd35` | 436 | 404 | 32 |
| **GitHub `productworks/studio-membership-experience`** | `945a043f8ac573cb83f3972b674a3d0adcac60d5` | 453 | 384 | **69** |

### Verdict: Workspace Identity
The Google AI Studio workspace is **NOT synchronized with `productworks/studio-membership-experience`** and is **NOT a clean checkout of `main`**. Specifically, it is:
> **GitHub `main` (`c1ff7563e48cba313541b95d66e40f030125f8c0`) + unpushed local AI Studio edits (18 modified files and 7 new files from the prior Universal Commerce prompt + `docs/PRODUCTWORKS_TECHNICAL_AUDIT.md`).**

### Exact ProductWorks & Core File Synchronization Map
| File | Local vs `main` | Local vs `dev` | Local vs Common Ancestor |
|---|---|---|---|
| `server/productworksService.ts` | **EXACT MATCH** (`617e8ad8`) | Differs (`ca46e7c0`) | Differs (`c31b601c`) |
| `server/productworksRoutes.ts` | **EXACT MATCH** (`778dd4ba`) | Differs (`0b2e7daf`) | Differs (`8e6ae9db`) |
| `server/productworksExportService.ts` | **EXACT MATCH** (`64cbd57b`) | **EXACT MATCH** | **EXACT MATCH** |
| `server/funnelworksRoutes.ts` | **EXACT MATCH** (`73631200`) | **EXACT MATCH** | **EXACT MATCH** |
| `server/funnelworksUsageService.ts` | **EXACT MATCH** (`ce7d86fe`) | **EXACT MATCH** | **EXACT MATCH** |
| `server/geminiClient.ts` | **EXACT MATCH** (`d267a4b5`) | Differs (`30bd9297`) | Differs (`30bd9297`) |
| `server/sharedIntelligenceService.ts` | **EXACT MATCH** (`6bff1de5`) | Differs (`38743981`) | **EXACT MATCH** |
| `server.ts` | **EXACT MATCH** (`efc85daa`) | Differs (`c20c1eca`) | Differs (`736cea8c`) |
| `src/components/ecosystem/ProductWorksStudio.tsx` | **EXACT MATCH** (`a4a89d7c`) | Differs (`96bd30b7`) | Differs (`87d25367`) |
| `src/components/ecosystem/ProductWorksEnhancedPanel.tsx` | **EXACT MATCH** (`866f2d53`) | **EXACT MATCH** | **EXACT MATCH** |
| `src/components/ecosystem/ProductWorksEditorWorkspace.tsx` | **EXACT MATCH** (`82d56cec`) | Differs (`d5cf94ae`) | **EXACT MATCH** |
| `tests/productworks.test.ts` | **EXACT MATCH** (`10840e82`) | Differs (`67df1ddf`) | Differs (`adaeb970`) |
| `firestore.indexes.json` / `firebase.json` / `package.json` | **EXACT MATCH** | **EXACT MATCH** | **EXACT MATCH** |
| `firestore.rules` | **LOCAL DRIFT** (`6ad4562c` vs `9b072f98`) | Differs (`0eaa99a6`) | Differs (`9b072f98`) |
| `server/billingRegistry.ts` | **LOCAL DRIFT** (`4d64e460` vs `740a34fe`) | Differs (`740a34fe`) | Differs (`740a34fe`) |
| `server/entitlementService.ts` | **LOCAL DRIFT** (`97dcb27f` vs `b836f598`) | Differs (`fb4b2f6a`) | Differs (`b836f598`) |
| `server/billingCheckoutService.ts` | **LOCAL DRIFT** (`63f9aae3` vs `61e040a4`) | Differs (`31bd3625`) | Differs (`61e040a4`) |
| `server/billingWebhookService.ts` | **LOCAL DRIFT** (`526b6d3d` vs `2ae24119`) | Differs (`3a5bcb17`) | Differs (`2ae24119`) |
| `src/services/productworksClient.ts` | **LOCAL DRIFT** (`04779075` vs `ee5c4ac3`) | Differs (`2c27c48c`) | Differs (`e3ca0e77`) |
| `.env.example` | **LOCAL DRIFT** (`0a4825cb` vs `6dc88918`) | Differs (`dbd59050`) | Differs (`6dc88918`) |

### All 18 Modified & 7 Local-Only Files vs GitHub `main`
- **Modified (18):** `.env.example`, `firestore.rules`, `server/billingCheckoutService.ts`, `server/billingRegistry.ts`, `server/billingRoutes.ts`, `server/billingWebhookService.ts`, `server/entitlementService.ts`, `src/components/PricingView.tsx`, `src/components/SettingsModal.tsx`, `src/components/contentpaysus/MembershipPanel.tsx`, `src/components/ecosystem/BillingMembershipPanel.tsx`, `src/components/ecosystem/productworks/BlueprintStageView.tsx`, `src/components/ecosystem/productworks/CompactEntitlementBar.tsx`, `src/services/productworksClient.ts`, `src/utils/stripeClient.ts`, `stripeCheckoutHandler.ts`, `stripePortalHandler.ts`, `stripeWebhookHandler.ts`.
- **Local-only (7):** `docs/PRODUCTWORKS_TECHNICAL_AUDIT.md`, `src/components/commerce/ActiveSubscriptionCard.tsx`, `src/components/commerce/PlanCard.tsx`, `src/components/commerce/PurchaseHistoryList.tsx`, `src/services/commerceClient.ts`, `src/types/commerce.ts`, `tests/universalCommerce.test.ts`.

---

## 2. GitHub Branch Comparison (Live Verified 2026-11-30)

Verified directly via GitHub REST API against `henkedouglas1-star/ThreadsWorks1.0`:

| Metric | Previously Observed | Live Verified Current Value | Status |
|---|---|---|---|
| `main` tip SHA | `c1ff7563e48cba313541b95d66e40f030125f8c0` | **`c1ff7563e48cba313541b95d66e40f030125f8c0`** (`2026-11-30T18:23:46Z`) | **CONFIRMED** |
| `productworks/studio-membership-experience` tip SHA | *(not stated)* | **`945a043f8ac573cb83f3972b674a3d0adcac60d5`** (`2026-11-30T17:45:40Z`, PR #85) | **VERIFIED** |
| Common ancestor (merge-base) | `71dfeda160c1d1b91a3fc46448799853186dfd35` | **`71dfeda160c1d1b91a3fc46448799853186dfd35`** | **CONFIRMED** |
| `dev` commits ahead of `main` | 67 | **67** | **CONFIRMED** |
| `dev` commits behind `main` | 22 | **22** | **CONFIRMED** |
| Changed files (`main...dev`) | 51 | **53** | **UPDATED (+2 files)** |
| Changed files (`dev...main`) | *(not stated)* | **31** | **VERIFIED** |
| Open Pull Requests | *(not stated)* | **0** | **VERIFIED** |

### What Exists ONLY on `main` (22 Commits, 31 Files — Absent from `dev`)
1. **ProductWorks 2.0 Guided AI Studio** (`c1ff7563` / merge-base..main): 8 new guided UI stage components (`IdeaStageView`, `StrategyStageView`, `BlueprintStageView`, `CreateProgressStageView`, `FinishStageView`, `MyProductsView`, `WorkflowProgressBar`, `CompactEntitlementBar`), `ProductWorksStudio.tsx` (+1,038/-712), `server/productworksService.ts` (+1,585/-174), `server/productworksRoutes.ts` (+118/-1), `server/geminiClient.ts` (+50/-16), `server/aiCostOptimizationEngine.ts` (+25/-3), `tests/productworks.test.ts` (+904).
2. **Abandoned Queued-Job Recovery (PR #84, `421cc4ac` / `f2a73405`):** Transactional `retryProductGenerationJob`, fresh rotated Cloud Task attempt naming (`${job.id}-${job.attempts || 1}`), atomic sync of job/product/project states, entitlement deduplication tests.
3. **Saved Product Retry on `main` (PR #83, `fab8c606` + `POST /products/:id/retry`):** Server-side job resolution (`retryProductById`).
4. **Independent Cloud Run Release Pipeline (PRs #77–#80):** `Dockerfile`, `.dockerignore`, `.github/workflows/cloud-run-connection.yml`, `cloud-run-build.yml`, `cloud-run-release-inspection.yml`, `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` smoke-test guard (`tests/releaseWorkerGuard.test.ts`), enhanced OIDC verification (`c1ff7563`).
5. **Weekly Plan Bulk Scheduling Fixes (PR #39, 12 commits):** `server/bulkScheduleRouter.ts`, `src/lib/bulkSchedulePlan.ts`, `CalendarView.tsx`, `BulkSchedulePanel.tsx`, `WeeklyPlannerWorkspace.tsx`.

### What Exists ONLY on `productworks/studio-membership-experience` (67 Commits, 53 Files — Absent from `main`)
1. **Firestore 34% Section Checkpoint Serialization Fix (PR #81, `91d0e9cf`):** Removes `error: undefined` from `sectionStates[i]` and adds mock Firestore assertion rejecting `undefined` values in `sectionStates`.
2. **Client Billing Field Protection in `firestore.rules` (PR `b85877c6` + `tests/clientBillingFieldProtection.test.ts`):** Blocks client writes/creates of `subscriptionStatus`, `subscriptionTier`, `subscriptionActive`, `activePlanIds`, `stripeCustomerId`, `stripeSubscriptionId`, `stripePriceId`, `billingInterval`, `currentPeriodEnd`, `cancelAtPeriodEnd`, `lastPaymentDate`, `nextBillingDate` on `users/{userId}`.
3. **Verified-Identity & Anti-Duplicate Billing Hardening (PRs #44–#46, #50, #64–#68):** `server/verifiedFirebaseToken.ts`, `server/stripeCustomerOwnership.ts`, `server/threadsWorksBillingConfig.ts`, `claimProductWorksCheckout` transactional checkout lock (`334abc6b`), strict `$9` USD/month + `livemode` price verification, same-second checkout/cancellation ordering guards, and single-use membership Checkout Sessions.
4. **ProductWorks-to-ThreadsWorks Campaign Integration (PR #55, `527a4805` / `1ab89ace`):** `GET /api/productworks/products/:id/campaign-context`, `POST /api/productworks/products/:id/campaigns`, `createProductCampaignDrafts` (1/4/7 grounded drafts saved atomically with Brain sync), and `ProductCampaignCreator` UI inside `ProductWorksEditorWorkspace.tsx`.
5. **Operational Receiver Handoffs (PRs #56, #58, #59, #61, #62):** Editable, version-linked receiver workflows in OfferWorks (`core_offer_builder`), FunnelWorks (`landing_page_copy`), StoreWorks (`store_listings`), and DeliveryWorks (`delivery_items`) with exact-record open actions and ownership/lineage validation.
6. **Scoped Shared Intelligence & Historical Content Backfill (PRs #48–#54, #69, #71–#75, #85):** `resolveProductBusinessId`, `approvedProductKnowledge`, `server/historicalContentBackfillService.ts`, project-authorized Brain retrieval, paginated live asset reader beyond page 1, and Brain docs (`docs/brain-completion-scorecard.md`, `docs/contentpaysus-brain-implementation-plan.md`, `docs/productworks-handoff-release-gates.md`, `docs/cloud-run-release.md`).

---

## 3. Existing Fixes Inventory (Current GAS Workspace vs `main` vs `dev`)

| # | Previously Implemented Fix | Workspace Status | `main` Status | `dev` Status | Concrete Code Evidence |
|---|---|---|---|---|---|
| 1 | **Atomic FunnelWorks generation reservations** | **`present`** | `present` | `present` | `server/funnelworksUsageService.ts:22–48` (`reserveFunnelGeneration` & `finishFunnelGeneration` via `db.runTransaction` + 120s `pending` lock), wired in `server/funnelworksRoutes.ts:233–298`. *(Corrects prior audit misstatement.)* |
| 2 | **Client billing field protection** | **`missing`** | `missing` | `present` | Local & `main` `firestore.rules:12–13` still have `allow read, write: if canAccessUser(userId);` on `users/{userId}`. Implemented only on `dev` (`b85877c650` + `tests/clientBillingFieldProtection.test.ts`). |
| 3 | **ProductWorks checkout guards** | **`conflicting`** | `partial` | `present` | **Three-way conflict:** Local workspace has unpushed Universal Commerce `server/billingCheckoutService.ts` (`CommerceError`, `ALREADY_SUBSCRIBED`, `COVERED_BY_BUNDLE`, `MISSING_CHECKOUT_CONFIG`, Stripe price check, `stripe_checkout_intents`, client-supplied URL validation, **no transactional in-progress checkout lock**). `dev` (`334abc6b`) has `claimProductWorksCheckout` transactional 409 lock, server-derived trusted origin, `livemode` check, and `BillingCheckoutError`. `main` has older 114-line service. |
| 4 | **Scoped Shared Intelligence retrieval** | **`partial`** | `partial` | `present` | Local & `main` have owner/business-scoped `listApprovedScopedKnowledge` and `getProductWorksContextSummary` in `server/productworksService.ts:983–1030`, **but lack** `resolveProductBusinessId`, `approvedProductKnowledge`, project-ownership authorization, and paginated live asset retrieval in `server/sharedIntelligenceService.ts` (all on `dev` via `985ca044`, PRs #69/#72/#73/#74/#85). |
| 5 | **Firestore section checkpoint serialization** | **`missing`** | `missing` | `partial` | **CRITICAL:** Local & `main` `server/productworksService.ts:3527–3528` explicitly write `error: undefined` and `errorCode: undefined` into `sectionStates[i]` -> `jobRef.set(job, { merge: true })`, AND `normalizeContentBlock` (`L1651–1653`) writes `sourceIds: undefined` into every block without `sourceIds`. Neither `server/firebaseAdmin.ts` nor `server.ts:343` enables `ignoreUndefinedProperties: true`. PR #81 (`91d0e9cf`) fixed `error: undefined` on `dev` only and never reached `main`. |
| 6 | **Saved product retry controls** | **`present`** | `present` | `present` (older) | Local & `main` have server-authoritative `POST /api/productworks/products/:id/retry` -> `retryProductById` (`server/productworksService.ts:4040–4091`), wired in `ProductWorksStudio.tsx:642–667` and `MyProductsView.tsx`. (`dev` PR #82 uses older client-side project scan.) |
| 7 | **Abandoned queued-job recovery** | **`present`** | `present` | `missing` | Local & `main` include PR #84 (`421cc4ac`): transactional `retryProductGenerationJob` (`server/productworksService.ts:3926–4034`), rotated task attempt name `${job.id}-${job.attempts || 1}`, atomic job/product/project sync, and 30s `runProductWorksWorkerSweep` (`server.ts:12786, 12806`). |
| 8 | **Cloud Tasks worker integration** | **`present` (code) / `unverified` (prod)** | `present` (code) | `present` (code) | `dispatchProductWorksTask` (`server/productworksService.ts:227–257`), OIDC + timing-safe secret worker router (`server.ts:347–398`, `server/productworksRoutes.ts:587–682`), and `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` smoke guard (`server.ts:12779`). However, 5 of 6 Cloud Tasks env vars are absent in sandbox and undocumented in `.env.example`, and live Cloud Run Cloud Tasks dispatch is unverified. |
| 9 | **Draft-only ecosystem handoffs** | **`partial`** | `partial` | `present` | Local & `main` implement `handoffProductToEcosystem` (`server/productworksService.ts:4768–5005`) creating immutable-version-linked draft records in `posts`, `store_listings`, `delivery_items`, `ecosystem_assets` (never auto-publishes). However, receiver-side open/edit/versioned-save workflows in OfferWorks, FunnelWorks, StoreWorks, and DeliveryWorks (PRs #56, #58, #59, #61, #62) exist **only on `dev`**. |
| 10 | **Product-to-content campaign integration** | **`missing`** | `missing` | `present` | PR #55 (`527a4805` / `1ab89ace`: `/products/:id/campaign-context`, `/products/:id/campaigns`, `createProductCampaignDrafts`, and `ProductCampaignCreator` in `ProductWorksEditorWorkspace.tsx`) exists **only on `dev`**. |

---

## 4. Updated P0 Defect Matrix (Reconciled Against Actual Workspace Code)

Every P0 item from `docs/PRODUCTWORKS_TECHNICAL_AUDIT.md` — plus newly identified live-Firestore serialization blockers — is reclassified below against verified code:

| ID | Finding | Reconciled Classification | Verified Reality in Workspace Code |
|---|---|---|---|
| **NEW-P0-A** | **Firestore `undefined` serialization crash at 34% (`sectionStates[i]` + `normalizeContentBlock`)** | **Confirmed Current Defect (Highest Priority)** | **Missed by prior audit.** `server/productworksService.ts:3527–3528` writes `error: undefined` and `errorCode: undefined` on `sectionStates[i]` immediately before Stage 3 (`updateJob` -> `jobRef.set`), and `normalizeContentBlock` (`L1651–1653`) writes `sourceIds: undefined`. Neither `server.ts:343` nor `server/firebaseAdmin.ts:24` sets `ignoreUndefinedProperties: true`. Real Firestore Admin SDK rejects `undefined` values on 100% of live generations, whereas the in-memory test mock in `tests/productworks.test.ts` silently accepts them. PR #81 fixed `error: undefined` on `dev` only. |
| **PW-P0-01** | **Silent initial load & polling error swallowing (`ProductWorksStudio.tsx`)** | **Confirmed Current Defect** | `ProductWorksStudio.tsx:238–244` uses `.catch(() => null)` on `/status`, `/products`, `/projects`, `/context`, `/knowledge`; `L314–340` polls `/jobs/:id` every 2.2s with bare `catch {}` and no consecutive-failure cap or error banner; `L330` swallows `fetchProductDocument()` failure after `ready_for_review`. Produces silent empty state or infinite loading spinner on 401/500/network failures. |
| **PW-P0-03** | **Launch Kit payload mismatches (`idea` vs `source`, `storefrontCopy` vs `storefront`)** | **Confirmed Current Defect** | `ProductWorksEnhancedPanel.tsx:142` sends `{ idea: topic.trim() }` while `server/funnelworksRoutes.ts:206` checks only `concept.source \|\| concept.topic \|\| concept.title` → guaranteed HTTP 400. `ProductWorksEnhancedPanel.tsx:189` sends `storefrontCopy` while `server/funnelworksRoutes.ts:183` reads `body.storefront` → storefront edits silently dropped. |
| **PW-P0-04a** | **Client-writable Pro privilege escalation in FunnelWorks** | **Confirmed Current Defect (Fixed on `dev` only; Audit Detail Corrected)** | **Audit correction:** `server/funnelworksUsageService.ts:18–19` checks `profile?.subscriptionStatus === "active" \|\| profile?.subscriptionActive === true` (not `profile?.isPro`). Because `firestore.rules:13` in local workspace & `main` still allows unrestricted `write` on `users/{userId}`, any signed-in free user can still set `subscriptionStatus: "active"` or `subscriptionActive: true` via client SDK and bypass FunnelWorks gating. Fixed on `dev` (`b85877c6`) for `firestore.rules`, **but `checkFunnelPro` still trusts `users/{uid}` and any `stripe_subscriptions` doc**. |
| **PW-P0-04b** | **Non-atomic FunnelWorks usage reservations** | **Previously Repaired Defect (Audit Misstatement Corrected)** | **Audit correction:** Prior audit erroneously stated `funnelworksUsageService.ts` used non-atomic `canUseFreeFunnel` / `markFreeFunnelUsed`. Actual code (`server/funnelworksUsageService.ts:22–48`) **already implements** transactional `reserveFunnelGeneration` and `finishFunnelGeneration` via `db.runTransaction` with a 120s pending lock, wired in `server/funnelworksRoutes.ts:233–298`. Remaining FunnelWorks gap is lack of rate limiting, lack of `<untrusted_user_source>` boundaries, raw `err.message` leakage (`L196, L300, L451`), and divergent lifetime vs monthly free-tier accounting. |
| **PW-P0-02a** | **`funnelworksRoutes.ts` omits `strictContentGeneration: true` & `timeoutMs`** | **Partially Repaired Defect (Audit Misstatement Corrected)** | **Audit correction:** `server/funnelworksRoutes.ts` **already passes `strictContentGeneration: true`** on both `/generate` (`L263`) and `/promote` (`L397`), so simulated Threads post JSON will NOT be returned on quota circuit trips. **Still confirmed defect:** neither call passes `timeoutMs` (risking 60s Firebase Hosting 504 HTML responses that break `response.json()` in `DashboardView.tsx:111`). |
| **PW-P0-02b** | **`@google/genai@2.9.0` vs `gemini-4-hydrogen` incompatibility & 2-attempt retry cap** | **Unverified Assumption (SDK/Model) + Confirmed Retry Budget Risk** | Runtime check confirmed `@google/genai@2.9.0` exports `ThinkingLevel.{LOW, MEDIUM, HIGH}` (the exact values used by `productworksService.ts:627` and `geminiClient.ts:179`), though Google's SDK guidance documents `>= 2.29.1` as minimum for `gemini-4-hydrogen`. Because `GEMINI_API_KEY` is unset in this sandbox, live runtime failure of `2.9.0` against `gemini-4-hydrogen` is **UNVERIFIED** — do not assume SDK version caused the loading error without a live API test. Confirmed code risk: `MAX_TOTAL_RETRY_BUDGET = 2` (`geminiClient.ts:160`) gives 0 retries on the fallback model if primary 404s and fallback hits transient 429/503. |
| **PW-P0-05a** | **Cloud Tasks env vars undocumented/unconfigured; `inline_fallback` risk** | **Environment Configuration Problem / Production-Only Blocker** | `dispatchProductWorksTask` (`productworksService.ts:227–257`) requires 6 env vars (`PRODUCTWORKS_TASKS_PROJECT`, `PRODUCTWORKS_TASKS_REGION`, `PRODUCTWORKS_TASKS_QUEUE`, `PRODUCTWORKS_WORKER_BASE_URL`, `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`, `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL`/`AUTHORIZED_SERVICE_ACCOUNT_EMAIL`). Only 2 are listed in `.env.example`, and 5 of 6 are `UNSET` in sandbox. Production Cloud Run env var values are unverified from this sandbox. |
| **PW-P0-05b** | **`firebase.json` Hosting `/api/**` rewrite & omitted `firestore.indexes.json`** | **Environment Configuration Problem** | `firebase.json:2–5` omits `"indexes": "firestore.indexes.json"`. `firebase.json:51–58` points `/api/**` to `ais-dev-wqabw2zr6tsvgudvy34ugu` (`us-west2`), whereas `.github/workflows/cloud-run-release-inspection.yml:26` and `docs/cloud-run-release.md` target Cloud Run service `threadsworks` in `us-west1`. |
| **PW-P0-06** | **Live Cloud Run logs, `GEMINI_API_KEY`, ADC Firestore IAM, Stripe price IDs** | **Production-Only Blockers (Unverified)** | Cannot be inspected directly from this sandbox without GCP/Stripe credentials. |

---

## 5. Missing or Conflicting Changes (3-Way Reconciliation Summary)

1. **Unpushed Local Universal Commerce vs `dev` Commerce Hardening (`CONFLICTING`):**
   - The local AI Studio workspace holds 18 modified + 6 new commerce files (`server/billingCheckoutService.ts`, `server/billingRegistry.ts`, `server/entitlementService.ts`, `server/billingWebhookService.ts`, `server/billingRoutes.ts`, `src/components/commerce/*`, `stripeCheckoutHandler.ts`, `stripePortalHandler.ts`, `stripeWebhookHandler.ts`, `tests/universalCommerce.test.ts`) that are **not committed to `main` or `dev`**.
   - Meanwhile, `dev` merged PRs #44–#46, #50, #64–#68 with hardened single-use checkout sessions, transactional duplicate-purchase locks (`claimProductWorksCheckout`), strict `verifiedFirebaseToken.ts`, `stripeCustomerOwnership.ts`, `threadsWorksBillingConfig.ts`, and same-second webhook cancellation ordering.
   - **Risk:** Blindly overwriting either set would either regress ThreadsWorks/Membership checkout protections (`dev`) or break the new Universal Commerce UI/catalog (local workspace). Keep billing consolidation decoupled from PW-01 (core ProductWorks generation repair).
2. **ProductWorks 2.0 (`main`) vs ProductWorks Handoffs / Campaigns / Brain (`dev`) (`CONFLICTING`):**
   - `main` has the complete ProductWorks 2.0 5-stage guided studio (`server/productworksService.ts` +1,585 lines, `ProductWorksStudio.tsx` +1,038/-712) AND PR #84 abandoned queued-job recovery.
   - `dev` does **not** have ProductWorks 2.0 or PR #84, **but** does have PR #81 (`error: undefined` checkpoint fix), PR #55 (ProductWorks-to-ThreadsWorks 1/4/7 campaign drafts), PRs #56–#62 (operational OfferWorks/FunnelWorks/StoreWorks/DeliveryWorks receivers), PR `b85877c6` (`firestore.rules` billing field protection), and PRs #48–#54/#69/#72–#74/#85 (scoped Brain & historical content backfill).
   - **Risk:** Merging `dev` into `main` wholesale would trigger heavy conflicts across `server/productworksService.ts`, `server/productworksRoutes.ts`, `server.ts`, `ProductWorksStudio.tsx`, `firestore.rules`, and all billing files.
3. **Unreconciled Availability Copy (`CONFLICTING`):**
   - Local `server/billingRegistry.ts` marks `app-productworks` (`$9/mo`) as `"available"`, while `src/data/contentPaysUsRegistry.ts:214` correctly preserves ProductWorks as `"In Development"`.

---

## 6. Production Configuration Evidence (Sandbox vs Deployed Production)

*No secret values are printed below; only verified presence/absence and non-secret structural references.*

| Configuration Item | AI Studio Sandbox Evidence (`/app/applet`) | Deployed Production Evidence (GitHub Workflows & Config) | Gap / Verification Required |
|---|---|---|---|
| **Deployed Commit & Cloud Run Revision** | `K_SERVICE` = SET, `K_REVISION` = SET, `APP_URL` = SET (`ais-dev-wqabw2zr6tsvgudvy34ugu-618639502215.us-west2.run.app` preview container) | `.github/workflows/cloud-run-build.yml` (Run `46453010511` on `main@11d9a98a`, success) pushed reviewed image `us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed:<SHA>` **without shifting traffic**. Run `46455295410` (`Cloud Run release inspection` on `main@bf4c96cd`, success) inspected service `threadsworks` in `us-west1`, but step summary logs require authenticated GitHub/GCP view. | Exact live serving revision & commit SHA on Cloud Run `threadsworks` (`us-west1`) is **UNVERIFIED** from sandbox. |
| **Named Firestore Database** | `firebase-applet-config.json` -> `studio-6594275665-9cb0f` / `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`; `server.ts:343` & `server/firebaseAdmin.ts:24` bind to this named DB. | `firebase.json:2–5` targets the same named DB ID. | Live ADC IAM (`roles/datastore.user`) on production Cloud Run SA is **UNVERIFIED**. |
| **Firestore Rules & Indexes** | Local `firestore.rules` has 462 lines (`users/{userId}` still unrestricted `allow read, write`); `firestore.indexes.json` defines 8 indexes (4 `posts`, 4 `productworks_*`). | `firebase.json:2–5` configures `"rules": "firestore.rules"` but **omits `"indexes": "firestore.indexes.json"`**. | Deployed rules & built index status in `studio-6594275665-9cb0f` are **UNVERIFIED**; `firebase.json` must declare `indexes` before CLI deployment. |
| **Cloud Tasks Queue** | `PRODUCTWORKS_TASKS_PROJECT`, `PRODUCTWORKS_TASKS_REGION`, `PRODUCTWORKS_TASKS_QUEUE`, `PRODUCTWORKS_WORKER_BASE_URL`, `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` are all **UNSET**. | Code expects Cloud Tasks HTTP target `/api/productworks/worker/run/:jobId` with OIDC token and 1800s dispatch deadline. `.env.example` omits all 5 `PRODUCTWORKS_TASKS_*` / `WORKER_BASE_URL` / `OIDC_AUDIENCE` keys. | Queue existence, region (`us-west1` vs `us-west2`), and production env vars are **UNVERIFIED**. |
| **Worker Auth & IAM** | `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` = **SET**; `PRODUCTWORKS_WORKER_SECRET` = **UNSET**; `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` = **UNSET**. Live `POST /api/productworks/worker/sweep` returned `401` (fails closed cleanly). | `server.ts:350–396` verifies Google OIDC JWT against `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` and `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`/`PRODUCTWORKS_WORKER_BASE_URL`. CI deploys via WIF SA `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com`. | Production worker SA `roles/run.invoker`, runtime SA `roles/cloudtasks.enqueuer`, and Cloud Scheduler sweep job are **UNVERIFIED**. |
| **Gemini Model Configuration** | `GEMINI_API_KEY`, `PRODUCTWORKS_MODEL`, `GEMINI_MODEL`, `FUNNELWORKS_MODEL` are all **UNSET**. Defaults in code: `gemini-4-hydrogen` -> fallback `gemini-2.5-flash`. Installed `@google/genai` = `2.9.0`. | Live model availability & `GEMINI_API_KEY` secret binding on Cloud Run `threadsworks` are not readable from sandbox. | Live API compatibility of `gemini-4-hydrogen` with `@google/genai@2.9.0` and deployed key is **UNVERIFIED**. |
| **Stripe Configuration** | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, `STRIPE_MONTHLY_PRICE_ID`, `STRIPE_YEARLY_PRICE_ID`, `STRIPE_CLUB_PRICE_ID`, `STRIPE_BUNDLE_PRICE_ID`, `MEMBERSHIP_STRIPE_MODE`, `MEMBERSHIP_CHECKOUT_ENABLED`, `CONTENTPAYS_FOUNDER_EMAIL` are all **UNSET**. | `docs/brain-completion-scorecard.md` confirms live purchase, portal, and legacy subscriber reconciliation remain unverified. | Production Stripe mode, webhook endpoint, and `STRIPE_APP_PRODUCTWORKS_PRICE_ID` are **UNVERIFIED**. |
| **Firebase Hosting API Routing** | `firebase.json:51–58` rewrites `/api/**` to Cloud Run `serviceId: "ais-dev-wqabw2zr6tsvgudvy34ugu"` in `us-west2`. | `docs/cloud-run-release.md` & `cloud-run-release-inspection.yml` inspect production service `threadsworks` in `us-west1`. | **CONFIRMED MISMATCH:** `firebase.json` points `/api/**` to the AI Studio dev service (`us-west2`), not `threadsworks` (`us-west1`). |

---

## 7. Recommended Integration Baseline

**Use GitHub `main` (`c1ff7563e48cba313541b95d66e40f030125f8c0`) as the sole integration baseline.**

### Rationale
1. `main` already contains ProductWorks 2.0 (8 guided studio views + backend orchestration), PR #83 (saved product retry), PR #84 (abandoned queued-job recovery), PR #39 (weekly bulk scheduling), and PRs #77–#80 (keyless Cloud Run container build, release inspection, and smoke-test worker guard).
2. `productworks/studio-membership-experience` is **22 commits behind `main`**, lacks ProductWorks 2.0, lacks PR #84, and lacks the Cloud Run release infrastructure. **Do NOT blindly merge `productworks/studio-membership-experience` into `main`.**
3. **Quarantine local unpushed Universal Commerce edits before merging:** The 18 modified + 6 new commerce files in this GAS workspace have not been reconciled against `dev`'s security-hardened billing PRs (#44–#46, #50, #64–#68). Treat Universal Commerce reconciliation as its own dedicated billing branch/PR rather than bundling it with ProductWorks generation repairs.

### Selective Cherry-Pick / Port Plan From `productworks/studio-membership-experience` onto `main`
| Order | Source Commit(s) on `dev` | Target Scope | Conflict Assessment |
|---|---|---|---|
| 1 | `91d0e9cffd` (PR #81 — 34% section checkpoint serialization) | Port conceptually into `main`'s `server/productworksService.ts` (fix `error: undefined`, `errorCode: undefined` at `L3527–3528` AND `sourceIds: undefined` at `L1651–1653`, plus deep `undefined` check in `tests/productworks.test.ts`) | **Manual port required** (line drift & extra `errorCode: undefined` on `main`). Zero risk to ThreadsWorks. |
| 2 | `b85877c650` (`firestore.rules` client billing field protection + `tests/clientBillingFieldProtection.test.ts`) | Cherry-pick/port onto `main`'s `firestore.rules` (additionally verify `isPro`/`role` if needed) and pair with removing `users/{uid}` reads from `server/funnelworksUsageService.ts` | **Low conflict** on `main` (`firestore.rules:12–13` is untouched on `main`). Requires careful check of ThreadsWorks profile writes. |
| 3 | `985ca044e3` + PRs #69, #71–#74, #85 (Scoped Shared Intelligence & live Brain readers) | Separate bounded Brain PR onto `main` after PW-01 passes live generation | **Moderate conflict** (`server/sharedIntelligenceService.ts` + `server/ecosystemRoutes.ts`); independent of PW-01. |
| 4 | PRs #55, #56, #58, #59, #61, #62 (Campaign drafts + OfferWorks/FunnelWorks/StoreWorks/DeliveryWorks receivers) | Separate bounded Handoffs PR onto `main` after PW-01 & Brain PR pass | **Moderate conflict** (`ProductWorksEditorWorkspace.tsx`, `server/productworksService.ts`, `server/productworksRoutes.ts`). |
| 5 | PRs #44–#46, #50, #64–#68 reconciled with local Universal Commerce files | Separate dedicated Commerce PR onto `main` | **High conflict** across all billing/Stripe files; must NOT be mixed with PW-01. |

---

## 8. Safe Implementation Sequence

1. **PW-01 (Next Prompt — Core Generation Pipeline Repair & Error Visibility on `main`):**
   - Fix all Firestore `undefined` writes in ProductWorks (`error: undefined`, `errorCode: undefined`, `sourceIds: undefined`, plus recursive sanitizer + strict mock Firestore `undefined` rejection across all collections in `tests/productworks.test.ts`).
   - Fix `ProductWorksStudio.tsx` silent load error swallowing (`L238–244`) and infinite job polling (`L314–340`, add consecutive failure cap, 401 token refresh, and explicit Retry UI).
   - Fix Launch Kit `idea` vs `source` (100% HTTP 400) and `storefrontCopy` vs `storefront` mismatches (`ProductWorksEnhancedPanel.tsx`, `server/funnelworksRoutes.ts`), plus add `timeoutMs` and safe error masking to `funnelworksRoutes.ts` and non-JSON error guard to `DashboardView.tsx:111`.
   - Keep ProductWorks `"In Development"`; zero changes to ThreadsWorks scheduling, analytics, auth, or billing prices.
2. **PW-02 (Security Hardening & Unified Entitlements):**
   - Port `b85877c650` (`firestore.rules` client billing field protection + test), remove client-writable `users/{uid}` trust from `server/funnelworksUsageService.ts`, align FunnelWorks & ProductWorks entitlements, add rate limiting and `<untrusted_user_source>` boundaries to FunnelWorks.
3. **PW-03 (Infrastructure, Indexing, Live Gemini Verification & Durable Cloud Run Worker):**
   - Inspect live Cloud Run `threadsworks` (`us-west1`) revision, env vars, and logs; verify live `GEMINI_API_KEY` + model compatibility (upgrade `@google/genai` only if live test or feature requires it); add `"indexes": "firestore.indexes.json"` to `firebase.json` + `(ownerId, updatedAt DESC)` indexes for `productworks_products`/`productworks_projects`; configure all 6 Cloud Tasks/Worker OIDC env vars + Cloud Scheduler sweep; reconcile `firebase.json` `/api/**` rewrite to production service.
4. **PW-04 (Surface Unification & Launch Kit Persistence):**
   - Unify Launch Kit and Original Studio into a single persistent ProductWorks experience; fix `/productworks` CTA loop (`externalLink`); connect completed products to Launch Kit & port PR #55 campaign drafts + PRs #56–#62 receiver handoffs cleanly.
5. **PW-05 (Commerce Reconciliation & Production Release Gate):**
   - Reconcile local Universal Commerce changes with `dev` billing security PRs (#44–#46, #50, #64–#68), verify live Stripe test-mode checkout/webhook/cancellation for `app-productworks` (`$9/mo`), pass authenticated mobile + desktop live acceptance checklist on deployed Cloud Run, and **only then** evaluate flipping ProductWorks from `"In Development"` to `"Available"`.

---

## 9. Verification Results (Actual Read-Only Execution on 2026-11-30)

All commands ran read-only against `/app/applet` with zero code, dependency, config, rule, or test modifications:

| Verification Check | Exact Command | Actual Result | Duration |
|---|---|---|---|
| **TypeScript Static Check** | `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | — |
| **Auth Regression Lock** | `THREADSWORKS_TEST_OFFLINE=1 npm run test:auth` | **PASS (23 / 23)** | 7.33 s |
| **Voice-to-Text Suite** | `THREADSWORKS_TEST_OFFLINE=1 npm run test:voice` | **PASS (13 / 13)** | 5.97 s |
| **Targeted ProductWorks + FunnelWorks + Billing + Ecosystem + Worker Guard** | `THREADSWORKS_TEST_OFFLINE=1 npx tsx --test tests/productworks.test.ts tests/funnelworksValidation.test.ts tests/funnelworksZip.test.ts tests/universalCommerce.test.ts tests/universalBilling.test.ts tests/contentPaysUsEcosystem.test.ts tests/releaseWorkerGuard.test.ts` | **PASS (52 / 52)** | 18.82 s |
| **Full Automated Offline Test Suite (all 57 files)** | `THREADSWORKS_TEST_OFFLINE=1 npm test` | **PASS (343 / 343, 0 fail, 0 skipped)** | 98.41 s |
| **SDK Runtime Enum Check** | `node -e "require('@google/genai').ThinkingLevel"` | Installed `2.9.0`; exports `THINKING_LEVEL_UNSPECIFIED`, `MINIMAL`, `LOW`, `MEDIUM`, `HIGH` | <0.1 s |
| **Live Unauthenticated HTTP Probes (Port 3000)** | `GET /api/productworks/status`, `GET /api/funnelworks/status`, `POST /api/productworks/worker/sweep` | **PASS (all HTTP 401 JSON; fail closed)** | <0.1 s |

*Note on mock fidelity:* `tests/productworks.test.ts` passed 27/27 **despite** `server/productworksService.ts:3527–3528` (`error: undefined, errorCode: undefined`) and `L1651–1653` (`sourceIds: undefined`) because its local `createMockFirestore()` does not reject `undefined` values—proving why real Firestore crashes were invisible to `main`'s CI.

---

## 10. Remaining Blockers

1. **Unverified Live Production Cloud Run State:** Cannot inspect live Cloud Run `threadsworks` (`us-west1`) logs, active revision SHA, IAM bindings, Cloud Tasks queue, or secret presence (`GEMINI_API_KEY`, `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, `PRODUCTWORKS_WORKER_SECRET`) from this sandbox.
2. **Confirmed Live Firestore `undefined` Crash on `main`:** `server/productworksService.ts` writes `undefined` fields at `L3527–3528` and `L1651–1653`, guaranteeing live generation crashes at Stage 3 (34% → 35%) on real Firestore.
3. **Confirmed Client Loading / Polling & Launch Kit Defects:** Silent `.catch()` / infinite polling in `ProductWorksStudio.tsx` and 100% HTTP 400 (`idea` vs `source`) + dropped `storefrontCopy` in `ProductWorksEnhancedPanel.tsx`.
4. **Confirmed Client-Writable Billing Bypass on `main`:** `firestore.rules:13` + `server/funnelworksUsageService.ts:18–19`.
5. **Unreconciled 3-Way Billing & Branch Drift:** 18 modified + 6 new unpushed commerce files in GAS vs 67 commits on `dev` vs 22 commits on `main`.
6. **Two Referenced Engineering Docs Unavailable:** `ThreadsWorks Engineering & QA` and `ThreadsWorks AI & Content Intelligence` are not in the workspace or GitHub repo and must be supplied if they contain additional release constraints.

---

## 11. Recommended Scope for PW-01

**Objective:** Restore reliable, observable, live-Firestore-safe ProductWorks generation end-to-end on the `main` baseline—**strictly scoped to generation stability and error visibility**, with zero unrelated billing, ThreadsWorks, or UI-redesign churn.

### Exact Included Work in PW-01
1. **Eliminate All Firestore `undefined` Writes in ProductWorks (`server/productworksService.ts`):**
   - Remove `error: undefined` and `errorCode: undefined` at `L3527–3528` (construct clean `ProductJobSectionState` objects omitting unset optional keys).
   - Remove `sourceIds: undefined` in `normalizeContentBlock` (`L1651–1653`, conditionally spread `...(sourceIds ? { sourceIds } : {})`).
   - Add a recursive `stripUndefinedDeep` guard on `productRef.set`, `projectRef.set`, and `jobRef.set` persistence boundaries inside `server/productworksService.ts`.
   - Upgrade `createMockFirestore()` in `tests/productworks.test.ts` to recursively reject `undefined` values on every `.set()` / `.update()` (matching real Firestore Admin SDK behavior, superseding PR #81).
2. **Eliminate Silent Load Failures & Infinite Polling (`src/components/ecosystem/ProductWorksStudio.tsx` & `src/services/productworksClient.ts`):**
   - Surface visible error banners with explicit "Retry" buttons when initial `/status`, `/products`, or `/projects` calls fail.
   - Add a 401 single-retry token refresh (`getIdToken(true)`) in `productworksClient.ts`.
   - Add a consecutive poll-failure circuit breaker (e.g., stop after 4 consecutive poll errors) and surface actionable error + "Retry Status Check" / "Resume Generation" actions in `CreateProgressStageView`.
   - Surface an explicit error + "Open Product" button if `fetchProductDocument()` fails after `ready_for_review`.
3. **Repair Launch Kit Generation & Edit Contracts (`server/funnelworksRoutes.ts`, `src/components/ecosystem/ProductWorksEnhancedPanel.tsx`, `src/components/DashboardView.tsx`):**
   - Accept `concept.idea` in `server/funnelworksRoutes.ts:206` and align `ProductWorksEnhancedPanel.tsx:142` to send canonical `{ concept: { source, ... } }`.
   - Fix `storefrontCopy` → `storefront` in `ProductWorksEnhancedPanel.tsx:189` (and accept both defensively on server `L183`).
   - Add explicit `timeoutMs: 45_000` and masked HTTP 500/502 error handling to `server/funnelworksRoutes.ts` `/generate` and `/promote`, and guard `response.json()` against non-JSON proxy error responses in `DashboardView.tsx:111`.
4. **Add Focused Regression & Contract Tests:**
   - Recursive Firestore `undefined` rejection test covering full 5-stage generation & section checkpoints.
   - HTTP contract test for `ProductWorksEnhancedPanel` payloads (`POST /api/funnelworks/generate` and `PUT /api/funnelworks/projects/:id`).
   - Frontend/state test verifying poll-error circuit breaker prevents infinite spinner.

### Explicitly Excluded From PW-01 (Deferred to PW-02–PW-05)
- No Stripe/Universal Commerce changes or billing refactors.
- No `firestore.rules` or `firebase.json` deployment changes (deferred to PW-02 / PW-03).
- No `@google/genai` version bump unless live API smoke testing proves `2.9.0` fails against the deployed key.
- No changes to ProductWorks `"In Development"` availability status.
- No changes to ThreadsWorks writing, scheduling, analytics, auth, or other ContentPaysUs apps.
