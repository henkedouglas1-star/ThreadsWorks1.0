# Unified Application Consolidation V1 — Navigation Release

## Customer problem and scope
The App Hub has 43 registered entries plus Growth Operator. Creators should choose an outcome instead of navigating dozens of overlapping product names. This release uses the seven-app registry and nine studio definitions from the foundation. It is an incremental, reversible navigation consolidation, not a rewrite of the working generation or publishing services.

## Delivered
- Seven objective-based application cards; one grouped workspace per objective; searchable studio and app names; direct access to existing tools from each group.
- ThreadsWorks' nine nested studios, including publishing and profile; Growth Operator, Content Library and Creator Profile remain reachable. Legacy deep links, public SEO routes, favorites, recent launches and utilities remain intact. The redundant ThreadsWorks launch alias is hidden from its studio; Project Z is hidden unless its experimental flag is enabled.
- Group routes (`/app-hub?group=...`) support reload/back-forward navigation; authenticated tool pages show parent navigation and sibling tools. The prior layout remains available by disabling `unifiedAppHubV1`.
- Existing tool APIs, database ownership, Stripe products/pricing, billing checks, scheduling safeguards and draft handoffs remain authoritative. Group-level access metadata does not grant additional paid tool entitlements.
- The experimental consolidated AI/handoff write routes remain unavailable outside explicit offline testing. They must not be enabled until durable quota, idempotency and approval integrations are complete; mode-to-app validation and failed entitlement lookups now fail closed. The customer-facing UI does not depend on them.

## Validation and rollout
- New tests cover legacy tool inventory, seven cards, nine studios, group URLs, hidden experimental tool, and AI mode authorization.
- Existing app components, public routes and tool APIs are preserved; no destructive collection or billing migration.
- CI and full build are required before merge and zero-traffic Preview; founder-reviewed production promotion and health checks are still required. Do not mark live or customer-validated before those gates.
- Future backend work: integrate distinct AI operations into the canonical metered services without duplicate endpoints; validate real Firebase handoffs and workflows; conduct authenticated mobile/desktop Preview QA before promotion.
