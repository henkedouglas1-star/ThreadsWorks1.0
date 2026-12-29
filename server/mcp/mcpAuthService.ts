/**
 * ThreadsWorks MCP OAuth 2.1 + PKCE + Firebase Identity Service (Phase 3)
 *
 * Implements MCP-compatible OAuth 2.1 authorization using existing Firebase
 * identities without ever exposing Firebase credentials, Meta OAuth tokens,
 * Stripe secrets, or internal service credentials:
 * - RFC 9728 Protected Resource Metadata
 * - RFC 8414 Authorization Server Metadata
 * - Dynamic Client Registration (`POST /oauth/register`) with redirect URI allowlist
 * - Explicit user consent + PKCE S256 authorization codes
 * - Opaque SHA-256 hashed scoped access tokens + refresh tokens
 * - Expiration, token revocation, and account disconnection
 */

import crypto from "node:crypto";
import {
  ALL_MCP_SCOPES,
  type McpConnectionSummary,
  type McpScope,
  getMcpBaseUrl,
} from "../../shared/mcpTypes";

export interface RegisteredOAuthClient {
  clientId: string;
  clientName: string;
  platform: McpConnectionSummary["platform"];
  redirectUris: string[];
  createdAt: string;
}

export interface PendingOAuthRequest {
  requestId: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  scopes: McpScope[];
  state: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  expiresAtMs: number;
}

interface IssuedAuthCode {
  code: string;
  uid: string;
  email?: string;
  clientId: string;
  redirectUri: string;
  scopes: McpScope[];
  codeChallenge: string;
  expiresAtMs: number;
  used: boolean;
}

export interface StoredMcpToken {
  connectionId: string;
  uid: string;
  email?: string;
  clientId: string;
  clientName: string;
  platform: McpConnectionSummary["platform"];
  scopes: McpScope[];
  accessTokenHash: string;
  refreshTokenHash: string;
  revoked: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAtMs: number;
  refreshExpiresAtMs: number;
}

const ALLOWED_REDIRECT_HOSTS = [
  /^chatgpt\.com$/i,
  /^chat\.openai\.com$/i,
  /^platform\.openai\.com$/i,
  /^claude\.ai$/i,
  /^localhost$/i,
  /^127\.0\.0\.1$/i,
];

function sha256Hex(val: string): string {
  return crypto.createHash("sha256").update(val).digest("hex");
}

function sha256Base64Url(val: string): string {
  return crypto.createHash("sha256").update(val).digest("base64url");
}

