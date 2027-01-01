/**
 * ThreadsWorks Remote MCP Streamable HTTP & OAuth 2.1 Router (Phase 2 — Firestore Persistent)
 *
 * Production behavior:
 * - Requires Firestore persistence for OAuth, approvals, rate limits, idempotency,
 *   activity logs, and domain data — fails closed (503) if Firestore is unavailable
 *   (no silent fallback to mock/in-memory data in production).
 * - Exposes independent user approval confirmation endpoints:
 *   `GET /api/mcp/approvals/:token` and `POST /api/mcp/approvals/:token/confirm`
 *   (strictly authenticated with Firebase ID token).
 */

import express, { type Request, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { getMcpBaseUrl, isMcpEnabled } from "../../shared/mcpTypes";
import {
  FirestoreMcpApprovalStore,
  type McpApprovalStore,
} from "./mcpApprovalService";
import {
  FirestoreMcpOAuthPersistence,
  McpOAuthService,
} from "./mcpAuthService";
import {
  FirestoreMcpDataAdapter,
  type McpDataAdapter,
} from "./mcpDataAdapter";
import {
  FirestoreMcpActivityLogger,
  FirestoreMcpRateLimiter,
  type McpActivityLogger,
  type McpRateLimiter,
} from "./mcpRateLimitAndAudit";
import { createThreadsWorksMcpServer } from "./mcpToolsRegistry";
import { hasOwnerEntitlement } from "../ownerEntitlement";

// The MCP SDK serializes a fixed list of tool fields. Add the Apps SDK
// OAuth descriptors only to native definitions already authorized for discovery.
class ChatGptTransport extends StreamableHTTPServerTransport {
  override send(...args: Parameters<StreamableHTTPServerTransport["send"]>) {
    const [message] = args;
    if ("result" in message && Array.isArray(message.result.tools)) {
      for (const tool of message.result.tools) {
        if (!["preview_native_schedule", "schedule_posts_native", "cancel_schedule_native"].includes(tool.name)) continue;
        const securitySchemes = [{ type: "oauth2", scopes: ["schedule:write", "schedule:native"] }];
        tool.securitySchemes = securitySchemes;
        tool._meta = { ...tool._meta, securitySchemes };
      }
    }
    return super.send(...args);
  }
}

export interface McpRouterOptions {
  oauthService?: McpOAuthService;
  adapter?: McpDataAdapter;
  approvals?: McpApprovalStore;
  rateLimiter?: McpRateLimiter;
  activityLogger?: McpActivityLogger;
  verifyFirebaseToken?: (token: string) => Promise<{ uid: string; email?: string } | null>;
  forceEnabled?: boolean;
  baseUrl?: string;
  previewTestUids?: readonly string[];
  // Test-only dependency injection. Production always uses live Firebase owner verification.
  founderOnly?: boolean;
  verifyFounderEntitlement?: (uid: string) => Promise<boolean>;
  publicRollout?: boolean;
  verifyPublicAccount?: (uid: string) => Promise<boolean>;
}

export function createThreadsWorksMcpRouter(
  serverDb: Firestore | null,
  serverAuth: Auth | null,
  options: McpRouterOptions = {}
) {
  const router = express.Router();

  // Production fails closed if Firestore is unavailable and no explicit test doubles are injected
  const persistenceReady = Boolean(
    serverDb || (options.oauthService && options.adapter && options.approvals && options.rateLimiter && options.activityLogger)
  );

  // Tagged preview revisions share production infrastructure. Never allow customer
  // accounts, production MCP credentials, or actual scheduling mutations there.
  const previewMode = options.previewTestUids !== undefined || process.env.THREADSWORKS_DISABLE_BACKGROUND_WORKERS === "1" || Boolean(process.env.MCP_PREVIEW_TEST_UIDS);
  const previewUids = options.previewTestUids ?? (process.env.MCP_PREVIEW_TEST_UIDS || "").split(":").filter(Boolean);
  const previewUidSet = new Set(previewUids);
  const namespace = previewMode ? "mcp_preview" : "mcp";
  const resolveBaseUrl = () => options.baseUrl || getMcpBaseUrl();
  const founderOnly = !previewMode && (options.founderOnly ?? (process.env.MCP_PRODUCTION_FOUNDER_ONLY === "true"));
  const publicRollout = !previewMode && (options.publicRollout ?? (process.env.MCP_PUBLIC_ROLLOUT_ENABLED === "true"));
  const ownerUid = process.env.CONTENTPAYS_FOUNDER_UID?.trim();
  const verifyFounder = options.verifyFounderEntitlement ?? hasOwnerEntitlement;
  const allowedUid = async (uid: string) => {
    if (previewMode) return uid !== ownerUid && previewUidSet.has(uid);
    if (founderOnly && publicRollout) return false;
    if (founderOnly) {
      try { return await verifyFounder(uid); } catch { return false; }
    }
    if (publicRollout) {
      // OAuth refresh and access remain tied to a currently active Firebase account.
      try {
        if (options.verifyPublicAccount) return await options.verifyPublicAccount(uid);
        const account = await serverAuth?.getUser(uid);
        return Boolean(account && !account.disabled);
      } catch { return false; }
    }
    return true;
  };
  // Canonical production requires one explicit activation mode. Incompatible flags fail closed.
  const productionReady = previewMode || (!(founderOnly && publicRollout) && (founderOnly
    ? resolveBaseUrl() === "https://threadsworks.com" && Boolean(options.verifyFounderEntitlement || (ownerUid && process.env.CONTENTPAYS_FOUNDER_EMAIL?.trim()))
    : publicRollout
      ? resolveBaseUrl() === "https://threadsworks.com" && Boolean(serverAuth || options.verifyPublicAccount)
      : options.forceEnabled === true || resolveBaseUrl() !== "https://threadsworks.com"));
  const previewReady = !previewMode || (
    previewUids.length > 0 &&
    previewUids.every(uid => /^[A-Za-z0-9_-]{1,128}$/.test(uid)) &&
    /^https:\/\/[a-z0-9-]+---[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(resolveBaseUrl())
  );

  const oauth = options.oauthService || (serverDb ? new McpOAuthService(new FirestoreMcpOAuthPersistence(serverDb, namespace), allowedUid) : null);
  const adapter = options.adapter || (serverDb ? new FirestoreMcpDataAdapter(serverDb, namespace) : null);
  const approvals = options.approvals || (serverDb ? new FirestoreMcpApprovalStore(serverDb, namespace) : null);
  const rateLimiter = options.rateLimiter || (serverDb ? new FirestoreMcpRateLimiter(serverDb, 60, 60_000, namespace) : null);
  const activityLogger = options.activityLogger || (serverDb ? new FirestoreMcpActivityLogger(serverDb, namespace) : null);

  const checkEnabled = () => Boolean((options.forceEnabled || isMcpEnabled()) && previewReady && productionReady && persistenceReady && oauth && adapter && approvals && rateLimiter && activityLogger);

  async function resolveFirebaseCaller(req: Request): Promise<{ uid: string; email?: string } | null> {
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    try {
      const decoded = options.verifyFirebaseToken
        ? await options.verifyFirebaseToken(token)
        : await serverAuth?.verifyIdToken(token, publicRollout);
      return decoded && await allowedUid(decoded.uid) ? { uid: decoded.uid, email: decoded.email } : null;
    } catch {
      return null;
    }
  }

  // ── RFC 9728 & RFC 8414 OAuth Discovery Metadata ──────────────────────────
  router.get(["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"], (_req, res) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled or persistence unavailable." });
    return res.json(oauth!.getProtectedResourceMetadata(resolveBaseUrl()));
  });

  router.get("/.well-known/oauth-authorization-server", (_req, res) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled or persistence unavailable." });
    return res.json(oauth!.getAuthorizationServerMetadata(resolveBaseUrl()));
  });

  // ── OAuth 2.1 Dynamic Client Registration, Authorize, Token, Revoke ───────
  router.post("/oauth/register", async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const reg = await oauth!.registerDynamicClient({
      client_name: req.body?.client_name,
      redirect_uris: req.body?.redirect_uris,
    });
    if (!reg.ok || !reg.client) {
      return res.status(400).json({ error: "invalid_client_metadata", error_description: reg.error });
    }
    return res.status(201).json({
      client_id: reg.client.clientId,
      client_name: reg.client.clientName,
      redirect_uris: reg.client.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    });
  });

  router.get("/oauth/authorize", async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const created = await oauth!.createPendingAuthorization({
      clientId: String(req.query.client_id || ""),
      redirectUri: String(req.query.redirect_uri || ""),
      scope: String(req.query.scope || ""),
      state: String(req.query.state || ""),
      codeChallenge: String(req.query.code_challenge || ""),
      codeChallengeMethod: String(req.query.code_challenge_method || "S256"),
    });
    if (!created.ok || !created.request) {
      return res.status(400).json({ error: "invalid_request", error_description: created.error });
    }
    return res.redirect(302, `/connect?oauth_request=${encodeURIComponent(created.request.requestId)}`);
  });

  router.post("/oauth/token", express.urlencoded({ extended: false }), async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const grantType = String(req.body?.grant_type || "");
    if (grantType !== "authorization_code" && grantType !== "refresh_token") {
      return res.status(400).json({ error: "unsupported_grant_type" });
    }
    const exchanged = grantType === "refresh_token"
      ? await oauth!.exchangeRefreshToken({
          refreshToken: String(req.body?.refresh_token || ""),
          clientId: String(req.body?.client_id || ""),
        })
      : await oauth!.exchangeAuthorizationCode({
      code: String(req.body?.code || ""),
      clientId: String(req.body?.client_id || ""),
      redirectUri: String(req.body?.redirect_uri || ""),
      codeVerifier: String(req.body?.code_verifier || ""),
    });
    if (exchanged.ok === false) {
      return res.status(400).json({ error: "invalid_grant", error_description: exchanged.error });
    }
    return res.json({
      access_token: exchanged.accessToken,
      token_type: "Bearer",
      expires_in: exchanged.expiresIn,
      refresh_token: exchanged.refreshToken,
      scope: exchanged.scope,
    });
  });

  router.post("/oauth/revoke", express.urlencoded({ extended: false }), async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const token = String(req.body?.token || "");
    if (token) await oauth!.revokeRawToken(token);
    return res.status(200).json({ revoked: true });
  });

  // ── Authenticated /connect Management & Independent Approval Confirmation ─
  router.get("/api/mcp/status", async (req: Request, res: Response) => {
    const enabled = checkEnabled();
    const caller = await resolveFirebaseCaller(req);
    const pendingId = String(req.query.oauth_request || "").trim();
    const pendingRequest = enabled && pendingId && (!(previewMode || founderOnly) || caller) ? await oauth!.getPendingAuthorization(pendingId) : null;
    const approveActionToken = String(req.query.approve_action || "").trim();
    const pendingApproval =
      enabled && caller && approveActionToken
        ? await approvals!.getForUser(caller.uid, approveActionToken)
        : null;

    return res.json({
      enabled,
      persistenceReady,
      endpoint: `${resolveBaseUrl()}/mcp`,
      authenticated: Boolean(caller),
      pendingRequest,
      pendingApproval,
      connections: enabled && caller ? await oauth!.listConnectionsForUser(caller.uid) : [],
      activity: enabled && caller ? await activityLogger!.listForUser(caller.uid, 20) : [],
    });
  });

  router.post("/api/mcp/oauth/approve", async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Sign in to ThreadsWorks to authorize ChatGPT." });
    const approved = await oauth!.approvePendingAuthorization({
      requestId: String(req.body?.requestId || ""),
      uid: caller.uid,
      email: caller.email,
      approvedScopes: Array.isArray(req.body?.approvedScopes) ? req.body.approvedScopes : undefined,
    });
    if (!approved.ok) return res.status(400).json({ error: approved.error });
    return res.json({ redirectUrl: approved.redirectUrl, code: approved.code });
  });

  router.post("/api/mcp/approvals/:token/confirm", async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Sign in to ThreadsWorks to confirm this action." });
    const confirmed = await approvals!.confirmByUser(caller.uid, req.params.token);
    if (!confirmed.ok) {
      return res.status(confirmed.errorCode === "APPROVAL_OWNER_MISMATCH" ? 403 : 400).json({
        errorCode: confirmed.errorCode,
        error: confirmed.error,
      });
    }
    return res.json({ ok: true, confirmed: true });
  });

  router.post("/api/mcp/connections/:connectionId/disconnect", async (req: Request, res: Response) => {
    if (!checkEnabled()) return res.status(503).json({ error: "MCP integration is disabled." });
    const caller = await resolveFirebaseCaller(req);
    if (!caller) return res.status(401).json({ error: "Authentication required." });
    const ok = await oauth!.disconnectConnection(caller.uid, req.params.connectionId);
    if (!ok) return res.status(404).json({ error: "Connection not found." });
    return res.json({ ok: true, disconnected: true });
  });

  // ── Official MCP Streamable HTTP Endpoint (/mcp) ──────────────────────────
  router.all("/mcp", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!checkEnabled()) {
      return res.status(503).json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "ThreadsWorks MCP server is disabled by feature flag or persistence is unavailable." },
        id: null,
      });
    }

    const origin = req.get("Origin");
    if (origin && origin !== resolveBaseUrl()) return res.sendStatus(403);
    if (req.method !== "POST") return res.set("Allow", "POST").sendStatus(405);
    const authHeader = String(req.headers.authorization || "");
    const rawToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const verified = await oauth!.verifyAccessToken(rawToken);
    if (!verified.ok || !verified.principal || !await allowedUid(verified.principal.uid)) {
      res.setHeader(
        "WWW-Authenticate",
        `Bearer realm="threadsworks-mcp", resource_metadata="${resolveBaseUrl()}/.well-known/oauth-protected-resource/mcp"`
      );
      return res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: verified.error || "Unauthorized" },
        id: null,
      });
    }

    const mcpServer = createThreadsWorksMcpServer(verified.principal, {
      adapter: adapter!,
      approvals: approvals!,
      rateLimiter: rateLimiter!,
      activityLogger: activityLogger!,
      baseUrl: resolveBaseUrl(),
      disableSchedulingMutations: previewMode,
      enableNativeScheduling: !previewMode, // The explicitly activated account population receives identical scoped tools.
    });

    const transport = new ChatGptTransport({
      sessionIdGenerator: undefined, // Stateless Streamable HTTP for multi-instance Cloud Run scaling
      enableJsonResponse: true,
    });

    res.on("close", () => {
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal MCP server error." },
          id: null,
        });
      }
    }
  });

  return router;
}
