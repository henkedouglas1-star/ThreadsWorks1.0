# Prompt 15 — First Sale Engine & Success Score

## Objective
Guide creators toward a first paying customer.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Build a compact personalized onboarding baseline and milestone journey using shared goals and evidence: foundation, build, attract, convert, operate. Capture audience/problem/offer/readiness without unnecessary questions.
- Create explainable next-best-action rules and links into existing apps, with completion criteria, estimated effort labeled and one primary action. Support skipping, revisiting and manual corrections. AI may tailor wording, not fabricate progress.
- Define versioned Success Score rubric based on completed meaningful milestones (customer clarity, validated offer, conversations, offers made, actual first sale), not follower counts or predicted income. Show factors, evidence and missing inputs; separate self-reported vs verified events. No earnings guarantees.
- Dashboard: progress, next step, recent outcomes, optional weekly review, first-sale celebration only on evidence. Instrument activation and milestone completion without exposing private data.
- Integrate academy resources and marketplace/ThreadsWorks actions through existing draft handoffs; make guided path distinct from App Hub exploration.

## Acceptance criteria
New and returning creator paths work, scoring deterministic and explainable, no fake sale, skipped steps recover, deep links resolve, privacy respected.
