# ContentPaysUs & ThreadsWorks — Cost Management & Sustainability Guide

**Last Updated:** 2026-12-01  
**Objective:** Keep AI, compute, database, and storage costs predictable and sustainable as free and paid membership grows.

---

## 1. Monitored Cost Domains

| Domain | Primary Drivers | Current Safeguards in Repo | Remaining Gaps |
| --- | --- | --- | --- |
| **LLM Generation (Gemini)** | Batch post generation, ProductWorks sections, 21 ecosystem tools, Strategy/Analytics synthesis | `server/aiCostOptimizationEngine.ts` + `server/geminiClient.ts`: complexity routing (`LEVEL_1_LIGHT`, `LEVEL_2_STANDARD`, `LEVEL_3_ADVANCED`), prompt compression, short-TTL caching, in-flight request deduplication, global concurrency semaphore, quota circuit breaker, bounded retry budget (`MAX_TOTAL_RETRY_BUDGET`), `/api/ai-telemetry` | Add persistent per-user monthly AI cost rollup & dashboard alerts |
| **AI Image Generation** | PostArt (`/api/post-art`) & `server/aiImageService.ts` | Free weekly limit (1/week UTC Monday reset) vs Pro daily limit (1/day UTC); SHA-256 `postId` deduplication; transactional pending lock preventing concurrent double-generation | Consolidate `postArtRouter.ts` direct `GoogleGenAI` call through `aiCostOptimizationEngine` telemetry |
| **ProductWorks Long Jobs** | Multi-section product generation + revisions | Free 1-product allowance; Pro/Bundle operational hourly & daily safety limits + concurrency caps; section-level checkpointing so retries never regenerate completed sections; strategy/blueprint caching | Verify live cost-per-product telemetry across all 7 formats |
| **Cloud Run Compute** | Request duration, cold starts, `1800s` worker timeout | Stateless container scaling to zero; `THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1` for smoke tests; bounded worker sweep (`maxJobs: 1` recommended on Cloud Scheduler) | Monitor Cloud Scheduler sweep frequency vs min-instance / idle billing |
| **Firestore Operations** | Polling, startup reads, analytics sync | Broad startup collection reads explicitly skipped (`runStartupAssertions`); `scheduledPostDispatcherCooldownUntil` backs off on `RESOURCE_EXHAUSTED`; bounded query `.limit()` across routes | Audit client polling intervals (`pollingState.ts`) and cache TTLs under scale |
| **Firebase Storage** | PostArt PNGs, ProductWorks exports, Marketplace freebies (PR #95) | 15 MB cap on PostArt PNGs; 10 MiB cap on Marketplace uploads; owner-scoped object deletion on listing removal | Add lifecycle cleanup for orphaned temporary previews (`UNACCEPTED_TTL_MS`) |
| **External Paid APIs** | Brave Search (`BRAVE_SEARCH_API_KEY`), future ESP/SMTP, WebRTC TURN/SFU | DemandWorks search consumes existing generation quota; unconfigured providers remain honestly gated | Never enable new paid external APIs without founder cost review & approval |

---

## 2. Engineering Rules for Cost Control

1. **Right-Size Models by Complexity:** Use `LEVEL_1_LIGHT` (flash-lite) for classification, metadata, and extraction; `LEVEL_2_STANDARD` for standard content drafting; reserve `LEVEL_3_ADVANCED` strictly for high-leverage strategy or complex multi-section generation.
2. **Bound Context Payloads:** Never dump unbounded historical content or full Firestore collections into prompts. Enforce `maxContextChars` via `server/sharedIntelligenceService.ts` and `server/writeContextGate.ts`.
3. **Eliminate Duplicate & Wasted Calls:** Every billable or AI-heavy mutation must enforce idempotency keys, in-flight locks, or checkpoint reuse so double-clicks and transient retries never pay twice.
4. **Operational Safety Limits Apply to All Tiers:** Even unlimited Pro, Bundle, and Owner tiers retain server-enforced hourly/daily operational rate limits and concurrency caps to prevent runaway spend from bugs or abuse.
5. **Approval Gate for New Paid Services:** Document estimated monthly unit cost and obtain explicit founder approval before adding any new cloud service, search API, email provider, video/WebRTC media provider, or always-on compute instance.
