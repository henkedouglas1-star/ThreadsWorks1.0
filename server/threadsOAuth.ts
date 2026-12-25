export const THREADS_OAUTH_APP_ID = "2270750866796278";
export const THREADS_OAUTH_APP_ID_ENV = "THREADS_APP_ID";
export const THREADS_OAUTH_APP_SECRET_ENV = "THREADS_APP_SECRET";
export const THREADS_OAUTH_REDIRECT_URI = "https://ThreadsWorks.com/auth/threads/callback";

const PLACEHOLDER_VALUES = new Set(["", "placeholder", "undefined", "null"]);

export interface ThreadsOAuthConfig {
  appId: string;
  appSecret: string;
}

export type ThreadsOAuthConfigErrorCode =
  | "missing_app_secret"
  | "invalid_app_id";

export class ThreadsOAuthConfigError extends Error {
  readonly code: ThreadsOAuthConfigErrorCode;
  readonly missingEnv: string[];

  constructor(code: ThreadsOAuthConfigErrorCode, missingEnv: string[] = []) {
    super(
      code === "missing_app_secret"
        ? `Threads OAuth server configuration is missing ${THREADS_OAUTH_APP_SECRET_ENV}.`
        : `Threads OAuth server configuration must use the T-Works ${THREADS_OAUTH_APP_ID_ENV}.`
    );
    this.name = "ThreadsOAuthConfigError";
    this.code = code;
    this.missingEnv = [...missingEnv];
  }
}

export type ThreadsOAuthExchangeStage = "short_lived" | "long_lived";
export type ThreadsOAuthExchangeErrorCode =
  | "provider_rejected"
  | "provider_unavailable"
  | "malformed_provider_response";

export class ThreadsOAuthExchangeError extends Error {
  readonly stage: ThreadsOAuthExchangeStage;
  readonly status: number;
  readonly code: ThreadsOAuthExchangeErrorCode;
  readonly providerCode?: string | number;
  readonly providerType?: string;
  readonly credentialsRejected: boolean;

  constructor(params: {
    stage: ThreadsOAuthExchangeStage;
    status: number;
    code: ThreadsOAuthExchangeErrorCode;
    providerCode?: string | number;
    providerType?: string;
    credentialsRejected?: boolean;
  }) {
    const message =
      params.code === "provider_unavailable"
        ? "Threads OAuth provider request failed."
        : params.code === "malformed_provider_response"
        ? "Threads OAuth provider returned an invalid response."
        : "Threads OAuth provider rejected the exchange.";
    super(message);
    this.name = "ThreadsOAuthExchangeError";
    this.stage = params.stage;
    this.status = params.status;
    this.code = params.code;
    this.providerCode = params.providerCode;
    this.providerType = params.providerType;
    this.credentialsRejected = Boolean(params.credentialsRejected);
  }
}

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_VALUES.has(value.trim().toLowerCase());
}

