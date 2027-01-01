/**
 * ThreadsWorks MCP OAuth 2.1 + PKCE + Firebase Identity Service (Phase 2 — Firestore Persistent)
 *
 * Persists all OAuth state across multiple Cloud Run instances in Firestore:
 * - `mcp_oauth_clients`
 * - `mcp_oauth_requests`
 * - `mcp_oauth_codes` (atomically consumed via transaction)
 * - `mcp_oauth_tokens` (SHA-256 hashed access & refresh tokens, immediate revocation)
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import {
  SUPPORTED_MCP_SCOPES,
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

export interface IssuedAuthCode {
  codeHash: string;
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

export interface McpOAuthPersistence {
  getClient(clientId: string): Promise<RegisteredOAuthClient | null>;
  saveClient(client: RegisteredOAuthClient): Promise<void>;
  getPendingRequest(requestId: string): Promise<PendingOAuthRequest | null>;
  savePendingRequest(req: PendingOAuthRequest): Promise<void>;
  consumePendingRequest(requestId: string): Promise<PendingOAuthRequest | null>;
  saveAuthCode(code: IssuedAuthCode): Promise<void>;
  consumeAuthCodeAtomically(codeHash: string): Promise<{ ok: boolean; record?: IssuedAuthCode; error?: string }>;
  saveToken(token: StoredMcpToken): Promise<void>;
  findTokenByAccessHash(accessTokenHash: string): Promise<StoredMcpToken | null>;
  findTokenByRefreshHash(refreshTokenHash: string): Promise<StoredMcpToken | null>;
  rotateRefreshToken(connectionId: string, clientId: string, oldHash: string, next: Pick<StoredMcpToken, "accessTokenHash" | "refreshTokenHash" | "expiresAtMs">): Promise<boolean>;
  revokeTokenById(connectionId: string, expectedUid?: string): Promise<boolean>;
  touchTokenLastUsed(connectionId: string, iso: string): Promise<void>;
  listTokensByUser(uid: string): Promise<StoredMcpToken[]>;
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
    (SUPPORTED_MCP_SCOPES as readonly string[]).includes(t)
  );
  return tokens.length > 0 ? Array.from(new Set(valid)) : ["profile:read", "drafts:read", "calendar:read"];
}

function inferPlatform(clientName: string, redirectUris: string[]): McpConnectionSummary["platform"] {
  const joined = `${clientName} ${redirectUris.join(" ")}`.toLowerCase();
  if (joined.includes("chatgpt") || joined.includes("openai")) return "chatgpt";
  if (joined.includes("claude") || joined.includes("anthropic")) return "claude";
  if (joined.includes("localhost") || joined.includes("inspector")) return "mcp_inspector";
  return "custom";
}

const BUILTIN_CLIENTS: Record<string, RegisteredOAuthClient> = {
  "threadsworks-chatgpt": {
    clientId: "threadsworks-chatgpt",
    clientName: "ChatGPT",
    platform: "chatgpt",
    redirectUris: [
      "https://chatgpt.com/connector_platform_oauth_redirect",
      "https://chat.openai.com/connector_platform_oauth_redirect",
    ],
    createdAt: "2026-12-28T00:00:00.000Z",
  },
  "threadsworks-mcp-inspector": {
    clientId: "threadsworks-mcp-inspector",
    clientName: "MCP Inspector",
    platform: "mcp_inspector",
    redirectUris: ["http://localhost:6274/oauth/callback", "http://127.0.0.1:6274/oauth/callback"],
    createdAt: "2026-12-28T00:00:00.000Z",
  },
};

// Native consent also requires an exact match on this client's registered
// redirect. Do not extend the built-in client's redirects or trust a path prefix.
const NATIVE_CHATGPT_CALLBACKS = new Set([
  ...BUILTIN_CLIENTS["threadsworks-chatgpt"].redirectUris,
  "https://chatgpt.com/connector/oauth/7NiVcNRM99Cv", // ThreadsWorks Beta
]);

export class FirestoreMcpOAuthPersistence implements McpOAuthPersistence {
  constructor(private db: Firestore, private namespace = "mcp") {}

  async getClient(clientId: string): Promise<RegisteredOAuthClient | null> {
    if (BUILTIN_CLIENTS[clientId]) return BUILTIN_CLIENTS[clientId];
    const snap = await this.db.collection(`${this.namespace}_oauth_clients`).doc(clientId).get();
    return snap.exists ? (snap.data() as RegisteredOAuthClient) : null;
  }

  async saveClient(client: RegisteredOAuthClient): Promise<void> {
    await this.db.collection(`${this.namespace}_oauth_clients`).doc(client.clientId).set(client);
  }

  async getPendingRequest(requestId: string): Promise<PendingOAuthRequest | null> {
    const snap = await this.db.collection(`${this.namespace}_oauth_requests`).doc(requestId).get();
    return snap.exists ? (snap.data() as PendingOAuthRequest) : null;
  }

  async savePendingRequest(req: PendingOAuthRequest): Promise<void> {
    await this.db.collection(`${this.namespace}_oauth_requests`).doc(req.requestId).set(req);
  }

  async consumePendingRequest(requestId: string): Promise<PendingOAuthRequest | null> {
    const ref = this.db.collection(`${this.namespace}_oauth_requests`).doc(requestId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const data = snap.data() as PendingOAuthRequest;
      tx.delete(ref);
      return data;
    });
  }

  async saveAuthCode(code: IssuedAuthCode): Promise<void> {
    await this.db.collection(`${this.namespace}_oauth_codes`).doc(code.codeHash).set(code);
  }

  async consumeAuthCodeAtomically(codeHash: string): Promise<{ ok: boolean; record?: IssuedAuthCode; error?: string }> {
    const ref = this.db.collection(`${this.namespace}_oauth_codes`).doc(codeHash);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: false, error: "Invalid authorization code." };
      const record = snap.data() as IssuedAuthCode;
      if (record.used) return { ok: false, error: "Authorization code has already been used." };
      if (Date.now() > record.expiresAtMs) return { ok: false, error: "Authorization code expired." };
      tx.update(ref, { used: true });
      return { ok: true, record };
    });
  }

  async saveToken(token: StoredMcpToken): Promise<void> {
    await this.db.collection(`${this.namespace}_oauth_tokens`).doc(token.connectionId).set(token);
  }

  async findTokenByAccessHash(accessTokenHash: string): Promise<StoredMcpToken | null> {
    const snap = await this.db
      .collection(`${this.namespace}_oauth_tokens`)
      .where("accessTokenHash", "==", accessTokenHash)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as StoredMcpToken);
  }

  async findTokenByRefreshHash(refreshTokenHash: string): Promise<StoredMcpToken | null> {
    const snap = await this.db
      .collection(`${this.namespace}_oauth_tokens`)
      .where("refreshTokenHash", "==", refreshTokenHash)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as StoredMcpToken);
  }

  async rotateRefreshToken(connectionId: string, clientId: string, oldHash: string, next: Pick<StoredMcpToken, "accessTokenHash" | "refreshTokenHash" | "expiresAtMs">): Promise<boolean> {
    const ref = this.db.collection(`${this.namespace}_oauth_tokens`).doc(connectionId);
    return this.db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const token = snap.data() as StoredMcpToken;
      if (token.revoked || token.clientId !== clientId || token.refreshTokenHash !== oldHash || Date.now() >= token.refreshExpiresAtMs) return false;
      tx.update(ref, next);
      return true;
    });
  }

  async revokeTokenById(connectionId: string, expectedUid?: string): Promise<boolean> {
    const ref = this.db.collection(`${this.namespace}_oauth_tokens`).doc(connectionId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const data = snap.data() as StoredMcpToken;
      if (expectedUid && data.uid !== expectedUid) return false;
      tx.update(ref, { revoked: true });
      return true;
    });
  }

  async touchTokenLastUsed(connectionId: string, iso: string): Promise<void> {
    await this.db.collection(`${this.namespace}_oauth_tokens`).doc(connectionId).update({ lastUsedAt: iso });
  }

  async listTokensByUser(uid: string): Promise<StoredMcpToken[]> {
    const snap = await this.db
      .collection(`${this.namespace}_oauth_tokens`)
      .where("uid", "==", uid)
      .limit(50)
      .get();
    return snap.docs.map((d) => d.data() as StoredMcpToken);
  }
}

/**
 * In-memory OAuth persistence strictly for isolated unit tests.
 */
