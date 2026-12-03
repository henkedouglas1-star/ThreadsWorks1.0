# Next Session Handoff — Start Here

**Updated:** 2026-12-03 (End of Session 13 — Prompt 13 StoreWorks Marketplace Improvements Deployed to Zero-Traffic Preview `threadsworks-00307-viw`)  
**Live Production Revision (100% traffic, UNTOUCHED):** **`threadsworks-00305-fer`** (`https://threadsworks.com`, Prompt 12 Intelligent Scheduling, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`)  
**Prompt 13 Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00307-viw`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`, commit `6a506a92652912e93e309fb3512d740379fdf2e8`, OCI `sha256:7f746f6769e15736642cf5d04e1c8a6f03a595fa0fe5ce135eaae33a2bc65cf5` / `linux/amd64` `sha256:291924f0b1991526e0912e0d1593cc01cbeba7831765fea6e8256cd8d5252254`)  
**Baseline Health (`main`):** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **480/480 PASS** · `npm run test:layout` **56/56 PASS** · `npm run build` PASS · Preview Smoke **16/16 + 10/10 PASS**

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/SUCCESS_ROADMAP.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request & Roadmap State

- **Authoritative Roadmap V2.1:** [docs/SUCCESS_ROADMAP.md](SUCCESS_ROADMAP.md) (exact Prompts 12–31 order preserved: Prompt 12 Deployed → Prompt 13 Preview Validated → Prompt 14 Shared Intelligence & Memory → Prompt 15 First Sale Engine & Success Score → Prompt 16 OfferWorks & SalesWorks → Prompt 17 Paid Marketplace & DeliveryWorks).
- **Prompt 13 (Marketplace Improvements):** Merged in **PR #122** (`6a506a9`), built as immutable image `sha256:7f746f67...` (Run `47064863398`), and deployed to zero-traffic preview **`threadsworks-00307-viw`** (Run `47065855995`, **16/16** smoke PASS). Live production **`threadsworks-00305-fer`** remains untouched at 100% traffic and preserved as the rollback target.
- **Remaining Open PRs (2 Draft PRs only — do NOT touch without explicit reconciliation task):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing)
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87)

---

## 2. Immediate Next Actions

1. **Founder Authenticated Preview QA on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app/marketplace` (`threadsworks-00307-viw`):**
   - Test publishing/editing an 80-page course with a long formatted description (up to 10,000 Unicode chars, emojis, `™ © ®`, headings, bullets, links), auto/AI short description, 1600×1000 Fit/Fill cover preview, staged upload progress & retry, mobile `Publish & Import` nav button, creator storefront, measured analytics in My Products, and Admin Moderation Queue.
2. **Founder-Authorized Zero-Rebuild Production Promotion (When Ready):**
   - `cloud-run-production-promote.yml`: `action=promote`, `target_revision=threadsworks-00307-viw`, `confirm_action=PROMOTE_TO_PRODUCTION` (rollback target preserved: `threadsworks-00305-fer`).
3. **Next Approved Roadmap Prompt (Wait for Founder Instructions):**
   - **Prompt 14 — Shared Intelligence & Memory** (`docs/SUCCESS_ROADMAP.md`). Do not begin until authorized.

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (`KI-006`):** Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, runtime SA roles, and deploy `firestore.rules` + `firestore.indexes.json` before enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`.
2. **GitHub deployment gates verified:** Both `preview` and `production` have `henkedouglas1-star` as required reviewer, administrator bypass disabled, and an explicit deployment branch rule for `main` only. Self-review remains available to the sole founder reviewer.
3. **Verify GCP Workload Identity Federation (`studio-6594275665-9cb0f`):** Confirm `contentpaysus-github` / `github-actions` provider `attribute_condition` enforces `assertion.repository == 'henkedouglas1-star/ThreadsWorks1.0'` and `assertion.ref == 'refs/heads/main'` before enabling autonomous queue execution.
4. **Optional Cloud Logging Read Access for CI:** Grant `roles/logging.viewer` to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com` if automated Cloud Run log reading is desired.

## Roadmap V2.1 execution

The disabled controller (`enabled: false`) tracks Prompt 13 at its authenticated preview QA and founder release gate. Antigravity runtime authentication has been switched to the restricted non-admin collaborator `threadsworks-dev-bot`, and all GCP WIF workflows now require founder trigger plus `preview`/`production` environment gates. Keep autonomous execution disabled until live Google Cloud identity isolation, authenticated release QA, and Antigravity’s separately tracked tests are verified. See [controller operations](roadmap-v2.1/OPERATIONS.md).

PR #126 was independently approved by `henkedouglas1-star` and merged at `e434d81`. Stale approval dismissal is configured on `main`; a bot-authored test PR with a subsequent push still needs to demonstrate live dismissal. Live Cloud WIF provider and IAM binding evidence, Antigravity scheduled restart evidence, Prompt 12 authenticated QA, and Prompt 13 authenticated preview and release verification remain pending. Keep the queue disabled.

### Release readiness evidence

The production workspace reached the Google sign-in screen. The zero-traffic Prompt 13 preview rendered Marketplace navigation, search and filters in a signed-out session. Preview deploy job [47065855995](https://github.com/henkedouglas1-star/ThreadsWorks1.0/actions/runs/47065855995) succeeded. These checks leave authenticated product and scheduling QA pending. The candidate remains revision `threadsworks-00307-viw` from commit `6a506a92652912e93e309fb3512d740379fdf2e8`. The existing promotion workflow and rollback target above apply after authenticated QA and explicit founder approval.

Live Google Cloud Console access was unavailable. Verify the current provider issuer, attribute mapping and conditions, and deployer service-account and inherited project IAM bindings. Confirm that the allowed repository, protected ref and reviewed release workflow identities are enforced and that other providers, impersonation grants or active keys do not provide an alternate path. Record redacted policy evidence before activation. Antigravity owns scheduled execution, restart recovery and stale-approval testing.