export function isAllowedOAuthRedirectUri(rawUri: string): boolean {
  try {
    const parsed = new URL(rawUri);
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (!isLocal && parsed.protocol !== "https:") return false;
    if (isLocal && parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return ALLOWED_REDIRECT_HOSTS.some((re) => re.test(parsed.hostname));
  } catch {
    return false;
  }
}

export function parseRequestedScopes(rawScope: string | string[] | undefined): McpScope[] {
  const tokens = Array.isArray(rawScope)
    ? rawScope
    : String(rawScope || "")
        .split(/[\s,]+/)
        .filter(Boolean);
  const valid = tokens.filter((t): t is McpScope =>
    (ALL_MCP_SCOPES as readonly string[]).includes(t)
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : ["profile:read", "drafts:read", "calendar:read"];
}

function inferPlatform(clientName: string, redirectUris: string[]): McpConnectionSummary["platform"] {
  const joined = `${clientName} ${redirectUris.join(" ")}`.toLowerCase();
  if (joined.includes("chatgpt") || joined.includes("openai")) return "chatgpt";
  if (joined.includes("claude") || joined.includes("anthropic")) return "claude";
  if (joined.includes("localhost") || joined.includes("inspector")) return "mcp_inspector";
  return "custom";
}

export class McpOAuthService {
  private clients = new Map<string, RegisteredOAuthClient>();
  private pendingRequests = new Map<string, PendingOAuthRequest>();
  private authCodes = new Map<string, IssuedAuthCode>();
  private tokens = new Map<string, StoredMcpToken>();

  constructor() {
    // Pre-register first-party ChatGPT & local MCP Inspector client IDs
    this.clients.set("threadsworks-chatgpt", {
      clientId: "threadsworks-chatgpt",
      clientName: "ChatGPT",
      platform: "chatgpt",
      redirectUris: [
        "https://chatgpt.com/connector_platform_oauth_redirect",
        "https://chat.openai.com/connector_platform_oauth_redirect",
      ],
      createdAt: new Date().toISOString(),
    });
    this.clients.set("threadsworks-mcp-inspector", {
      clientId: "threadsworks-mcp-inspector",
      clientName: "MCP Inspector",
      platform: "mcp_inspector",
      redirectUris: ["http://localhost:6274/oauth/callback", "http://127.0.0.1:6274/oauth/callback"],
      createdAt: new Date().toISOString(),
    });
  }

  getProtectedResourceMetadata(baseUrl = getMcpBaseUrl()) {
    return {
      resource: `${baseUrl}/mcp`,
      authorization_servers: [baseUrl],
      scopes_supported: [...ALL_MCP_SCOPES],
      bearer_methods_supported: ["header"],
      resource_documentation: `${baseUrl}/connect`,
    };
  }

  getAuthorizationServerMetadata(baseUrl = getMcpBaseUrl()) {
    return {
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      revocation_endpoint: `${baseUrl}/oauth/revoke`,
      registration_endpoint: `${baseUrl}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [...ALL_MCP_SCOPES],
    };
  }

  registerDynamicClient(input: {
    client_name?: string;
    redirect_uris?: string[];
  }): { ok: boolean; client?: RegisteredOAuthClient; error?: string } {
    const redirectUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
    if (redirectUris.length === 0 || !redirectUris.every(isAllowedOAuthRedirectUri)) {
      return {
        ok: false,
        error: "redirect_uris must be non-empty and restricted to allowlisted ChatGPT, Claude, or local MCP Inspector origins.",
      };
    }
    const clientName = String(input.client_name || "MCP Client").trim().slice(0, 80);
    const clientId = `mcp_cli_${crypto.randomBytes(10).toString("hex")}`;
    const client: RegisteredOAuthClient = {
      clientId,
      clientName,
      platform: inferPlatform(clientName, redirectUris),
      redirectUris,
      createdAt: new Date().toISOString(),
    };
    this.clients.set(clientId, client);
    return { ok: true, client };
  }

  createPendingAuthorization(params: {
    clientId: string;
    redirectUri: string;
    scope?: string;
    state?: string;
    codeChallenge: string;
    codeChallengeMethod?: string;
  }): { ok: boolean; request?: PendingOAuthRequest; error?: string } {
    const client = this.clients.get(params.clientId);
    if (!client) {
      return { ok: false, error: "Unknown OAuth client_id." };
    }
    if (!client.redirectUris.includes(params.redirectUri) && !isAllowedOAuthRedirectUri(params.redirectUri)) {
      return { ok: false, error: "Unauthorized redirect_uri." };
    }
    if (!params.codeChallenge || params.codeChallenge.length < 32) {
      return { ok: false, error: "PKCE code_challenge (S256) is required." };
    }
    if (params.codeChallengeMethod && params.codeChallengeMethod !== "S256") {
      return { ok: false, error: "Only PKCE code_challenge_method=S256 is supported." };
    }

    const requestId = `req_${crypto.randomBytes(14).toString("base64url")}`;
    const request: PendingOAuthRequest = {
      requestId,
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUri: params.redirectUri,
      scopes: parseRequestedScopes(params.scope),
      state: String(params.state || "").slice(0, 200),
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: "S256",
      expiresAtMs: Date.now() + 10 * 60 * 1000,
    };
    this.pendingRequests.set(requestId, request);
    return { ok: true, request };
  }

  getPendingAuthorization(requestId: string): PendingOAuthRequest | null {
    const req = this.pendingRequests.get(requestId);
    if (!req || Date.now() > req.expiresAtMs) return null;
    return req;
  }

  approvePendingAuthorization(params: {
    requestId: string;
    uid: string;
    email?: string;
    approvedScopes?: McpScope[];
  }): { ok: boolean; redirectUrl?: string; code?: string; error?: string } {
    const req = this.getPendingAuthorization(params.requestId);
    if (!req) return { ok: false, error: "Authorization request expired or not found." };
    this.pendingRequests.delete(params.requestId);

    const grantedScopes = params.approvedScopes?.length
      ? parseRequestedScopes(params.approvedScopes)
      : req.scopes;

    const code = `tw_code_${crypto.randomBytes(20).toString("base64url")}`;
    this.authCodes.set(code, {
      code,
      uid: params.uid,
      email: params.email,
      clientId: req.clientId,
      redirectUri: req.redirectUri,
      scopes: grantedScopes,
      codeChallenge: req.codeChallenge,
      expiresAtMs: Date.now() + 5 * 60 * 1000,
      used: false,
    });

    const url = new URL(req.redirectUri);
    url.searchParams.set("code", code);
    if (req.state) url.searchParams.set("state", req.state);
    return { ok: true, redirectUrl: url.toString(), code };
  }

  exchangeAuthorizationCode(params: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  }): {
    ok: boolean;
    accessToken?: string;
    refreshToken?: string;
    expiresIn?: number;
    scope?: string;
    connectionId?: string;
    error?: string;
  } {
    const record = this.authCodes.get(params.code);
    if (!record) return { ok: false, error: "Invalid authorization code." };
    if (record.used) return { ok: false, error: "Authorization code has already been used." };
    if (Date.now() > record.expiresAtMs) return { ok: false, error: "Authorization code expired." };
    if (record.clientId !== params.clientId || record.redirectUri !== params.redirectUri) {
      return { ok: false, error: "Client ID or redirect URI mismatch." };
    }

    const computedChallenge = sha256Base64Url(String(params.codeVerifier || ""));
    if (computedChallenge !== record.codeChallenge) {
      return { ok: false, error: "PKCE code_verifier verification failed." };
    }

    record.used = true;
    this.authCodes.set(params.code, record);

    const client = this.clients.get(record.clientId);
    const accessToken = `tw_mcp_${crypto.randomBytes(28).toString("base64url")}`;
    const refreshToken = `tw_mcpr_${crypto.randomBytes(28).toString("base64url")}`;
    const connectionId = `conn_${crypto.randomBytes(8).toString("hex")}`;
    const now = Date.now();
    const expiresIn = 3600; // 1 hour

    const stored: StoredMcpToken = {
      connectionId,
      uid: record.uid,
      email: record.email,
      clientId: record.clientId,
      clientName: client?.clientName || "MCP Client",
      platform: client?.platform || "custom",
      scopes: record.scopes,
      accessTokenHash: sha256Hex(accessToken),
      refreshTokenHash: sha256Hex(refreshToken),
      revoked: false,
      createdAt: new Date(now).toISOString(),
      lastUsedAt: null,
      expiresAtMs: now + expiresIn * 1000,
      refreshExpiresAtMs: now + 30 * 24 * 3600 * 1000,
    };
    this.tokens.set(connectionId, stored);

    return {
      ok: true,
      accessToken,
      refreshToken,
      expiresIn,
      scope: record.scopes.join(" "),
      connectionId,
    };
  }

  verifyAccessToken(
    rawToken: string,
    requiredScope?: McpScope
  ): { ok: boolean; principal?: { uid: string; email?: string; clientId: string; scopes: McpScope[]; connectionId: string }; statusCode?: number; error?: string } {
    const clean = String(rawToken || "").trim();
    if (!clean.startsWith("tw_mcp_")) {
      return { ok: false, statusCode: 401, error: "Invalid MCP access token." };
    }
    const hash = sha256Hex(clean);
    let found: StoredMcpToken | null = null;
    for (const t of this.tokens.values()) {
      if (t.accessTokenHash === hash) {
        found = t;
        break;
      }
    }
    if (!found || found.revoked) {
      return { ok: false, statusCode: 401, error: "Access token is invalid or revoked." };
    }
    if (Date.now() > found.expiresAtMs) {
      return { ok: false, statusCode: 401, error: "Access token has expired." };
    }
    if (requiredScope && !found.scopes.includes(requiredScope)) {
      return { ok: false, statusCode: 403, error: `Missing required OAuth scope: ${requiredScope}` };
    }

    found.lastUsedAt = new Date().toISOString();
    this.tokens.set(found.connectionId, found);
    return {
      ok: true,
      principal: {
        uid: found.uid,
        email: found.email,
        clientId: found.clientId,
        scopes: found.scopes,
        connectionId: found.connectionId,
      },
    };
  }

  revokeRawToken(rawToken: string): boolean {
    const hash = sha256Hex(String(rawToken || "").trim());
    for (const t of this.tokens.values()) {
      if (t.accessTokenHash === hash || t.refreshTokenHash === hash) {
        t.revoked = true;
        this.tokens.set(t.connectionId, t);
        return true;
      }
    }
    return false;
  }

  disconnectConnection(uid: string, connectionId: string): boolean {
    const tok = this.tokens.get(connectionId);
    if (!tok || tok.uid !== uid) return false;
    tok.revoked = true;
    this.tokens.set(connectionId, tok);
    return true;
  }

  listConnectionsForUser(uid: string): McpConnectionSummary[] {
    return Array.from(this.tokens.values())
      .filter((t) => t.uid === uid)
      .map((t) => ({
        id: t.connectionId,
        clientId: t.clientId,
        clientName: t.clientName,
        platform: t.platform,
        scopes: t.scopes,
        status: (t.revoked ? "revoked" : "active") as "active" | "revoked",
        createdAt: t.createdAt,
        lastUsedAt: t.lastUsedAt,
        expiresAt: new Date(t.expiresAtMs).toISOString(),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
