/**
 * ThreadsWorks ChatGPT / Remote MCP Integration Phase 1 — Shared Types & Feature Flag
 *
 * Feature flag is FAIL-CLOSED by default so production stays safely disabled
 * until live Preview & MCP Inspector verification completes:
 *   Server: MCP_SERVER_ENABLED=true
 *   Client: VITE_MCP_ENABLED=true
 */

export type McpScope =
  | "conversations:read"
  | "campaigns:manage"
  | "profile:read"
  | "drafts:read"
  | "drafts:write"
  | "content:generate"
  | "calendar:read"
  | "schedule:write"
  | "schedule:native"
  | "analytics:read";

export const ALL_MCP_SCOPES: readonly McpScope[] = [
  "profile:read",
  "drafts:read",
  "drafts:write",
  "content:generate",
  "calendar:read",
  "schedule:write",
  "analytics:read",
] as const;

// Native execution is opt-in; existing grants and legacy all-scope tests remain unchanged.
export const SUPPORTED_MCP_SCOPES: readonly McpScope[] = [...ALL_MCP_SCOPES, "schedule:native", "campaigns:manage", "conversations:read"];

export const MCP_SCOPE_DESCRIPTIONS: Record<McpScope, string> = {
  "conversations:read": "Optional: read synced replies to your own posts and suggest individual responses. Never sends replies.",
  "campaigns:manage": "Optional: manage campaigns and saved prompts, read campaign conversion totals with analytics access, inspect approved brand preferences with profile access and use authorized drafts. Never publishes.",
  "profile:read": "Read your Creator Context, brand voice, and subscription allowance (no billing mutations).",
  "drafts:read": "Read your saved Threads drafts in Content Library.",
  "drafts:write": "Create and edit Threads drafts in your Content Library.",
  "content:generate": "Generate Threads posts using your Creator Context and monthly allowance.",
  "calendar:read": "View your publishing calendar and open scheduling slots.",
  "schedule:write": "Preview, schedule, and cancel scheduled posts (always requires explicit confirmation).",
  "schedule:native": "Optional: delegate scheduling and cancellation confirmation to ChatGPT for this connection. Review each write action in ChatGPT; the server cannot independently attest to a ChatGPT click. Requires schedule:write. Leave unchecked to keep website confirmation.",
  "analytics:read": "Read your account's Threads post performance analytics.",
};

export interface McpConnectionSummary {
  id: string;
  clientId: string;
  clientName: string;
  platform: "chatgpt" | "claude" | "mcp_inspector" | "custom";
  scopes: McpScope[];
  status: "active" | "revoked";
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

export interface McpActivityLogEntry {
  id: string;
  uid: string;
  clientId: string;
  toolName: string;
  status: "ok" | "denied" | "error";
  latencyMs: number;
  summary: string;
  timestamp: string;
}

export function isMcpEnabled(): boolean {
  if (typeof process !== "undefined" && process.env) {
    return String(process.env.MCP_SERVER_ENABLED || "").trim().toLowerCase() === "true";
  }
  try {
    const metaEnv = (import.meta as any)?.env;
    return Boolean(metaEnv && String(metaEnv.VITE_MCP_ENABLED || "").trim().toLowerCase() === "true");
  } catch {
    return false;
  }
}

export function getMcpBaseUrl(): string {
  if (typeof process !== "undefined" && process.env?.MCP_PUBLIC_BASE_URL) {
    return process.env.MCP_PUBLIC_BASE_URL.replace(/\/+$/, "");
  }
  return "https://threadsworks.com";
}