export class InMemoryMcpOAuthPersistence implements McpOAuthPersistence {
  private clients = new Map<string, RegisteredOAuthClient>(Object.entries(BUILTIN_CLIENTS));
  private pending = new Map<string, PendingOAuthRequest>();
  private codes = new Map<string, IssuedAuthCode>();
  private tokens = new Map<string, StoredMcpToken>();

  async getClient(clientId: string) { return this.clients.get(clientId) || null; }
  async saveClient(client: RegisteredOAuthClient) { this.clients.set(client.clientId, client); }
  async getPendingRequest(requestId: string) { return this.pending.get(requestId) || null; }
  async savePendingRequest(req: PendingOAuthRequest) { this.pending.set(req.requestId, req); }
  async consumePendingRequest(requestId: string) {
    const req = this.pending.get(requestId) || null;
    if (req) this.pending.delete(requestId);
    return req;
  }
  async saveAuthCode(code: IssuedAuthCode) { this.codes.set(code.codeHash, code); }
  async consumeAuthCodeAtomically(codeHash: string) {
    const record = this.codes.get(codeHash);
    if (!record) return { ok: false, error: "Invalid authorization code." };
    if (record.used) return { ok: false, error: "Authorization code has already been used." };
    if (Date.now() > record.expiresAtMs) return { ok: false, error: "Authorization code expired." };
    this.codes.set(codeHash, { ...record, used: true });
    return { ok: true, record };
  }
  async saveToken(token: StoredMcpToken) { this.tokens.set(token.connectionId, token); }
  async findTokenByAccessHash(hash: string) {
    for (const t of this.tokens.values()) if (t.accessTokenHash === hash) return t;
    return null;
  }
  async findTokenByRefreshHash(hash: string) {
    for (const t of this.tokens.values()) if (t.refreshTokenHash === hash) return t;
    return null;
  }
  async rotateRefreshToken(connectionId: string, clientId: string, oldHash: string, next: Pick<StoredMcpToken, "accessTokenHash" | "refreshTokenHash" | "expiresAtMs">): Promise<boolean> {
    const token = this.tokens.get(connectionId);
    if (!token || token.revoked || token.clientId !== clientId || token.refreshTokenHash !== oldHash || Date.now() >= token.refreshExpiresAtMs) return false;
    this.tokens.set(connectionId, { ...token, ...next });
    return true;
  }
  async revokeTokenById(connectionId: string, expectedUid?: string) {
    const t = this.tokens.get(connectionId);
    if (!t || (expectedUid && t.uid !== expectedUid)) return false;
    this.tokens.set(connectionId, { ...t, revoked: true });
    return true;
  }
  async touchTokenLastUsed(connectionId: string, iso: string) {
    const t = this.tokens.get(connectionId);
    if (t) this.tokens.set(connectionId, { ...t, lastUsedAt: iso });
  }
  async listTokensByUser(uid: string) {
    return Array.from(this.tokens.values()).filter((t) => t.uid === uid);
  }
}