function maskAppId(appId: string): string | null {
  const trimmed = appId.trim();
  if (!trimmed || isPlaceholder(trimmed)) return null;
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

export function getThreadsOAuthConfig(env: NodeJS.ProcessEnv = process.env): ThreadsOAuthConfig {
  const configuredAppId = String(env[THREADS_OAUTH_APP_ID_ENV] || "").trim();
  const appId = configuredAppId || THREADS_OAUTH_APP_ID;

  // The App ID is public, but accepting a different/legacy Meta App ID would
  // pair the OAuth flow with the wrong app and produce misleading credentials
  // failures. Keep the T-Works ID canonical on the server.
  if (isPlaceholder(appId) || appId !== THREADS_OAUTH_APP_ID) {
    throw new ThreadsOAuthConfigError("invalid_app_id", [THREADS_OAUTH_APP_ID_ENV]);
  }

  const appSecret = String(env[THREADS_OAUTH_APP_SECRET_ENV] || "").trim();
  if (isPlaceholder(appSecret)) {
    throw new ThreadsOAuthConfigError("missing_app_secret", [THREADS_OAUTH_APP_SECRET_ENV]);
  }

  return { appId, appSecret };
}

export function getThreadsOAuthConfigStatus(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  appId: string | null;
  code?: ThreadsOAuthConfigErrorCode;
  missingEnv?: string[];
} {
  const configuredAppId = String(env[THREADS_OAUTH_APP_ID_ENV] || THREADS_OAUTH_APP_ID).trim();
  try {
    const config = getThreadsOAuthConfig(env);
    return { configured: true, appId: maskAppId(config.appId) };
  } catch (error) {
    if (error instanceof ThreadsOAuthConfigError) {
      return {
        configured: false,
        appId: maskAppId(configuredAppId),
        code: error.code,
        missingEnv: error.missingEnv,
      };
    }
    return { configured: false, appId: maskAppId(configuredAppId) };
  }
}

interface ProviderFailureMetadata {
  providerCode?: string | number;
  providerType?: string;
  credentialsRejected: boolean;
}

function normalizeProviderCode(value: unknown): string | number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0 && value.length <= 64) return value;
  return undefined;
}

async function readProviderFailure(response: Response): Promise<ProviderFailureMetadata> {
  const raw = await response.text().catch(() => "");
  let parsed: any = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    // The raw provider body is intentionally discarded. It must never be
    // returned or logged because it can contain credential-related material.
  }

  const providerError = parsed?.error || parsed || {};
  const providerMessage = typeof providerError?.message === "string" ? providerError.message : "";
  const normalizedMessage = providerMessage.toLowerCase();
  const credentialsRejected =
    response.status === 401 ||
    /client[\s_-]*secret|client[\s_-]*id|invalid[\s_-]*(credential|oauth)/i.test(normalizedMessage);

  return {
    providerCode: normalizeProviderCode(providerError?.code ?? providerError?.error_subcode),
    providerType: typeof providerError?.type === "string" ? providerError.type.slice(0, 64) : undefined,
    credentialsRejected,
  };
}

function responseStatus(response: Response): number {
  return response.status >= 400 && response.status <= 599 ? response.status : 502;
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === "object" ? (value as Record<string, any>) : {};
}

async function readJsonResponse(response: Response, stage: ThreadsOAuthExchangeStage): Promise<Record<string, any>> {
  try {
    return asRecord(await response.json());
  } catch {
    throw new ThreadsOAuthExchangeError({
      stage,
      status: 502,
      code: "malformed_provider_response",
    });
  }
}

export interface ThreadsOAuthExchangeResult {
  shortLivedToken: string;
  longLivedToken: string;
  expiresIn: number;
  userId: string;
}

