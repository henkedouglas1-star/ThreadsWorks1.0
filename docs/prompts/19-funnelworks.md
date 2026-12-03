# Prompt 19 — FunnelWorks

## Objective
Connect offers to consent-based lead capture.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Reuse offer/product/project context; create editable landing page, lead magnet, thank-you and follow-up sequence templates. Preview responsive pages and explicit publish/unpublish; unique stable slugs and safe rendering.
- Lead form minimal fields, clear consent and purpose, spam/rate protection, double opt-in where configured; audit consent and unsubscribe/suppression. Never expose leads publicly.
- Reuse CRM and DeliveryWorks/free download entitlements; dedup lead capture, attribution and conversion events with privacy controls.
- Integrate email provider through approved adapter only after configuration; draft/preview/test mode if unavailable. No unsolicited or automatic live sends without approved rules, consent and provider access; safe retries and delivery status.

## Acceptance criteria
Lead captured once, consent logged, unsubscribe honored, malicious input sanitized, page mobile-friendly, missing provider gives clear disabled state, conversion events truthful.
