# Sole development objective — ContentPaysUs AI Business Operating System

This mandate supersedes competing feature-expansion priorities. Freeze unrelated additions. Prioritize functional existing applications, shared intelligence, operational handoffs, and a centralized business operations control layer. Membership, storefront, studio usability, security and reliability work remain in scope only insofar as they enable the connected system.

## Business Operations Control
Build on existing workspace, projects, shared intelligence and automation services. Do not create competing intelligence stores or a second workflow engine without an audited necessity. Provide a central view of business objectives, connected assets, tasks, operational workflows, outstanding decisions, dependencies, failures and verified outcomes. AI proposes a prioritized plan using authorized current context; a deterministic execution layer validates app capabilities, user permissions, prerequisites and schemas. Persist each workflow and step, inputs, output references, approval state, attempts and audit history. Support pause, cancel, retry, resume and reconciliation without duplicate side effects.

Read-only analysis and internal draft preparation may run within authorized scope. External publishing, messages, purchases, financial actions, customer enrollment, disclosure of private information and destructive changes require appropriate explicit authorization and safeguards. Never execute arbitrary model-generated commands. Use allowlisted typed actions, server-side authorization, idempotency, resource and cost limits, and human review where required. Show the difference between planned, blocked, running, completed and verified. Never present a draft as a completed business outcome.

## Priority and completion
P0: inventory all existing features and persistence paths; fix ownership, scope and intelligence retrieval gaps. Establish shared contracts and a tested ProductWorks-to-receiver vertical slice.
P1: implement and validate each remaining feature adapter and receiving workflow; integrate eligible historical assets and lifecycle changes.
P2: expose the central operations control layer using proven adapters; test multi-app workflows, interruption recovery, user approval and outcome verification.
P3: finish missing dependencies and live acceptance; maintain evidence-based feature coverage and readiness.

Deliver incremental reviewed releases with regression tests. No unrelated new features. Completion requires demonstrated end-to-end operations across all registered applications and eligible features, with explicit tracking of any external dependency blockers. Documentation or successful database writes alone do not qualify as operational completion.

---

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

## Mandatory historical ThreadsWorks content and performance integration

Inventory existing Content Library posts, thread parts, favorites/starred flags, publication identifiers, timestamps, draft/published state, analytics_posts, and any other existing metric storage. Backfill every eligible historical post for the authorized business, not only the first 15 posts or 30 analytics records currently sampled by shared intelligence. Use paginated resumable processing, stable owner/business/source identifiers and idempotent upserts. Retain original records as canonical; intelligence stores bounded references and relevant summaries. Join metrics to posts using verified platform post IDs and owner scope; avoid double counting thread parts, duplicate imports or repeated snapshots. Preserve available views, likes, comments/replies, reposts, quotes, interactions, metric timestamps and source provenance; unavailable values remain unknown, never synthetic zero. Keep favorites as user preferences, distinct from observed performance. Drafts never receive inferred published performance. Preserve approved aggregate comment themes; raw third-party personal information is not broadly shared. Refresh metrics through existing authorized Threads API integration within provider limits; do not invent historical metrics that cannot be recovered.

Build a historical backfill dry run, checkpoints, coverage counts, unmatched records, sync errors, retry and freshness indicators. Add regression tests for pagination beyond current limits, duplicate IDs, wrong owner/business, missing metrics, stale snapshots, draft isolation, deletion/revocation and accurate aggregation. Validate that authorized content generation and other apps can retrieve relevant historical patterns with evidence, not entire unbounded libraries. Existing content and metrics must remain accessible regardless of future premium features.

## Future VIP Brain
Defer VIP Brain feature creation until the core brain, historical backfill, live synchronization, operational handoffs and payment/membership acceptance gates are demonstrably complete. Core integrity, privacy, ownership, access to existing saved information and basic intelligence connectivity must not depend on VIP. Future premium intelligence may offer advanced analysis and orchestration, subject to separate product approval.

## Contextual next actions: ProductWorks to ThreadsWorks campaign vertical slice

Every saved asset should expose relevant, operational next actions backed by registered destination capabilities, not generic links or decorative buttons. First vertical slice: a saved ProductWorks product exposes "Create a content plan to share this product with your audience." The action passes an authorized, immutable product version reference into a persistent campaign workflow, retrieves relevant approved business identity, audience, voice, available offers, product content, historical posts and verified performance through Shared Intelligence, and generates a structured campaign plus actual editable ThreadsWorks draft posts. Do not require the user to re-enter existing context. Do not fabricate product claims, prices, availability, links, testimonials or metrics. If product is not available for sale, generate appropriate educational or prelaunch messaging, not a false sales CTA.

Default to a proposed seven-day campaign with seven posts, adjustable goal, cadence and quantity using existing supported generation controls and limits. Include awareness, education, problem recognition, useful product insights, objections and a transparent invitation when appropriate. Avoid repetitive hard sells. Save campaign with owner/business/project/source product/version, objectives, status and linked post IDs; save native drafts in Content Library and register campaign and post references with the brain. Let the user review, edit, regenerate individual posts, copy, open exact drafts and explicitly schedule or publish through existing authorized workflows. Never automatically publish on campaign creation. Respect entitlement and quota checks, 500-character Threads post limits, duplicate prevention, safe retries, and existing scheduling guards. After publication, associate verified analytics with campaign and product to inform subsequent plans; do not infer sales attribution from views alone.

Acceptance: from a saved authorized product click one contextual action, generate actual posts with source-grounded context, persist campaign and native draft IDs, reopen/edit in ThreadsWorks, retrieve campaign references in the brain, verify idempotent retry and business isolation, then separately test explicitly authorized scheduling and analytics linkage. Extend the same typed next-action pattern to OfferWorks, FunnelWorks, StoreWorks and DeliveryWorks only once their receiving workflows pass acceptance. Distinguish unavailable actions and external dependency blockers. This is a core brain capability, not a future VIP feature.
