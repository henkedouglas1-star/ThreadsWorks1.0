# Next Session Handoff — Start Here

**Updated:** 2026-12-02 (End of Session 12 — Prompt 12 Hardened Intelligent Scheduling Release LIVE on `threadsworks.com`)  
**Live Production Revision (100% traffic):** **`threadsworks-00305-fer`** (`https://threadsworks.com`, commit `f5f2655ac4927b95e62eadf08b9d9dbb3f3cb09c`, OCI `sha256:f88552e5...` / `linux/amd64` `sha256:88f088c0...`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00301-biq`**  
**Live Preview Revision (0% production traffic, tag `preview`):** **`threadsworks-00304-xuq`** (`https://preview---threadsworks-w6rbim5tsa-uw.a.run.app`)  
**Baseline Health (`main`):** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **474/474 PASS** (incl. 18/18 scheduling tests) · `npm run test:layout` **56/56 PASS** · `npm run build` PASS · Production Smoke **34/34 PASS**

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/SUCCESS_ROADMAP.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request & Roadmap State

- **Authoritative Roadmap V2.0:** [docs/SUCCESS_ROADMAP.md](SUCCESS_ROADMAP.md) (Prompts 12–31 aligned to approved order: Prompt 13 Marketplace Improvements → Prompt 14 Shared Intelligence & Memory → Prompt 15 First Sale Engine & Success Score → Prompt 16 OfferWorks & SalesWorks → Prompt 17 Paid Marketplace & DeliveryWorks).
- **Prompt 12 (Intelligent Scheduling & Success Roadmap):** **LIVE on `https://threadsworks.com` (`threadsworks-00305-fer`)** via PR #116 (`77946b1`) + PR #117 (`f5f2655`), promoted zero-rebuild in Run `46933813345` and inspected in Run `46933873065`.
- **Remaining Open PRs (2 Draft PRs only — do NOT touch without explicit reconciliation task):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing)
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87)

---

## 2. Immediate Next Actions

1. **Founder Authenticated Live Verification on `https://threadsworks.com` (`threadsworks-00305-fer`):**
   - Test **1-post**, **4-post**, and **7-post** generation with `"Fill today's available Calendar gaps after generation (overflow saved as drafts)"` enabled, **Schedule All to Calendar** across Content Engine / Library / Daily Plan / Weekly Plan, and live **Daily Content Plan** refresh after scheduling or canceling.
   - Instant rollback if ever needed: GitHub Actions → `Cloud Run production promote and rollback` → `action=rollback`, `target_revision=threadsworks-00301-biq`, `confirm_action=ROLLBACK_PRODUCTION`.
2. **Next Approved Roadmap Prompt (Wait for Founder's Complete Development Instructions):**
   - **Prompt 13 — Marketplace Improvements** (`docs/SUCCESS_ROADMAP.md`). Do not begin until the founder provides its full prompt.

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
2. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself.
3. **Optional Cloud Logging Read Access for CI Diagnostics:**
   - Grant `roles/logging.viewer` to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com` if automated Cloud Run log inspection is desired in future sessions.

## Roadmap V2.1 execution

On merge of this installation the V2.1 prompt files are available under `docs/prompts/`. Treat the earlier instruction to await the full Prompt 13 as satisfied for file availability only. Activation, baseline QA, active-work reconciliation and release approvals remain separate.
