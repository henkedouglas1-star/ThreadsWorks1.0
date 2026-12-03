# Prompt 20 — Content Intelligence

## Objective
Improve content quality and reusable campaign planning.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Reuse Creator Context, Content Engine, responder, existing generation jobs and scheduling. Add goal-driven weekly plans and campaign templates with audience, topics, offer, channel and draft outputs. Avoid separate generation engine.
- Content quality feedback for specificity, usefulness, voice, variety, hooks and relevant CTA; distinguish subjective AI assessment from measured performance. Keep Threads constraints and multipart handling centralized.
- Reusable brand art prompts, album reuse and image retry/cost controls. Optional Instagram-specific drafts only where supported; no implied external publishing capability.
- Learn from creator-approved preferences and actual analytics, not fake virality scores. Preserve human edit and explicit scheduling choice; use current scheduler for bulk/auto-fill and overflow.

## Acceptance criteria
Campaign drafts reproducible, context respects exclusions, per-channel limits checked, no duplicate scheduling/AI charges, existing 1/4/7 flows and responsiveness preserved.
