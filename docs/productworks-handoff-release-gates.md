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
