# Prompt 18 — ProductWorks Expansion

## Objective
Improve product quality, editing and durable generation.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing editor, validation, export and worker infrastructure. Preserve existing products, versions, checkpoints and entitlement limits. Improve guided idea→knowledge→blueprint→generate→edit→validate→design→export workflow; resume only failed sections.
- Add reusable product type templates and cover generation/editing with marketplace 16:10 safe-area preview, optional image regeneration and cost controls. Improve mobile editor, autosave, undo/redo, reorder, revision preview and block locks.
- Strengthen durable dispatch, lease recovery, heartbeats, retries, cancellation and export version pinning; distinguish client-driven progress from actual autonomous workers. Verify Cloud Tasks/Scheduler/IAM only with authorized infrastructure access; do not enable strict durable dispatch without proof.
- Improve quality validation (missing/duplicated sections, placeholders, unsupported claims) with actionable feedback and non-destructive fixes. Export PDF/DOCX/Markdown/JSON using existing service; test real output layout and checksum. Draft handoffs to StoreWorks/DeliveryWorks.

## Acceptance criteria
Interrupted jobs resume without duplicate charges; export matches pinned version; mobile editing works; unauthorized access denied; worker gaps reported; file and quality tests.