export class McpOAuthService {
  constructor(private store: McpOAuthPersistence, private allowedUid: (uid: string) => boolean | Promise<boolean> = () => true) {}

  getProtectedResourceMetadata(baseUrl = getMcpBaseUrl()) {
    return {
      resource: `${baseUrl}/mcp`,
      authorization_servers: [baseUrl],
      scopes_supported: [...SUPPORTED_MCP_SCOPES],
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
      scopes_supported: [...SUPPORTED_MCP_SCOPES],
    };
  }

  async registerDynamicClient(input: {
    client_name?: string;
    redirect_uris?: string[];
  }): Promise<{ ok: boolean; client?: RegisteredOAuthClient; error?: string }> {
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
    await this.store.saveClient(client);
    return { ok: true, client };
  }

  async createPendingAuthorization(params: {
    clientId: string;
    redirectUri: string;
    scope?: string;
    state?: string;
    codeChallenge: string;
    codeChallengeMethod?: string;
  }): Promise<{ ok: boolean; request?: PendingOAuthRequest; error?: string }> {
    const client = await this.store.getClient(params.clientId);
    if (!client) return { ok: false, error: "Unknown OAuth client_id." };
    if (!client.redirectUris.includes(params.redirectUri) || !isAllowedOAuthRedirectUri(params.redirectUri)) {
      return { ok: false, error: "Unauthorized redirect_uri." };
    }
    if (!params.codeChallenge || params.codeChallenge.length < 32) {
      return { ok: false, error: "PKCE code_challenge (S256) is required." };
    }
    if (params.codeChallengeMethod && params.codeChallengeMethod !== "S256") {
      return { ok: false, error: "Only PKCE code_challenge_method=S256 is supported." };
    }

    const scopes = parseRequestedScopes(params.scope);
    if (scopes.includes("schedule:native") && (!scopes.includes("schedule:write") ||
        !NATIVE_CHATGPT_CALLBACKS.has(params.redirectUri))) {
      return { ok: false, error: "Native scheduling requires schedule:write and the registered ChatGPT OAuth callback." };
    }
    if (!scopes.length) return { ok: false, error: "No supported scopes requested." };
    const requestId = `req_${crypto.randomBytes(14).toString("base64url")}`;
    const request: PendingOAuthRequest = {
      requestId,
      clientId: client.clientId,
      clientName: client.clientName,
      redirectUri: params.redirectUri,
      scopes,
      state: String(params.state || "").slice(0, 200),
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: "S256",
      expiresAtMs: Date.now() + 10 * 60 * 1000,
    };
    await this.store.savePendingRequest(request);
    return { ok: true, request };
  }

