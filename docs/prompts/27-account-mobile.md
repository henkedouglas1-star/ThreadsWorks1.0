# Prompt 27 — Unified Account & Mobile Experience

## Objective
Make the ecosystem consistent across devices.

## Execution contract
Read repository AGENTS.md and permanent docs, inspect actual implementation and current main before coding. Follow MASTER_CONTROLLER.md. Reuse existing services, contracts, auth, entitlement checks, design system and event infrastructure; avoid duplicate systems. Preserve user data, legacy records, drafts, scheduled posts, public listings, billing and owner protections. No new production permissions or destructive migrations. Treat this specification as a proposed implementation boundary; pause on material product decisions not covered here. Work in isolated branch; parallelize only independent work within this prompt. Add server-side validation, authorization, idempotency where applicable, structured redacted errors, bounded AI cost, responsive/accessibility tests. Verify current official provider documentation when integrating APIs. Do not claim live verification from mocks.

## Required validation and handoff
Run repository-supported lint/typecheck, auth/voice, full regression, production build/server syntax and responsive layout tests; add focused regression tests for acceptance criteria, failure paths and security. Record exact commands, counts, failures, skipped tests and live limitations. CI must pass for exact commit before merge. Update existing permanent docs and queue checkpoint; report PR, commit, changed files, measured results, unresolved risks and next eligible assignment. No production promotion. If preview is needed use immutable reviewed artifact and zero production traffic, no real customer writes. Never bypass gates.

## Implementation scope
- Audit auth, account, app hub and PWA. Diagnose Add to Home Screen Google sign-in using supported Firebase/browser flows; verify redirect origins, session persistence and safe return routes. Never weaken OAuth or expose tokens.
- Consolidate preferences for theme, favorites/recent apps, timezone and notifications into existing account storage with migration from local settings and conflict handling. Keep reasonable offline fallback; no destructive overwrites.
- Improve global responsive headers/nav, accessible forms, keyboard/focus, safe areas, loading/error recovery and canonical app URLs. Test mobile and desktop, light/dark, installed PWA and normal browser where available.
- Preserve founder server-authoritative entitlement and regular account restrictions; clear consent for notifications and sign-out/account switching. Do not modify production authentication configuration without approval.

## Acceptance criteria
Account isolation and entitlement regression, cross-device settings, mobile layout and deep links; actual installed-PWA OAuth marked unverified if device unavailable.
