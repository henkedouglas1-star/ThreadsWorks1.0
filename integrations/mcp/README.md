# ThreadsWorks MCP draft pilot

Run with Node 24 from this directory using `npm ci --ignore-scripts` and `npm test`.
The tests start an ephemeral local HTTP server. No live credentials are needed.
This package is isolated from the main application. It has no production listener.

The resource server accepts short-lived RS256 access tokens marked at+jwt.
Supply a trusted HTTPS origin, issuer, pinned public key or issuer-configured
JWKS resolver, and a resolveGrant callback. Look up the active grant by issuer,
subject, client and token ID, including revocation checks. Return the linked
Firebase uid and allowed scopes, or null. Never use a model-supplied uid.
Only the intersection of granted and token scopes is exposed.

Implement store.list(uid, limit) as an owner-scoped Draft-only query returning
id, text, userId, status and updatedAt (ISO string). Implement
store.saveOnce(uid, requestId, text) as an atomic private draft creation
returning a string id. Bind retries to the same owner, key and content.
Reject conflicting key reuse and enforce account limits before committing.

Before enabling, integrate OAuth authorization and consent, real grant and
draft storage, request throttling, audit events and a preview-only mount.
Verify the production post schema and test against a Firebase emulator.
Do not enable publishing or scheduling. ChatGPT connection testing is pending.
