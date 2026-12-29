/**
 * ThreadsWorks AI Discovery, Intelligent Sharing & Customer Experience Engine V1
 * Shared Contracts, Types & Runtime Feature Flags
 */

export type KnowledgeCategory =
  | "company"
  | "product_overview"
  | "applications"
  | "features"
  | "availability"
  | "pricing"
  | "free_allowances"
  | "subscriptions"
  | "account_management"
  | "threads_connection"
  | "content_generation"
  | "publishing"
  | "scheduling"
  | "analytics"
  | "ai_images"
  | "digital_products"
  | "billing"
  | "cancellation"
  | "refunds"
  | "troubleshooting"
  | "privacy"
  | "data_management"
  | "support";

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  sourceRef: string;
  relatedApp?: string;
  relatedRoute?: string;
  visibility: "public" | "internal";
  status: "draft" | "published" | "archived";
  version: number;
  lastVerifiedAt: string;
  reviewStatus: "verified" | "pending_review" | "needs_update";
  tags?: string[];
  previousVersions?: Array<{
    version: number;
    title: string;
    content: string;
    updatedAt: string;
  }>;
}

export type AssistantIntent =
  | "sales"
  | "product_demo"
  | "support"
  | "diagnostics"
  | "onboarding"
  | "app_navigation"
  | "content_help"
  | "billing"
  | "feedback"
  | "escalation"
  | "unknown";

export interface AssistantActionLink {
  label: string;
  type: "navigate" | "open_upgrade" | "create_ticket" | "copy" | "share" | "signup_handoff" | "retry";
  route?: string;
  requiresConfirmation?: boolean;
  payload?: Record<string, string>;
}

export interface AssistantDemoPost {
  id: string;
  angle: string;
  text: string;
  charCount: number;
}

export interface AccountDiagnosticReport {
  authenticated: boolean;
  checkedAt: string;
  subscription: {
    tier: string;
    status: string;
    isPro: boolean;
    isBundle: boolean;
    trialActive: boolean;
  };
  usage: {
    generatedThisMonth: number;
    monthlyLimit: number | null;
    remainingPosts: number | null;
  };
  threadsConnection: {
    status: "connected" | "expired" | "disconnected" | "unknown";
    username?: string;
  };
  publishing: {
    scheduledCount: number;
    failedCount: number;
    latestFailureCategory?: string;
  };
  verifiedFacts: string[];
  possibleCauses: string[];
  recommendedActions: AssistantActionLink[];
}

export interface AskThreadsWorksResponse {
  reply: string;
  intent: AssistantIntent;
  isAiAssistant: true;
  knowledgeIdsUsed: string[];
  dataSource: "verified_knowledge" | "verified_account_diagnostics" | "ai_demo" | "fallback";
  uncertaintyAcknowledged: boolean;
  escalationRecommended: boolean;
  actions: AssistantActionLink[];
  demoPosts?: AssistantDemoPost[];
  diagnosticReport?: AccountDiagnosticReport;
  onboardingStep?: {
    objective: string;
    steps: string[];
  };
}

export type SupportTicketStatus =
  | "new"
  | "open"
  | "investigating"
  | "waiting_for_customer"
  | "resolved"
  | "closed"
  | "reopened";

export type SupportTicketPriority = "low" | "normal" | "high" | "critical";

export type SupportTicketCategory =
  | "account"
  | "threads_connection"
  | "content_generation"
  | "publishing_scheduling"
  | "billing"
  | "application_support"
  | "technical"
  | "feedback"
  | "other";

export interface SupportTicketReply {
  id: string;
  authorType: "customer" | "admin" | "system";
  authorLabel: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId: string | null;
  contactEmail: string;
  subject: string;
  description: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  relatedApp?: string;
  relevantPage?: string;
  aiIssueSummary?: string;
  troubleshootingAttempted: string[];
  diagnosticRef?: string;
  status: SupportTicketStatus;
  assignedAdmin?: string | null;
  resolution?: string | null;
  customerRating?: number | null;
  replies: SupportTicketReply[];
  notifications: Array<{
    id: string;
    type: "ticket_confirmed" | "admin_reply" | "status_updated" | "resolved";
    message: string;
    channel: "in_app";
    createdAt: string;
    read: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface SupportDashboardMetrics {
  totalTickets: number;
  openTickets: number;
  newTickets: number;
  unresolvedTickets: number;
  criticalTickets: number;
  waitingOnCustomer: number;
  resolvedTickets: number;
  averageCustomerRating: number | null;
  categoryBreakdown: Record<string, number>;
}

export type ShareVisibility = "public" | "unlisted";
export type ShareResourceType =
  | "post"
  | "calendar"
  | "campaign"
  | "article"
  | "product_preview"
  | "demo_result"
  | "page";

export type ShareImageFormat =
  | "social_1200x630"
  | "square_1080x1080"
  | "portrait_1080x1350"
  | "story_1080x1920";

export interface ShareableSnapshot {
  shareId: string;
  ownerUid: string | null;
  resourceType: ShareResourceType;
  visibility: ShareVisibility;
  title: string;
  summary: string;
  contentBlocks: string[];
  creatorDisplayName?: string;
  showThreadsWorksAttribution: boolean;
  ctaLabel: string;
  ctaRoute: string;
  referralCode: string;
  revoked: boolean;
  expiresAt: string | null;
  visitCount: number;
  createdAt: string;
}

export type AiReferralPlatform =
  | "chatgpt"
  | "perplexity"
  | "gemini"
  | "copilot"
  | "claude"
  | "organic_search"
  | "share_referral"
  | "direct";

export interface AiReferralAttribution {
  platform: AiReferralPlatform;
  verification: "verified_referrer" | "verified_utm" | "inferred";
  rawHost?: string;
  referralCode?: string;
}

function readEnvFlag(serverKey: string, clientKey: string): boolean {
  if (typeof process !== "undefined" && process.env) {
    if (String(process.env[serverKey] || "").trim().toLowerCase() === "false") {
      return false;
    }
  }
  try {
    const metaEnv = (import.meta as any)?.env;
    if (metaEnv && String(metaEnv[clientKey] || "").trim().toLowerCase() === "false") {
      return false;
    }
  } catch {
    // Non-Vite Node runtime
  }
  return true;
}

export const isAiDiscoveryEnabled = () =>
  readEnvFlag("AI_DISCOVERY_ENABLED", "VITE_AI_DISCOVERY_ENABLED");
export const isAskThreadsWorksEnabled = () =>
  readEnvFlag("ASK_THREADSWORKS_ENABLED", "VITE_ASK_THREADSWORKS_ENABLED");
export const isSupportTicketsEnabled = () =>
  readEnvFlag("SUPPORT_TICKETS_ENABLED", "VITE_SUPPORT_TICKETS_ENABLED");
export const isShareV2Enabled = () =>
  readEnvFlag("SHARE_V2_ENABLED", "VITE_SHARE_V2_ENABLED");

export const DEMO_SIGNUP_HANDOFF_KEY = "threadsworks_assistant_demo_handoff";
