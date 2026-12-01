# ContentPaysUs — Application Readiness Matrix

**Last Updated:** 2026-12-01  
**Source of Truth:** `src/data/contentPaysUsRegistry.ts`, `src/data/ecosystemToolRegistry.ts`, `server/ecosystemRoutes.ts`, `server/productworksRoutes.ts`, `server.ts`

Every application in the ecosystem must pass its acceptance criteria on real infrastructure (not solely mocked tests) before being promoted to `Production Certified`.

---

## 1. Independent Destinations & Core Platform

| Destination | Registry Status | Code Implementation | Production Verification Status | Acceptance Criteria |
| --- | --- | --- | --- | --- |
| **ContentPaysUs Academy** (`/learn`, `/academy`) | `Available` | Complete (`AcademyHub`, `AcademyLessonPlayer`, `courseFirstSale.ts`, `courseFirst1000Followers.ts`, Firestore progress + AI accelerators) | Implemented, unverified live | Course access, lesson completion persistence, PDF worksheets, membership gates, and weekly First Sale experience verified live. |
| **First Sale Engine** (`/workspace`) | `Available` | Complete (`FirstSaleEnginePanel.tsx`, 12 milestones backed by real workspace records) | Implemented, unverified live | Real milestone progression across apps without fabricated sales data. |
| **Free Digital Product Marketplace** (`/marketplace`) | Pending PR #95 | Implemented on open PR #95 (`feat/storeworks-free-marketplace`) | Not yet merged to `main` | Public browse/search/filter/download, creator profiles, authenticated upload/unpublish, abuse reporting, mobile usability. |

---

## 2. Category 1 — Create & Sell (10 Applications)

