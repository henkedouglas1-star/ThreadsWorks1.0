# ProductWorks — Complete Codebase Audit & Production Readiness Report

**Audit Date:** 2026-11-30  
**Scope:** ProductWorks within the ThreadsWorks / ContentPaysUs ecosystem (read-only technical audit; zero application code modified)  
**Target Environment:** Firebase Project `studio-6594275665-9cb0f` · Named Firestore DB `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`  
**Release Classification:** **NOT PRODUCTION READY — Remains "In Development"**

---

## 1. Executive Summary

ProductWorks is **not ready to move from "In Development" to "Available."** Although the codebase contains an extensive multi-stage digital product creation studio (**ProductWorks 2.0**, ~8,500+ lines of backend/frontend code with 33 passing mocked unit/integration tests), live product creation is fragmented across **two divergent backend stacks and three overlapping UI surfaces**, and the core generation experience has **multiple P0 failure vectors**:

1. **Guaranteed 100% Failure on the Launch Kit Surface (`ProductWorksEnhancedPanel`):** Clicking "Generate" inside ProductWorks's embedded Launch Kit tab sends `{ idea }` to `POST /api/funnelworks/generate`, while `server/funnelworksRoutes.ts:204–209` reads only `concept.source || concept.topic || concept.title`. Every submission fails immediately with HTTP 400. A second schema mismatch (`storefrontCopy` vs `storefront`) silently discards storefront edits.
2. **Silent Error Swallowing & Infinite Loading in the Primary Studio (`ProductWorksStudio`):** Initial workspace loading (`ProductWorksStudio.tsx:238–244`) swallows all API failures via `.catch(() => null)`, and the 2.2-second job poller (`ProductWorksStudio.tsx:314–340`) catches and ignores all polling errors (`catch {}`) with no retry cap, timeout, or error banner—producing an indefinite loading spinner whenever the backend, Firestore Admin IAM, token refresh, or background worker fails.
3. **Non-Durable Background Worker in Default Cloud Run / Preview Deployments:** `POST /api/productworks/generate` returns HTTP 202 and relies on Cloud Tasks (`dispatchProductWorksTask`), which requires **6 environment variables** (only 2 are documented in `.env.example`, and 0 are configured in this runtime). Without Cloud Tasks, execution falls back to `setImmediate(...)` (`inline_fallback`), which Cloud Run CPU throttling can freeze or terminate after the HTTP 202 response completes.
4. **AI SDK / Model Version Mismatch & Unbounded Legacy AI Call:** `package.json` installs `@google/genai@2.9.0` while both pipelines default to `gemini-4-hydrogen` (which requires `@google/genai >= 2.29.1` and project-level model access). On failover, `geminiClient.ts` has a hard 2-attempt cap, leaving zero retry budget if the primary model 404s and the fallback hits transient 429/503. Worse, `server/funnelworksRoutes.ts:255–265` invokes Gemini without `timeoutMs` and without `strictContentGeneration: true`, allowing hung requests or simulated Threads-post JSON to crash validation.
5. **Critical Security & Billing Divergence:** `server/funnelworksUsageService.ts:30–34` grants Pro access by trusting client-writable fields (`isPro`, `subscriptionActive`, `subscriptionStatus`) on `users/{uid}` (which `firestore.rules:12–13` allows any signed-in user to write directly). Meanwhile, System A enforces **1 free product/month** gated to `app-productworks` (`$9/mo`) or `contentpaysbundle`, whereas System B enforces **1 free generation lifetime** and accepts *any* Stripe subscription.
6. **Live Production Pipeline Unverified:** No `.git` metadata, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, or live GCP/Firestore credentials exist in this sandbox. Every automated test currently runs against an in-memory mock Firestore and mock AI provider—zero live Gemini, live Firestore, or authenticated browser E2E tests have been executed against production infrastructure.

**Bottom Line:** Before changing ProductWorks's availability badge from `"In Development"` to `"Available"`, the engineering team must repair the P0 loading/generation failures, harden and unify the two backend stacks and entitlement systems, deploy Cloud Tasks + Firestore indexes + upgraded `@google/genai`, fix the client-writable Pro bypass, and pass a live authenticated end-to-end acceptance run on the deployed Cloud Run service.

---

## 2. Current Architecture

ProductWorks currently operates as **two parallel, ununified systems** exposed through **three frontend entry surfaces**:

```
┌────────────────────────────────────────────────────────────────────────────┐
│                         THREE FRONTEND ENTRY SURFACES                      │
├─────────────────────────────┬──────────────────────┬───────────────────────┤
│ Surface 1 (Primary Studio)  │ Surface 2 (Embedded) │ Surface 3 ("Original")│
│ ContentPaysUsUnifiedWorksp. │ Inside Studio tab:   │ DashboardView.tsx     │
│ -> ProductWorksStudio.tsx   │ view==="launch_kit"  │ activeAppId===        │
│   -> Idea/Strategy/Bluepr.  │ -> ProductWorks      │ "funnelworks"         │
│      /Create/Finish/MyProd  │    EnhancedPanel.tsx │ -> FunnelConceptView  │
│   -> ProductWorksEditorWsp  │                      │    + inline editor    │
│                             │                      │    + Canvas PNG/PDF   │
└──────────────┬──────────────┴──────────┬───────────┴───────────┬───────────┘
               │                         │                       │
               │ productworksClient.ts   │ ecosystemFetch        │ fetch()
               ▼                         └───────────┬───────────┘
┌──────────────────────────────────┐                 ▼
│ SYSTEM A: /api/productworks/*    │ ┌───────────────────────────────────────┐
│ server/productworksRoutes.ts     │ │ SYSTEM B: /api/funnelworks/*          │
│ server/productworksService.ts    │ │ server/funnelworksRoutes.ts           │
│ server/productworksExportSvc.ts  │ │ server/funnelworksUsageService.ts     │
│                                  │ │ server/funnelworksValidation.ts       │
│ • Multi-stage async job pipeline │ │                                       │
│ • Cloud Tasks OR setImmediate()  │ │ • Single synchronous Gemini call      │
│ • Lease/heartbeat + 30s sweep    │ │ • No timeout, no rate limit, no retry │
│ • 7 formats: Guide/eBook/Workbk/ │ │ • Outputs: 7-slide carousel, 2-page   │
│   Playbook/Framework/Prompts/Crs │ │   playbook, 3 social posts, storefront│
│ • Server PDF 1.4 / DOCX / MD /   │ │ • Client Canvas PNG/ZIP/JPEG-PDF      │
│   JSON pinned to immutable ver.  │ │ • 5 auto-promo drafts -> posts lib    │
│ • Draft handoffs to 5 apps       │ │ • BROKEN schema for Surface 2         │
│ • 1 free/month; Pro=$9/Bundle    │ │ • 1 free lifetime; client-writable    │
│                                  │ │   Pro bypass vulnerability            │
├──────────────────────────────────┤ ├───────────────────────────────────────┤
│ Firestore (8 top-level cols):    │ │ Firestore (2 legacy cols):            │
│ productworks_projects            │ │ funnelworks_projects/{uid}/projects   │
│ productworks_products            │ │ funnelworks_usage/{uid}               │
│ productworks_versions            │ │                                       │
│ productworks_jobs                │ │ Shared reads:                         │
│ productworks_exports             │ │ users/{uid} (VULNERABLE),             │
│ productworks_usage               │ │ stripe_subscriptions, posts           │
│ productworks_events              │ │                                       │
│ productworks_knowledge           │ │                                       │
└──────────────────────────────────┴─┴───────────────────────────────────────┘
               │                                     │
               └──────────────────┬──────────────────┘
                                  ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                      SHARED PLATFORM INFRASTRUCTURE                        │
│ • Express 4.21 + Vite 6.2 SPA (`server.ts`, port 3000)                     │
│ • Firebase Admin SDK (`server/firebaseAdmin.ts`) -> Named Firestore DB     │
│   `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`            │
│ • AI Gateway (`server/geminiClient.ts` + `aiCostOptimizationEngine.ts`)    │
│ • Shared Intelligence (`server/sharedIntelligenceService.ts`)              │
│ • Universal Commerce (`billingRegistry.ts`, `entitlementService.ts`,       │
│   `membershipAccessService.ts`, `billingCheckoutService.ts`, webhooks)     │
└────────────────────────────────────────────────────────────────────────────┘
```

### Shared ThreadsWorks / ContentPaysUs Infrastructure Used
- **Authentication:** Firebase Auth Bearer ID token verified via `getAuth().verifyIdToken()` in `server/productworksRoutes.ts:62–72` and `server/funnelworksRoutes.ts:27–38`.
- **Database:** `server/firebaseAdmin.ts:1–30` binds Firebase Admin Firestore to named database `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d` (from `firebase-applet-config.json:11`).
- **AI Gateway:** `server/geminiClient.ts` (`getAI()`, `callGenerateContentWithRetry`) + `server/aiCostOptimizationEngine.ts` (`routeModel`, `classifyGeminiError`, `tripQuotaCircuitBreaker`, `recordOperationTelemetry`).
- **Shared Brain:** `server/sharedIntelligenceService.ts` (`retrieveSharedIntelligenceContext`, `contributeSharedIntelligence`, `buildSharedContextPromptBlock`).
- **Commerce / Billing:** `server/billingRegistry.ts`, `server/entitlementService.ts`, `server/membershipAccessService.ts`, `src/services/commerceClient.ts` (`startPlanCheckout` with `planId: "app-productworks"`).
- **Voice Input Hook:** `src/hooks/useVoiceToText.ts` used in `IdeaStageView.tsx:51–56`.

### Deployment Architecture & Preview vs. Production Differences
- **Container (`Dockerfile:1–23`):** `node:20-slim`, installs dependencies, runs `npm run build`, sets `NODE_ENV=production` and `PORT=8080`, executes `npx tsx server.ts`.
- **Dev/Preview Runtime:** Runs `tsx server.ts` on port `3000` with Vite middleware; Cloud Tasks env vars are unset (`inline_fallback` worker mode); `firebase.json:47–53` rewrites `/api/**` directly to `ais-dev-wqabw2zr6tsvgudvy34ugu` in `us-west2`.
- **CRITICAL Environment Discrepancy:**
  1. `firebase.json:47–53` points Firebase Hosting `/api/**` to the **AI Studio dev Cloud Run service** (`ais-dev-wqabw2zr6tsvgudvy34ugu`, region `us-west2`), rather than a dedicated production Cloud Run service (and prior worker IAM instructions referenced `us-west1`).
  2. `firebase.json:2–5` omits `"indexes": "firestore.indexes.json"`, so standard `firebase deploy --only firestore` will **not** deploy ProductWorks's composite indexes.
  3. Production Cloud Run requires 6 Cloud Tasks / Worker OIDC variables (`PRODUCTWORKS_TASKS_PROJECT`, `PRODUCTWORKS_TASKS_REGION`, `PRODUCTWORKS_TASKS_QUEUE`, `PRODUCTWORKS_WORKER_BASE_URL`, `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`, `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` / `AUTHORIZED_SERVICE_ACCOUNT_EMAIL`) plus `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, `MEMBERSHIP_STRIPE_MODE`, and `CONTENTPAYS_FOUNDER_EMAIL`. None of these are configured in this workspace shell.

---

## 3. GitHub Repository Findings

### Verified Workspace Metadata
- **Connected Repository (per project prompt context):** `https://github.com/henkedouglas1-star/ThreadsWorks1.0`
- **Declared Branches (per project prompt context):** `main`, `productworks/studio-membership-experience`
- **Package Name & Runtime (`package.json`):** `react-example` (v0.0.0), Node.js ESM (`tsx server.ts`), React `19.0.0`, Vite `6.2.0`, Express `4.21.2`, Firebase Client `12.10.0`, Firebase Admin `13.7.0`, Stripe `20.4.1`, `@google/genai` declared `^2.4.0` (**installed `2.9.0`**).

### Missing Git Evidence (Explicitly Unverified in Sandbox)
Running `git status`, `git branch`, and `git log` in `/app/applet` returned `fatal: not a git repository (or any parent up to mount point /app)` because **no `.git` directory is present in the AI Studio workspace container**.

Consequently, the following items **cannot be verified from this environment** and must be confirmed directly on GitHub or a local clone before release:
- Active development branch name vs. deployed branch
- Exact production branch pointer and latest commit SHA
- Unmerged diffs between `main` and `productworks/studio-membership-experience`
- Open or unmerged Pull Requests touching ProductWorks / FunnelWorks / billing

**Exact verification commands to run on a local clone / CI runner:**
```bash
git fetch --all --prune
git status -sb
git log -n 10 --oneline --decorate main
git log -n 10 --oneline --decorate origin/productworks/studio-membership-experience
git diff --stat origin/main...origin/productworks/studio-membership-experience
gh pr list --repo henkedouglas1-star/ThreadsWorks1.0 --state open
```

---

## 4. Complete File Inventory

