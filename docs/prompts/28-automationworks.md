# Prompt 28 — AutomationWorks

## Objective
Offer reusable, safe creator workflow automations.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Inventory existing automation/scheduler infrastructure; use existing event contracts, leases, idempotency and durable jobs. Define versioned triggers, conditions, actions and run history with explicit permissions.
- Start with safe templates: draft content from approved goal, remind about follow-up, summarize analytics, prepare weekly plan. User previews/activates, pauses and disables; show next run and limits.
- External publish/send/payment actions default off and require explicit scoped authorization, current entitlements, provider limits, dedup and cancellation guards; never bypass scheduling protections.
- Bounded retries/backoff, execution budgets, per-user concurrency, dead-letter/manual recovery, audit and redacted errors. Avoid arbitrary user code or unrestricted tool execution.

## Acceptance criteria
Duplicate trigger runs once, pause/cancel honored, exhausted retries visible, costs bounded, no unauthorized external action, timezone and recovery tests.