| # | App | Registry Status | Backend & UI State | Live Readiness | Remaining Blockers / Acceptance Gate |
| --- | --- | --- | --- | --- | --- |
| 1 | **ThreadsWorks** | `Available` | Full engine (`server.ts`, `bulkScheduleRouter`, `postArtRouter`, `PostResponder`, `CalendarView`, `AnalyticsView`) | Production (needs verification pass) | Verify 1/4/7 generation reliability, PostArt errors & unified entitlements, Analyze My Business load, Schedule All 7-day plan, 24h analytics & >1,000-view alerts. |
| 2 | **ProductWorks** | `In Development` | Full 5-stage Studio + Editor + PDF/DOCX/MD/JSON exports + Durable Worker + Legacy Launch Kit | **Blocked by P0 Infra** | Cloud Tasks/Scheduler OIDC auth & live sweep, 5 consecutive live generations + restart recovery, mobile layout polish, all 5 native handoffs, real export QA. Keep `In Development` until passed. |
| 3 | **CreatorWorks** | `Available` | 11 AI brand/positioning/voice tools in `ecosystemToolRegistry.ts` + profile sync | Implemented, unverified live | Verify end-to-end tool runs, Shared Intelligence write-back, and export formats. |
| 4 | **DemandWorks** | `In Development` | 7 AI research tools + Brave Search API route (`/api/ecosystem/demand/research`); `live_market_scrape` gated | Partially implemented | Configure `BRAVE_SEARCH_API_KEY`, verify source synthesis & project save, budget controls. |
| 5 | **OfferWorks** | `Available` | 11 AI offer-structuring tools + cross-app transfer | Implemented, unverified live | Verify ProductWorks → OfferWorks receiver & persistence (reconcile PR #88). |
| 6 | **ContentWorks** | `Available` | 10 editorial strategy tools + 1-click transfer to ThreadsWorks | Implemented, unverified live | Verify transfer into ThreadsWorks drafts & Content Brain grounding. |
| 7 | **FunnelWorks** | `In Development` | Funnel/email builders + Firestore lead capture (`/api/ecosystem/crm/*`) + Launch Kit routes | Partially implemented | Outbound ESP/SMTP email delivery not yet integrated; keep `In Development` until configured. |
| 8 | **SalesWorks** (CRMWorks) | `Available` | Persistent Firestore CRM contacts/pipeline (`/api/ecosystem/crm/contacts`) + AI sales tools | Implemented, unverified live | Verify CRUD isolation, lead intake from FunnelWorks, deal-to-FinanceWorks flow. |
| 9 | **StoreWorks** | `In Development` | Persistent Firestore listings (`/api/ecosystem/store/listings`); Free Marketplace in PR #95 | Partially implemented | Merge & verify PR #95 free marketplace; defer Stripe Connect seller payouts to paid marketplace phase. |
| 10 | **DeliveryWorks** | `Available` | Persistent digital delivery & course records (`/api/ecosystem/delivery/items`) | Implemented, unverified live | Verify ProductWorks → DeliveryWorks handoff & buyer access control. |

---

## 3. Category 2 — Connect & Grow (7 Applications)

| # | App | Registry Status | Backend & UI State | Live Readiness | Remaining Blockers / Acceptance Gate |
| --- | --- | --- | --- | --- | --- |
| 11 | **CommunityWorks** | `Available` | Firestore feed, posts, interactions, groups, DMs, report/block moderation (`/api/ecosystem/community/*`) | Implemented, unverified live | Verify buyers/sellers community experience, creator profile linking to Marketplace, moderation controls. |
| 12 | **MeetingWorks** | `In Development` | Persistent rooms, invites, agendas, chat, AI summaries (`/api/ecosystem/meetings`) | Partially implemented | Live WebRTC audio/video/screen-share requires TURN/SFU media infrastructure. |
| 13 | **ProofWorks** | `Available` | Persistent verification-tagged proof library (`/api/ecosystem/proof`) | Implemented, unverified live | Verify tier labels (self-reported vs verified) and DeliveryWorks intake. |
| 14 | **TeamWorks** | `Available` | Shared workspaces, roles, tasks/milestones (`/api/ecosystem/team/workspaces`) | Implemented, unverified live | Verify multi-member role enforcement and cross-user isolation. |
| 15 | **AffiliateWorks** | `Available` | Affiliate program builder (`/api/ecosystem/affiliates`) + Partner Hub (`/api/partner/*`, 50% rate) | Implemented, unverified live | Verify live referral attribution, self-referral blocking, and commission ledger accuracy. |
| 16 | **TopicSniper** | `Available` | Integrated in registry & `/api/topic-sniper` (`server/topicSniper.ts`, `TopicSniper.tsx`) | Implemented, unverified live | Verify workspace integration, buyer-intent targeting quality, and direct Post Responder handoff. |
| 17 | **GrowthWorks** | `Available` | Real Firestore analytics rollup (`/api/ecosystem/growth/summary`, zero synthetic metrics) | Implemented, unverified live | Verify alignment with synced Threads platform metrics. |

---

## 4. Category 3 — Automate & Scale (4 Applications)

| # | App | Registry Status | Backend & UI State | Live Readiness | Remaining Blockers / Acceptance Gate |
| --- | --- | --- | --- | --- | --- |
| 18 | **AutomationWorks** | `Available` | Persistent workflows, approval gates, idempotent run engine (`/api/ecosystem/automations/*`) | Implemented, unverified live | Verify Product Saved → Promo and Order → Delivery runs with approval enforcement. |
| 19 | **FinanceWorks** | `Available` | Persistent expense/revenue ledger & invoice export (`/api/ecosystem/finance/entries`) | Implemented, unverified live | Verify P&L excludes Stripe test transactions and invoice downloads work on mobile/desktop. |
| 20 | **AdsWorks** | `In Development` | Ad copy, video script, budget/targeting AI planners | Partially implemented | Live Ad Platform OAuth (Meta/Google Ads) and spend sync not built; keep `In Development`. |
| 21 | **Project Z** | `Available` | Isolated experimental sandbox in `ecosystemToolRegistry.ts` | Implemented, unverified live | Confirm strict read-only separation from production CRM/billing records. |

*Note: `IntelligenceWorks` / Shared Intelligence Hub is implemented as a cross-cutting platform layer (`server/sharedIntelligenceService.ts`, `/api/ecosystem/intelligence/*`, `/api/intelligence/context`) rather than a 22nd standalone app; `CRMWorks` capabilities live inside `SalesWorks`.*
