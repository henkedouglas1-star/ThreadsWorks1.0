# ThreadsWorks — ChatGPT Integration Phase 1 (Remote MCP Server)

## Overview
Implements a standards-compliant remote MCP server using the official `@modelcontextprotocol/sdk` TypeScript SDK and **Streamable HTTP** at `https://threadsworks.com/mcp`, with OAuth 2.1 + PKCE account linking over existing Firebase identities, all 12 core tools, cryptographic payload-bound approval enforcement, and a `/connect` management page (with Claude marked **Coming Soon**).

## Feature Flag (Disabled by Default in Production)
Production remains safely disabled until live Preview & MCP Inspector verification completes:
- **Server:** `MCP_SERVER_ENABLED=true` (defaults to `false` when unset)
- **Client:** `VITE_MCP_ENABLED=true` (defaults to `false` when unset)
- **Optional Public Base URL:** `MCP_PUBLIC_BASE_URL=https://threadsworks.com` (set to Preview URL during Preview validation)

## Environment Variables
| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `MCP_SERVER_ENABLED` | Optional | `false` | Enables `/mcp` and `/oauth/*` endpoints |
| `VITE_MCP_ENABLED` | Optional | `false` | Shows active status on `/connect` |
| `MCP_PUBLIC_BASE_URL` | Optional | `https://threadsworks.com` | Canonical issuer & resource URL in RFC 9728 / RFC 8414 metadata |

## Local & MCP Inspector Validation
1. Start the server with `MCP_SERVER_ENABLED=true MCP_PUBLIC_BASE_URL=http://localhost:3000 npm run dev`.
2. Run MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector http://localhost:3000/mcp
   ```
3. Verify `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, OAuth PKCE authorization via `/connect`, `initialize`, `tools/list` (all 12 tools), and `tools/call`.

## OpenAI Submission Readiness Checklist (Do Not Submit Publicly Yet)
- [x] Standards-compliant Streamable HTTP MCP endpoint (`/mcp`)
- [x] RFC 9728 Protected Resource Metadata & RFC 8414 Authorization Server Metadata
- [x] OAuth 2.1 + PKCE (`S256`) + Dynamic Client Registration with allowlisted redirect URIs
- [x] Explicit user consent & token revocation / disconnect on `/connect`
- [x] All 12 tools with Zod input schemas, owner-only isolation, and subscription enforcement
- [x] Cryptographic payload-bound single-use approval tokens for `schedule_posts` & `cancel_schedule`
- [x] Zero autonomous payments; zero exposure of Firebase, Meta, or Stripe secrets
- [x] Privacy Policy (`/privacy`), Terms (`/terms`), and Data Deletion (`/data-deletion`) verified
- [ ] Live Cloud Run Preview deployment & live MCP Inspector verification
- [ ] Founder approval to set `MCP_SERVER_ENABLED=true` in Production
- [ ] Public OpenAI ChatGPT Connector / App Directory submission (deferred to Phase 2)

## Remaining Blockers Before Production Enablement
1. **Persistent OAuth Token Storage:** Phase 1 stores OAuth authorization codes, active MCP tokens, and approval tokens in server memory (`McpOAuthService` / `McpApprovalStore`), which resets on Cloud Run cold starts or multi-instance scaling. Before enabling `MCP_SERVER_ENABLED=true` across multi-instance production traffic, persist hashed tokens and approval records in Firestore (`mcp_oauth_tokens`, `mcp_approvals`) with TTL cleanup.
2. **Live Preview Verification:** Deploy to Cloud Run Preview with `MCP_SERVER_ENABLED=true` and verify end-to-end with ChatGPT Custom Connector / MCP Inspector before enabling in Production.

## Consolidation of the private draft pilot (#190)

Use only the root SDK and /mcp router in #192. The pilot's separate listener, JWT verifier and dependency tree are retired. The existing opaque OAuth grant determines tool discovery and execution. Draft responses omit user IDs and retry keys. Browser requests must match the configured public origin. Non-browser clients can omit Origin. Use POST for stateless requests.

Keep MCP disabled in production. Drafts, scheduling, usage and analytics still rely on in-memory behavior, generation uses templates, and preview tokens alone do not prove user confirmation. Verify durable storage, real service integration and separate user confirmation before enabling writes.