### A. Backend — ProductWorks Studio (System A)
| File Path | Lines | Key Exports / Functions | Responsibility |
|---|---:|---|---|
| `server/productworksRoutes.ts` | 682 | `createProductWorksRouter` (L128), `createProductWorksWorkerRouter` (L593), `resolveAuthenticatedUser` (L58), `handleRouteError` (L91), `verifyWorkerAuthorization` (L503), `verifyOidcBearerToken` (L525) | Express routers for `/api/productworks/*` (23 endpoints) and `/api/productworks/worker/*` (2 endpoints); Firebase Auth verification, OIDC/shared-secret worker auth, HTTP 500 error masking |
| `server/productworksService.ts` | 5,006 | `resolveProductWorksModel` (L116), `classifyProductWorksError` (L121), `dispatchProductWorksTask` (L227), `dispatchJobExecution` (L259), `GeminiProductWorksAiProvider` (L603), `wrapUntrustedUserSource` (L679), `getProductWorksEntitlementStatus` (L718), `reserveGenerationEntitlement` (L776), `enforceAbuseRateLimit`, `listApprovedScopedKnowledge` (L983), `getProductWorksContextSummary` (L1003), `saveGuidedProjectDraft`, `generateProductStrategy`, `planProductBlueprint`, `extractKnowledgeUnits`, `generateProductBlueprint`, `generateSectionContent`, `evaluateProductQualityDeterministic` (L2039), `reviseProductContent` (L2314), `isJobStale` (L2539), `syncCompletedProductToSharedBrain` (L2569), `claimProductGenerationJob` (L2672), `runProductWorksWorkerSweep` (L2749), `startProductGenerationJob` (L2858), `executeProductGenerationJob` (L3171), `getProductJob` (L3850), `cancelProductGenerationJob` (L3873), `retryProductGenerationJob` (L3926), `retryProductById` (L4040), `saveProductKnowledge` (L4097), `listSavedKnowledge` (L4121), `setKnowledgeApproval` (L4126), `listUserProjects` (L4137), `createDraftProject` (L4157), `updateProject` (L4197), `deleteProject` (L4221), `listUserProducts` (L4229), `getProduct` (L4240), `updateProductDocument` (L4248), `updateProductSection` (L4390), `runAndSaveProductValidation` (L4451), `createProductVersionSnapshot` (L4484), `ensureImmutableVersionForProduct` (L4521), `listProductVersions` (L4569), `restoreProductVersion` (L4586), `createProductExport` (L4622), `listProductExports` (L4695), `generateDownloadForExportRecord` (L4724), `handoffProductToEcosystem` (L4768) | Complete domain orchestrator: planning cache, durable async generation jobs, lease fencing + heartbeat, deterministic quality validation, locked-block AI revision, immutable versioning, export pinning, abuse rate limits, cost telemetry, Knowledge Library, Shared Brain sync, and 5-app draft handoffs |
| `server/productworksExportService.ts` | 1,415 | `computeProductContentHash` (L39), `toPdfSafeText` (L164), `renderProductMarkdown` (L209), `renderProductJson` (L326), `renderProductPdf` (L402), `renderProductDocx` (L984), `generateVerifiedProductExport` (L1325) | Zero-dependency server-side exporters: vector PDF 1.4 with two-pass accurate TOC, OOXML `.docx` ZIP with `core.xml`/`tblGrid`/footer page numbers, Markdown, JSON; magic-byte & SHA-256 verification |

### B. Backend — Legacy FunnelWorks / Quick-Launch Kit (System B)
| File Path | Lines | Key Exports / Functions | Responsibility |
|---|---:|---|---|
| `server/funnelworksRoutes.ts` | 527 | `createFunnelworksRouter` (L41), `requireCaller` (L27), `buildFunnelPrompt` (L56), `extractJson` (L74) | Express router for `/api/funnelworks/*` (7 endpoints): `/status`, `/projects` (GET/PUT/DELETE), `/generate`, `/projects/:id/promote`, `/projects/:id/transfer-promo-to-library` |
| `server/funnelworksUsageService.ts` | 49 | `checkFunnelPro` (L9), `canUseFreeFunnel` (L37), `markFreeFunnelUsed` (L43) | Legacy entitlement & lifetime free-use check (**contains critical privilege-escalation bug L30–34**) |
| `server/funnelworksValidation.ts` | 31 | `validateFunnelPackage` (L5) | Structural validator for 7 carousel slides, 2 playbook pages, Threads/X/LinkedIn character limits, storefront kit |

### C. Backend — Shared Platform Wiring & Billing
| File Path | Lines | Relevant Lines & Symbols | Responsibility |
|---|---:|---|---|
| `server.ts` | ~12,900+ | L343 (`serverDb = getFirestore(adminApp, databaseId)`), L380–392 (`app.use("/api/funnelworks", ...)`, `app.use("/api/productworks/worker", ...)`, `app.use("/api/productworks", ...)`), L12776–12807 (startup & 30s `runProductWorksWorkerSweep`) | Main Express server, router mounting, periodic worker recovery sweep |
| `server/firebaseAdmin.ts` | 30 | `getAdminApp` (L8), `getAdminFirestore` (L25) | Firebase Admin SDK initialization bound to named Firestore DB |
| `server/geminiClient.ts` | 327 | `getAI`, `callGenerateContentWithRetry` (L150–326) | Centralized Gemini gateway: model failover (`gemini-4-hydrogen` → `gemini-2.5-flash`), `thinkingLevel` stripping for 2.5 models, timeout race, circuit breaker |
| `server/aiCostOptimizationEngine.ts` | 672 | `routeModel` (L604–606), `classifyGeminiError`, `AI_QUOTA_CONFIG` | Model routing, error classification, retry budget (`MAX_TOTAL_RETRY_BUDGET = 2`) |
| `server/sharedIntelligenceService.ts` | 1,067 | `retrieveSharedIntelligenceContext`, `contributeSharedIntelligence` | Shared Brain read/write & deduplicated contributions |
| `server/billingRegistry.ts` | 539 | `FREE_PLAN_ALLOWANCES` (L25–29), `getBillingRegistry` (L115–132), `resolvePlanPriceConfig` (L169–177), `getCommerceCatalog` (L242, L312–342) | Defines `app-productworks` (`ProductWorks Pro`, `$9/mo`, `STRIPE_APP_PRODUCTWORKS_PRICE_ID`) |
| `server/entitlementService.ts` | 536 | `inferPlanIdFromLegacySubscription` (L38, L51), `getUserEntitlements` (L76–182) | Resolves active plans across `stripe_subscriptions`, `membership_subscriptions`, and founder email |
| `server/membershipAccessService.ts` | 30 | `readMembershipAccess` (L6–29) | Server-only membership ledger lookup for `contentpaysclub` / `contentpaysbundle` |
| `server/billingWebhookService.ts` | — | L425–512 | ProductWorks Stripe webhook handling (checkout intent verification & isolated cancellation) |

### D. Frontend — ProductWorks Studio & Launch Kit Surfaces
| File Path | Lines | Key Exports / Components | Responsibility |
|---|---:|---|---|
| `src/types/productworks.ts` | 1,029 | `PRODUCT_FORMATS`, `BRAND_THEME_PRESETS`, `PRODUCTWORKS_LIMITS`, `validateCreateProductInput`, `validateApprovedBlueprint`, `sanitizeProductStrategy`, `sanitizeProductFilename` | Shared TypeScript contracts, 7 format specs, 4 themes, input/blueprint validators |
| `src/services/productworksClient.ts` | 393 | `pwRequest` (L39), `fetchProductWorksStatus` (L60), `saveGuidedDraft` (L95), `generateProductStrategyRequest` (L118), `generateProductBlueprintRequest` (L137), `startProductGeneration` (L160), `fetchProductJob` (L174), `retryProductJob` (L181), `retryProductById` (L190), `cancelProductJob` (L212), `saveProductUpdates` (L219), `saveProductSection` (L241), `reviseProductWithAi` (L257), `validateProductNow` (L280), `createAndDownloadProductExport` (L314), `handoffProduct` (L359), `startProductWorksCheckout` (L386) | Authenticated HTTP client for `/api/productworks/*` + Stripe checkout starter |
| `src/components/ecosystem/ProductWorksStudio.tsx` | 1,293 | `ProductWorksStudio` | Main ProductWorks 2.0 shell: 5-stage guided flow, My Products, Knowledge Library, Editor view, Launch Kit tab, job polling (`L305–348`), draft autosave (`L351–419`) |
| `src/components/ecosystem/ProductWorksEditorWorkspace.tsx` | 2,114 | `ProductWorksEditorWorkspace` | 5-tab editor (`Edit`, `Design`, `Validate`, `Export`, `Versions`): block editor, lock/unlock, undo/redo, AI Revise preview/apply, theme customizer, exports, version restore, 5-app handoff |
| `src/components/ecosystem/productworks/WorkflowProgressBar.tsx` | 87 | `WorkflowProgressBar` | 5-step progress stepper (`Idea → Strategy → Blueprint → Create → Finish`) |
| `src/components/ecosystem/productworks/CompactEntitlementBar.tsx` | 63 | `CompactEntitlementBar` | Compact free/pro status bar + `$9/month` Stripe checkout CTA |
| `src/components/ecosystem/productworks/IdeaStageView.tsx` | 351 | `IdeaStageView` | Stage 1: idea textarea, voice dictation (`useVoiceToText`), source notes, Shared Intelligence toggle, approved knowledge picker |
| `src/components/ecosystem/productworks/StrategyStageView.tsx` | 471 | `StrategyStageView` | Stage 2: editable product/audience/promise recommendation cards, inline format switcher, optional single clarification prompt |
| `src/components/ecosystem/productworks/BlueprintStageView.tsx` | 614 | `BlueprintStageView` | Stage 3: editable/reorderable section outline, add/remove sections, advanced depth/tone/notes preferences, pre-generation entitlement gate |
| `src/components/ecosystem/productworks/CreateProgressStageView.tsx` | 313 | `CreateProgressStageView` | Stage 4: real progress bar, per-section statuses, stale/recovery banner, cancel/resume/retry buttons, collapsible technical diagnostics |
| `src/components/ecosystem/productworks/FinishStageView.tsx` | 437 | `FinishStageView` | Stage 5: completion summary, inline preview, 4-format download menu, Launch Kit link, 5 draft-only ecosystem handoffs, Shared Brain retry |
| `src/components/ecosystem/productworks/MyProductsView.tsx` | 395 | `MyProductsView` | Saved products + unfinished drafts list with state-driven primary action (View Progress / Retry Project / Open Product) and Quick PDF export |
| `src/components/ecosystem/ProductWorksEnhancedPanel.tsx` | 734 | `ProductWorksEnhancedPanel` | **BROKEN** Launch Kit UI mounted in `ProductWorksStudio` (`view === "launch_kit"`): calls `/api/funnelworks/*` with mismatched `idea` and `storefrontCopy` keys |
| `src/features/funnelworks/FunnelConceptView.tsx` | 80 | `FunnelConceptView` | Legacy concept intake form used by `DashboardView.tsx:297` |
| `src/features/funnelworks/carouselExport.ts` | 90 | `renderCarouselSlide` (L31), `downloadSlidePng` (L77) | Client-side 1080×1350 HTML5 Canvas PNG renderer for 7 carousel slides |
| `src/features/funnelworks/carouselZip.ts` | 139 | `makeZip` (L24), `downloadCarouselZip` (L43), `downloadCompanionPostsTxt` (L57), `downloadStorefrontTxt` (L82), `downloadCompleteProductWorksZip` (L110) | Browser-native ZIP builder and TXT exporters for FunnelWorks packages |
| `src/features/funnelworks/playbookExport.ts` | 97 | `generatePlaybookPdfBytes` (L49), `downloadPlaybookPdf` (L89) | Client-side Canvas JPEG-to-PDF 1.4 exporter for 2-page playbooks |
| `src/features/funnelworks/types.ts` | 55 | `FunnelPackage`, `CarouselSlide`, `PlaybookPage`, `StorefrontKit` | Legacy FunnelWorks types |
| `src/components/DashboardView.tsx` | 842 | L73–123 (`loadSavedFunnels`, `generateFunnel`), L185–196 (`creatorAppsList` card), L276–470 (Surface 3 UI), L504 (`onOpenProductWorksStudio`) | Mounts both `ContentPaysUsUnifiedWorkspace` AND Surface 3 ("Original Studio" FunnelWorks UI with unsaved local-only edits) |
| `src/components/contentpaysus/ContentPaysUsUnifiedWorkspace.tsx` | 1,169 | L648–653 | Mounts `<ProductWorksStudio />` when `activeAppObj.id === "productworks"` |
| `src/data/contentPaysUsRegistry.ts` | 680 | L207–231 | App registry metadata (currently `availability: "In Development"`, `externalLink: "/productworks"`) |
| `src/components/contentpaysus/ContentPaysUsAppDetail.tsx` | 187 | L15–160 | Public `/productworks` detail page rendering registry availability note |

