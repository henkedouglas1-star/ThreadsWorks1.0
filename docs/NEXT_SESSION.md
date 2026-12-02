# Next Session Handoff — Start Here

**Updated:** 2026-12-01 (Session 11 — Prompt 12 Intelligent Scheduling & Approved Success Roadmap V2.0)  
**Live Production Revision (100% traffic — UNTOUCHED):** **`threadsworks-00301-biq`** (`https://threadsworks.com`, commit `f721e7b9ea556257a973e34ee12cd3ad7afe1f43`, OCI `sha256:cb4c09fd...`, `timeout=1800s`, background workers enabled, `CONTENTPAYS_FOUNDER_UID=SET`, `CONTENTPAYS_FOUNDER_EMAIL=SET`)  
**Previous Production Revision (Instant Rollback Target):** **`threadsworks-00298-how`**  
**Baseline Validation (Prompt 12):** `npm run lint` PASS · `test:auth` **23/23 PASS** · `test:voice` **13/13 PASS** · `npm test` **470/470 PASS** (incl. 14 new intelligent scheduling tests) · `npm run test:layout` **56/56 PASS** · `npm run build` + `node --check dist/server.cjs` PASS

Read this file first at the start of any new session (Antigravity, Codex, or ChatGPT), followed by `AGENTS.md`, `docs/SUCCESS_ROADMAP.md`, `docs/CURRENT_STATE.md`, `docs/DEPLOYMENT_RUNBOOK.md`, and `docs/MASTER_BACKLOG.md`.

---

## 1. Current Pull Request & Roadmap State

- **Authoritative Roadmap Saved:** [docs/SUCCESS_ROADMAP.md](SUCCESS_ROADMAP.md) (Founder-Approved Roadmap V2.0, Prompts 12–31 in exact Critical/High/Medium/Later order).
- **Prompt 12 (Intelligent Scheduling & Success Roadmap):** Implemented, validated (`470/470` tests + `56/56` Chrome layout audit PASS), merged to `main`, and staged on zero-traffic Preview (`preview` tag) for founder verification. **Production traffic (`threadsworks-00301-biq`) remains untouched pending explicit founder authorization.**
- **Remaining Open PRs (2 Draft PRs only — do NOT touch without explicit reconciliation task):**
  - **PR #87** (`productworks/intelligence-recovery`, Draft, CI passing)
  - **PR #88** (`productworks/handoff-recovery`, Draft, stacked on #87)

---

## 2. Immediate Next Actions

1. **Founder Authenticated Live Preview QA on `https://preview---threadsworks-w6rbim5tsa-uw.a.run.app` (Prompt 12):**
   - Test **1-post**, **4-post**, and **7-post** generation with `"Fill today's available Calendar gaps after generation (overflow saved as drafts)"` enabled (confirm immediate generation with no blocking preview gate, real scheduled slots populated on Calendar, overflow drafts saved cleanly, and clear completion summary card).
   - Test **Schedule All to Calendar** in Content Engine, Content Library, Daily Content Plan, and Weekly Content Plan (confirm real counts, atomic scheduling, overflow explanations, and instant refresh).
   - Confirm **Daily Content Plan** displays live Scheduled / Published / Open / Unavailable states and reflects newly scheduled/canceled posts immediately.
2. **Production Promotion (Only After Explicit Founder Authorization):**
   - Execute `Cloud Run production promote and rollback` (`action=promote`, `confirm_action=PROMOTE_TO_PRODUCTION`) using the verified Prompt 12 preview revision while keeping **`threadsworks-00301-biq`** preserved for instant rollback.
3. **Next Approved Roadmap Prompt (Wait for Founder Authorization):**
   - **Prompt 13 — ProductWorks Studio Completion, Mobile UX & Production Acceptance** (`docs/SUCCESS_ROADMAP.md`).

---

## 3. Remaining Optional / Hardening Founder Manual Actions

1. **Verify ProductWorks Durable Worker Infrastructure (Before Enabling `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true`):**
   - Confirm Cloud Tasks queue, Cloud Scheduler sweep job OIDC flags, and runtime SA roles (`roles/datastore.user`, `cloudtasks.tasks.create/get`, `iam.serviceAccounts.actAs`, `roles/run.invoker`), and deploy `firestore.rules` + `firestore.indexes.json`.
2. **Configure GitHub `production` Environment Required Reviewer (Recommended Hardening):**
   - GitHub Repo → **Settings → Environments → `production`** → Enable **Required reviewers** and add yourself.
3. **Optional Cloud Logging Read Access for CI Diagnostics:**
   - Grant `roles/logging.viewer` to `contentpaysus-deployer@studio-6594275665-9cb0f.iam.gserviceaccount.com` if automated Cloud Run log inspection is desired in future sessions.
