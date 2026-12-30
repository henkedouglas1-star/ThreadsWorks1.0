# ThreadsWorks Automation, Zapier, Make & n8n Integration Guide

> **Marketplace Status:** Webhook-based and REST API connectivity is pending live acceptance for ThreadsWorks Pro ($7/month) and ContentPaysBundle accounts. Public Zapier App Directory listing is **pending official Zapier review and approval**.

## Authentication
Generate a scoped API key in **Integrations** (`/integrations`). Pass it in the `X-ThreadsWorks-API-Key` header:
```http
X-ThreadsWorks-API-Key: tw_live_<your_scoped_key>
Idempotency-Key: <unique-workflow-run-id>
```

## Supported Versioned REST Endpoints (`/api/v1/automation/*`)
- `POST /api/v1/automation/drafts` — Create a Threads draft (`drafts:write`)
- `POST /api/v1/automation/schedule` — Schedule exactly one post through the canonical Calendar transaction; use a stable idempotency key per post (`posts:schedule`)
- `PATCH /api/v1/automation/schedule/:postId` — Update a scheduled post (`posts:schedule`)
- `POST /api/v1/automation/schedule/:postId/cancel` — Cancel a scheduled post (`posts:schedule`)
- `GET /api/v1/automation/posts/:postId/status` — Retrieve publishing status (`posts:read`)
- `POST /api/v1/automation/smart-links` — Add a destination link to Smart Links (`smart_links:write`)

## Signed Outbound Webhooks
Outbound delivery is limited to HTTPS Zapier and Make hook domains; redirects are rejected. REST clients including n8n can call the API, but custom outbound webhook URLs and publish-result events are not enabled. Delivery is best effort (no retry guarantee), and unsent requests are never recorded as successful.

Every webhook request includes:
- `X-ThreadsWorks-Event`: `draft.created` | `post.scheduled` | `smart_link.created`
- `X-ThreadsWorks-Timestamp`: Unix timestamp in seconds
- `X-ThreadsWorks-Signature`: `v1=<HMAC-SHA256 hex of "${timestamp}.${rawBody}" using your webhook signing secret>`

## Native Collaboration Disclosure
Meta's public Threads Graph API does not currently expose a native co-authored post invitation endpoint. Collaboration planning records approvals and intended dates. Invitations and all collaboration publishing require manual completion; the planning feature does not send invitations or schedule external publishing.
