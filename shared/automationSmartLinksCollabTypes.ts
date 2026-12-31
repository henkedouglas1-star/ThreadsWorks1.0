/**
 * ThreadsWorks — Automation (Zapier/REST/Webhooks), Smart Links & Collaboration Scheduling
 * Shared Types, Entitlement Policy & Safe URL Validation
 */

export type PlanTierCapabilities = {
  maxActiveSmartLinks: number;
  customSmartLinksTheme: boolean;
  advancedSmartLinksAnalytics: boolean;
  zapierAndWebhooksEnabled: boolean;
  maxCollaborators: number;
  sharedCampaignsEnabled: boolean;
  aiCollaborationAssistantEnabled: boolean;
};

export function resolveAutomationCollabCapabilities(isProOrBundle: boolean): PlanTierCapabilities {
  if (isProOrBundle) {
    return {
      maxActiveSmartLinks: 200,
      customSmartLinksTheme: true,
      advancedSmartLinksAnalytics: true,
      zapierAndWebhooksEnabled: true,
      maxCollaborators: 25,
      sharedCampaignsEnabled: true,
      aiCollaborationAssistantEnabled: true,
    };
  }
  return {
    maxActiveSmartLinks: 5,
    customSmartLinksTheme: false,
    advancedSmartLinksAnalytics: false,
    zapierAndWebhooksEnabled: false,
    maxCollaborators: 2,
    sharedCampaignsEnabled: false,
    aiCollaborationAssistantEnabled: false,
  };
}

// ── Smart Links ─────────────────────────────────────────────────────────────
export type SmartLinkStatus = "active" | "pending_publish" | "hidden" | "archived";

export interface SmartLinkItem {
  id: string;
  title: string;
  url: string;
  description?: string;
  thumbnailUrl?: string;
  ctaLabel?: string;
  category: "featured" | "post" | "product" | "resource" | "social";
  sourcePostId?: string | null;
  pinned: boolean;
  order: number;
  status: SmartLinkStatus;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

export interface SmartLinksProfile {
  ownerUid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl?: string;
  theme: {
    preset: "indigo" | "midnight" | "minimal_light" | "emerald";
    accentColor: string;
  };
  socialLinks: Array<{ platform: string; url: string }>;
  showThreadsWorksBranding: boolean;
  links: SmartLinkItem[];
  analytics: {
    pageVisits: number;
    uniqueVisitorHashes: string[];
    referrers: Record<string, number>;
    utmCampaigns: Record<string, number>;
    campaignClicks?: Record<string, number>;
  };
  updatedAt: string;
}

// ── Automation, API Keys & Webhooks ─────────────────────────────────────────
export type ApiKeyScope =
  | "drafts:write"
  | "posts:schedule"
  | "posts:read"
  | "content:generate"
  | "smart_links:write"
  | "webhooks:manage";

export interface ScopedApiKeyRecord {
  id: string;
  ownerUid: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: ApiKeyScope[];
  revoked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

export type AutomationTriggerEvent =
  | "draft.created"
  | "post.scheduled"
  | "post.published"
  | "post.failed"
  | "content.generated"
  | "smart_link.created";

export interface WebhookSubscription {
  id: string;
  ownerUid: string;
  targetUrl: string;
  events: AutomationTriggerEvent[];
  signingSecret: string;
  active: boolean;
  platformHint: "zapier" | "make" | "n8n" | "custom";
  createdAt: string;
}

export interface AutomationExecutionLog {
  id: string;
  ownerUid: string;
  kind: "api_action" | "webhook_delivery";
  eventOrAction: string;
  status: "succeeded" | "failed" | "retrying" | "duplicate_ignored";
  idempotencyKey?: string;
  httpStatus?: number;
  attempts: number;
  summary: string;
  createdAt: string;
}

// ── Collaboration Scheduling ────────────────────────────────────────────────
export type CollaborationStatus =
  | "draft"
  | "invitation_sent"
  | "awaiting_approval"
  | "revision_requested"
  | "approved"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "manual_action_required";

export type CollaborationType =
  | "co_authored_post"
  | "coordinated_campaign"
  | "guest_feature"
  | "internal_review";

export interface CollaborationComment {
  id: string;
  authorUid: string;
  authorLabel: string;
  body: string;
  createdAt: string;
}

export interface CollaborationItem {
  id: string;
  ownerUid: string;
  title: string;
  contentText: string;
  collaboratorUsername: string;
  collaboratorEmail?: string;
  connectedPlatform: "threads";
  collaborationType: CollaborationType;
  publishingAccount: string;
  scheduledFor: string | null;
  campaignName?: string;
  requiresApproval: boolean;
  internalNotes?: string;
  status: CollaborationStatus;
  nativeApiSupported: boolean;
  manualCompletionChecklist?: string[];
  comments: CollaborationComment[];
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Validates external URLs safely: allows only http/https and blocks localhost,
 * private network IPs, and unsafe schemes.
 */
export function validateSafeExternalUrl(raw: string): { ok: boolean; url?: string; error?: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "URL is required and must be under 2,048 characters." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Please enter a valid http:// or https:// URL." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only http:// and https:// URLs are permitted." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === "169.254.169.254"
  ) {
    return { ok: false, error: "Private, loopback, and metadata network URLs are not allowed." };
  }
  return { ok: true, url: parsed.toString() };
}

export function normalizeSmartLinksUsername(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

/**
 * Automatically detects valid external URLs inside post text & first replies.
 */
export function detectUrlsInContent(text: string): string[] {
  const matches = String(text || "").match(/https?:\/\/[^\s<>"')]+/gi) || [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const cleaned = m.replace(/[.,;!?)]+$/, "");
    const res = validateSafeExternalUrl(cleaned);
    if (res.ok && !seen.has(res.url)) {
      seen.add(res.url);
      valid.push(res.url);
    }
  }
  return valid;
}
