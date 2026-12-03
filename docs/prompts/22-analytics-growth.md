# Prompt 22 — Analytics & GrowthWorks

## Objective
Turn measured performance into useful decisions.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Reuse platform analytics and event contracts; normalize metric definitions, time windows, timezone, source and freshness. Verify supported Threads metrics and access; missing metrics are unavailable, not zero.
- Add 24-hour post performance checks using authorized provider and bounded worker scheduling; idempotent snapshots, rate-limit/backoff and retry. High-performer alerts opt-in and deduplicated; threshold configurable, no duplicate alert storms.
- Dashboard trends, best posts, formats/topics, conversations and conversion evidence; explain sample sizes and attribution limits, no causal claims from correlations.
- Growth recommendations link to draft campaigns and First Sale Engine; track user-selected experiments, baseline and results. Reuse analytics storage and avoid expensive automatic AI calls.

## Acceptance criteria
Snapshots idempotent, revoked token handled, timestamps accurate, notifications opt-in, missing data honest, conversion not fabricated, no extra publish calls.
