export type GrowthDesiredOutcome =
  | "grow_followers"
  | "start_conversations"
  | "generate_leads"
  | "make_sales";

export interface GrowthProfile {
  userId: string;
  creatorName: string;
  niche: string;
  idealAudience: string;
  mainOffer: string;
  desiredOutcome: GrowthDesiredOutcome;
  mainCta: string;
  preferredVoice: string;
  monitoredAccounts: string[];
  monitoredTopics: string[];
  monitoredKeywords: string[];
  setupCompleted: boolean;
  updatedAt: string;
}

export type OpportunitySource =
  | "threads_reply"
  | "threads_mention"
  | "threads_quote"
  | "analytics_post"
  | "manual_url"
  | "monitored_topic";

export type OpportunityStatus = "new" | "saved" | "completed" | "dismissed";

export type OpportunityIntentSignal =
  | "buying_intent"
  | "active_question"
  | "problem_shared"
  | "high_engagement"
  | "topic_match";

export type OpportunityReplyStatus = "none" | "drafted" | "copied" | "published";

export interface GrowthOpportunity {
  id: string;
  userId: string;
  dedupeKey: string;
  externalPostId?: string;
  permalink?: string;
  authorHandle: string;
  authorName?: string;
  postText: string;
  source: OpportunitySource;
  topic: string;
  relevanceScore: number; // 0-100
  relevanceReason: string;
  intentSignal: OpportunityIntentSignal;
  recommendedAction: string;
  aiReplyDraft?: string;
  replyStatus: OpportunityReplyStatus;
  publishedReplyId?: string;
  linkedPostId?: string;
  linkedPostTitle?: string;
  status: OpportunityStatus;
  postCreatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type FollowUpStage =
  | "new"
  | "active_conversation"
  | "follow_up_due"
  | "interested"
  | "lead"
  | "customer"
  | "not_relevant";

export interface GrowthFollowUp {
  id: string;
  userId: string;
  opportunityId?: string;
  personHandle: string;
  personName?: string;
  stage: FollowUpStage;
  notes: string;
  followUpDate?: string; // YYYY-MM-DD
  originalConversationText?: string;
  originalPermalink?: string;
  suggestedNextReply?: string;
  outcome?: string;
  createdAt: string;
  updatedAt: string;
}

export type GrowthOutcomeType = "lead" | "sale";

export interface GrowthOutcomeRecord {
  id: string;
  userId: string;
  type: GrowthOutcomeType;
  label: string;
  valueAmount?: number;
  sourceOpportunityId?: string;
  sourceLabel?: string;
  manual: true;
  recordedAt: string;
}

export interface DiscoveryCapabilities {
  threadsConnected: boolean;
  threadsUsername?: string;
  hasRepliesPermission: boolean;
  publicDiscoverySupported: boolean;
  availableSources: string[];
  limitationsNotice: string;
}

export interface GrowthResultsSummary {
  opportunitiesCompleted: number;
  repliesPublished: number;
  repliesCopied: number;
  repliesReceived: number | null;
  profileVisits: number | null;
  linkClicks: number | null;
  followerCount: number | null;
  leadsRecordedManually: number;
  salesRecordedManually: number;
  salesRevenueRecordedManually: number;
  bestSources: Array<{ source: OpportunitySource; completedCount: number; totalCount: number }>;
  linkedContent: Array<{ opportunityId: string; topic: string; linkedPostId: string; linkedPostTitle?: string }>;
}

export interface TodayGrowthMission {
  dateKey: string;
  recommendedContentAction: {
    title: string;
    reason: string;
    suggestedTopic: string;
    sourceOpportunityId?: string;
  };
  topOpportunities: GrowthOpportunity[];
  topFollowUps: GrowthFollowUp[];
  progress: {
    completedCount: number;
    totalCount: number;
    percent: number;
  };
}

export interface GrowthOperatorBootstrapResponse {
  profile: GrowthProfile | null;
  mission: TodayGrowthMission;
  opportunities: GrowthOpportunity[];
  followUps: GrowthFollowUp[];
  outcomes: GrowthOutcomeRecord[];
  results: GrowthResultsSummary;
  discoveryCapabilities: DiscoveryCapabilities;
}
