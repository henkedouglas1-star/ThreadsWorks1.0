# Prompt 29 — MeetingWorks & TeamWorks

## Objective
Enable permissioned collaboration and meeting follow-up.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing Beta apps and provider configuration; choose simplest supported meeting workflow (links/agenda/notes/tasks) before adding WebRTC complexity. If WebRTC already exists, harden signaling and room access; verify infrastructure before claiming live calls.
- Explicit participant consent before recording/transcribing; no covert capture. Summaries and action items editable and tied to authorized project. Retention/delete controls and restricted access.
- Team workspace roles owner/admin/member/viewer with least privilege, invitations, revocation and audit; reuse project membership and auth. No implicit access to personal creator memory or billing.
- Meeting tasks and shared project handoffs draft-first; no automated external invitations or messages without permission.

## Acceptance criteria
Invite/revoke and room access tested, no unauthorized records, recording consent enforced, summary clearly AI-generated, missing media infrastructure honestly disabled.
