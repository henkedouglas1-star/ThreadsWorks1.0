# ContentPaysUs Brain — implementation plan

## Objective
Every feature that persists information must register a source adapter and lifecycle contract. Native records stay canonical; shared intelligence indexes authorized, relevant references and approved summaries. No new competing brain. Use server/sharedIntelligenceService.ts and existing SharedIntelligenceMemoryPanel as foundations.

## Audit findings
Current service supports identity, business, audience, projects, content, performance, products and saved contributions. Product retrieval currently queries legacy funnelworks_projects/{uid}/projects rather than standalone productworks_products. Existing contribution fingerprint does not explicitly include business ID or source version. Audit contribution writes, reads, deletions, legacy profile fallbacks and project ownership before extending to multi-business use. Do not assume existing saved data is fully scoped or approved. Registry currently has 21 apps plus Academy and First Sale Engine.

## Adapter inventory (planned)
| App ID | Saved information / candidate intelligence |
|---|---|
| creatorworks | Brand, identity, expertise, voice, positioning |
| demandworks | Research, observed demand, hypotheses, evidence |
| offerworks | Offers, pricing, audiences, deliverables |
| productworks | Product/version references, approved knowledge, intended outcomes |
| threadsworks | Draft/published status, topics, verified performance, approved reply insights |
| contentworks | Assets, campaign plans, channel strategy |
| funnelworks | Funnel drafts, approved positioning, verified conversion events |
| salesworks | Opportunities, approved objection summaries, stage changes |
| storeworks | Listing references, prices, verified sale aggregates |
| deliveryworks | Fulfillment status, approved delivery summaries |
| communityworks | Approved community insights, aggregated activity |
| meetingworks | Consented summaries and action items, not raw recordings by default |
| proofworks | Evidence-linked claims, consented testimonials |
| teamworks | Authorized responsibilities, tasks and milestones |
| affiliateworks | Verified referral and commission aggregates |
| topic-sniper | Saved search intent and potential opportunities, not verified buyers |
| growthworks | Experiment hypotheses, outcomes and evidence |
| automationworks | Workflow definitions, execution and failure summaries |
| financeworks | Authorized business aggregates, not raw credentials or private account details |
| adsworks | Campaign references and verified performance aggregates |
| projectz | Experiment records, findings and provenance |
| academy | Learning progress, approved notes |
| first-sale-engine | Milestones, tasks and verified first-sale evidence |

For each app enumerate every tool/feature, save/update/delete/archive operation, native collection and owner/business fields, schema, existing retrieval path, data sensitivity, approval policy, consumer, and acceptance test. Registry-level coverage alone is not feature-level coverage. Add automated coverage check against actual feature registry; no new persistent feature ships without adapter declaration or explicit private-only policy.

## Shared contract
Use authenticated server identity; ownerId, businessId, projectId where applicable, sourceAppId, featureId, sourceRecordId, sourceVersion, eventId, operation, occurredAt, schemaVersion, domain, provenance, confidence, sharing policy, approval status and bounded allowlisted summary. Stable source key scoped to owner/business/app/feature/record. Version-aware idempotent upsert; reject stale events. Record all eligible assets as references; private-only data remains native and is not included in AI context. Distinguish draft, approved, observed and verified information. User correction/revocation invalidates projections. No secrets, raw PII, credentials or payment data in model context.

## Creation sequence
1. Inventory existing native collections and feature save paths; audit shared intelligence read/write scope. Produce coverage manifest, ownership rules and privacy matrix.
2. Create typed adapter contract, durable event/outbox processing, idempotent projection and reconciliation service. Reuse current intelligence contributions where compatible; migrate safely with legacy reads and explicit default-business rules.
3. ProductWorks vertical slice: connect current product collection and approved knowledge; resolve source project business scope; preserve legacy product compatibility; connect handoff receipts to destination assets; ensure generated claims are not verified facts.
4. Connect ThreadsWorks, CreatorWorks, OfferWorks and ContentWorks; verify cross-app context retrieval and native editing.
5. Connect FunnelWorks, StoreWorks, DeliveryWorks, SalesWorks and ProofWorks with draft-only gates for unavailable capabilities; verify receiver end-to-end.
6. Connect remaining registry apps plus Academy and First Sale Engine; audit each underlying feature, not just the app label. No automatic external side effects.
7. Extend existing intelligence UI with source links, recent updates, approval controls, sync status, business selector and correction/deletion. Distinguish pending, synced, failed, private and revoked.
8. Bounded backfill of eligible historical assets with dry-run counts, provenance preservation, checkpoints and retry. Unknown business ownership or consent requires review. No duplicate asset copies.
9. Regression, security, mobile and live acceptance. Measure feature coverage, sync lag, failed events, stale references and context usefulness.

## Release gates
Every eligible save/update/delete has a test; duplicate/reordered events and interrupted writes recover; cross-user/business access denied; approved context is actually consumed by another app; deleted/revoked info disappears from retrieval; private data never enters prompts; no fabricated facts. Verify native record and projection consistency and receiving-side handoff. Keep unavailable apps clearly marked. Separate storefront/studio UX release from broad adapter rollout if necessary; do not imply all integrations are live before acceptance.

See docs/productworks-handoff-release-gates.md for receiver contracts.

## Operational ecosystem completion mandate

All registered apps are implementation targets, including those currently In Development. Intelligence integration is not a substitute for functional workflows. For each app audit feature entry points, backend routes, persistence, dependencies, authorization, subscription gates, error handling, receiver integration, exports and external provider requirements. Define a minimal end-to-end working workflow, then implement and validate it before expanding optional features. Keep unsupported external actions unavailable until credentials, provider approvals, privacy controls and live acceptance are verified.

Dependency order: shared identity, membership/storefront and intelligence foundation; CreatorWorks and ProductWorks; OfferWorks and ThreadsWorks/ContentWorks; FunnelWorks and SalesWorks; StoreWorks and DeliveryWorks; ProofWorks, CommunityWorks, MeetingWorks, TeamWorks and AffiliateWorks; DemandWorks, TopicSniper, GrowthWorks, AdsWorks, FinanceWorks, AutomationWorks and Project Z. Academy and First Sale Engine orchestrate eligible capabilities and progress. Adjust ordering where actual code dependencies require it.

Acceptance per feature: real authenticated input, meaningful output, durable save, reload/edit/delete where appropriate, authorized intelligence reference, downstream consumption where applicable, clear recoverable failure, mobile usability, automated regression and production verification. External actions require explicit authorization and sandbox/live testing as applicable. Do not fabricate provider results or mark placeholders operational. Maintain a feature-level readiness matrix with evidence links and blockers; availability labels reflect demonstrated functionality rather than implementation intent. Ship bounded validated releases, not a single unreviewable ecosystem-wide change.
