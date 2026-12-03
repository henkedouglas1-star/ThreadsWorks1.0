# Prompt 23 — Connected Application Workflows

## Objective
Make apps operate as one coherent system.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing native handoffs/campaign PRs and canonical routes. Define versioned typed handoff envelope with source, destination, project, entity/version, context references, actor and idempotency key.
- Connect offer→product→marketplace→promotion, demand→responder→CRM, analytics→campaign, Academy→action and first-sale milestones using existing modules. Draft by default; user previews and confirms external side effects.
- Shared project workspace, activity history and campaign associations; preserve origin and version references, permission checks at destination. Provide retry, cancel and recoverable failures.
- Avoid duplicating data; use references and minimal snapshots for pinned artifacts. Migrate aliases safely, maintain deep links, instrument completion events and handoff failures.

## Acceptance criteria
End-to-end draft handoffs preserve data, no duplicate records or unauthorized actions, deep links/auth return work, legacy flows unchanged.