### E. Configuration & Test Files
| File Path | Lines | Purpose |
|---|---:|---|
| `firestore.rules` | 462 | Security rules: `users/{uid}` (L12–13), `productworks_*` (L430–459) |
| `firestore.indexes.json` | 134 | 4 composite indexes for `productworks_jobs`, `productworks_versions`, `productworks_exports` |
| `firebase.json` | 58 | Hosting rewrites (points `/api/**` to `ais-dev-*`), Firestore rules (missing `indexes` key!) |
| `firebase-applet-config.json` | 12 | Firebase project `studio-6594275665-9cb0f` and named DB ID |
| `.env.example` | ~45 | Documents `GEMINI_API_KEY`, Stripe vars, `PRODUCTWORKS_WORKER_SECRET`, `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` (missing 5 Cloud Tasks vars!) |
| `tests/productworks.test.ts` | 2,133 | 27 tests (in-memory mock Firestore + mock AI provider) |
| `tests/funnelworksValidation.test.ts` | — | 4 unit tests for `validateFunnelPackage` |
| `tests/funnelworksZip.test.ts` | — | 2 unit tests for `makeZip` |

---

## 5. Feature Completion Matrix

Status legend: `COMPLETE` (implemented and verified end-to-end) · `PARTIAL` (implemented with significant gaps or split across disconnected surfaces) · `BROKEN` (confirmed nonfunctional defect) · `MISSING` (not implemented) · `UNVERIFIED` (code exists, passes mocks, but unverified against live Gemini/Firestore/Cloud Run).

| # | Capability | Status | System | Evidence & Notes |
|---|---|---|---|---|
| 1 | **Product Creation Entry & Concept Input** | `PARTIAL` | Both | System A (`IdeaStageView.tsx`) has full guided Idea + Voice + Source Notes + Knowledge intake. System B has two redundant intake forms (`ProductWorksEnhancedPanel.tsx` is **BROKEN**; `FunnelConceptView.tsx` works on schema). Public registry still marks app `"In Development"`. |
| 2 | **Guided AI Digital Product Studio (Idea → Strategy → Blueprint → Create → Finish)** | `UNVERIFIED` | System A | Full 5-stage UI + backend routes + planning cache implemented and pass 27 mocked tests, but live Gemini/Firestore execution is unverified and `ProductWorksStudio.tsx` silently swallows load & polling errors. |
| 3 | **7-Slide Carousel Generation & Preview** | `BROKEN` / `PARTIAL` | System B | **BROKEN** in `ProductWorksEnhancedPanel.tsx:138–150` (HTTP 400 schema mismatch `idea` vs `source`). Implemented in Surface 3 (`DashboardView.tsx:276–385`), but unverified live and completely disconnected from System A products. |
| 4 | **7-Slide PNG & ZIP Carousel Export** | `PARTIAL` | System B | Implemented in `carouselExport.ts` & `carouselZip.ts` (`makeZip` passes 2 unit tests) and wired in Surface 3 (`DashboardView.tsx:338, 378`), but **MISSING** in Surface 2 (`ProductWorksEnhancedPanel.tsx`) and System A (`ProductWorksStudio`). |
| 5 | **2-Page PDF Playbook Generation & Export** | `BROKEN` / `PARTIAL` | System B | **BROKEN** via Surface 2 (`ProductWorksEnhancedPanel`). Surface 3 (`playbookExport.ts`) renders Canvas JPEG-wrapped PDF (non-selectable text, hard `slice(0, 42)`/`y > 1550` truncation, and editor only edits title/subtitle, not page blocks). |
| 6 | **Long-Form Digital Products (Guide, eBook, Workbook, Playbook, Framework, Prompt Library, Course)** | `UNVERIFIED` | System A | Full format registry (`src/types/productworks.ts`), multi-stage section generation, and deterministic validation exist and pass mocked tests; live Gemini generation and Cloud Run durability unverified. |
| 7 | **Server-Side PDF, DOCX, Markdown & JSON Export** | `UNVERIFIED` (code complete) | System A | `server/productworksExportService.ts` generates standards-compliant vector PDF 1.4 (two-pass TOC), OOXML `.docx` (`core.xml`, `tblGrid`, footer pages), `.md`, `.json`, pinned to immutable versions with SHA-256 verification. Passes mocked tests; requires real Word/Docs/Acrobat visual QA. |
| 8 | **Companion Social Posts (Threads, X, LinkedIn)** | `BROKEN` / `PARTIAL` | System B | Generated only by System B (`/api/funnelworks/generate`), broken in Surface 2, editable in Surface 3 without saving to DB; System A does not generate X/LinkedIn companion posts. |
| 9 | **Promotional Post Generation (5 Auto-Promo Drafts) & ThreadsWorks Content Library Transfer** | `PARTIAL` | Both | System A (`handoffProductToEcosystem("threadsworks")` at `productworksService.ts:4811–4867`) creates 1 structured draft in `posts` (never auto-publishes). System B (`/promote` + `/transfer-promo-to-library`) generates 5 drafts and transfers to `posts`, but is only exposed in broken Surface 2 (missing from Surface 3). |
| 10 | **Storefront Launch Kit & Checkout Copy** | `BROKEN` / `PARTIAL` | System B | Surface 2 (`ProductWorksEnhancedPanel.tsx:189`) sends `storefrontCopy` instead of `storefront`, silently losing edits; Surface 3 edits storefront fields in memory only (no Save to Firestore). System A creates a draft `store_listings` record (`productworksService.ts:4869–4916`) without AI checkout copy or price suggestion. |
| 11 | **CTA Keyword & Offer / Funnel / Delivery Handoffs** | `PARTIAL` | Both | CTA keyword exists only in System B (`storefront.ctaKeyword`). System A supports draft-only handoffs to `threadsworks`, `storeworks`, `deliveryworks`, `offerworks`, and `funnelworks` (`productworksService.ts:4768–5005`). |
| 12 | **In-App Product Editing (Blocks, Lock/Unlock, Undo/Redo, AI Revise)** | `PARTIAL` / `UNVERIFIED` | System A vs B | System A (`ProductWorksEditorWorkspace.tsx`) has a rich block editor, block locking, undo/redo, debounced autosave, AI Revise with preview, and Design tab. Surface 3 (`DashboardView.tsx:354–462`) mutates local React state **with zero persistence to Firestore**. |
| 13 | **Saving, Reopening & Project History** | `PARTIAL` | Both | System A persists projects, products, versions, exports, and drafts (`MyProductsView.tsx`), with version snapshot + restore. System B (`DashboardView.tsx`) requires manual click of "Load saved products" dropdown and has no edit-save button. |
| 14 | **Reusable Knowledge Library & Shared Intelligence** | `UNVERIFIED` | System A | `productworks_knowledge` CRUD + owner-scoped approval + Shared Brain sync (`syncCompletedProductToSharedBrain`) implemented and pass mocked tests; live Firestore behavior unverified. |
| 15 | **Error Recovery, Stale-Job Detection & Safe Retries** | `PARTIAL` | System A | Backend has lease fencing, heartbeat, 30s sweep, checkpoint resume, and no-double-charge retry (`productworksService.ts:2672–2820, 3926–4091`). Frontend polling (`ProductWorksStudio.tsx:314–340`) **silently swallows poll errors**, breaking recovery UX when requests fail. System B has **zero** recovery/retry. |
| 16 | **Free / Pro Subscription Access Controls** | `BROKEN` | Both | **Divergent rules & security bug:** System A = 1 free/month + `app-productworks` (`$9/mo`) or `contentpaysbundle`; System B = 1 free lifetime + *any* Stripe subscription OR **client-writable `users/{uid}.isPro` bypass**. |
| 17 | **Dedicated ProductWorks Checkout Integration** | `PARTIAL` | System A | `startProductWorksCheckout` calls `/api/billing/checkout` for `app-productworks` (`$9/mo`), which requires `STRIPE_APP_PRODUCTWORKS_PRICE_ID` (currently unconfigured in sandbox; verified via unit tests only). |
| 18 | **Production Availability & Navigation Consistency** | `BROKEN` | Platform | `contentPaysUsRegistry.ts:214` says `"In Development"` while `billingRegistry.ts:129` marks `app-productworks` `"available"` and shows live `$9/mo` upgrade CTAs. Three separate ProductWorks UIs confuse users. |

---

## 6. Loading Error Diagnosis (P0 Deep Dive)

### End-to-End Trace: System A (`ProductWorksStudio` → `/api/productworks/*`)
1. **Workspace Initialization (`ProductWorksStudio.tsx:235–295`):**
   - Calls 5 endpoints in `Promise.all`: `/status`, `/products`, `/projects`, `/context`, `/knowledge`.
   - **Defect:** Every call ends in `.catch(() => null)` or `.catch(() => ({ success: true, products: [] }))` (`L239–244`). If Firebase Auth isn't ready, `/api/**` returns 404/500, or Admin SDK hits Firestore `PERMISSION_DENIED`, the UI **silently renders empty state with `entitlement = null`** and zero diagnostic alert.
2. **Idea → Strategy → Blueprint (`ProductWorksStudio.tsx:425–540` → `productworksRoutes.ts:183–275`):**
   - Calls `POST /api/productworks/strategy` and `POST /api/productworks/blueprint`.
   - Synchronous Gemini calls via `GeminiProductWorksAiProvider.generateJson()` (`productworksService.ts:603–671`) using `PRODUCTWORKS_MODEL` (default `"gemini-4-hydrogen"`, `L118`) with `PRODUCTWORKS_AI_CALL_TIMEOUT_MS = 55_000` (`L82`).
   - **Risk:** Installed `@google/genai` is `2.9.0` (older than `>= 2.29.1`). If `gemini-4-hydrogen` fails with 404/400 on the deployed key, `geminiClient.ts:156–315` spends Attempt 1 + 350–550ms backoff failing over to `gemini-2.5-flash` (stripping `thinkingLevel`), exhausting `MAX_TOTAL_RETRY_BUDGET = 2` so any transient 429/503 on the fallback immediately errors out.
3. **Product Generation Submission (`POST /api/productworks/generate`, `productworksRoutes.ts:310–357` → `productworksService.ts:2858–3169`):**
   - Validates input & approved blueprint, checks idempotency, atomically reserves entitlement in `productworks_usage/{uid}`, checks abuse rate limit, writes `project` + `product` + `job` (`status: "queued"`), dispatches via `dispatchJobExecution()`, and returns **HTTP 202**.
   - **CONFIRMED P0 ARCHITECTURE GAP (`productworksService.ts:227–257, 321–341`):** `dispatchProductWorksTask()` requires **6 env vars** (`PRODUCTWORKS_TASKS_PROJECT`, `PRODUCTWORKS_TASKS_REGION`, `PRODUCTWORKS_TASKS_QUEUE`, `PRODUCTWORKS_WORKER_BASE_URL`, `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`, `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL`/`AUTHORIZED_SERVICE_ACCOUNT_EMAIL`). If **even one** is absent, it returns `false` and runs `setImmediate(() => executeProductGenerationJob(...))` (`inline_fallback`).
   - **Cloud Run Failure Mode:** On Cloud Run with default request-based CPU allocation, once HTTP 202 is flushed to the client, the container's CPU is throttled/frozen or the instance scales down—leaving the job **frozen mid-stage** (`queued`, `extracting`, `planning`, or `generating`) until `PRODUCTWORKS_QUEUED_STALE_MS` (45s) or `PRODUCTWORKS_LEASE_MS` (180s) expires!
4. **Frontend Polling Loop (`ProductWorksStudio.tsx:305–348`):**
   - Polls `GET /api/productworks/jobs/:jobId` every `2,200 ms`.
   - **CONFIRMED P0 BUG (`ProductWorksStudio.tsx:337–339`):**
     ```ts
     } catch {
       // Keep polling on transient network blips
     }
     ```
     If `/api/productworks/jobs/:id` fails with 401 (expired ID token), 403, 404, 500, 502/504, or malformed HTML proxy error, the error is **silently discarded forever**. There is no consecutive-error counter, no max polling duration, and no user-facing error banner—resulting in a **permanent loading spinner**.
   - Even when the job finishes with `status === "ready_for_review"`, `L330` calls `fetchProductDocument(res.job.productId).catch(() => null)`—if loading the document fails, polling stops and the user stays stuck on Stage 4 with no error shown!

### End-to-End Trace: System B (Launch Kit & Original Studio → `/api/funnelworks/*`)
1. **Surface 2 (`ProductWorksEnhancedPanel.tsx:138–150` → `server/funnelworksRoutes.ts:198–209`):**
   - **CONFIRMED 100% DETERMINISTIC P0 BUG:**
     - Client sends: `{ sourceMode: "idea", idea: topic.trim(), targetAudience, goal, theme, creatorBrand }`.
     - Server reads (`funnelworksRoutes.ts:204–209`):
       ```ts
       const concept = req.body?.concept || req.body || {};
       const source = String(concept.source || concept.topic || concept.title || "").trim();
       if (!source) {
         return res.status(400).json({ error: "A product topic or source idea is required." });
       }
       ```
     - Because `concept.idea` is **never checked**, every generation click in the Launch Kit tab fails immediately with **HTTP 400**.
