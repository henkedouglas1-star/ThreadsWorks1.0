# Prompt 21 — DemandWorks & TopicSniper

## Objective
Surface relevant buyer-intent opportunities responsibly.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing TopicSniper and DemandWorks; use only authorized API/data sources and user-provided material. Verify current platform permissions; no unauthorized scraping, mass harvesting or evasion. Provide manual input fallback.
- Define opportunity records with source URL, observed text/time, topic, relevance and explainable intent signals; distinguish evidence from inference and stale/unavailable data. No sensitive profiling.
- Search/filter/save/dismiss opportunities; dedup and respect exclusions, rate limits and source terms. Rank by relevance and freshness, not fabricated purchase probability.
- Draft contextual replies or outreach in existing responder/messenger and optionally add CRM lead after user review; no automatic messaging. Log source and outcomes with privacy-safe retention.

## Acceptance criteria
No source access produces honest empty state; duplicates collapse; ranking explainable; stale evidence labeled; outreach remains draft; rate limits enforced.
