# ContentPaysUs completion scorecard (100 points)
Track incremental completion, not estimated time. Each point requires a documented acceptance criterion and evidence; do not count planning alone as operational implementation. Existing working features count only when audited against this scope. Unverified items score zero until verified. Report planned, implemented, CI verified, merged and production verified separately. Update evidence after each meaningful run; do not invent progress or force one-point increments.

| Workstream | Points | Acceptance breakdown |
|---|---:|---|
| Inventory and contracts | 10 | 2 actual source/registry audit; 3 complete feature/save-path inventory; 3 ownership/privacy/schema contracts; 2 automated coverage checks |
| Payments and memberships | 15 | 3 unified Buy/pricing; 2 My Membership; 3 checkout configuration and purchase guards; 3 webhook/legacy/portal lifecycle; 4 live founder/non-founder and billing acceptance |
| Brain foundation | 15 | 3 scoped retrieval; 3 typed adapter/provenance contract; 4 durable sync/reconciliation; 3 deletion/revocation/version handling; 2 integration tests |
| Historical content and analytics | 10 | 3 complete paginated content backfill; 3 verified metric linkage and preferences; 2 ongoing sync; 2 coverage/recovery acceptance |
| ProductWorks experience | 10 | 3 idea-first creation; 3 editable design/export; 2 current product and approved knowledge integration; 2 live creation acceptance |
| Connected handoffs and campaigns | 15 | 4 product-to-content campaign; 5 five existing destination receiver acceptance (one each); 3 safe retry/version/permission contract; 3 analytics feedback loop |
| All remaining feature adapters | 10 | 2 full inventory coverage verification; 6 weighted by fraction of eligible feature adapters passing lifecycle tests (round down); 2 cross-app retrieval acceptance |
| Operations Control | 10 | 3 typed plan/execution contracts; 3 durable workflow and approval/recovery; 2 control UI; 2 multi-app acceptance |
| Final ecosystem release | 5 | 2 security/regression; 1 historical migration/live sync acceptance; 1 production deployment and external dependency verification; 1 final evidence review |
| Total | 100 | |

## Initial checkpoint
2/100 provisional audit credit: actual registry, shared intelligence source, billing/pricing and existing handoff implementation inspected; evidence in master plan and handoff release gates. All other points remain unearned under this scorecard until explicit verification. This is incremental program acceptance, not a claim that only 2% of the existing software works.

## First execution milestone
Complete storefront/membership work on productworks/studio-membership-experience, then verify current product retrieval with scoped source ownership and provenance. Add tests and merge bounded PRs only after exact-head CI passes. Next build the product-to-content campaign vertical slice, historical indexing, shared sync and remaining adapters. Keep VIP Brain deferred.

## Verified development checkpoint — ProductWorks intelligence retrieval

**Current merged development score: 5/100.** This includes the initial 2/100 provisional audit checkpoint and 3/100 for scoped shared-intelligence retrieval, merged in PR #43 at `985ca044`. The new 3 points cover only the documented retrieval acceptance: canonical ProductWorks product records are read from `productworks_products`, source projects must match the authenticated owner and requested business, and reusable ProductWorks knowledge enters context only after explicit approval for that same owner/business. Legacy FunnelWorks product references remain available only for the default business. No durable sync, historical backfill, receiver handoff, or production behavior is credited here.


**Local and CI evidence:** `tests/contentPaysUsEcosystem.test.ts` proves canonical product retrieval, project-owner/business isolation, approved-versus-pending knowledge filtering, and default-business-only legacy fallback. Product-driven tool requests derive their business scope from the selected product's owner-checked project, and approved knowledge is included in the receiving AI context as reference data. The targeted ecosystem and ProductWorks test files pass 25/25; TypeScript passes; Vite production build, marketing prerender, and server bundle complete. The full suite passed 320/320 in `THREADSWORKS_TEST_OFFLINE=1` mode. Exact-head GitHub Actions run 46351250521 on `a984bcdf` passed lint, authentication tests, voice tests, full tests, and production build. Merge `985ca044` is verified on the development branch. Deployment and live acceptance remain pending; no additional CI/production points are earned.

## Payments and membership security work — partial, not yet scored

PR #44 merged Firebase Admin token verification (`f514e974`). PR #45 merged exact configured ThreadsWorks price validation, trusted return-origin checks, and UID-owned Stripe customer resolution (`a1147742`); exact-head GitHub Actions run `46352879113` passed. PR #46 merged configured ProductWorks `$9/month` validation, trusted redirect handling, and atomic duplicate/in-progress checkout guards (`334abc6b`); exact-head GitHub Actions run `46353437895` passed. The verified development score remains **5/100** because lifecycle reconciliation, full membership UI/entitlement proof, live founder/non-founder billing acceptance, and deployment verification are still open.

**Merged security change:** PR #47 protects subscription and Stripe identity fields in client-writable Firestore user profiles. Client profile creation may use only safe free defaults; billing fields can be changed only through trusted Admin SDK webhook paths. Exact-head CI run `46353956304` passed and merge `b85877c6` is on the development branch. This earns no payment points until the rules are deployed and live billing acceptance passes.

**Historical content indexing:** PR #48 merged as `8479eb7a`; exact-head run `46354894502` passed lint, authentication and voice regressions, full automated tests, and production build. It adds an authenticated resumable page backfill and status/dry-run endpoint with stable owner/business references, separate favorite state, owner-scoped analytics linkage, and draft/unknown metric protection. No historical points are earned yet: complete dry-run coverage, deletion/revocation reconciliation, ongoing sync, and production backfill acceptance remain open.

**Historical index consumption in review:** the follow-up tracks which individual analytics fields Meta actually returned, invalidates pre-field-availability checkpoints for a safe versioned reindex, deduplicates imported posts and analytics snapshots, and lets Shared Intelligence consume the complete paginated projection only after backfill completion. Incomplete users continue to receive an explicitly labeled current sample. The focused index/normalization suite passes 12/12; the full offline suite passes 340/340; TypeScript passes. Exact-head CI and PR review are pending. Historical points remain unearned, and the development score remains **5/100**.
