// Shared OAuth scope contract. Requested scopes are never evidence of granted access.
export const CORE_THREADS_SCOPES = ["threads_basic", "threads_content_publish", "threads_manage_insights"] as const;
export const REPLY_THREADS_SCOPES = ["threads_read_replies", "threads_manage_replies"] as const;
export const DEFAULT_THREADS_SCOPES = CORE_THREADS_SCOPES.join(",");

export function normalizeThreadsScopes(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((scope): scope is string => typeof scope === "string" && /^threads_[a-z_]+$/.test(scope)))] : [];
}

export function requestedThreadsScopes(enableReplies = false): string {
  return [...CORE_THREADS_SCOPES, ...(enableReplies ? REPLY_THREADS_SCOPES : [])].join(",");
}

export function threadsScopeCapabilities(value: unknown) {
  const scopes = normalizeThreadsScopes(value);
  return { scopes, hasPublish: scopes.includes("threads_content_publish"), hasInsights: scopes.includes("threads_manage_insights"), hasReadReplies: scopes.includes("threads_read_replies"), hasManageReplies: scopes.includes("threads_manage_replies") };
}

export function parseThreadsTokenGrants(payload: unknown, expectedAppId: string): string[] | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: { app_id?: unknown; is_valid?: unknown; scopes?: unknown } }).data;
  if (!data || String(data.app_id) !== expectedAppId) return null;
  if (data.is_valid === false) return [];
  if (data.is_valid !== true || !Array.isArray(data.scopes)) return null;
  return normalizeThreadsScopes(data.scopes);
}

/**
 * Strictly allowlists OAuth callback redirect origins to ThreadsWorks domains,
 * Cloud Run preview hosts, and local development origins. Returns "" for any
 * untrusted or malformed origin so callbacks fall back to a same-host relative path.
 */
export function sanitizeOAuthOrigin(rawOrigin: unknown): string {
  if (typeof rawOrigin !== "string") return "";
  const trimmed = rawOrigin.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (parsed.username || parsed.password || (parsed.protocol === "https:" && parsed.port)) return "";
    if (parsed.protocol === "https:") {
      if (
        host === "threadsworks.com" ||
        host === "www.threadsworks.com" ||
        host === "preview.threadsworks.com" ||
        host === "threadsworks-w6rbim5tsa-uw.a.run.app" ||
        host === "preview---threadsworks-w6rbim5tsa-uw.a.run.app"
      ) {
        return parsed.origin;
      }
      return "";
    }
    if (parsed.protocol === "http:" && (host === "localhost" || host === "127.0.0.1")) {
      return parsed.origin;
    }
    return "";
  } catch {
    return "";
  }
}
