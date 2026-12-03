# Prompt 31 — AdsWorks

## Objective
Prepare measurable, controlled paid promotion workflows.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit AdsWorks Beta and authorized ad providers; verify current OAuth scopes, API capabilities and terms. Start with editable campaign briefs, copy and creative variants using offer/context and existing image tools.
- Optional read-only authorized campaign analytics with source/freshness, impressions/clicks/spend/conversions and explicit attribution windows; distinguish estimates from actual metrics.
- Draft campaign structure, audience settings (no sensitive targeting), budget and creative preview. Validate provider constraints, rights and policy; no automatic campaign launch, budget change or spend. Default-off live integration and separate authorization required.
- Reuse analytics, projects, content and cost controls; secure OAuth/token handling, revocation, retries and audit. Complete roadmap audit and report remaining dependencies without declaring unverified apps production-ready.

## Acceptance criteria
Drafts and read-only metrics work with authorized fixtures, token revocation handled, no spend or launch, missing permissions clear, final full regression and roadmap audit.