  async getPendingAuthorization(requestId: string): Promise<PendingOAuthRequest | null> {
    const req = await this.store.getPendingRequest(requestId);
    if (!req || Date.now() > req.expiresAtMs) return null;
    return req;
  }

  async approvePendingAuthorization(params: {
    requestId: string;
    uid: string;
    email?: string;
    approvedScopes?: McpScope[];
  }): Promise<{ ok: boolean; redirectUrl?: string; code?: string; error?: string }> {
    if (!await this.allowedUid(params.uid)) return { ok: false, error: "Account not authorized." };
    const req = await this.store.consumePendingRequest(params.requestId);
    if (!req || Date.now() > req.expiresAtMs) {
      return { ok: false, error: "Authorization request expired or not found." };
    }

    const grantedScopes = Array.from(new Set(params.approvedScopes ?? []));
    if (!grantedScopes.length || grantedScopes.some(scope => !req.scopes.includes(scope))) {
      return { ok: false, error: "Select at least one permission from the requested scopes." };
    }

    if (grantedScopes.includes("schedule:native") && (!grantedScopes.includes("schedule:write") ||
        !NATIVE_CHATGPT_CALLBACKS.has(req.redirectUri))) {
      return { ok: false, error: "Native scheduling requires a separate explicit grant alongside schedule:write." };
    }

    const code = `tw_code_${crypto.randomBytes(20).toString("base64url")}`;
    await this.store.saveAuthCode({
      codeHash: sha256Hex(code),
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

  async exchangeAuthorizationCode(params: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  }) {
    const consumed = await this.store.consumeAuthCodeAtomically(sha256Hex(String(params.code || "")));
    if (!consumed.ok || !consumed.record) {
      return { ok: false as const, error: consumed.error || "Invalid authorization code." };
    }
    const record = consumed.record;
    if (!await this.allowedUid(record.uid)) return { ok: false as const, error: "Invalid authorization code." };
    if (record.clientId !== params.clientId || record.redirectUri !== params.redirectUri) {
      return { ok: false as const, error: "Client ID or redirect URI mismatch." };
    }
    const computedChallenge = sha256Base64Url(String(params.codeVerifier || ""));
    if (computedChallenge !== record.codeChallenge) {
      return { ok: false as const, error: "PKCE code_verifier verification failed." };
    }

    const client = await this.store.getClient(record.clientId);
    const accessToken = `tw_mcp_${crypto.randomBytes(28).toString("base64url")}`;
    const refreshToken = `tw_mcpr_${crypto.randomBytes(28).toString("base64url")}`;
    const connectionId = `conn_${crypto.randomBytes(8).toString("hex")}`;
    const now = Date.now();
    const expiresIn = 3600;

    await this.store.saveToken({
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
    });

    return {
      ok: true as const,
      accessToken,
      refreshToken,
      expiresIn,
      scope: record.scopes.join(" "),
      connectionId,
    };
  }

  async exchangeRefreshToken(params: { refreshToken: string; clientId: string }) {
    const raw = params.refreshToken;
    const invalid = { ok: false as const, error: "Invalid refresh token." };
    if (!raw.startsWith("tw_mcpr_") || !params.clientId) return invalid;
    const oldHash = sha256Hex(raw);
    const token = await this.store.findTokenByRefreshHash(oldHash);
    if (!token || token.revoked || !await this.allowedUid(token.uid) || token.clientId !== params.clientId || Date.now() >= token.refreshExpiresAtMs) return invalid;
    const accessToken = `tw_mcp_${crypto.randomBytes(28).toString("base64url")}`;
    const refreshToken = `tw_mcpr_${crypto.randomBytes(28).toString("base64url")}`;
    const now = Date.now();
    const expiresIn = Math.min(3600, Math.floor((token.refreshExpiresAtMs - now) / 1000));
    if (expiresIn <= 0) return invalid;
    const rotated = await this.store.rotateRefreshToken(token.connectionId, params.clientId, oldHash, {
      accessTokenHash: sha256Hex(accessToken),
      refreshTokenHash: sha256Hex(refreshToken),
      expiresAtMs: now + expiresIn * 1000,
    });
    if (!rotated) return invalid;
    return { ok: true as const, accessToken, refreshToken, expiresIn, scope: token.scopes.join(" ") };
  }

  async verifyAccessToken(rawToken: string, requiredScope?: McpScope) {
    const clean = String(rawToken || "").trim();
    if (!clean.startsWith("tw_mcp_")) {
      return { ok: false, statusCode: 401, error: "Invalid MCP access token." };
    }
    const found = await this.store.findTokenByAccessHash(sha256Hex(clean));
    if (!found || found.revoked || !await this.allowedUid(found.uid)) {
      return { ok: false, statusCode: 401, error: "Access token is invalid or revoked." };
    }
    if (Date.now() > found.expiresAtMs) {
      return { ok: false, statusCode: 401, error: "Access token has expired." };
    }
    if (requiredScope && !found.scopes.includes(requiredScope)) {
      return { ok: false, statusCode: 403, error: `Missing required OAuth scope: ${requiredScope}` };
    }

    await this.store.touchTokenLastUsed(found.connectionId, new Date().toISOString()).catch(() => {});
    return {
      ok: true,
      principal: {
        uid: found.uid,
        email: found.email,
        clientId: found.clientId,
        platform: found.platform,
        scopes: found.scopes,
        connectionId: found.connectionId,
      },
    };
  }

  async revokeRawToken(rawToken: string): Promise<boolean> {
    const hash = sha256Hex(String(rawToken || "").trim());
    const byAccess = await this.store.findTokenByAccessHash(hash);
    if (byAccess) return this.store.revokeTokenById(byAccess.connectionId);
    const byRefresh = await this.store.findTokenByRefreshHash(hash);
    if (byRefresh) return this.store.revokeTokenById(byRefresh.connectionId);
    return false;
  }

  async disconnectConnection(uid: string, connectionId: string): Promise<boolean> {
    return this.store.revokeTokenById(connectionId, uid);
  }

  async listConnectionsForUser(uid: string): Promise<McpConnectionSummary[]> {
    const tokens = await this.store.listTokensByUser(uid);
    return tokens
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
