# Prompt 16 — OfferWorks & SalesWorks

## Objective
Turn customer understanding into offers and conversations.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing OfferWorks/SalesWorks and CRM aliases; one customer/lead record system. Build guided problem, audience, outcome, evidence, positioning, offer scope, pricing rationale and objections; editable AI drafts with no fabricated proof or guaranteed results.
- Version offers and associate them with projects and products. Provide validation checklist and export/copy, handoff to ProductWorks, ThreadsWorks and marketplace draft only.
- Minimal CRM stages: discovered, conversation, qualified, offer sent, won/lost; notes, consent/source, next action, follow-up due, outcome and user-confirmed value. Deduplicate contacts, allow edit/archive/export. Avoid collecting unnecessary personal data.
- Generate contextual discovery questions, sales replies and follow-up drafts; no unsolicited automated messaging. Track actual outcomes and milestone events; honor suppression/opt-out.

## Acceptance criteria
Offer revisions preserve originals; pipeline updates and follow-up dates persist; cross-account access denied; AI never sends messages; won event idempotent.
