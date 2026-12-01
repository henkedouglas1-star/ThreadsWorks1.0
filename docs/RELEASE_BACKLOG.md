# Release backlog — 2026-11-30

## Baseline and recovery
- GAS synchronized main: `033dfdb56b70bdd9fe2d684da9a2055fffdde9c3`.
- Combined PR #90 validated at `9c640db77431c900b3381f908bce90e0a1eec0e9`, CI run 46543124656.
- Preserve PRs #86 security, #87 intelligence, #88 handoffs, #89 calendar until semantic reconciliation is verified. Do not blindly merge older implementations.
- GAS report described 60 cumulative files; GitHub showed 39 changed relative to prior main. Reconcile manifest before declaring exact parity.

## Release blockers (not deferred)
- [ ] Reconcile security rules, entitlement service, FunnelWorks usage and outstanding PR changes.
- [ ] Verify retry-safe draft creation, Firestore missing-document reads, interrupted recovery and concurrent scheduling.
- [ ] Verify publishing cadence; restrict unsupported intervals rather than promise delivery.
- [ ] Inspect deployment triggers and rollback readiness.
- [ ] Validate combined head, merge only when safe, pull into GAS, obtain publishing approval and smoke test.
- [ ] Keep unverified ProductWorks functionality restricted and In Development.

## Deferred Calendar enhancements
- [ ] Monthly bulk generation and scheduling; preserve one-post-per-day planner.
- [ ] Remaining legacy lifecycle action cleanup.
- [ ] UI polish, mobile and desktop interaction coverage, status/cache refresh improvements.
- [ ] Durable restart recovery and idempotency enhancements beyond verified release safety.

## ProductWorks live certification (required before lifting restrictions)
- [ ] Verify Cloud Tasks queue, worker/runtime IAM, OIDC, environment and scheduler sweep.
- [ ] Firestore emulator security tests and named database indexes.
- [ ] Live AI model and five consecutive generations, interrupted worker recovery.
- [ ] Editor save/reopen, locked blocks and version restoration.
- [ ] Visual PDF/DOCX QA, mobile downloads, live entitlements and five native handoffs.
- [ ] Legacy Launch Kit and Universal Commerce live compatibility.

## Development workflow
- [ ] Verify full GitHub-first push/validate/pull round trip without GAS generation credits.
- [ ] Document synchronization and rollback procedure; avoid parallel divergent workspaces.

No production deployment is authorized by this backlog. Do not store credentials here.