2. **Surface 3 (`DashboardView.tsx:95–123` → `server/funnelworksRoutes.ts:198–335`):**
   - Sends `{ concept: { source, audience, outcome, title, creatorBrand, goal, theme } }`.
   - **CONFIRMED P0/P1 RELIABILITY BUGS:**
     - `funnelworksRoutes.ts:255–265` calls `callGenerateContentWithRetry` with **no `timeoutMs`** and **no `strictContentGeneration: true`**.
     - If Gemini hits quota/auth error, `geminiClient.ts:290–303` returns a **simulated Threads post JSON** (`{ isSimulated: true, text: "{\"title\":\"Simulated Content Strategy\"...}" }`), which `funnelworksRoutes.ts` attempts to validate as a 7-slide FunnelPackage, failing with a misleading HTTP 500 (`"Generated package failed validation: ..."`).
     - If Gemini takes >60s (Firebase Hosting rewrite timeout is 60s), Firebase Hosting returns **HTTP 504 HTML**, causing `await response.json()` (`DashboardView.tsx:111`) to throw `SyntaxError: Unexpected token '<'`—displayed to the user as an opaque loading/parse error!

### Summary of Confirmed vs. Unverified Root Causes
| Cause | Status | Exact Location |
|---|---|---|
| Launch Kit sends `idea` instead of `source`/`topic` (100% HTTP 400) | **CONFIRMED IN CODE** | `ProductWorksEnhancedPanel.tsx:143` vs `funnelworksRoutes.ts:205` |
| Studio initial fetch & 2.2s job poller silently swallow all errors (infinite spinner) | **CONFIRMED IN CODE** | `ProductWorksStudio.tsx:238–244, 314–340` |
| Cloud Tasks requires 6 env vars (0 set in runtime, 4 undocumented); `setImmediate` fallback vulnerable to Cloud Run CPU throttling | **CONFIRMED IN CODE** | `productworksService.ts:227–257, 321–341`; `.env.example:42–43` |
| `@google/genai@2.9.0` installed vs `gemini-4-hydrogen` default (`>= 2.29.1` required); 2-attempt budget exhausted by primary 404 | **CONFIRMED IN CODE** | `package.json:18`; `node_modules/@google/genai/package.json`; `productworksService.ts:118`; `geminiClient.ts:160` |
| `funnelworksRoutes.ts` lacks `timeoutMs`, lacks `strictContentGeneration: true`, and `DashboardView.tsx` calls `response.json()` without checking content-type | **CONFIRMED IN CODE** | `funnelworksRoutes.ts:255–265`; `DashboardView.tsx:111` |
| `firebase.json` points `/api/**` to `ais-dev-*` (`us-west2`) & omits `firestore.indexes.json` | **CONFIRMED IN CODE** | `firebase.json:2–5, 47–53` |
| Deployed Cloud Run runtime `GEMINI_API_KEY`, ADC Firestore IAM (`7 PERMISSION_DENIED`), or live 5xx logs | **UNVERIFIED (MISSING LIVE LOGS)** | Requires inspection of Cloud Run Logs Explorer for `ais-dev-wqabw2zr6tsvgudvy34ugu` / prod service |

### Minimum Viable Repair to Unblock Generation
1. Upgrade `@google/genai` to `>= 2.29.1` and verify `GEMINI_API_KEY` + active model (`PRODUCTWORKS_MODEL` / `FUNNELWORKS_MODEL`) against live API (or set a verified stable default model with healthy fallback).
2. Fix `ProductWorksStudio.tsx` initial load error reporting and add a consecutive-error circuit breaker + visible retry/error state to the job poller (`L238–244, 314–348`).
3. Fix `funnelworksRoutes.ts:205` (`concept.idea` support, `strictContentGeneration: true`, `timeoutMs: 45_000`) and `ProductWorksEnhancedPanel.tsx:189` (`storefront` key) + safe non-JSON error parsing in `DashboardView.tsx:111`.
4. Configure all 6 Cloud Tasks + OIDC env vars on Cloud Run (or enable `no-cpu-throttling` on the worker Cloud Run service) and add `"indexes": "firestore.indexes.json"` to `firebase.json`.

### How to Verify the Repair
- Trigger a live authenticated `POST /api/productworks/strategy` → `POST /api/productworks/blueprint` → `POST /api/productworks/generate` against the deployed Cloud Run service, disconnect the browser mid-job, reconnect after 30s, confirm `dispatchMode === "cloud_tasks"` (or completed sections checkpointed in Firestore), confirm `status === "ready_for_review"`, and download verified PDF + DOCX.
- Trigger `POST /api/funnelworks/generate` from both Surface 2 and Surface 3 with an authenticated test account and verify HTTP 200, valid 7 slides + 2-page playbook, and persisted edits after reload.

---

## 7. AI Generation Architecture

| Dimension | System A (`productworksService.ts`) | System B (`funnelworksRoutes.ts`) |
|---|---|---|
| **Default Model** | `PRODUCTWORKS_MODEL \|\| GEMINI_MODEL \|\| "gemini-4-hydrogen"` (`L116–119`) | `FUNNELWORKS_MODEL \|\| "gemini-4-hydrogen"` (`L256, L394`) |
| **SDK Package** | `@google/genai` declared `^2.4.0`, **installed `2.9.0`** (below `>= 2.29.1` required for Gemini 4 / 3.8) | Same (`@google/genai@2.9.0`) |
| **Failover Routing** | `geminiClient.ts` → `routeModel`: `gemini-4-hydrogen` → `gemini-2.5-flash` (strips `thinkingLevel` on 2.5 fallback, `L173–186`). Max 2 total attempts (`MAX_TOTAL_RETRY_BUDGET = 2`). | Same gateway, **but omits `strictContentGeneration: true`** (`L255`) → falls back to simulated Threads post JSON on quota/auth error! |
| **Pipeline Topology** | **Multi-stage sequential async job:** Strategy (optional pre-gen) → Blueprint (optional pre-gen) → Stage 1 Knowledge Extraction → Stage 2 Blueprint (skipped if approved) → Stage 3 Per-Section Content Generation (sequential, checkpointed after every section) → Stage 4 Deterministic Validation → Stage 5 Shared Brain Sync. | **Single monolithic synchronous HTTP call** generating 7 slides + 2-page playbook + 3 social posts + storefront kit in one JSON blob. Separate call for 5 promo posts (`/promote`). |
| **System Instructions & Prompt Safety** | Explicit JSON schemas in system prompt; user inputs wrapped in `<untrusted_user_source>` (`wrapUntrustedUserSource`, `L679–684`); anti-hallucination rules against fake stats/guarantees. | Single prompt string (`buildFunnelPrompt`, `L56–72`) interpolates raw user input directly with **no untrusted-input delimiter**. |
| **JSON Parsing & Validation** | `responseMimeType: "application/json"`, code-fence stripping, trailing-comma & control-char deterministic repair (`parseProductWorksJson`, `L583–601`), minimum block/word check (`>=2 blocks, >=60 words`), placeholder rejection, 8-dimension deterministic quality score (`L2039–2300`). | `responseMimeType: "application/json"`, simple regex `extractJson` (`L74–83`), no trailing-comma repair, structural check via `validateFunnelPackage` (`funnelworksValidation.ts`). |
| **Timeouts & Retries** | `PRODUCTWORKS_AI_CALL_TIMEOUT_MS = 55_000` per call; up to 2 attempts per section (`MAX_SECTION_ATTEMPTS = 2`, downgrading thinking `MEDIUM → LOW` on retry, `L3551–3585`). | **No timeout passed to `callGenerateContentWithRetry`!** Zero retries on malformed JSON or validation failure. |
| **Token Limits & Cost Telemetry** | `strictContentGeneration: true` skips `applyTokenLimits`; aggregates input/output/thoughts/cached tokens and estimated USD cost on `ProductJob.costTelemetry` (`$0.30/1M in, $2.50/1M out, $0.075/1M cached`, `L347–349`). Typical 6-section guide = 8–9 AI calls (~$0.03–$0.12 est. depending on model pricing). | **No per-project cost telemetry stored** (only global in-memory gateway telemetry). 1 call per kit + 1 call per `/promote` (~$0.01–$0.03 est.). |
| **Persistence & Recovery** | Durable Firestore checkpoint after Knowledge, Blueprint, and **each section**; lease fencing (`leaseToken`), 45s heartbeat, 180s lease TTL, 30s sweep (`server.ts:12798`), resume without duplicating completed sections or double-charging entitlements. | Persists **only after entire generation succeeds** (`funnelworksRoutes.ts:302`). Any failure loses all work; no recovery. |

### Architectural Recommendation
**Retire System B's separate monolithic generation pipeline** and fold the **Quick-Launch Kit** (7-slide carousel + 2-page PDF playbook + companion posts + storefront copy) into **System A's durable job engine** as a first-class ProductWorks format/asset generator (or post-generation "Launch Kit" derivative of any saved ProductWorks product). Upgrade `@google/genai` to the latest `>= 2.29.1`, enforce `strictContentGeneration: true` and explicit timeouts everywhere, and ensure the default model is verified live against the project's API key.

---

## 8. API Endpoint Documentation

### A. System A — ProductWorks User API (`/api/productworks`, `server/productworksRoutes.ts:128–590`)
All endpoints require `Authorization: Bearer <Firebase ID Token>` (`resolveAuthenticatedUser`, L58–74). Unauthenticated requests return `401 {"error":"Authentication required to access ProductWorks."}` (verified live).

| Method | Path | Handler Lines | Status Codes | Purpose |
|---|---|---:|---|---|
| `GET` | `/api/productworks/status` | L142–150 | 200, 401, 500 | Returns entitlement tier (`free`/`pro`/`bundle`), monthly usage, daily limits, `activeJobId` |
| `GET` | `/api/productworks/context` | L152–161 | 200, 401, 500 | Returns creator/business Shared Intelligence summary + approved reusable knowledge |
| `POST` | `/api/productworks/draft` | L163–181 | 200, 400, 401, 403, 500 | Creates or updates a guided draft project (no generation credit consumed) |
| `POST` | `/api/productworks/strategy` | L183–226 | 200, 400, 401, 403, 429, 500 | Generates or returns cached `ProductStrategy` recommendation (planning rate-limited, no credit consumed) |
| `POST` | `/api/productworks/blueprint` | L228–275 | 200, 400, 401, 403, 429, 500 | Generates or returns cached `ProductBlueprint` outline (planning rate-limited, no credit consumed) |
| `GET` | `/api/productworks/projects` | L277–285 | 200, 401, 500 | Lists up to 50 non-archived user projects sorted by `updatedAt DESC` |
| `POST` | `/api/productworks/projects` | L287–296 | 201, 400, 401, 500 | Creates a new draft project |
| `PATCH` | `/api/productworks/projects/:projectId` | L298–308 | 200, 400, 401, 403, 404, 500 | Updates draft project metadata |
| `DELETE` | `/api/productworks/projects/:projectId` | L310–318 | 200, 401, 403, 404, 500 | Soft-archives project (`status: "archived"`) |
| `POST` | `/api/productworks/generate` | L320–357 | **202**, 400, 401, 402, 403, 429, 500 | Atomically reserves entitlement, creates durable job, dispatches Cloud Task or inline fallback |
| `GET` | `/api/productworks/jobs/:jobId` | L359–368 | 200, 401, 403, 404, 500 | Returns durable job progress + `stale` & `recoverySuggested` flags |
| `POST` | `/api/productworks/jobs/:jobId/retry` | L370–387 | **202**, 401, 403, 404, 409, 500 | Resumes/retries incomplete, failed, stale, or cancelled job without double-charging |
| `POST` | `/api/productworks/jobs/:jobId/cancel` | L389–398 | 200, 401, 403, 404, 500 | Marks job cancelled and releases unused entitlement reservation |
| `GET` | `/api/productworks/products` | L400–408 | 200, 401, 500 | Lists up to 50 user `ProductDocument` records |
| `GET` | `/api/productworks/products/:productId` | L410–419 | 200, 401, 403, 404, 500 | Fetches full `ProductDocument` (owner-verified) |
| `POST` | `/api/productworks/products/:productId/retry` | L421–441 | **202**, 401, 403, 404, 500 | Resolves latest job server-side and resumes/recovers product generation |
| `POST` | `/api/productworks/products/:productId/sync-brain` | L443–458 | 200, 401, 403, 404, 500 | Retries deduplicated Shared Brain synchronization for a completed product |
| `PATCH` | `/api/productworks/products/:productId` | L460–470 | 200, 400, 401, 403, 404, 500 | Updates metadata, theme, section order, add/delete section, optional checkpoint |
| `PATCH` | `/api/productworks/products/:productId/sections/:sectionId` | L472–486 | 200, 400, 401, 403, 404, 500 | Saves edited section blocks/title/summary, optional checkpoint |
| `POST` | `/api/productworks/products/:productId/revise` | L488–501 | 200, 400, 401, 403, 404, 409, 429, 500 | Targeted AI revision (preview or apply) strictly preserving locked blocks |
| `POST` | `/api/productworks/products/:productId/validate` | L503–513 | 200, 401, 403, 404, 500 | Runs 8-dimension deterministic quality validation and persists report |
| `GET` | `/api/productworks/products/:productId/versions` | L515–524 | 200, 401, 403, 404, 500 | Lists up to 30 immutable version snapshots |
| `POST` | `/api/productworks/products/:productId/restore` | L526–538 | 200, 400, 401, 403, 404, 500 | Backs up current state and restores selected version |
| `GET` | `/api/productworks/products/:productId/exports` | L540–549 | 200, 401, 403, 404, 500 | Lists up to 25 export metadata records |
| `POST` | `/api/productworks/products/:productId/exports` | L551–566 | 201, 400, 401, 403, 404, 429, 500 | Generates verified export (`pdf`/`docx`/`markdown`/`json`) pinned to immutable version |
| `GET` | `/api/productworks/exports/:exportId/download` | L568–585 | 200, 401, 403, 404, 409, 500 | Re-renders pinned immutable version, verifies SHA-256, streams private binary download |
| `POST` | `/api/productworks/products/:productId/handoff` | L587–599 | 201, 400, 401, 403, 404, 409, 500 | Creates draft-only asset in `threadsworks`, `storeworks`, `deliveryworks`, `offerworks`, or `funnelworks` |
| `GET` | `/api/productworks/knowledge` | L601–608 | 200, 401, 500 | Lists owner's saved knowledge units |
| `POST` | `/api/productworks/products/:productId/knowledge` | L610–618 | 201, 401, 403, 404, 500 | Extracts & deduplicates product knowledge units into Knowledge Library (pending approval) |
| `PATCH` | `/api/productworks/knowledge/:id` | L620–631 | 200, 400, 401, 403, 404, 500 | Approves or revokes a saved knowledge unit for reuse |

