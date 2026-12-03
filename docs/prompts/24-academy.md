# Prompt 24 — Academy

## Objective
Convert education into actionable creator progress.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing courses and manual content; preserve authorized material. Build learning paths organized around first-sale stages, lessons, exercises, resources and progress. Do not invent course content or completion claims.
- Integrate assignments with existing app deep links and shared projects; save outputs and explicit completion evidence. Support resume, accessible mobile reading, navigation and downloads with entitlements.
- Show next lesson/action and milestone progress; distinguish lesson completion from business outcomes. Reuse identity, First Sale Engine and event contracts.
- Provide authorized course management/versioning and preview; no unapproved publication or content replacement.

## Acceptance criteria
Progress persists across devices, lesson access respects entitlement, assignments link correctly, old courses preserved, completion not treated as sale.
