# Meta Threads Data Handling Audit (`META_DATA_HANDLING_AUDIT.md`)

**Application:** ThreadsWorks (`https://threadsworks.com`)  
**Legal Business Operator:** Douglas Cecil Henke, sole proprietor  
**Audit Date:** December 2026  
**Codebase Scope:** `henkedouglas1-star/ThreadsWorks1.0` (`main` + P0 Meta App Review PRs `#134` & Data Deletion PR)

> **Audit Standard:** Every technical statement below is verified directly against repository source code. Legal, contractual, and historical items that cannot be verified from source code alone are explicitly separated into **Section 8 — Founder Confirmation Required**.

---

## 1. Data Collected from Meta Threads API

Verified against `server.ts`, `server/analyticsService.ts`, and `server/socialIntelligenceService.ts`.

| Permission Scope (PR #134 Default Core Set) | Meta Graph API Endpoint(s) Called | Exact Fields Collected | Purpose |
| --- | --- | --- | --- |
| `threads_basic` | `GET /v1.0/me` (`server.ts`, `server/socialIntelligenceService.ts`) | `id` (`threadsUserId`), `username`, `name`, `threads_profile_picture_url`, `threads_biography` | Identify connected Threads account, display connection status in UI, and optionally ground creator brand profile when initiated by the user. |
| `threads_basic` | `GET /v1.0/me/threads` (`server/analyticsService.ts`, `server/socialIntelligenceService.ts`) | `id`, `text`, `timestamp`, `media_type`, `permalink` | Display user's published Threads posts in Analytics and support user-initiated brand/voice context discovery. |
| `threads_content_publish` | `POST /v1.0/{user-id}/threads`, `GET /v1.0/{container-id}`, `POST /v1.0/{user-id}/threads_publish` (`server.ts`) | Container ID, container status/error, published Threads post ID | Publish user-authored or user-scheduled single posts and multi-part self-threads directly to the user's own Threads profile. |
| `threads_manage_insights` | `GET /v1.0/{user-id}/threads_insights`, `GET /v1.0/{media-id}/insights` (`server/analyticsService.ts`) | Account & post metrics (`views`, `likes`, `replies`, `reposts`, `quotes`, `followers_count` where supported by Meta) | Display creator analytics dashboard and personalized performance summaries. |
| Token Verification | `GET https://graph.threads.net/debug_token` (PR #134 `server.ts`) | `app_id`, `is_valid`, `scopes` | Authoritatively verify active granted scopes and detect revoked/expired tokens without synthetic defaults. |

**Optional Scopes (Not Requested by Default in PR #134):**
- `threads_read_replies`, `threads_manage_replies` are excluded from the default OAuth flow (`CORE_THREADS_SCOPES` in `src/lib/threadsScopes.ts`) and are only requested when explicitly opted into. Explicit reply publishing is server-guarded on live verified `threads_manage_replies` permission.

**Data NOT Collected from Meta:**
- ThreadsWorks does **not** collect Meta passwords, private direct messages (Threads API does not provide DM access), payment card details from Meta, or third-party users' private/non-public data.

---

## 2. Storage Locations & Security Controls

Verified against `server.ts`, `server/analyticsService.ts`, `server/historicalContentBackfillService.ts`, `firestore.rules`, and `src/utils/threadsApi.ts`.

| Storage Layer | Exact Location / Collection | Contents Stored | Protection Controls |
| --- | --- | --- | --- |
| **Cloud Firestore** (GCP project `studio-6594275665-9cb0f`, named DB `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`) | `connections/{userId}` | Non-secret Threads metadata (`threadsUserId`, `threadsUsername`, `threadsProfilePictureUrl`, `threadsBiography`, `connectionStatus`, `verificationStatus`, `tokenMetadata.grantedScopes`, expiration timestamps) | Owner-scoped Firebase Auth + server-side `verifyAuthUser(..., { requiredToken: true })`. |
| **Cloud Firestore** | `connections_secure/{userId}` | Threads long-lived OAuth access token (`threadsAccessToken`) & token lifecycle timestamps | Server-side Admin SDK / owner-isolated storage; access tokens are redacted from structured logs (`logOAuthDiagnostic` strips `accessToken`, `longLivedToken`, `shortLivedToken`, `client_secret`, `appSecret`). |
| **Cloud Firestore** | `analytics_account/{userId}`, `analytics_posts` (`userId == uid`), `analytics_sync_state/{userId}` | Synced account insights, synced post text/permalinks/metrics, and sync timestamps | Owner-scoped queries (`where("userId", "==", uid)`). |
| **Cloud Firestore** | `shared_intelligence_historical_content` (`sourceCollection == "analytics_posts"`), `shared_intelligence_content_aliases` | Historical performance projections derived from synced `analytics_posts` | Owner-scoped; respects Shared Intelligence opt-out controls (`intelligence_consent`). |
| **Cloud Firestore** | `meta_data_deletion_requests/{confirmationCode}` | PII-free deletion receipt (`confirmationCode`, `status`, `scope`, `deletedCounts`, `completedAt`) | Contains **zero PII** (no email, username, Threads user ID, or token). |
| **Server Memory (Cloud Run)** | `threadsCredentialsCache` (`Map` in `server.ts`) | Short-lived in-process credential cache for active requests | Ephemeral (cleared on container restart and immediately deleted on disconnect/data deletion). |
| **User Browser** | `localStorage` (`threads_is_connected_{uid}`, `threads_connected_username_{uid}`) | Non-sensitive boolean connection flag and display username | Cleared immediately on disconnect (`clearThreadsLocalConnection`) and account switch. No OAuth secrets stored in `localStorage`. |

---

## 3. Authorized Internal Access

Verified against `AGENTS.md`, `docs/SECURITY.md`, and verified Cloud Shell IAM output recorded in permanent memory:
- **Runtime Application Access:** Cloud Run service (`threadsworks`, `us-west1`) runs with GCP service account access scoped to the project's Firestore database and Firebase Auth. All user API endpoints enforce verified Firebase ID token identity (`verifyAuthUser` / `verifyCaller`) so users can only access their own data.
- **Human Administrative Access:** Sole proprietor / founder account (`Douglas Cecil Henke`, `roles/owner`, `roles/firebase.admin` on GCP project `studio-6594275665-9cb0f`). No third-party employees, contractors, or external dev-bot accounts have GCP Cloud IAM access (`threadsworks-dev-bot` has zero GCP IAM grants; GitHub WIF is restricted exclusively to `refs/heads/main`).

---

## 4. Third-Party Processors & Service Providers

Verified against `package.json`, `server.ts`, `server/geminiClient.ts`, and `server/billingRegistry.ts`:

| Provider | Role | Receives Meta Threads Data? | Details |
| --- | --- | --- | --- |
| **Google Cloud Platform (Cloud Run, Cloud Firestore, Cloud Storage, Cloud Build, Secret Manager)** | Primary hosting, database, and secret management | **Yes (storage & compute infrastructure)** | Hosts the application runtime and Firestore database storing Threads tokens, metadata, and synced analytics. |
| **Google Firebase Authentication** | User authentication & ID token verification | **No** | Stores user login credentials (email / Google OAuth) to authenticate ThreadsWorks sessions. Does not receive Meta OAuth tokens. |
| **Google Gemini API (`@google/genai` via `server/geminiClient.ts`)** | AI content drafting, brand context discovery, and performance recommendations | **Yes — selectively, on user-initiated actions only (never OAuth tokens)** | See Section 5 below for exact verified data flows. |
| **Stripe** | Subscription billing & checkout | **No** | Handles paid membership billing only. Receives no Meta Threads OAuth tokens, posts, or analytics. |

---

## 5. Does Any AI Provider Receive Meta User Data? (Verified Technical Answer)

**YES — strictly limited, user-initiated, and never OAuth credentials:**
1. **Performance Recommendations (`server/performanceRecommendationService.ts`):** When a connected user refreshes or requests AI performance recommendations, aggregated/recent synced post text and engagement summaries from `analytics_posts` are sent to Google Gemini (`getAI()` / `callGenerateContentWithRetry`) to generate personalized content suggestions for that user.
2. **Creator Business / Brand Discovery (`server/socialIntelligenceService.ts`):** When a user explicitly initiates brand/business discovery using their connected Threads account, their Threads bio and up to 18 recent public post texts (`GET /v1.0/me` and `GET /v1.0/me/threads`) may be analyzed to populate editable creator profile fields.
3. **Shared Intelligence Context (`server/sharedIntelligenceService.ts`):** When a user invokes AI content generation and has **not** opted out of Shared Intelligence (`intelligence_consent`), summarized performance signals from their own `analytics_posts` can be included in their private prompt context.
4. **What is NEVER sent to AI providers:** Meta OAuth access tokens (`connections_secure`), app secrets, other users' data, or unconsented third-party profiles are **never** sent to Gemini.

> **Important Disclosure for Meta Questionnaire:** Answer **Yes** (or explain transparently) that Google Gemini API acts as a sub-processor for user-initiated AI content/recommendation features using the user's own post text/performance metrics, and confirm in Section 8 whether your active Gemini API billing tier contractually prohibits Google from training foundation models on API inputs (Google's paid Gemini API / Vertex AI terms do not use customer data to train models; free-tier API keys may—founder must confirm active billing tier!).

---

## 6. Data Retention & Deletion Behavior (Verified Code Paths)

Verified against `server/metaDataDeletionService.ts`, `server.ts`, and `src/marketing/marketingRoutes.ts`:

- **Retention:** Meta Threads OAuth tokens, profile metadata, and synced analytics are retained only while the user's Threads account remains connected to ThreadsWorks (or until the user disconnects, revokes access, or deletes their account).
- **Immediate Self-Service Disconnect & Deletion (`POST /api/threads/disconnect`, `POST /api/threads/delete-data`):**
  - Enforces verified Firebase ID token ownership (`401`/`403` otherwise).
  - Immediately deletes `connections/{uid}`, `connections_secure/{uid}`, `analytics_account/{uid}`, `analytics_sync_state/{uid}`, all `analytics_posts` where `userId == uid`, analytics-sourced `shared_intelligence_historical_content`, `shared_intelligence_content_aliases`, and clears `threadsCredentialsCache` and browser `localStorage`.
  - Issues a PII-free confirmation code (`twdel_...`) stored in `meta_data_deletion_requests`.
- **Automated Meta Data Deletion Callback (`POST /api/threads/data-deletion-callback`):**
  - Verifies Meta's HMAC-SHA256 `signed_request` using `crypto.timingSafeEqual`.
  - Locates matching user(s) by `threadsUserId`, runs the full deletion routine above, and returns `{ url: "https://threadsworks.com/data-deletion?confirmation=<code>", confirmation_code: "<code>" }`.
  - Public redacted status endpoint: `GET /api/threads/data-deletion-status/:code` (no login required, zero PII returned).
- **Full Account Deletion (`POST /api/account/delete` or email to `henkedouglas1@gmail.com`):**
  - Requires authenticated ownership + `{ confirm: "DELETE_MY_ACCOUNT" }`; deletes all Threads data, user profile/drafts/posts, and Firebase Auth user (`serverAuth.deleteUser(uid)`).
  - Manual email requests are processed within 30 days.
- **Public Deletion Instructions Page:** `https://threadsworks.com/data-deletion` (accessible without authentication, prerendered, linked from public site footers and sitemap).

---

## 7. Recommended Meta Data Handling Questionnaire Answers (Technical Baseline)

| Questionnaire Topic | Recommended Evidence-Backed Answer | Evidence Reference |
| --- | --- | --- |
| **Data Deletion Instructions URL** | `https://threadsworks.com/data-deletion` | `src/marketing/marketingRoutes.ts`, `dist/data-deletion.html` |
| **Data Deletion Callback URL (optional/if configured)** | `https://threadsworks.com/api/threads/data-deletion-callback` | `server.ts`, `server/metaDataDeletionService.ts` |
| **Privacy Policy URL** | `https://threadsworks.com/privacy` | `src/marketing/marketingRoutes.ts` |
| **Terms of Service URL** | `https://threadsworks.com/terms` | `src/marketing/marketingRoutes.ts` |
| **What Meta data do you store?** | Threads user ID, username, display name, bio, profile picture URL, long-lived OAuth access token, granted scope metadata, and (when synced by the user) the user's own Threads post text/permalinks and post/account insights. | Section 1 & Section 2 |
| **How is Meta data secured?** | HTTPS/TLS in transit; GCP Cloud Firestore encryption at rest; separate `connections_secure` token collection; Firebase Auth ID token verification on all user endpoints; token/secret redaction in server logs; HMAC-SHA256 signed OAuth state & origin allowlist (PR #134). | `server.ts`, `docs/SECURITY.md`, PR #134 |
| **Do you share Meta data with third parties / service providers?** | Only with essential infrastructure and AI service providers acting on the user's behalf: Google Cloud / Firestore (hosting & storage) and Google Gemini API (user-initiated AI writing & analytics recommendations using the user's own post text/metrics; never OAuth tokens). We never sell Meta user data or share it with data brokers or advertisers. | Section 4 & Section 5 |
| **How can users delete their data?** | Immediately via Settings → Disconnect inside ThreadsWorks, via Meta Threads Website Permissions (with automated callback support), via authenticated full account deletion, or by emailing `henkedouglas1@gmail.com` (processed within 30 days). | Section 6, `/data-deletion` |
| **How do you verify permissions & handle revocation?** | Server-side inspection via `GET https://graph.threads.net/debug_token` using the app access token (`TH|<APP_ID>|<APP_SECRET>`). Missing or revoked grants never default to enabled; reply scopes are not requested by default. | PR #134 (`src/lib/threadsScopes.ts`, `server.ts`) |

---

## 8. Founder Confirmation Required (Legal, Contractual & Historical Questions)

The following items **cannot be verified from source code alone** and require explicit confirmation by Douglas Cecil Henke before submitting the Meta Data Handling Questionnaire:

1. **Google Gemini API Billing Tier & No-Training Guarantee:** Confirm that the production `GEMINI_API_KEY` used on Cloud Run (`threadsworks`, `us-west1`) is attached to a **paid Google Cloud / Gemini API billing account** (where Google's paid API terms prohibit using customer prompts/outputs to train Google's models), rather than the free tier.
2. **Government / Law Enforcement Data Request Policy:** Confirm your sole-proprietorship policy for handling government or law enforcement requests (recommended standard: require a valid legal process such as a subpoena/court order, review for legal validity and scope minimization, notify the affected user unless legally prohibited, and maintain a log of any requests). Also confirm whether you have **ever received** any government data requests to date (historical fact — cannot be inferred from code).
3. **Prior Security Incidents / Data Breaches:** Confirm historically whether ThreadsWorks has experienced any unauthorized disclosure or security breach involving Meta Platform Data.
4. **GCP Firestore Backup / Point-in-Time Recovery (PITR) Retention Window:** Verify your GCP Firestore backup schedule (if enabled) so you know the maximum rolling backup expiry window after a live document is deleted.
5. **Meta App Dashboard Configuration:** Once PR #134 and this Data Deletion PR are reviewed, merged, and deployed to production (`threadsworks.com`), verify in the Meta App Dashboard that:
   - Privacy Policy URL = `https://threadsworks.com/privacy`
   - Terms of Service URL = `https://threadsworks.com/terms`
   - User Data Deletion Instructions URL = `https://threadsworks.com/data-deletion` (and optionally Data Deletion Callback URL = `https://threadsworks.com/api/threads/data-deletion-callback`)
   - Live `curl -I https://threadsworks.com/data-deletion` returns HTTP `200` without authentication.
