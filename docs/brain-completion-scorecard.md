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

## Payments and membership security work in progress — not yet scored

PR #44 merged the Firebase Admin token verification guard on the development branch (`f514e974`). The next payment change is being prepared on top of that merge and is not yet merged or scored. It removes automatic Stripe price discovery/creation and accepts only the explicitly configured monthly `$7` or yearly `$59` recurring USD price after checking active status, exact amount, interval and interval count. Checkout and portal return URLs are restricted to known/server-configured origins. Customer resolution ignores client-writable `users/{uid}.stripeCustomerId` and email-only matches; it uses server-owned UID mappings or Stripe metadata that confirms the Firebase UID. The legacy flow still needs end-to-end subscription lifecycle reconciliation, membership UI and entitlement proof, live founder/non-founder billing acceptance, exact-head CI and merge before any payment points are awarded.

**Current in-progress evidence (not CI/merge verified):** targeted billing, ownership, auth, ecosystem and ProductWorks tests passed 36/36; full offline suite passed 331/331; Vite production build, prerender and server bundle completed. TypeScript is being rerun after fixing Stripe SDK type compatibility. These local checks do not increase the verified development score, which remains **5/100**. Billing secrets/configuration and live acceptance remain external deployment requirements.
