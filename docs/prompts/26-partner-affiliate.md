# Prompt 26 — Partner Hub & AffiliateWorks

## Objective
Provide transparent referral tools and partner resources.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit existing Share & Earn, Partner Hub and AffiliateWorks. One referral identity and attribution contract; shareable links, promotional assets and creator education. Preserve existing approved commission configuration (do not hardcode remembered percentages).
- Record referral click/conversion with consent and bounded attribution; dedup, prevent obvious self-referrals and replay, distinguish pending/approved/reversed. Use verified billing events only for commission calculations.
- Dashboard with actual attribution, status and clear terms; admin review and audit. No automatic payouts, financial policy changes or live activation without authorization; sandbox calculations only for new flows.
- Integrate marketplace referrals only if supported by approved terms and paid marketplace readiness. Provide accessible copy/share and disclosure guidance.

## Acceptance criteria
Attribution idempotent, refunds reverse eligible calculations per approved policy, no fake earnings, private partner data isolated, no payout executed.
