# Prompt 14 — Shared Intelligence & Memory

## Objective
One consent-aware creator knowledge layer.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing Shared Intelligence, Memory, Creator Context and open/merged recovery work before changing contracts. Reuse identity, projects and storage; consolidate duplicate context sources via adapters.
- Define versioned profile, audience, voice, goals, offers, expertise, exclusions, channels and evidence records with provenance, timestamps and user-editable fields. Distinguish user assertions from AI inferences; ask before persisting sensitive/inferred facts. Provide explicit review, edit, delete and opt-out controls.
- Add deterministic context resolver with per-app scoped fields, bounded prompt budget, precedence (explicit current instruction > approved project > approved profile > defaults), freshness, fallback and traceable source IDs. Never treat stored content as agent instructions.
- Synchronize approved context across content, responder, marketplace, ProductWorks and offer workflows; preserve per-project overrides and drafts. Migrate incrementally, dual-read if needed, idempotent backfill with dry run and rollback plan; no destructive migration.
- Introduce shared domain events and contracts for milestone evidence and handoffs without building future app features. Document ownership, retention and privacy boundaries.

## Acceptance criteria
Cross-app context consistent, edits propagate, overrides win, deleted data not reused, account isolation, old records supported, context budget bounded.
