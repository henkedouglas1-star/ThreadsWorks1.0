# ContentPaysUs — Application Readiness Matrix

**Last Updated:** 2026-12-01  
**Source of Truth:** `src/data/contentPaysUsRegistry.ts`, `src/data/ecosystemToolRegistry.ts`, `server/ecosystemRoutes.ts`, `server/productworksRoutes.ts`, `server.ts`

### Readiness Taxonomy (Constitution Section 15)
`Concept` · `Planned` · `In Development` · `Implemented` · `Locally Validated` · `Preview Validated` · `Production Validated` · `Customer Validated` · `Blocked` · `Deprecated`

### Validation Levels (Constitution Section 14)
- **L1:** Compiles (`tsc --noEmit`, `npm run build`)
- **L2:** Unit tests pass (`THREADSWORKS_TEST_OFFLINE=1 npm test`)
- **L3:** Integration tests pass (real Firebase/Stripe/Gemini/Tasks)
- **L4:** Preview works (`us-west2`)
- **L5:** Production works (`us-west1`, `threadsworks.com`)
- **L6:** Real customer workflow succeeds

---

## 1. Independent Destinations & Core Platform

| Destination | UI Label | Readiness Classification | Highest Validation | Evidence & Remaining Acceptance Gate |
| --- | --- | --- | --- | --- |
| **ContentPaysUs Academy** (`/learn`, `/academy`) | `Available` | **Locally Validated** | L2 | `courseFirstSale.ts`, `courseFirst1000Followers.ts`, `tests/academyCurriculum.test.ts`, prerendered SEO pass. Needs L4/L5 live course progress & Club gate QA. |
| **First Sale Engine** (`/workspace`) | `Available` | **Locally Validated** | L2 | `FirstSaleEnginePanel.tsx` & `tests/contentPaysUsPhase21.test.ts` pass. Needs L4/L5 live milestone progression check. |
| **Free Digital Product Marketplace** (`/marketplace`) | Available (`/marketplace`) | **Locally Validated** | L2 | Merged on `main` via PR #95 (`a82d319`, `tests/freeMarketplace.test.ts` pass). Needs L4/L5 browse/upload/download/mobile QA. |

---

## 2. Category 1 — Create & Sell (10 Applications)

