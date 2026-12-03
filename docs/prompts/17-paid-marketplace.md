# Prompt 17 — Paid Marketplace & DeliveryWorks

## Objective
Prepare secure paid digital product checkout and delivery.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit Stripe integration and marketplace contracts. Design seller onboarding using supported Stripe Connect account/capability states; disclose fees, payout timing, refund policy and seller responsibilities. Verify current official Stripe requirements before coding. Use sandbox/test mode only until separately authorized for live money movement.
- Paid listing price/currency server authoritative; checkout session tied to immutable listing/version and seller; reject stale or invalid offers; no client-provided price authority. Preserve free download flow.
- Verify webhook signatures, event replay/idempotency, out-of-order events, reconciliation and entitlement issuance only after confirmed payment. Handle cancellation, failure, refunds/disputes and access revocation policy; never store card details.
- DeliveryWorks library with purchase history and authorized expiring download access; seller fulfillment status and support/refund workflow. No public paid file URLs. Reuse existing storage and audit events.
- Document tax/legal/consumer disclosures, Connect configuration, live capability gaps and operational review; do not silently choose financial policies or activate live payments/payouts. Gate real checkout behind default-off server feature flag.

## Acceptance criteria
Test-mode purchase delivers once, forged/replayed webhook cannot grant access, failed checkout cannot download, refund handling tested, seller isolation, free listings unchanged; live readiness separately blocked until approval.
