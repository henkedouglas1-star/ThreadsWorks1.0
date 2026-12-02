# ThreadsWorks & ContentPaysUs — System Architecture

**Last Updated:** 2026-12-01 (Prompt 11 — Responsive Header, Reusable Layout Audit, 35 Canonical App URLs & Parallel-Wave Durable Generation Optimization)  
**Baseline Commit:** `main` (includes PR #107, PR #109, PR #110, PR #112, PR #113, and Prompt 11 generation performance optimization)

---

## 1. High-Level Topology

```mermaid
flowchart LR
  User["Browser / PWA (Desktop & Mobile)"] --> Hosting["threadsworks.com (Cloud Run / Firebase Hosting)"]
  Hosting --> Express["Express 4 Server (dist/server.cjs, Node 22)"]
  Express --> Static["Vite SPA + 16 Prerendered SEO HTML Pages (dist/)"]
  Express --> FirebaseAuth["Firebase Auth (Admin SDK verifyIdToken)"]
  Express --> Firestore["Cloud Firestore Named DB\nai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d"]
  Express --> Storage["Firebase Storage (PostArt, Exports, Marketplace)"]
  Express --> Gemini["Google Gemini API (@google/genai)"]
  Express --> ThreadsAPI["Meta Threads Graph API (OAuth + Publish + Analytics)"]
  Express --> Stripe["Stripe API (Checkout, Portal, Signed Webhooks)"]
  Express --> CloudTasks["Google Cloud Tasks (ProductWorks Durable Worker)"]
  CloudTasks -->|OIDC Bearer Token| Worker["POST /api/productworks/worker/run/:jobId"]
  Scheduler["Google Cloud Scheduler"] -->|OIDC Bearer Token| Sweep["POST /api/productworks/worker/sweep\nPOST /api/cron/publish"]
```

---

## 2. Frontend Architecture (`src/`)

- **Build & Bundling:** Vite 6 + React 19 + TypeScript 5.8 + Tailwind CSS 4 (`vite.config.ts`). Verified across 7 viewports (`320`–`1440px`), 3 membership states, and Light/Dark modes via reusable headless Chrome CDP audit (`scripts/verify-responsive-layout.ts`, `npm run test:layout`).
- **Static SEO Prerendering:** `scripts/prerender-marketing.ts` uses `server/seoPrerender.ts`, `src/marketing/marketingRoutes.ts`, and `src/marketing/academyRoutes.ts` to emit 16 static public HTML routes (including `/`, `/pricing`, `/productworks`, `/applications`, `/academy`, `/academy/first-sale`, `/academy/first-1000-followers`, `/about`, `/how-to-start`) plus `dist/app.html`, `sitemap.xml`, and `robots.txt`.
- **Core Workspaces:**
  - **ThreadsWorks Content Engine:** `ContentEngineView.tsx` (supports direct `initialEngineMode` for `create`, `responder`, and `messenger`), `src/lib/contentGenerationClient.ts` (Cloud-Run-native durable parallel-wave `/advance` client with live incremental post streaming & StoreWorks promo handoff receiver via `src/lib/marketplacePromoHandoff.ts`), `CreateBestPostView.tsx`, `PostResponder.tsx` (with screenshot upload), `PostArt.tsx`, `TopicSniper.tsx`, `CalendarView.tsx`, `AddAllToCalendarModal.tsx`, `Planner/*`, `Analytics/*`.
  - **StoreWorks Connected Digital Marketplace (`/marketplace*`):** Wrapped in global `ThemeProvider` (`src/main.tsx`) with native ContentPaysUs shell (`MarketplaceShell.tsx`, `marketplaceStyles.tsx`), SPA routing (`FreeMarketplace.tsx`), public discovery (`MarketplaceDiscoveryView.tsx`), product detail pages (`MarketplaceProductDetailView.tsx`), creator storefronts (`CreatorStorefrontView.tsx`), My Products dashboard (`MyProductsDashboardView.tsx`), and account-connected ProductWorks Import & External Publish studio (`PublishAndImportView.tsx`, `src/lib/marketplaceClient.ts`).
  - **ContentPaysUs Unified App Hub (`/app-hub`, legacy `/workspace`, `/apps`, `/dashboard`):** Single mobile-first OS-style launcher (`src/components/shared/ResponsiveBrandHeader.tsx`, `src/components/apphub/AppHubLauncher.tsx`, `AppHubIconTile.tsx`, `AppHubDetailSheet.tsx`, `AppHubSettingsPanel.tsx`) hosted inside `ContentPaysUsUnifiedWorkspace.tsx` and driven by single-source-of-truth `src/data/appHubRegistry.ts` (**35** unique path-based canonical URLs resolved via `src/lib/appHubRouting.ts` with unique `<title>`/`<meta name="description">`/canonical/OG tags, individual `PageShareButton` links, full legacy alias compatibility, and account-switch route isolation) with per-UID `localStorage` preferences (`src/lib/appHubPreferences.ts`), deterministic outcome-aware search, server-authoritative membership resolution (`fetchCommerceEntitlements()`), global `ThemeProvider` & `ThreadsConnectionContext` reuse, and direct routing into `UniversalToolWorkspace.tsx`, `OperationalAppModules.tsx`, `PartnerHubView`, `PostResponder`, `TheMessenger`, and StoreWorks `/marketplace`.
  - **ProductWorks Studio:** `ProductWorksStudio.tsx`, `ProductWorksEditorWorkspace.tsx`, `src/components/ecosystem/productworks/*` (5-stage guided workflow: Idea → Strategy → Blueprint → Create → Finish, with direct **Publish to Marketplace** handoff into StoreWorks) plus legacy Launch Kit (`ProductWorksEnhancedPanel.tsx`).
  - **Academy & Guided Workflows:** `AcademyHub.tsx`, `AcademyLessonPlayer.tsx`, `FirstSaleEnginePanel.tsx`.
  - **Auth & Standalone PWA Handling:** `AuthScreen.tsx`, `useAuthSession.ts`, `standaloneAuth.ts`, `previewGoogleHandoff.ts`, `PreviewGoogleBridgeView.tsx`.

---

## 3. Backend Server & Route Map (`server.ts` + `server/`)

Compiled via `esbuild server.ts --bundle --platform=node --format=cjs --packages=external --outfile=dist/server.cjs` and run as non-root `node` user in `Dockerfile` (port `3000`).

| Mount Path | Module | Responsibility |
| --- | --- | --- |
| `/api/health` | `server.ts` | Health check and non-secret runtime metadata |
| `/api/billing/*` | `server/billingRoutes.ts` | Universal Commerce catalog, entitlements, summary, purchases, checkout, portal |
| `/api/stripe/*` | `stripeWebhookHandler.ts`, `stripeCheckoutHandler.ts`, `stripePortalHandler.ts` | Signed Stripe webhook ingestion (raw body) + legacy ThreadsWorks Pro checkout/portal |
| `/api/productworks/*` | `server/productworksRoutes.ts` | ProductWorks Studio API (drafts, strategy, blueprint, jobs, retry, editor, revisions, validation, PDF/DOCX/MD/JSON export, ecosystem handoffs) |
| `/api/productworks/worker/*` | `server/productworksRoutes.ts` | OIDC / worker-secret authenticated Cloud Tasks & Scheduler worker (`/run/:jobId`, `/sweep`) |
| `/api/funnelworks/*` | `server/funnelworksRoutes.ts` | Legacy Launch Kit (2-page PDF playbook + 7-slide carousel + storefront copy) |
| `/api/ecosystem/marketplace/*` & `/api/ecosystem/marketplace/me/*` | `server/freeMarketplace.ts` (mounted by `server/ecosystemRoutes.ts`) | Public discovery, detail, cover, avatar, and download streaming (published-only, atomic download counter, rate-limited); authenticated creator account profile sync (Auth + BusinessProfile + Threads, zero private field leaks), My Products CRUD, draft/publish/unpublish with explicit consent, magic-byte cover/avatar uploads, and direct ProductWorks import reusing `createProductExport` with duplicate prevention |
| `/api/ecosystem/*` | `server/ecosystemRoutes.ts` | 21-app AI tool execution, Shared Intelligence hub, CRM, StoreWorks catalog, DeliveryWorks, CommunityWorks, MeetingWorks, ProofWorks, TeamWorks, AffiliateWorks, GrowthWorks, AutomationWorks, FinanceWorks, Academy progress |
| `/api/business-discovery/*` | `server/businessDiscoveryRoutes.ts` | Analyze My Business website & social discovery onboarding jobs |
| `/api/posts/bulk-schedule` & `/availability` | `server/bulkScheduleRouter.ts`, `server/unifiedSchedulingService.ts` | Unified server-authoritative scheduling engine (`auto_fill`, `bulk`, `weekly`) + live slot availability (20-minute gap slots 06:00–23:40 local time, Free 5/day, Pro/Founder up to 250/day Meta Threads ceiling, DST-safe, idempotent) |
| `/api/post-art/*` | `server/postArtRouter.ts` | Per-post AI artwork generation, Firebase Storage persistence, private album delivery |
| `/api/partner/*` | `server/partnerRoutes.ts` | Partner Hub & 50% recurring affiliate tracking/commission attribution |
| `/api/influencer/*` | `server/influencerRoutes.ts` | Creator discovery & outreach intelligence |
| `/api/auth/preview-handoff/*` | `server/previewAuthHandoff.ts` | Preview iframe Google Sign-In bridge (enabled only in preview environments) |
| Core ThreadsWorks routes | `server.ts` | Durable chunked batch post generation (`POST /api/generate-posts-jobs` + `POST /api/generate-posts-jobs/:jobId/advance` for 1/4/7 posts with integrated finalization auto-scheduling), hooks, angles, Post Responder, TopicSniper, Messenger, Threads OAuth/publish/analytics, scheduled post dispatcher (`/api/cron/publish`) |

---

## 4. Data & Security Architecture (Firestore)

- **Named Database:** `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d` (configured in `firebase-applet-config.json` and `firebase.json`).
- **Security Rules (`firestore.rules`):**
  - Global default-deny (`match /{document=**} { allow read, write: if false; }`).
  - `/users/{userId}` blocks client creation or mutation of 22 server-authoritative billing/entitlement fields (`protectedUserBillingFields()`).
  - `/stripe_subscriptions`, `/membership_subscriptions`, `/stripe_customers*`, `/stripe_processed_events`, `/productworks_*`, `/funnelworks_*`, `/generation_usage` are strictly server-write-only (`allow write: if false`).
  - All user-owned documents enforce `request.auth.uid == ownerId / userId`.
- **Composite Indexes (`firestore.indexes.json`):** 12 composite indexes covering `posts` scheduling/promo transfer, `productworks_jobs` (`ownerId+idempotencyKey`, `status+leaseExpiresAt`, `ownerId+productId`), `productworks_versions`, `productworks_exports`, and `stripe_subscriptions`.

---

## 5. Membership & Entitlement Authority

- **Single Source of Truth:** `server/entitlementService.ts` (`getUserEntitlements`) + `server/billingRegistry.ts` + `server/membershipAccessService.ts` + `server/ownerEntitlement.ts`.
- **Owner Entitlement (`server/ownerEntitlement.ts`):** Requires `CONTENTPAYS_FOUNDER_UID` match AND live `firebase-admin/auth` `getUser(uid)` confirming `!disabled`, `emailVerified === true`, and exact match to `CONTENTPAYS_FOUNDER_EMAIL`. Works identically in Stripe `live` and `test` modes.
- **Stripe Mode Isolation:** `resolveStripeMode()` enforces `livemode` separation between `live` and `test` subscriptions so test-mode records never leak into production and vice versa.
- **Known Reconciliation Work:** `server/postArtRouter.ts` and `server/generationLimitService.ts` are being unified onto `getUserEntitlements` so every application shares one authority (see `KI-004`).

---

## 6. AI Cost Optimization & Gemini Routing

- **Central Client:** `server/geminiClient.ts` (`callGenerateContentWithRetry`) + `server/aiCostOptimizationEngine.ts`.
- **Features:** Concurrency semaphore, quota circuit breaker, prompt compression (bypassed for `strictContentGeneration`), short-TTL deterministic cache, in-flight request deduplication, per-request timeout abort, model routing (`LEVEL_1_LIGHT`, `LEVEL_2_STANDARD`, `LEVEL_3_ADVANCED`, plus explicit `gemini-4-hydrogen` → `gemini-2.5-flash` fallback), thinking-level compatibility guard, and `/api/ai-telemetry` reporting.

---

## 7. Durable Background Processing

1. **ProductWorks Worker (`server/productworksService.ts`, `server/productworksRoutes.ts`):**
   - Checkpointed section-by-section generation with Firestore transaction leases (`PRODUCTWORKS_LEASE_MS`), periodic heartbeats, `dispatchGeneration` fencing, idempotency keys, and single-charge allowance reservation.
   - Production requires Cloud Tasks (`PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`) plus an independent Cloud Scheduler sweep (`POST /api/productworks/worker/sweep`) to recover stale leases across Cloud Run restarts.
2. **Scheduled Threads Publishing & Unified Scheduling (`server/unifiedSchedulingService.ts`, `server/scheduledDispatchGuard.ts`, `server.ts`):**
   - Unified server-authoritative reservation engine (`executeUnifiedSchedule`, `getCalendarAvailability`) shared across durable generation auto-scheduling (`1/4/7` posts), `Schedule All to Calendar`, Content Library, Daily Content Plan, and Weekly Content Plan — enforcing 20-minute gap slots (06:00–23:40 local time), DST-safe timezone handling, Free 5/day vs Pro/Founder 250/day Meta API limits, atomic `bulk_schedule_guards/{uid}` contention, idempotency receipts, and overflow draft preservation.
   - Atomic transaction claim (`claimScheduledPostTransaction`), pre-publish external cancellation check (`verifyBeforeExternalPublish`), atomic cancel (`cancelScheduledPostTransaction`), and transient failure requeue.
   - Disabled during release smoke tests when `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1`.