export async function exchangeThreadsOAuthCode(params: {
  code: string;
  config: ThreadsOAuthConfig;
  redirectUri?: string;
  fetchImpl?: typeof fetch;
}): Promise<ThreadsOAuthExchangeResult> {
  const fetchImpl = params.fetchImpl || fetch;
  const redirectUri = params.redirectUri || THREADS_OAUTH_REDIRECT_URI;

  let shortLivedResponse: Response;
  try {
    shortLivedResponse = await fetchImpl("https://graph.threads.net/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: params.config.appId,
        client_secret: params.config.appSecret,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code: String(params.code),
      }),
    });
  } catch {
    throw new ThreadsOAuthExchangeError({
      stage: "short_lived",
      status: 502,
      code: "provider_unavailable",
    });
  }

  if (!shortLivedResponse.ok) {
    const failure = await readProviderFailure(shortLivedResponse);
    throw new ThreadsOAuthExchangeError({
      stage: "short_lived",
      status: responseStatus(shortLivedResponse),
      code: "provider_rejected",
      ...failure,
    });
  }

  const shortLivedData = await readJsonResponse(shortLivedResponse, "short_lived");
  const shortLivedToken = typeof shortLivedData.access_token === "string" ? shortLivedData.access_token.trim() : "";
  if (!shortLivedToken) {
    throw new ThreadsOAuthExchangeError({
      stage: "short_lived",
      status: 502,
      code: "malformed_provider_response",
    });
  }

  const longLivedUrl = new URL("https://graph.threads.net/access_token");
  longLivedUrl.search = new URLSearchParams({
    grant_type: "th_exchange_token",
    client_secret: params.config.appSecret,
    access_token: shortLivedToken,
  }).toString();

  let longLivedResponse: Response;
  try {
    longLivedResponse = await fetchImpl(longLivedUrl, { method: "GET" });
  } catch {
    throw new ThreadsOAuthExchangeError({
      stage: "long_lived",
      status: 502,
      code: "provider_unavailable",
    });
  }

  if (!longLivedResponse.ok) {
    const failure = await readProviderFailure(longLivedResponse);
    throw new ThreadsOAuthExchangeError({
      stage: "long_lived",
      status: responseStatus(longLivedResponse),
      code: "provider_rejected",
      ...failure,
    });
  }

  const longLivedData = await readJsonResponse(longLivedResponse, "long_lived");
  const longLivedToken = typeof longLivedData.access_token === "string" ? longLivedData.access_token.trim() : "";
  if (!longLivedToken) {
    throw new ThreadsOAuthExchangeError({
      stage: "long_lived",
      status: 502,
      code: "malformed_provider_response",
    });
  }

  const expiresIn =
    typeof longLivedData.expires_in === "number" && Number.isFinite(longLivedData.expires_in)
      ? longLivedData.expires_in
      : 60 * 24 * 60 * 60;

  return {
    shortLivedToken,
    longLivedToken,
    expiresIn,
    userId: typeof shortLivedData.user_id === "string" || typeof shortLivedData.user_id === "number"
      ? String(shortLivedData.user_id)
      : "",
  };
}

export function toThreadsOAuthErrorResponse(error: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (error instanceof ThreadsOAuthConfigError) {
    return {
      status: 503,
      body: {
        error: "Threads OAuth server configuration is incomplete or invalid.",
        code: `THREADS_OAUTH_CONFIGURATION_${error.code === "missing_app_secret" ? "MISSING" : "INVALID"}`,
        configuration: error.missingEnv,
      },
    };
  }

  if (error instanceof ThreadsOAuthExchangeError) {
    if (error.credentialsRejected) {
      return {
        status: error.status,
        body: {
          error: "Meta rejected the Threads OAuth credentials for T-Works. Verify THREADS_APP_ID and THREADS_APP_SECRET belong to the same Meta app.",
          code: "THREADS_OAUTH_INVALID_CREDENTIALS",
          stage: error.stage,
        },
      };
    }
    return {
      status: error.status,
      body: {
        error:
          error.code === "provider_unavailable"
            ? "Threads OAuth is temporarily unavailable. Please retry."
            : "Threads OAuth exchange could not be completed. Please retry authorization.",
        code: `THREADS_OAUTH_${error.code.toUpperCase()}`,
        stage: error.stage,
      },
    };
  }

  return {
    status: 500,
    body: {
      error: "Threads OAuth exchange could not be completed.",
      code: "THREADS_OAUTH_INTERNAL_ERROR",
    },
  };
}

const OAUTH_DIAGNOSTIC_ALLOWED_KEY = /^(userId|returnTo|appId|scope|appOrigin|stateValid|hasCode|hasState|stage|status|providerType|credentialsRejected|missingEnv|failureKind)$/;

export function sanitizeThreadsOAuthDiagnostics(value: unknown, depth = 0): unknown {
  if (depth > 3 || value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => sanitizeThreadsOAuthDiagnostics(item, depth + 1));
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (!OAUTH_DIAGNOSTIC_ALLOWED_KEY.test(key)) continue;
      output[key] = sanitizeThreadsOAuthDiagnostics(item, depth + 1);
    }
    return output;
  }
  return undefined;
}