| # | App | UI Label | Readiness Classification | Highest Validation | Evidence & Remaining Acceptance Gate |
| ---: | --- | --- | --- | --- | --- |
| 1 | **ThreadsWorks** | `Available` | **Locally Validated** (Live; #331 & #332 fixed at L2, rollout pending) | L2 (repo) / Live prod | 416/416 automated tests pass. **Task #331 (`KI-012`)** 4-part thread scheduling & **Task #332 (`KI-013`)** 7-post 504 `DEADLINE_EXCEEDED` fixed and regression-tested locally; live L4/L5 rollout verification pending. |
| 2 | **ProductWorks** | `In Development` | **Blocked** (Infra: Cloud Tasks/Scheduler OIDC) | L2 | Studio 5-stage UI, durable worker, OIDC audience normalization, transient retries (PR #97), and open-tab recovery (PR #93) pass L2. Blocked on live GCP Cloud Tasks/Scheduler OIDC & L4/L5 certification. Keep `In Development` until L5 passes. |
| 3 | **CreatorWorks** | `Available` | **Locally Validated** | L2 | 11 AI brand/positioning/voice tools in registry (`tests/contentPaysUsEcosystem.test.ts`). Needs L4/L5 live run & Shared Intelligence write-back QA. |
| 4 | **DemandWorks** | `In Development` | **In Development** | L2 | 7 AI research tools + Brave Search route (`tests/demandResearch.test.ts`); `live_market_scrape` gated. Requires `BRAVE_SEARCH_API_KEY` & L4/L5 QA. |
| 5 | **OfferWorks** | `Available` | **Locally Validated** | L2 | 11 AI offer tools live in registry. Reconcile PR #88 receiver and run L4/L5 QA. |
| 6 | **ContentWorks** | `Available` | **Locally Validated** | L2 | 10 editorial strategy tools + ThreadsWorks handoff. Needs L4/L5 QA. |
| 7 | **FunnelWorks** | `In Development` | **In Development** | L2 | Funnel/email builders + Firestore lead capture + Launch Kit pass L2 (`tests/funnelworksValidation.test.ts`). Outbound ESP/SMTP email delivery not yet integrated. |
| 8 | **SalesWorks** (CRMWorks) | `Available` | **Locally Validated** | L2 | Persistent Firestore CRM (`/api/ecosystem/crm/contacts`) + sales tools pass L2 (`tests/salesCommunicator.test.ts`). Needs L4/L5 QA. |
| 9 | **StoreWorks** | `In Development` | **In Development** | L2 | Persistent listings + Free Marketplace (`/marketplace`, merged in PR #95) pass L2; Stripe Connect seller payouts deferred to paid phase. |
| 10 | **DeliveryWorks** | `Available` | **Locally Validated** | L2 | Persistent delivery & course items (`/api/ecosystem/delivery/items`). Reconcile PR #88 handoff and run L4/L5 QA. |

---

## 3. Category 2 — Connect & Grow (7 Applications)

| # | App | UI Label | Readiness Classification | Highest Validation | Evidence & Remaining Acceptance Gate |
| ---: | --- | --- | --- | --- | --- |
| 11 | **CommunityWorks** | `Available` | **Locally Validated** | L2 | Feed, interactions, groups, DMs, moderation (`/api/ecosystem/community/*`). Buyers/sellers community & marketplace profile linking not started. |
| 12 | **MeetingWorks** | `In Development` | **In Development** | L2 | Persistent rooms, invites, agendas, chat, AI summaries live; live audio/video/screen-share requires WebRTC TURN/SFU infrastructure. |
| 13 | **ProofWorks** | `Available` | **Locally Validated** | L2 | Verification-tagged proof library (`/api/ecosystem/proof`). Needs L4/L5 QA. |
| 14 | **TeamWorks** | `Available` | **Locally Validated** | L2 | Shared workspaces & role boards (`/api/ecosystem/team/workspaces`). Needs L4/L5 multi-member isolation QA. |
| 15 | **AffiliateWorks** | `Available` | **Locally Validated** | L2 | Affiliate builder + Partner Hub (`server/partnerService.ts`, 50% rate). Needs L4/L5 Stripe referral attribution QA. |
| 16 | **TopicSniper** | `Available` | **Locally Validated** | L2 | Registered in workspace & `/api/topic-sniper` (`tests/topicSniper.test.ts`). Post Responder direct handoff pending. |
| 17 | **GrowthWorks** | `Available` | **Locally Validated** | L2 | Real Firestore analytics rollup (`/api/ecosystem/growth/summary`, zero synthetic metrics). Needs L4/L5 comparison against Threads Insights. |

---

## 4. Category 3 — Automate & Scale (4 Applications)

| # | App | UI Label | Readiness Classification | Highest Validation | Evidence & Remaining Acceptance Gate |
| ---: | --- | --- | --- | --- | --- |
| 18 | **AutomationWorks** | `Available` | **Locally Validated** | L2 | Persistent trigger-condition-action workflows with approval gates & idempotent runs (`/api/ecosystem/automations/*`). Needs L4/L5 QA. |
| 19 | **FinanceWorks** | `Available` | **Locally Validated** | L2 | Expense ledger, verified revenue rollups, HTML/CSV/print-PDF invoices (`/api/ecosystem/finance/entries`). Needs L4/L5 QA. |
| 20 | **AdsWorks** | `In Development` | **In Development** | L2 | Ad copy/video/budget planners live; Meta/Google Ads OAuth & live spend sync not started. |
| 21 | **Project Z** | `Available` | **Locally Validated** | L2 | Isolated experimental sandbox in `ecosystemToolRegistry.ts`. Confirm read-only separation in L4/L5 QA. |

*Note: `IntelligenceWorks` / Shared Intelligence Hub is implemented as a cross-cutting platform service (`server/sharedIntelligenceService.ts`, `/api/ecosystem/intelligence/*`, `/api/intelligence/context`); `CRMWorks` lives inside `SalesWorks`.*