### B. System A — Internal Worker API (`/api/productworks/worker`, `server/productworksRoutes.ts:635–682`)
Requires either valid Google OIDC Bearer JWT (matching `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` + `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`) OR timing-safe `x-productworks-worker-secret` header (`PRODUCTWORKS_WORKER_SECRET`). Verified live returning `401 {"error":"Unauthorized worker invocation."}` without credentials.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/productworks/worker/sweep` | Scans & recovers up to `maxJobs` (default 5, max 20) queued or lease-expired jobs synchronously |
| `POST` | `/api/productworks/worker/run/:jobId` | Claims and executes a single durable generation job (Cloud Tasks HTTP target) |

### C. System B — Legacy FunnelWorks API (`/api/funnelworks`, `server/funnelworksRoutes.ts:41–527`)
Requires Firebase Auth Bearer ID token (`requireCaller`, L27–38). Verified live returning `401 {"error":"Sign in to access ProductWorks."}`.

| Method | Path | Handler Lines | Known Issues |
|---|---|---:|---|
| `GET` | `/api/funnelworks/status` | L105–119 | Uses vulnerable `checkFunnelPro` & lifetime free count |
| `GET` | `/api/funnelworks/projects` | L121–137 | Lists up to 25 projects from `funnelworks_projects/{uid}/projects` |
| `PUT` | `/api/funnelworks/projects/:id` | L140–196 | **BUG:** Reads `body.storefront`, ignoring `ProductWorksEnhancedPanel`'s `storefrontCopy` |
| `POST` | `/api/funnelworks/generate` | L198–335 | **P0 BUG:** Ignores `concept.idea`; no `timeoutMs`; no `strictContentGeneration: true`; non-atomic usage check; leaks `err.message` on 500 |
| `POST` | `/api/funnelworks/projects/:id/promote` | L338–425 | Generates 5 promo drafts; no timeout, no rate limit, omits `strictContentGeneration: true` |
| `POST` | `/api/funnelworks/projects/:id/transfer-promo-to-library` | L428–503 | Transfers generated promo drafts into `posts` collection as editable drafts |
| `DELETE` | `/api/funnelworks/projects/:id` | L506–524 | Hard-deletes a FunnelWorks project |

---

## 9. Database Schemas

### Named Database Compatibility
- **Config (`firebase-applet-config.json`):** Project `studio-6594275665-9cb0f`, database `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`.
- **Server (`server/firebaseAdmin.ts:25–29`, `server.ts:343`):** Explicitly calls `getFirestore(adminApp, databaseId)` — correctly targets the named database rather than `(default)`.
- **Firebase CLI (`firebase.json:2–5`):** Declares `"database": "ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d"` and `"rules": "firestore.rules"`, **but OMITS `"indexes": "firestore.indexes.json"`**!

### Collections & Schemas

| Collection | Key Fields | Ownership Field | Firestore Rules (`firestore.rules`) |
|---|---|---|---|
| `productworks_projects/{projectId}` | `id`, `ownerId`, `businessId`, `title`, `idea`, `sourceNotes`, `format`, `workflowStage`, `strategy`, `approvedStrategy`, `approvedBlueprint`, `selectedKnowledgeIds`, `preferences`, `activeProductId`, `latestJobId`, `status`, `createdAt`, `updatedAt` | `ownerId` | Owner read, `write: if false` (L433–436) |
| `productworks_products/{productId}` | `id`, `projectId`, `ownerId`, `title`, `subtitle`, `format`, `status`, `currentVersion`, `blueprint`, `knowledgeUnits[]`, `sections[]` (nested `blocks[]`), `theme`, `validationReport`, `latestJobId`, `sharedBrainSyncedAt`, `sharedBrainSyncError`, `totalWordCount` | `ownerId` | Owner read, `write: if false` (L437–440) |
| `productworks_versions/{versionId}` | `id`, `productId`, `ownerId`, `versionNumber`, `label`, `reason`, `contentHash` (SHA-256), `snapshot` (`title`, `subtitle`, `theme`, `sections`), `createdAt` | `ownerId` | Owner read, `write: if false` (L441–444) |
| `productworks_jobs/{jobId}` | `id`, `ownerId`, `projectId`, `productId`, `idempotencyKey`, `status`, `progressPercent`, `totalSections`, `completedSections`, `failedSections`, `sectionStates[]`, `workerInstanceId`, `leaseToken`, `leaseExpiresAt`, `lastHeartbeatAt`, `dispatchMode`, `cancelRequested`, `entitlementCharged`, `costTelemetry`, `sharedBrainSyncStatus`, `errorCode`, `errorMessage` | `ownerId` | Owner read, `write: if false` (L445–448) |
| `productworks_exports/{exportId}` | `id`, `productId`, `projectId`, `ownerId`, `versionId`, `versionNumber`, `contentHash`, `format`, `filename`, `mimeType`, `sizeBytes`, `sha256`, `verified`, `pageCount`, `warnings[]`, `createdAt` | `ownerId` | Owner read, `write: if false` (L449–452) |
| `productworks_usage/{userId}` | `userId`, `completedCount`, `monthlyUsage` map (`YYYY-MM`), `activeReservation` (`jobId`, `expiresAt`), `chargedJobIds[]`, `dailyDate`, `dailyGenerations`, `dailyRevisions`, `dailyExports`, `dailyPlanningCalls`, `hourlyWindowStart`, `hourlyGenerations` | Doc ID = `userId` | Owner read, `write: if false` (L453–456) |
| `productworks_events/{eventId}` | `userId`, `eventName`, `metadata` (sanitized non-PII), `createdAt` | `userId` | `read, write: if false` (L457–459) |
| `productworks_knowledge/{sha256Id}` | `id`, `ownerId`, `businessId`, `sourceProjectId`, `type`, `content`, `provenance`, `confidence`, `approvalStatus` (`pending`/`approved`) | `ownerId` | `read, write: if false` (L430–432) |
| `funnelworks_projects/{uid}/projects/{id}` | `id`, `userId`, `createdAt`, `updatedAt`, `sourceTopic`, `goal`, `theme`, `slides[7]`, `companionPosts`, `playbook`, `storefront`, `promoPosts[]` | Subcollection under `{uid}` | Implicit default deny (server-only) |
| `funnelworks_usage/{uid}` | `completed: boolean`, `completedAt`, `projectId` | Doc ID = `uid` | Implicit default deny (server-only) |
| **Handoff Targets:** `posts`, `store_listings`, `delivery_items`, `ecosystem_assets`, `intelligence_contributions` | Written by `handoffProductToEcosystem` (`productworksService.ts:4826–4989`), `transfer-promo-to-library` (`funnelworksRoutes.ts:465`), and `syncCompletedProductToSharedBrain` (`productworksService.ts:2579`). All created strictly with `status: "draft"`, `isPublished: false`. | `userId` | Verified owner-scoped rules in `firestore.rules` |

### Index Audit (`firestore.indexes.json`)
- **Defined Indexes (4 ProductWorks indexes):**
  1. `productworks_jobs`: `(ownerId ASC, idempotencyKey ASC)`
  2. `productworks_jobs`: `(status ASC, leaseExpiresAt ASC)`
  3. `productworks_versions`: `(productId ASC, ownerId ASC, createdAt DESC)`
  4. `productworks_exports`: `(productId ASC, ownerId ASC, createdAt DESC)`
- **Query Audit:** All current queries in `productworksService.ts` intentionally avoid `orderBy` after `where` (sorting in-memory after `.limit()`), so they do not immediately throw `FAILED_PRECONDITION` for missing indexes. **However:**
  - `listUserProducts` (`L4230`) and `listUserProjects` (`L4138`) do `.where("ownerId", "==", ownerId).limit(50)` **without `orderBy("updatedAt", "desc")`** — once a power user creates >50 products/projects, Firestore returns an arbitrary 50 documents and **newly created products can silently disappear from "My Products"!**
  - `firebase.json` is missing `"indexes": "firestore.indexes.json"`, so even the 4 existing composite indexes are not deployed automatically by Firebase CLI.

---

## 10. Security Findings

| Severity | Finding | Exact Evidence | Risk & Remediation |
|---|---|---|---|
| **CRITICAL (P0/P1)** | **Client-Writable Pro Privilege Escalation in FunnelWorks** | `firestore.rules:12–13` allows `allow read, write: if canAccessUser(userId)` on `users/{userId}`; `server/funnelworksUsageService.ts:30–34` grants Pro access if `userDoc.data().isPro === true \|\| subscriptionActive === true \|\| subscriptionStatus === "active"`. | Any signed-in free user can write `{ isPro: true }` to their own `users/{uid}` doc via client SDK and bypass FunnelWorks payment gating indefinitely. **Fix:** Remove `users/{uid}` reads from `checkFunnelPro` and route exclusively through `getProductWorksEntitlementStatus` / `getUserEntitlements` (server-owned Stripe collections). Restrict `users/{uid}` write rules to forbid billing/role fields. |
| **HIGH (P1)** | **Non-Atomic Usage Check & Zero Rate Limiting on `/api/funnelworks/*`** | `server/funnelworksRoutes.ts:212–217, 307` checks `canUseFreeFunnel` before Gemini call and writes `completed: true` after; zero rate limiter, zero idempotency key. | Concurrent requests from a Free user bypass the 1-generation limit, and a Pro user (or attacker) can spam unlimited Gemini calls without hourly/daily caps. **Fix:** Add atomic transaction reservation + per-user rate limiting or consolidate into System A. |
| **HIGH (P1)** | **Prompt Injection Surface & Error Information Leakage in `/api/funnelworks/*`** | `server/funnelworksRoutes.ts:56–72` interpolates raw `source`/`audience`/`outcome` without `<untrusted_user_source>` boundaries; `L331` returns raw `err.message` on HTTP 500. | Untrusted user text can hijack JSON generation; internal SDK/Firestore errors can leak to clients. **Fix:** Wrap user inputs with `wrapUntrustedUserSource` and mask 500 errors like `productworksRoutes.ts:121`. |
| **MEDIUM (P1)** | **Unverified Worker Auth Configuration in Production** | `server/productworksRoutes.ts:503–588` implements solid OIDC JWT + timing-safe secret auth (`PRODUCTWORKS_WORKER_SECRET`, `AUTHORIZED_SERVICE_ACCOUNT_EMAIL`, `PRODUCTWORKS_WORKER_OIDC_AUDIENCE`), and fails closed (`401`) when unconfigured. | Currently fails closed safely, meaning Cloud Tasks / Cloud Scheduler cannot invoke `/api/productworks/worker/*` until production IAM & env vars are configured. |
| **MEDIUM (P2)** | **No Client-Side Token Refresh on Long Polling Sessions** | `src/services/productworksClient.ts:33` calls `user.getIdToken()` (cached); combined with `ProductWorksStudio.tsx:337` silent catch. | If a user keeps a tab open across token revocation or network blips, auth errors fail silently. **Fix:** Handle 401 by refreshing token once (`getIdToken(true)`) and surfacing auth errors explicitly. |
| **LOW (Verified Good)** | **System A Security Controls** | `productworksRoutes.ts` enforces Firebase Auth on all routes, owner checks on every document read/write, `firestore.rules:430–459` sets `allow write: if false` on all 8 `productworks_*` collections, `sanitizeDiagnosticMessage` redacts API keys/Bearer tokens (`L218–224`), `recordProductWorksEvent` strips private content (`L690–712`), and exports verify SHA-256 checksums before streaming private downloads. | Preserve all of these controls during unification. |

---

## 11. Subscription Implementation & Entitlement Audit

### Intended vs. Actual Access Model

| Dimension | Intended Commerce Spec (`billingRegistry.ts`) | System A Actual (`productworksService.ts:718–774`) | System B Actual (`funnelworksUsageService.ts:9–49`) |
|---|---|---|---|
| **Free Allowance** | **1 product / month** (`FREE_PLAN_ALLOWANCES.productWorksGenerationsPerMonth = 1`, `billingRegistry.ts:28`) | **1 product / month** (resets UTC `YYYY-MM` in `productworks_usage/{uid}`) — **MATCHES** | **1 product lifetime** (`completed: true` in `funnelworks_usage/{uid}`) — **MISMATCH** |
| **Paid Plan Unlock** | `app-productworks` (**ProductWorks Pro**, `$9/mo`) OR `contentpaysbundle` (`$100/mo`) OR verified founder email | Checks `readMembershipAccess` + `getUserEntitlements` for `contentpaysbundle` or `productworks` app ID — **MATCHES** | Grants Pro for **ANY** active `stripe_subscriptions` doc (including ThreadsWorks Pro `$7/mo`!) OR client-writable `users/{uid}` flags — **BROKEN / MISMATCH** |
| **Stripe Price ID Config** | `STRIPE_APP_PRODUCTWORKS_PRICE_ID` (must be real `price_*`, rejects placeholders, `billingRegistry.ts:41–47, 169–177`) | `startProductWorksCheckout()` sends `planId: "app-productworks"` (`productworksClient.ts:386–392`) | No dedicated upgrade CTA; displays text `"Upgrade to Pro"` without checkout button (`ProductWorksEnhancedPanel.tsx`) |
| **Registry Availability** | `billingRegistry.ts:129, 312–342` marks `app-productworks` as `availabilityStatus: "available"` | `CompactEntitlementBar.tsx:57` & `BlueprintStageView.tsx:574` actively show **"Get ProductWorksPro $9/month"** checkout buttons | `contentPaysUsRegistry.ts:214–216` marks ProductWorks **`"In Development"`** (*"Product creation, export, and promotion workflows are not yet available."*) |

### Key Billing Discrepancies to Resolve
1. **Unconfigured Price ID:** `STRIPE_APP_PRODUCTWORKS_PRICE_ID` is not set in the current environment; until configured in Cloud Run with a real live Stripe Price ID (`$9.00/mo`), clicking `"Get ProductWorksPro $9/month"` will return a checkout-unavailable error.
2. **Pricing/Messaging Conflict:** The platform cannot sell a `$9/month` ProductWorks Pro subscription as `"available"` in `/api/commerce` while simultaneously telling users on `/productworks` and the workspace header that ProductWorks is `"In Development"` and `"not yet available"`.
3. **Dual Usage Ledgers:** A free user currently gets 1 free product/month in System A **plus** 1 free generation lifetime in System B, tracked in two separate Firestore collections (`productworks_usage` vs `funnelworks_usage`).

---

## 12. Test Results

### Executed During This Audit (Read-Only, Zero Code Changes)
| Check | Command Executed | Result | Duration | What It Proves vs. Limitations |
|---|---|---|---:|---|
| **ProductWorks Backend & HTTP Suite** | `npx tsx --test tests/productworks.test.ts` | **PASS (27/27 tests)** | ~4.7s | Proves deterministic logic, input/blueprint validation, mock job recovery, lease fencing, locked-block AI revision, deterministic PDF/DOCX/MD/JSON export bytes & SHA-256 pinning, abuse rate limits, HTTP 401/403/500 masking, and webhook intent checks. **LIMITATION:** Uses in-memory `createMockFirestore()` and mock AI provider—does NOT test real Firestore, real Gemini API, real Cloud Tasks, or React UI. |
| **FunnelWorks Validation Suite** | `npx tsx --test tests/funnelworksValidation.test.ts` | **PASS (4/4 tests)** | 491 ms | Proves `validateFunnelPackage` rules for 7 slides, 2 playbook pages, social limits, and storefront fields. |
| **FunnelWorks ZIP Builder Suite** | `npx tsx --test tests/funnelworksZip.test.ts` | **PASS (2/2 tests)** | 517 ms | Proves `makeZip` central directory and 7 PNG entry packing. |
| **TypeScript Static Check** | `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | — | Proves zero TypeScript compilation errors across `src/` and `server/`. |
| **Live Unauthenticated HTTP Probes** | `curl http://localhost:3000/api/productworks/status`, `/api/funnelworks/status`, `POST /api/productworks/worker/sweep` | **PASS (all HTTP 401 JSON)** | <50 ms | Proves Express routers are mounted and reject unauthenticated user/worker requests cleanly. |

*Note: In `tests/productworks.test.ts` execution output, `retrieveSharedIntelligenceContext` logged a non-fatal `TypeError: db.collection(...).where(...).limit is not a function` on test #28 because the inline test mock in that specific test omitted `.limit()` on chained `.where()`. Production Firestore SDK supports `.where().limit()`.*

### Missing / Proposed Tests Required Before Production Launch
1. **Contract Test for `ProductWorksEnhancedPanel` → `/api/funnelworks/generate` & `PUT /projects/:id`** (would have caught the P0 `idea` vs `source` and `storefrontCopy` vs `storefront` schema bugs immediately).
2. **Security Regression Test for `checkFunnelPro`** confirming writing `users/{uid}.isPro = true` NEVER grants Pro access.
3. **Frontend Component / Integration Tests (React Testing Library / Playwright):**
   - `ProductWorksStudio` surfaces visible error + Retry button on `/status` 500 and `/jobs/:id` repeated poll failure (no infinite spinner).
   - Authenticated browser E2E: Idea → Strategy → Blueprint → Generate → Reload Mid-Job → Finish → Edit + Lock Block + AI Revise → Export PDF/DOCX → Handoff Draft to ThreadsWorks Library.
4. **Live Smoke Test Script Against Deployed Cloud Run + Named Firestore + Live Gemini API** (verifying `@google/genai`, real `GEMINI_API_KEY`, ADC Firestore read/write, and Cloud Tasks dispatch).
5. **Visual Export Verification:** Open generated `.pdf` in Chrome/Preview/Adobe Acrobat and `.docx` in Microsoft Word & Google Docs across long titles, tables, checklists, and accented Unicode.

---

## 13. Production Readiness Score

### Scoring Methodology
Each of the 12 production domains is scored `0–100` based strictly on verified repository evidence (deducting heavily for confirmed P0/P1 defects, architectural duplication, security vulnerabilities, and unverified live integrations). The overall score is an unweighted mean across all 12 categories.

> **Hard Release Rule:** Because core product generation is currently broken on the Launch Kit surface, vulnerable to silent infinite loading and Cloud Run interruption on the Studio surface, and unverified against live Gemini/Firestore/Cloud Tasks, **ProductWorks CANNOT be classified as Production Ready regardless of numeric score.**

| # | Category | Score / 100 | Key Evidence Driving Score |
|---|---|---:|---|
| 1 | **Core Product Generation Reliability** | **38** | System A job engine is well-structured in mocks, but `@google/genai@2.9.0` mismatch, silent poll errors, unset Cloud Tasks, and 100% broken Launch Kit (`idea` mismatch) block reliable user creation. |
| 2 | **Architectural Cohesion & Code Health** | **42** | Two parallel backends (`/api/productworks` vs `/api/funnelworks`) and three overlapping frontend UIs with contradictory capabilities and unsaved edits in Surface 3. |
| 3 | **AI Pipeline Design & Resilience** | **58** | System A has strong multi-stage prompting, JSON repair, and telemetry; penalized for `@google/genai@2.9.0` vs `gemini-4-hydrogen`, 2-attempt ceiling, and System B's un-timed/non-strict monolithic call. |
| 4 | **Error Handling & Recovery UX** | **45** | Strong backend lease/checkpoint recovery in System A, undermined by silent `.catch()` in `ProductWorksStudio.tsx:238–244, 337–339` and zero recovery in System B. |
| 5 | **Editing, Persistence & Versioning** | **68** | System A editor, autosave, block locking, and immutable versions are strong; penalized for Surface 3's zero-persistence edits, Surface 2's dropped `storefrontCopy`, and missing `orderBy` pagination past 50 items. |
| 6 | **Export Quality & Fidelity** | **76** | System A server-side PDF 1.4, OOXML DOCX, MD, JSON with SHA-256 verification are strong; penalized for System B's rasterized JPEG PDF truncation, missing Launch Kit download buttons, and lack of real Word/Acrobat QA. |
| 7 | **Security & Access Isolation** | **48** | System A has strong rules and auth checks, but **CRITICAL** client-writable `users/{uid}.isPro` bypass in `funnelworksUsageService.ts` + missing rate limit/prompt boundaries in System B severely lower the score. |
| 8 | **Subscription & Billing Alignment** | **45** | Divergent free limits (1/month vs 1 lifetime), divergent paid plan checks, unconfigured `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, and `"In Development"` vs `"available"` conflict. |
| 9 | **Database & Indexing Readiness** | **64** | Proper named DB targeting and strong `productworks_*` rules; penalized for missing `"indexes"` in `firebase.json`, arbitrary 50-doc cutoffs without `orderBy`, and dual usage collections. |
| 10 | **Ecosystem Integration & Handoffs** | **72** | Draft-only handoffs to 5 apps + Shared Brain sync + Knowledge Library are well-designed in System A (never auto-publishes); penalized for disconnected Launch Kit / promo flows across surfaces. |
| 11 | **Testing & Verification Coverage** | **52** | 33 mocked/unit tests + `tsc` pass cleanly, but 0 live Gemini tests, 0 live Firestore tests, 0 React/Playwright E2E tests, and 0 contract tests for Surface 2/3. |
| 12 | **Deployment & Operations Readiness** | **35** | `firebase.json` points `/api/**` to `ais-dev-*`, Cloud Tasks 6 env vars undocumented/unconfigured, no `.git` provenance verified, and no live production acceptance test completed. |
| — | **OVERALL PRODUCTION READINESS SCORE** | **53.6 / 100** | **BLOCKED — NOT PRODUCTION READY (Remains "In Development")** |

---

## 14. Prioritized Development Backlog

### Priority P0 — Release Blockers (Must Fix Immediately)

#### `PW-P0-01`: Fix Silent Load/Polling Failures & Infinite Spinner in `ProductWorksStudio`
- **Problem:** Initial workspace fetches swallow all errors, and the 2.2s job poller ignores all exceptions indefinitely, trapping users in a permanent loading state when auth, network, or backend errors occur.
- **Evidence:** `src/components/ecosystem/ProductWorksStudio.tsx:238–244, 314–340`.
- **Required Changes:**
  - Surface a clear, actionable workspace error banner with a "Retry" button if `/status`, `/products`, or `/projects` fail on initial load.
  - Add a consecutive poll-failure counter (e.g., max 4 consecutive failures) and token refresh attempt (`getIdToken(true)` on 401); after threshold, pause polling and show an explicit error message + "Retry Status Check" / "Resume Generation" buttons.
  - Handle failure of `fetchProductDocument()` after `ready_for_review` with an explicit error and "Open Product" retry button.
- **Affected Files:** `src/components/ecosystem/ProductWorksStudio.tsx`, `src/services/productworksClient.ts`, `src/components/ecosystem/productworks/CreateProgressStageView.tsx`.
- **Dependencies:** None.
- **Acceptance Criteria:** Simulated 500 or 401 on `/status` or `/jobs/:id` displays a visible error state within ≤10 seconds and never spins infinitely; clicking Retry recovers cleanly.
- **Required Tests:** Frontend component/integration test mocking 401/500/network failures on `/status` and `/jobs/:id`.
- **Implementation Complexity:** Low (S).

#### `PW-P0-02`: Upgrade `@google/genai`, Stabilize Model Routing & Harden System B AI Calls
- **Problem:** `@google/genai@2.9.0` is incompatible with `gemini-4-hydrogen` (`>= 2.29.1` required); failover consumes the entire 2-attempt retry budget on 404; `funnelworksRoutes.ts` omits `timeoutMs` and `strictContentGeneration: true`, returning simulated Threads post JSON on errors or hanging past 60s Hosting timeouts.
- **Evidence:** `package.json:18`, `node_modules/@google/genai/package.json` (`2.9.0`), `server/productworksService.ts:116–119`, `server/geminiClient.ts:160`, `server/funnelworksRoutes.ts:255–265, 394`.
- **Required Changes:**
  - Upgrade `@google/genai` to `>= 2.29.1` in `package.json`.
  - Verify live model availability for `PRODUCTWORKS_MODEL` / `FUNNELWORKS_MODEL` (default to a verified GA/preview model available on the production `GEMINI_API_KEY` or ensure model failover doesn't consume transient retry budget).
  - Add `strictContentGeneration: true` and `timeoutMs: 45_000` to `funnelworksRoutes.ts` `/generate` and `/promote` calls; return clean JSON errors on timeout/503; guard `response.json()` in `DashboardView.tsx:111`.
- **Affected Files:** `package.json`, `server/geminiClient.ts`, `server/productworksService.ts`, `server/funnelworksRoutes.ts`, `src/components/DashboardView.tsx`.
- **Dependencies:** Live `GEMINI_API_KEY` verification.
- **Acceptance Criteria:** Live Gemini calls succeed on the first attempt without 404 failover; simulated fallback objects never reach FunnelWorks validation; timeouts return structured HTTP 504 JSON.
- **Required Tests:** Live smoke test calling `/api/productworks/strategy`, `/api/productworks/generate`, and `/api/funnelworks/generate` + unit test asserting `strictContentGeneration: true` rejects simulated outputs.
- **Implementation Complexity:** Medium (M).

#### `PW-P0-03`: Fix Launch Kit Schema Mismatches (`idea` vs `source`, `storefrontCopy` vs `storefront`)
- **Problem:** `ProductWorksEnhancedPanel` fails 100% of generations with HTTP 400 and silently drops storefront edits on save.
- **Evidence:** `src/components/ecosystem/ProductWorksEnhancedPanel.tsx:138–150, 189` vs `server/funnelworksRoutes.ts:183, 204–209`.
- **Required Changes:**
  - Accept `concept.idea` in `server/funnelworksRoutes.ts:205` (and normalize `ProductWorksEnhancedPanel.tsx` to send canonical `{ concept: { source, audience, outcome, title, creatorBrand, goal, theme } }`).
  - Normalize `storefront` field name on both client (`ProductWorksEnhancedPanel.tsx:189`) and server (`funnelworksRoutes.ts:183`).
- **Affected Files:** `src/components/ecosystem/ProductWorksEnhancedPanel.tsx`, `server/funnelworksRoutes.ts`.
- **Dependencies:** `PW-P0-02`.
- **Acceptance Criteria:** Generating a Launch Kit from `ProductWorksEnhancedPanel` returns HTTP 200 with 7 slides, 2-page playbook, companion posts, and storefront kit; editing storefront fields persists across page reload.
- **Required Tests:** Express HTTP contract test matching exact payloads sent by `ProductWorksEnhancedPanel` and `FunnelConceptView`.
- **Implementation Complexity:** Low (S).

#### `PW-P0-04`: Patch Critical Client-Writable Pro Privilege Escalation & Unify Entitlements
- **Problem:** Any free user can write `users/{uid}.isPro = true` via Firestore client SDK and bypass FunnelWorks payment gating; System A and System B enforce incompatible free limits and paid plan rules.
- **Evidence:** `firestore.rules:12–13`, `server/funnelworksUsageService.ts:9–49`, `server/productworksService.ts:718–774`.
- **Required Changes:**
  - Replace `checkFunnelPro`, `canUseFreeFunnel`, and `markFreeFunnelUsed` with `getProductWorksEntitlementStatus` + atomic reservation in `productworks_usage/{uid}` (or unified `getUserEntitlements` checking `app-productworks` / `contentpaysbundle` only).
  - Harden `firestore.rules` on `users/{userId}` to deny client writes to billing/entitlement keys (`isPro`, `subscriptionStatus`, `subscriptionActive`, `planId`, `role`).
  - Add rate limiting and `<untrusted_user_source>` wrapping + HTTP 500 error masking to `server/funnelworksRoutes.ts`.
- **Affected Files:** `server/funnelworksUsageService.ts`, `server/funnelworksRoutes.ts`, `firestore.rules`.
- **Dependencies:** Deploy updated `firestore.rules` via Firebase deploy.
- **Acceptance Criteria:** Writing `{ isPro: true }` to `users/{uid}` is rejected by Firestore rules AND ignored by server; concurrent free requests cannot exceed 1 generation/month; ThreadsWorks-only Pro subscribers are not mistakenly granted ProductWorks Pro (unless business policy explicitly includes it).
- **Required Tests:** Security unit tests verifying privilege-escalation denial, atomic free-limit enforcement under concurrency, and 500 error masking.
- **Implementation Complexity:** Medium (M).

#### `PW-P0-05`: Configure Durable Cloud Run Worker, Cloud Tasks Env Vars & Production Hosting Rewrite
- **Problem:** `firebase.json` rewrites `/api/**` to `ais-dev-*` (`us-west2`) and omits `firestore.indexes.json`; Cloud Tasks requires 6 env vars (4 undocumented) causing silent fallback to Cloud Run–unsafe `setImmediate`.
- **Evidence:** `firebase.json:2–5, 47–53`, `server/productworksService.ts:227–257`, `.env.example:42–43`.
- **Required Changes:**
  - Add `"indexes": "firestore.indexes.json"` to `firebase.json` and deploy indexes to named database `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`.
  - Document all 6 Cloud Tasks/Worker env vars in `.env.example` and configure them + Cloud Scheduler (every 1–5 min calling `/api/productworks/worker/sweep`) on the production Cloud Run service in the target region (`us-west1` or `us-west2`, matching Hosting rewrite).
  - Verify Cloud Run runtime service account has `roles/datastore.user` and `roles/cloudtasks.enqueuer`, and worker invoker SA has `roles/run.invoker`.
  - Verify `firebase.json` production `/api/**` rewrite points to the production Cloud Run service (not `ais-dev-*`).
- **Affected Files:** `firebase.json`, `.env.example`, GCP Cloud Run / Cloud Tasks / Cloud Scheduler configuration.
- **Dependencies:** GCP project `studio-6594275665-9cb0f` admin access.
- **Acceptance Criteria:** `POST /api/productworks/generate` records `dispatchMode: "cloud_tasks"`, completes after browser tab closes, and survives a Cloud Run container restart via sweep recovery.
- **Required Tests:** Live durability test (close browser mid-generation, confirm completion & 0 duplicate sections).
- **Implementation Complexity:** Medium (M).

---

### Priority P1 — Core Usability, Persistence & Billing Consistency

#### `PW-P1-01`: Unify the Three ProductWorks Surfaces & Fix Unsaved Edits in Surface 3
- **Problem:** Users encounter 3 different ProductWorks UIs (`ProductWorksStudio`, `ProductWorksEnhancedPanel`, and `DashboardView`'s `activeAppId === "funnelworks"`). Surface 3 never saves edits to Firestore, only edits Playbook title/subtitle, and lacks promo library transfer; Surface 2 lacks PNG/ZIP/PDF download buttons.
- **Evidence:** `src/components/DashboardView.tsx:276–470`, `src/components/ecosystem/ProductWorksEnhancedPanel.tsx:1–734`, `src/components/ecosystem/ProductWorksStudio.tsx:1274–1289`.
- **Required Changes:**
  - Consolidate Surface 2 and Surface 3 into a single cohesive **Launch Kit** module inside `ProductWorksStudio` with full slide/playbook/social/storefront editing, explicit `PUT` autosave/Save button, all PNG/ZIP/PDF/TXT download buttons, and 5-post promo transfer to ThreadsWorks Library.
  - Route `DashboardView`'s ProductWorks card directly to `ProductWorksStudio` instead of maintaining a divergent legacy view.
- **Affected Files:** `src/components/DashboardView.tsx`, `src/components/ecosystem/ProductWorksEnhancedPanel.tsx`, `src/components/ecosystem/ProductWorksStudio.tsx`.
- **Dependencies:** `PW-P0-03`, `PW-P0-04`.
- **Acceptance Criteria:** Single canonical ProductWorks entry point; every editable field in Launch Kit persists to Firestore and reloads identically; all download buttons work cleanly.
- **Required Tests:** Browser E2E verifying edit → reload → export ZIP/PNG/PDF + promo transfer.
- **Implementation Complexity:** High (L).

#### `PW-P1-02`: Fix Pagination & Index Ordering for `My Products` / `My Projects` (>50 Items)
- **Problem:** `listUserProducts` and `listUserProjects` query `.where("ownerId", "==", ownerId).limit(50)` without `orderBy("updatedAt", "desc")`, risking hidden newly-created products once a user exceeds 50 documents.
- **Evidence:** `server/productworksService.ts:4137–4147, 4229–4238`, `firestore.indexes.json`.
- **Required Changes:** Add composite indexes `(ownerId ASC, updatedAt DESC)` for `productworks_products` and `productworks_projects` in `firestore.indexes.json`, deploy them, and add `.orderBy("updatedAt", "desc")` to both queries.
- **Affected Files:** `firestore.indexes.json`, `server/productworksService.ts`.
- **Dependencies:** `PW-P0-05`.
- **Acceptance Criteria:** User with 60 products always sees the 50 most recently updated products first.
- **Required Tests:** Unit test + live Firestore query verification.
- **Implementation Complexity:** Low (S).

#### `PW-P1-03`: Configure Live Stripe `STRIPE_APP_PRODUCTWORKS_PRICE_ID` & Reconcile Availability Copy
- **Problem:** `billingRegistry.ts:129` marks `app-productworks` (`$9/mo`) `"available"` while `contentPaysUsRegistry.ts:214` marks ProductWorks `"In Development"`, and `STRIPE_APP_PRODUCTWORKS_PRICE_ID` is unconfigured in this runtime.
- **Evidence:** `server/billingRegistry.ts:129, 169–177, 312–342`, `src/data/contentPaysUsRegistry.ts:207–231`, `.env.example:32`.
- **Required Changes:**
  - While P0 repairs are underway, ensure checkout CTA messaging is consistent and clearly handles missing price IDs.
  - Configure real Stripe `$9/mo` price ID in `STRIPE_APP_PRODUCTWORKS_PRICE_ID` on Cloud Run and run a live Stripe test-mode checkout → webhook → `getProductWorksEntitlementStatus` → unlock cycle.
  - Only after all 15 Definition of Done criteria pass, flip `contentPaysUsRegistry.ts:214` from `"In Development"` to `"Available"` and update `availabilityNote`.
- **Affected Files:** `src/data/contentPaysUsRegistry.ts`, Cloud Run env vars.
- **Dependencies:** All P0 tasks + `PW-P1-01`.
- **Acceptance Criteria:** Paid checkout unlocks ProductWorks Pro within seconds of webhook receipt; cancellation revokes Pro cleanly while preserving read/edit/export of existing products.
- **Required Tests:** Stripe CLI / test-mode webhook E2E verification.
- **Implementation Complexity:** Low (S).

---

### Priority P2 — Quality, Exports & Ecosystem Polish

#### `PW-P2-01`: Replace Legacy JPEG-Canvas 2-Page Playbook PDF With Vector PDF Exporter
- **Problem:** `src/features/funnelworks/playbookExport.ts` renders rasterized Canvas JPEGs into PDF (unselectable text, blurry zoom, hard string truncation at 42 chars / `y > 1550`).
- **Evidence:** `src/features/funnelworks/playbookExport.ts:12–75`.
- **Required Changes:** Route 2-page playbook PDF export through `server/productworksExportService.ts` (or a clean vector PDF generator) with selectable text, dynamic pagination, and brand theme consistency.
- **Affected Files:** `server/productworksExportService.ts`, `src/features/funnelworks/playbookExport.ts`.
- **Dependencies:** `PW-P1-01`.
- **Acceptance Criteria:** Exported 2-page playbook PDF has selectable/searchable text, zero clipped headings, and clean visual layout across all 4 themes.
- **Required Tests:** Export verification test + manual Adobe Acrobat / Chrome PDF inspection.
- **Implementation Complexity:** Medium (M).

#### `PW-P2-02`: Allow Direct Launch Kit Generation From Any Completed ProductWorks 2.0 Product
- **Problem:** Clicking "Create Launch Kit" from `FinishStageView.tsx:249` opens an empty `ProductWorksEnhancedPanel` without pre-populating the finished product's title, audience, outcome, or chapters.
- **Evidence:** `src/components/ecosystem/ProductWorksStudio.tsx:1106, 1284–1288`.
- **Required Changes:** Pass `activeProduct` context into the Launch Kit module so creators can generate a 7-slide carousel, 2-page lead-magnet playbook, storefront kit, and 5 promo posts directly from their finished digital product in one click.
- **Affected Files:** `src/components/ecosystem/ProductWorksStudio.tsx`, `src/components/ecosystem/ProductWorksEnhancedPanel.tsx`.
- **Dependencies:** `PW-P1-01`.
- **Acceptance Criteria:** Clicking "Create Launch Kit" from a finished guide pre-fills title, audience, outcome, and key takeaways automatically.
- **Required Tests:** UI integration test verifying context handoff.
- **Implementation Complexity:** Medium (M).

#### `PW-P2-03`: Reconcile Public `/productworks` Route & Direct Workspace Launch Flow
- **Problem:** `contentPaysUsRegistry.ts:230` sets `externalLink: "/productworks"`, so clicking `"Open ProductWorks in Workspace"` from `/productworks` (`ContentPaysUsAppDetail.tsx:98`) links back to `/productworks` itself!
- **Evidence:** `src/data/contentPaysUsRegistry.ts:230`, `src/components/contentpaysus/ContentPaysUsAppDetail.tsx:97–104`.
- **Required Changes:** Point `externalLink` (or the app-detail primary CTA) to `/workspace?app=productworks` (and hydrate `activeAppId = "productworks"` from query params in `ContentPaysUsUnifiedWorkspace`).
- **Affected Files:** `src/data/contentPaysUsRegistry.ts`, `src/components/contentpaysus/ContentPaysUsAppDetail.tsx`, `src/components/contentpaysus/ContentPaysUsUnifiedWorkspace.tsx`.
- **Dependencies:** None.
- **Acceptance Criteria:** Clicking "Open ProductWorks in Workspace" from `/productworks` opens `ProductWorksStudio` directly instead of looping on the marketing page.
- **Required Tests:** Route navigation smoke test.
- **Implementation Complexity:** Low (S).

---

### Priority P3 — Observability & Long-Term Consolidation

#### `PW-P3-01`: Retire Legacy `/api/funnelworks/*` Endpoints After Data Migration
- **Problem:** Maintaining two parallel routers and two Firestore schemas increases maintenance burden and security surface.
- **Evidence:** `server/funnelworksRoutes.ts` vs `server/productworksRoutes.ts`.
- **Required Changes:** Migrate existing `funnelworks_projects/{uid}/projects` records (or provide read-only compatibility adapter) into ProductWorks collections and sunset `/api/funnelworks/*`.
- **Affected Files:** `server/funnelworksRoutes.ts`, `server/productworksRoutes.ts`, `server/productworksService.ts`.
- **Dependencies:** `PW-P1-01`, `PW-P2-02`.
- **Acceptance Criteria:** Existing user Launch Kits remain readable/exportable; single backend router handles all ProductWorks features.
- **Required Tests:** Migration & backward-compatibility test.
- **Implementation Complexity:** High (L).

#### `PW-P3-02`: Add Automated Playwright E2E Suite & Structured Production Telemetry Dashboard
- **Problem:** Zero automated browser E2E tests exist for ProductWorks; cost/failure telemetry is only written to `productworks_events`.
- **Evidence:** `tests/` directory (Node unit/HTTP tests only).
- **Required Changes:** Add Playwright E2E tests covering guided creation, editing, exports, and error recovery; add admin/ops alert threshold on `product_generation_failed` rate and per-job cost spikes.
- **Affected Files:** `tests/e2e/productworks.spec.ts` (new), `server/productworksService.ts`.
- **Dependencies:** `PW-P0-01` through `PW-P1-03`.
- **Acceptance Criteria:** CI runs automated E2E against staging/emulator on every PR touching ProductWorks.
- **Required Tests:** Playwright E2E pass.
- **Implementation Complexity:** Medium (M).

---

## 15. Sequential Implementation Roadmap (Prompt-Sized Phases)

1. **Phase 1 — Git & Production Environment Audit (Ops / Zero Code):**
   - Run the `git`/`gh` commands in Section 3 to reconcile `main` vs `productworks/studio-membership-experience`.
   - Pull live Cloud Run error logs for the last failed ProductWorks generation to confirm whether `GEMINI_API_KEY`, model 404, or Admin Firestore IAM contributed alongside the confirmed code defects.
2. **Phase 2 — P0 Generation Pipeline & Error Handling Repair (`PW-P0-01`, `PW-P0-02`, `PW-P0-03`):**
   - Upgrade `@google/genai` (`>= 2.29.1`), verify default model + failover budget, harden `funnelworksRoutes.ts` (`idea` support, `strictContentGeneration: true`, `timeoutMs: 45_000`), fix `ProductWorksEnhancedPanel` `storefront` key, and eliminate silent `.catch()` / infinite polling in `ProductWorksStudio.tsx`.
3. **Phase 3 — P0 Security & Unified Entitlement Hardening (`PW-P0-04`):**
   - Remove client-writable `users/{uid}` Pro bypass, unify FunnelWorks and ProductWorks on server-only `getProductWorksEntitlementStatus` + atomic `productworks_usage`, harden `firestore.rules`, add rate limiting and `<untrusted_user_source>` boundaries to FunnelWorks, and deploy `firestore.rules`.
4. **Phase 4 — Durable Cloud Run Infrastructure & Indexing (`PW-P0-05`, `PW-P1-02`):**
   - Add `"indexes": "firestore.indexes.json"` to `firebase.json` + add `(ownerId, updatedAt DESC)` indexes for products/projects, configure all 6 Cloud Tasks + OIDC env vars and Cloud Scheduler sweep on the production Cloud Run service, and fix the `/api/**` Hosting rewrite to target production (not `ais-dev-*`).
5. **Phase 5 — UX Unification & Launch Kit Integration (`PW-P1-01`, `PW-P2-02`, `PW-P2-03`):**
   - Consolidate Surface 2 and Surface 3 into a single persistent Launch Kit inside `ProductWorksStudio` with full edit saving, PNG/ZIP/PDF/TXT downloads, and 1-click product-to-Launch-Kit pre-fill; fix `/productworks` CTA loop.
6. **Phase 6 — Billing Verification, Export QA & Live Release Gate (`PW-P1-03`, `PW-P2-01`):**
   - Configure live `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, run live Stripe test checkout + webhook + cancellation verification, inspect real exported PDF/DOCX/ZIP files in Word/Docs/Acrobat, execute live authenticated E2E acceptance checklist, and **only then** flip `contentPaysUsRegistry.ts` from `"In Development"` to `"Available"`.

---

## 16. Definition of Done (15 Release Criteria to Move to "Available")

ProductWorks may move from `"In Development"` to `"Available"` **only when all 15 criteria are verified with recorded evidence**:

1. **Git Provenance Reconciled:** `main` and `productworks/studio-membership-experience` are reconciled with zero unmerged ProductWorks fixes left stranded on feature branches.
2. **Live Guided Generation Succeeds (100% Pass Across 5 Consecutive Runs):** Authenticated users complete `Idea → Strategy → Blueprint → Create → Finish` on production Cloud Run using live Gemini API and named Firestore DB with zero stuck/loading errors.
3. **Live Launch Kit Generation & Persistence Succeed:** Generating, editing (slides, playbook, posts, storefront), reloading, and downloading (7 PNGs ZIP, 2-page PDF, TXT, complete ZIP) succeed with zero HTTP 400 or dropped fields.
4. **Zero Silent Loading / Infinite Spinners:** Simulated 401, 429, 500, and network drops during initial load or job polling surface explicit, actionable error messages and working Retry controls within ≤10 seconds.
5. **Durable Cloud Run Execution Proven:** Closing the browser mid-generation and restarting/scaling down the instance still completes the product cleanly via Cloud Tasks + worker sweep without duplicating sections or double-charging credits.
6. **SDK & Model Compatibility Verified:** `@google/genai >= 2.29.1` is installed, default model succeeds on attempt 1 against the live production `GEMINI_API_KEY`, and `strictContentGeneration: true` + explicit timeouts apply to every ProductWorks & FunnelWorks AI route.
7. **Security Hardening Verified:** Client writes to billing/role fields on `users/{uid}` are blocked by deployed `firestore.rules`; `checkFunnelPro` privilege escalation is eliminated; cross-user access returns HTTP 403; HTTP 500 responses never leak stack traces or secrets.
8. **Unified Entitlements & Atomic Limits Verified:** Free tier enforces exactly 1 generation/month atomically across all ProductWorks surfaces; Pro (`$9/mo`) and ContentPaysBundle unlock unlimited generations (within fair-use abuse ceilings); existing products remain readable/editable/downloadable after limit or cancellation.
9. **Live Stripe Checkout & Webhook Verified:** `STRIPE_APP_PRODUCTWORKS_PRICE_ID` is configured in production; test purchase unlocks Pro immediately; cancellation revokes Pro cleanly without affecting other subscriptions.
10. **Verified Exports Pass Human QA:** Exported PDF opens cleanly in Chrome/Preview/Acrobat with accurate TOC page numbers and selectable text; DOCX opens cleanly in Microsoft Word and Google Docs with intact tables, checklists, and footers; SHA-256 download verification passes.
11. **Editing, Locking & Versioning Verified Live:** Autosave, manual checkpoints, block lock/unlock protection during AI Revise, and version restore work end-to-end against live Firestore.
12. **Draft-Only Ecosystem Handoffs Verified Live:** Handoffs to ThreadsWorks Library (`posts`), StoreWorks (`store_listings`), DeliveryWorks (`delivery_items`), OfferWorks, and FunnelWorks persist real draft records and **never** auto-publish, schedule, or enroll buyers.
13. **Firestore Indexes & Hosting Config Deployed:** `firebase.json` declares `"indexes": "firestore.indexes.json"`, all composite indexes are built in `studio-6594275665-9cb0f`, and `/api/**` points to the production Cloud Run service.
14. **Full Automated Verification Green:** `npm run lint`, `npm test`, `npm run build`, and new ProductWorks/Launch Kit contract & security tests pass with zero failures.
15. **Single Canonical UX & Consistent Status Copy:** Users see one unified ProductWorks studio (no conflicting legacy studio), `/productworks` launches cleanly into `/workspace?app=productworks`, and `contentPaysUsRegistry.ts` is updated to `"Available"` only after criteria 1–14 pass.

---

## 17. Remaining Blockers and Unknowns

1. **No Git Repository Metadata in Sandbox:** `.git` is absent from `/app/applet`. Exact commit SHA, branch divergence between `main` and `productworks/studio-membership-experience`, and open PR status remain **unverified**.
2. **No Live Production Error Logs Inspected:** The exact HTTP status code and server log stack trace from the user's reported loading error in production could not be pulled from GCP Cloud Logging in this sandbox (could be any combination of `PW-P0-01` through `PW-P0-05`, missing `GEMINI_API_KEY`, or Admin SDK Firestore `7 PERMISSION_DENIED`).
3. **Production Environment Variables Unknown:** Cannot confirm from this sandbox which env vars (`GEMINI_API_KEY`, `PRODUCTWORKS_MODEL`, `STRIPE_APP_PRODUCTWORKS_PRICE_ID`, `PRODUCTWORKS_WORKER_SECRET`, `PRODUCTWORKS_TASKS_*`, `AUTHORIZED_SERVICE_ACCOUNT_EMAIL`, `CONTENTPAYS_FOUNDER_EMAIL`) are currently set on the deployed Cloud Run revision.
4. **No Live Gemini / Live Firestore / Live Browser E2E Run Executed:** All 33 passing ProductWorks/FunnelWorks tests rely on in-memory mocks (`createMockFirestore` and mock AI provider). Real network latency, real Gemini JSON adherence on long sections, real Cloud Run cold starts, and real Word/Acrobat rendering remain unverified.
5. **Product Policy Decision Needed on ThreadsWorks Pro vs. ProductWorks Pro:** Clarify whether a ThreadsWorks Pro (`$7/mo`) subscriber should receive ProductWorks Pro access (legacy System B behavior) or whether ProductWorks Pro (`$9/mo`) and ContentPaysBundle (`$100/mo`) are the sole paid tiers (System A + `billingRegistry.ts` behavior).

---

## Concise Engineering Handoff (For the Next AI Software Engineer)

1. **Start With Phase 2 (P0 Code Repairs) First — Do Not Rewrite System A:** System A (`server/productworksService.ts`, `server/productworksRoutes.ts`, `server/productworksExportService.ts`, `src/components/ecosystem/ProductWorksStudio.tsx`, `ProductWorksEditorWorkspace.tsx`) already has strong job checkpointing, lease fencing, deterministic PDF/DOCX export, and 27 passing tests. Preserve it.
2. **Exact First Edits to Make:**
   - Upgrade `@google/genai` to `>= 2.29.1` in `package.json`; verify default model routing in `server/productworksService.ts:116–119` and `server/geminiClient.ts:155–187`.
   - Fix silent error swallowing and add a poll-failure circuit breaker + token refresh in `src/components/ecosystem/ProductWorksStudio.tsx:238–244, 305–348`.
   - Fix the 100% HTTP 400 bug (`concept.idea`) and dropped storefront edits (`storefrontCopy` vs `storefront`) in `server/funnelworksRoutes.ts:183, 204–209` and `src/components/ecosystem/ProductWorksEnhancedPanel.tsx:138–150, 189`; add `strictContentGeneration: true`, `timeoutMs: 45_000`, `<untrusted_user_source>`, rate limiting, and masked 500 errors to `server/funnelworksRoutes.ts`.
   - Eliminate the critical `users/{uid}.isPro` bypass in `server/funnelworksUsageService.ts:30–34` and lock down billing fields in `firestore.rules:12–13`; route FunnelWorks entitlements through `getProductWorksEntitlementStatus`.
   - Add `"indexes": "firestore.indexes.json"` to `firebase.json:2–5`, add `(ownerId, updatedAt DESC)` indexes for `productworks_products` & `productworks_projects`, and document all 6 Cloud Tasks env vars in `.env.example`.
3. **Do NOT flip `src/data/contentPaysUsRegistry.ts:214` to `"Available"`** until all 15 Definition of Done checks (including live authenticated generation, Cloud Tasks durability, and live Stripe checkout) are verified on the deployed Cloud Run environment.
