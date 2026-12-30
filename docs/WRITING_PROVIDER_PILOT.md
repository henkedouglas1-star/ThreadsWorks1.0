# Universal Writing Provider V1 — public release

## Product scope

Creators need better, more natural Threads posts, not another independent generator. The founder approved public eligibility from the first release. The initial acceptance target is 1, 4 and 7 posts generated with the chosen model and the same creator voice, factual grounding, format, review, repair, and scheduling contracts. Compare a fixed, consented evaluation set against Gemini for specificity, originality, voice match, grounded claims, draft acceptance, latency, and cost per accepted draft. No quality advantage is claimed before evaluation.

## Architecture and configuration

- Gemini remains the default; every signed-in user can select OpenAI in Settings → Preferences. The account preference is server-written to the existing account preferences collection. The chosen provider is pinned to the existing server-owned durable job, not inferred from the browser request or reselected during resume. Anonymous generation stays on Gemini.
- A single adapter feeds the existing batch writer, reviewer, repair, and replacement stages. The OpenAI Responses API receives the existing text prompts, constrained JSON schema (including wrapper for root arrays), and bounded output budget. The existing content and schema validators still decide acceptance. Other tools and guest generations remain on Gemini in V1.
- No additional services, subscriptions, SDK dependency, customer pricing changes, or billing changes. API keys remain server-side; no credentials or upstream error bodies leave the backend. The selected provider receives the text context required by the writing request; `store:false` is requested. This is not a claim of zero provider retention.
- With the existing `OPENAI_API_KEY` secret mounted, OpenAI is available by default to authenticated accounts on the approved release; `THREADSWORKS_OPENAI_WRITING_ENABLED=false` is the emergency kill switch. Optional `OPENAI_WRITING_MODEL` defaults to `gpt-6.1-terra` and must support Responses structured outputs; default model reasoning is disabled for this text task. Never put any key value in GitHub or the browser.
- No silent fallback from a selected OpenAI provider. If OpenAI is disabled/unavailable, switch to Gemini to start new work; an in-flight OpenAI generation cannot silently change models. Existing jobs use Gemini.
- Daily per-account call cap: default 20, adjustable with `OPENAI_WRITING_DAILY_CALL_LIMIT` (bounded 1–100). Service-wide daily call cap: default 20 across all accounts, adjustable by the operator with `OPENAI_WRITING_GLOBAL_DAILY_CALL_LIMIT` (bounded 1–1000). This preserves the initial total cost exposure when making the feature public. Each actual attempt atomically reserves against both caps in a server-only Firestore transaction, including failed attempts, across instances and retries. The shared cap is provider calls, not posts. Upper per-call guardrails: 80,000 input bytes, 14,000 output tokens, at most 55 seconds and the existing pipeline deadline. Actual billing is token-based; monitor the provider usage dashboard and configure project spend controls before increasing capacity.

## Acceptance and release

1. Focused offline unit tests validate default/disabled state, structured schema conversion, normalized responses, reservation-before-fetch, bounded daily calls, timeout/failure sanitization, and both existing generation paths. Full TypeScript/build/regression and independent review are required through CI.
2. Deploy approved preview at zero production traffic through existing immutable-image workflow. Confirm secret reference without reading its value, kill switch not disabled, and budget controls.
3. Verify an ordinary signed-in account can select both providers; unauthenticated and cross-user requests cannot select OpenAI. Test missing key and unavailable flag, no silent provider fallback, and no extra usage reservation on rejected model selection.
4. Select OpenAI using an ordinary verified account; generate a 1-, 4-, and 7-post batch within the shared quota, including a durable resume with a preference change, and check real model usage and accepted results. Exercise capped/failed calls and verify unchanged Gemini path, cancellation and scheduling. Use offline mocks to cover exhaustion without consuming paid capacity.
5. Compare quality against the same requests in Gemini. Promote the reviewed preview digest only following founder approval and passing existing smoke tests.
6. Verify production via the same authenticated workflow; use the kill switch or restore the prior revision if necessary. Public eligibility is founder-approved; any material increase in paid capacity requires budget review and authorization.

## Current readiness

Implementation candidate only. Offline focused tests are possible without a live provider credential; full repository validation, real OpenAI calls, live Firestore authorization, preview and production remain unverified. Do not describe the feature as live until these checks pass.
