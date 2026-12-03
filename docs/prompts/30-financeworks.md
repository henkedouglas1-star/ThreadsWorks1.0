# Prompt 30 — FinanceWorks

## Objective
Help creators understand business financial outcomes.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing finance/billing records. Use authorized actual transaction sources or manual entries; separate revenue, expenses, refunds, fees and payouts, with currency and period. No bank integration unless configured and approved.
- Basic cash-flow and profit summaries with transparent formulas, reconciliation, categories and export; distinguish gross/net, pending/settled, estimates/actuals. Never fabricate balances or double-count Stripe events.
- Goals and review linked to First Sale Engine using evidence and consent; no investment, tax or legal determinations, no money movement.
- Strict owner-only access, audit, data minimization, manual correction history and safe export; no leakage into public creator profiles or AI context by default.

## Acceptance criteria
Totals reconcile on fixtures, currency handling correct, refunds/fees accounted, duplicate events ignored, access denied across accounts, missing data labeled.
