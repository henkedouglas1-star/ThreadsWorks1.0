# ProductWorks operational handoffs — release gates

A transfer is operational only when the destination can retrieve, open, edit and use the saved draft. A successful write alone is insufficient.

## Existing adapters and required acceptance
| Destination | Existing collection | Receiver acceptance |
|---|---|---|
| ThreadsWorks | posts | Open exact draft in library, edit, save; enforce platform length on publishing; never auto-publish |
| OfferWorks | ecosystem_assets | Import title, audience, outcome and deliverables into editable offer workflow |
| FunnelWorks | ecosystem_assets | Import approved offer/product details into editable landing page and email drafts |
| StoreWorks | store_listings | Open exact listing, edit price and description, link immutable product version; no live sale until checkout and fulfillment are verified |
| DeliveryWorks | delivery_items | Open exact draft, resolve authorized version content or export, edit delivery instructions; no automatic enrollment or public access |

SalesWorks, AdsWorks and IntelligenceWorks are planned adapters, not currently supported targets. Add only after their receiving workflow and permissions are verified.

### FunnelWorks implementation checkpoint
ProductWorks maps approved source-product fields into FunnelWorks' `landing_page_copy` schema, preserves source and business lineage, and opens the exact versioned receiver draft. Automated ownership, edit/save/reopen and no-invented-price/link assertions passed locally. Production mobile acceptance remains open; do not award completion points until it passes.

### StoreWorks implementation checkpoint
ProductWorks creates a native StoreWorks catalog draft at a zero price and exposes an exact-record callback. StoreWorks edit/save validates non-negative cents, checks listing ownership, and preserves draft state and linked source version. Automated receiver lifecycle and owner-isolation tests are added. Live/mobile edit acceptance and Stripe Connect checkout/payout verification remain open.

### DeliveryWorks implementation checkpoint
ProductWorks creates a versioned draft portal with source/business lineage and no enrolled users. The handoff opens the exact DeliveryWorks item. Owner-only updates preserve source modules, access token and draft state while recording welcome/access edits. Automated receiver lifecycle tests are added. Live/mobile portal and authorized fulfillment acceptance remain open.

## Shared contract
Return destination app, destination record ID, source product ID, immutable source version ID, schema version and state. Use explicit user confirmation with a preview of the fields shared. Never transfer unrelated personal data or private source notes. Preserve source provenance; generated text is not verified user fact. Verify source ownership and destination authorization on the server. Deny cross-user or cross-business access. Use stable idempotency keys scoped to owner, source version and destination; atomic creation or safe reconciliation prevents duplicate drafts on retries. Save edits before pinning the source version. Never overwrite user edits on retry. A new source version may create a new draft or explicitly update an existing one with confirmation. Return a usable Open Draft action pointing at the exact receiving record; handle unavailable apps gracefully. No automatic publishing, charging, emailing or enrollment.

## Required tests
- Authenticated authorized transfer, correct mapped fields and destination record ID for each supported adapter.
- Wrong owner, unauthorized business, unsupported target and missing/incomplete source rejected.
- Duplicate clicks, concurrent requests and retries after failures do not create duplicate drafts.
- Source version stays immutable after editing; destination edits persist and do not mutate source.
- Receiver opens exact draft and can edit/save/reopen it; refresh preserves state.
- Failed transfer reports actionable error; audit event failure does not duplicate records.
- Store and delivery links cannot expose private source material; actual checkout/fulfillment requires a separate live acceptance gate.
- Mobile end-to-end acceptance on the configured production deployment, with a non-founder account as well as founder.
- No success label until destination acceptance is verified.

## Sequencing
Audit receiving components and existing schemas first. Implement shared contract and adapters without replacing working collections. Validate each receiver and add targeted tests. Keep unavailable targets disabled or clearly draft-only. Do not advertise an operational integration before acceptance. Merge only after CI passes; production verification is required before marking live integrations available.

## OfferWorks receiver implementation checkpoint
The ProductWorks → OfferWorks code path maps its pinned product snapshot into the registered `core_offer_builder` editable schema, stores the source ProductWorks project and business IDs, retains the first receiver version, and offers an exact “Open this OfferWorks draft” action that loads the owner-scoped asset in the shared editor. Asset edit saves now version both inputs and output sections. Automated HTTP coverage exercises mapped fields, source/version references, owner isolation, edit/save, version history and reopen. This is implementation and CI evidence only; the handoff remains unaccepted as live until the deployed mobile/desktop receiver flow is tested and the saved draft is visibly editable after navigation.

## Shared Business Intelligence: system of record for reusable business context

Audit the existing Shared Intelligence service, schemas, permissions and consumers before creating any collections. Extend that service rather than introduce a parallel business profile or duplicate knowledge store. Native application records remain the canonical source of assets, transactions and operational state; Business Intelligence holds typed, version-linked references and approved reusable facts, summaries and insights.

Every supported app emits an authenticated business-scoped change event when an asset is created, updated, archived or handed off. Include owner/business ID, source app, record ID, immutable source version, event ID, timestamp, provenance and permission scope. Use transactional outbox or equivalent durable reconciliation, idempotent consumers, retries and visible sync status. Never treat a failed synchronization as success. Maintain a source-to-intelligence mapping; update or invalidate stale projections and propagate deletion/revocation. Do not indiscriminately copy documents, private notes, customer contact details, credentials or payment data into prompts.

Distinguish verified user-provided facts, observed metrics, user-approved knowledge, generated hypotheses and unapproved drafts. Save native drafts automatically; promote only eligible, approved knowledge into reusable AI context. Explicitly preview data sharing and respect business boundaries, user consent and app access. Every AI consumer receives only relevant, authorized context with provenance and freshness. Treat retrieved content as untrusted data, not instructions. Generated suggestions never silently overwrite verified business facts.

Required acceptance: create a ProductWorks product, save and approve reusable knowledge, transfer a version-pinned draft to a supported app, open/edit/save the destination, and verify the corresponding intelligence references and permitted context are available to another app without manual copying. Test duplicate events, concurrent edits, stale revisions, revoked consent, cross-business isolation, deletion and retry recovery. Test that a generated claim cannot become verified fact without approval and that private source notes are excluded. Provide a business intelligence activity view with source, sync status and controls to review, correct or revoke reusable information. Do not claim full ecosystem connectivity until each adapter and receiver passes its own acceptance tests.
