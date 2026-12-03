# Prompt 25 — Community

## Objective
Enable safe creator collaboration and peer support.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing community modules. Reuse consented public profiles; build topics, posts, replies, discovery and membership with clear visibility settings. Start with simple groups/topics rather than complex social network.
- Add report/block/mute, moderation queue, rate limits, admin roles and audit history; protect private identities and prevent harassment/spam. No automatic sanctions solely on reports.
- Support sharing published resources and asking for feedback; optional project collaboration only with explicit access grants. No private draft exposure.
- Notifications opt-in, deduped and configurable; no unsolicited external messaging. Measure useful participation and creator outcomes without fabricated engagement.

## Acceptance criteria
Visibility and roles enforced, block/mute works, report moderation audited, spam controls, deleted/private content inaccessible, accessible mobile UI.
