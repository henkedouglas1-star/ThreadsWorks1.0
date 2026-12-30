/**
 * Canonical Seven-Application Unified Registry & Legacy Migration Map (V1).
 *
 * Consolidates 21 ecosystem applications + 22 standalone/core tools into
 * 7 objective-driven primary applications while preserving 100% of legacy IDs,
 * routes, public SEO pages, customer data, and billing entitlements.
 */

export type UnifiedAppId =
  | "productworks"
  | "threadsworks"
  | "salesworks"
  | "communityworks"
  | "growthworks"
  | "automationworks"
  | "financeworks";

export type CustomerObjectiveLabel =
  | "Build"
  | "Create"
  | "Monetize"
  | "Connect"
  | "Grow"
  | "Automate"
  | "Manage";

export type ThreadsWorksStudioId =
  | "ai-writing"
  | "idea"
  | "campaign"
  | "conversation"
  | "visual"
  | "media"
  | "article"
  | "creator-profile"
  | "publishing";

export interface UnifiedWorkflowStage {
  id: string;
  label: string;
  description: string;
  /** Legacy ecosystem app IDs or core tool IDs surfaced within this stage */
  sourceIds: string[];
  /** Optional feature flag required to enable experimental stage content */
  experimentalFlag?: "experimentalAutomationAgents";
}

export interface UnifiedAppDefinition {
  id: UnifiedAppId;
  order: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  objective: CustomerObjectiveLabel;
  name: string;
  subtitle: string;
  tagline: string;
  description: string;
  canonicalRoute: string;
  workflowSummary: string;
  stages: UnifiedWorkflowStage[];
  capabilities: string[];
  /** Legacy CONTENT_PAYS_US_APPS IDs consolidated into this primary app */
  consolidatedEcosystemAppIds: string[];
  /** Legacy APP_HUB_REGISTRY / standalone tool IDs consolidated into this primary app */
  consolidatedToolIds: string[];
  /** Legacy authenticated routes that resolve cleanly into this primary app */
  legacyRouteAliases: string[];
  /** Shared Intelligence domains automatically injected for this app */
  sharedIntelligenceDomains: Array<
    "identity" | "business" | "audience" | "projects" | "content" | "performance" | "products"
  >;
  accent: "indigo" | "purple" | "teal" | "blue";
  icon:
    | "package"
    | "sparkles"
    | "briefcase"
    | "messages-square"
    | "trending-up"
    | "workflow"
    | "dollar-sign";
}

export interface ThreadsWorksStudioDefinition {
  id: ThreadsWorksStudioId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  workflowStage: "idea" | "create" | "improve" | "organize" | "schedule" | "publish" | "analyze";
  canonicalRoute: string;
  legacyRoutes: string[];
  legacyToolIds: string[];
  modes: string[];
}

export const THREADSWORKS_UNIFIED_STUDIOS: ReadonlyArray<ThreadsWorksStudioDefinition> = [
  {
    id: "ai-writing",
    name: "AI Writing Studio",
    shortName: "Write",
    tagline: "Posts, hooks, threads, rewrites, formatting & character counts in one engine.",
    description:
      "Modular AI writing engine combining Post Generator, Hook Generator, Thread Generator, Best Post Synthesizer, Post Formatter, Thread Splitter, Character Counter, and Rewriter.",
    workflowStage: "create",
    canonicalRoute: "/create?studio=ai-writing",
    legacyRoutes: ["/create", "/create-best-post"],
    legacyToolIds: ["create-content", "create-best-post", "threadsworks"],
    modes: [
      "Single Post & Batch Generator",
      "Best Post Synthesizer",
      "Hook & CTA Transforms",
      "Post Formatter",
      "Thread Splitter",
      "500-Char Counter & Rewriter"
    ]
  },
  {
    id: "idea",
    name: "Idea Studio",
    shortName: "Ideas",
    tagline: "Turn one word or customer question into 30 days of angles and requests.",
    description:
      "Combines Idea Generator, Content Request Generator, One Word to 30 Days, and Content Angle Generator powered by Shared Intelligence.",
    workflowStage: "idea",
    canonicalRoute: "/create?studio=idea",
    legacyRoutes: ["/content-request-generator", "/request-generator", "/one-word-30-days"],
    legacyToolIds: ["content-request-generator"],
    modes: ["One Word to 30 Days", "Content Request Generator", "Strategic Angles", "Audience Topics"]
  },
  {
    id: "campaign",
    name: "Campaign Studio",
    shortName: "Campaigns",
    tagline: "Coordinate multi-asset campaigns and weekly/monthly content plans.",
    description:
      "Combines Campaign Generator, ContentWorks planning, Weekly Content Planner, and Monthly Content Planner in one workspace.",
    workflowStage: "organize",
    canonicalRoute: "/create?studio=campaign",
    legacyRoutes: ["/campaign-generator", "/campaigns", "/campaign-studio", "/apps/contentworks"],
    legacyToolIds: ["campaign-generator", "contentworks"],
    modes: ["Multi-Asset Campaign", "Weekly Planner", "Monthly Planner", "ContentWorks Strategy"]
  },
  {
    id: "conversation",
    name: "Conversation Studio",
    shortName: "Conversations",
    tagline: "Reply to Threads posts, comments, screenshots, and DMs in your authentic voice.",
    description:
      "Combines Post Responder (text and screenshot inputs), Comment Responder, Reply Generator, and The Messenger DM Responder.",
    workflowStage: "improve",
    canonicalRoute: "/create?studio=conversation",
    legacyRoutes: ["/post-responder", "/messenger"],
    legacyToolIds: ["post-responder", "messenger"],
    modes: ["Post & Comment Responder (Text/Screenshot)", "Direct Message Responder"]
  },
  {
    id: "visual",
    name: "Visual Studio",
    shortName: "Visuals",
    tagline: "Create Threads visuals, Instagram graphics, brand photos, and 16:9 YouTube thumbnails.",
    description:
      "Replaces separate visual tools with selectable format presets spanning Creator Photo Studio, YouTube Thumbnail Studio, and AI Post Visuals.",
    workflowStage: "create",
    canonicalRoute: "/create?studio=visual",
    legacyRoutes: ["/creator-photo-studio", "/photo-studio", "/thumbnail-studio", "/youtube-thumbnails"],
    legacyToolIds: ["creator-photo-studio", "thumbnail-studio"],
    modes: [
      "Creator Photo Visual (1:1 / 4:5 / 9:16)",
      "YouTube Thumbnail (16:9)",
      "Instagram Post Preset",
      "Threads Post Art"
    ]
  },
  {
    id: "media",
    name: "Media Studio",
    shortName: "Media",
    tagline: "Produce short-form social videos and narrated audio episodes.",
    description:
      "Combines Social Video Maker and Article to Audio Studio into one multimedia production workspace.",
    workflowStage: "create",
    canonicalRoute: "/create?studio=media",
    legacyRoutes: ["/social-video-maker", "/video-maker", "/article-to-audio", "/audio-studio"],
    legacyToolIds: ["social-video-maker", "article-to-audio"],
    modes: ["Short-Form Social Video", "Article to Audio Narration"]
  },
  {
    id: "article",
    name: "Article Studio",
    shortName: "Articles",
    tagline: "Write SEO articles, publish to your blog, and repurpose to Threads.",
    description:
      "Combines Article Generator, SEO Writing, Blog Generation, and Article Publishing with one-click audio and Threads handoff.",
    workflowStage: "create",
    canonicalRoute: "/create?studio=article",
    legacyRoutes: ["/article-generator", "/dashboard/content", "/seo-content-studio"],
    legacyToolIds: ["article-generator"],
    modes: ["SEO Article Writer", "Blog Publisher", "Threads Repurposing"]
  },
  {
    id: "creator-profile",
    name: "Creator Profile",
    shortName: "Profile & Voice",
    tagline: "Brand voice, Write Like Me samples, bio, audience, and Shared Intelligence.",
    description:
      "Combines Bio Generator, Creator Context, Write Like Me, Brand Voice, Audience Preferences, and Shared Intelligence Memory.",
    workflowStage: "organize",
    canonicalRoute: "/create?studio=creator-profile",
    legacyRoutes: ["/profile", "/creator-profile", "/my-identity", "/my-business", "/memory"],
    legacyToolIds: ["memory"],
    modes: ["Creator Identity & Bio", "Brand Voice & Write Like Me", "Shared Intelligence Memory"]
  },
  {
    id: "publishing",
    name: "Publishing Studio",
    shortName: "Publish",
    tagline: "Content Library, Drafts, Scheduling Calendar, and official Meta Threads publishing.",
    description:
      "Combines Content Library, Drafts, Scheduler, Calendar, and Publishing Controls while preserving all existing Meta OAuth and dispatch safeguards.",
    workflowStage: "publish",
    canonicalRoute: "/create?studio=publishing",
    legacyRoutes: ["/calendar", "/content-calendar", "/schedule", "/saved-content"],
    legacyToolIds: ["calendar"],
    modes: ["Publishing Calendar", "Content Library & Drafts", "Daily / Weekly / Monthly Schedule"]
  }
];

export const UNIFIED_APPLICATIONS: ReadonlyArray<UnifiedAppDefinition> = [
  {
    id: "productworks",
    order: 1,
    objective: "Build",
    name: "ProductWorks",
    subtitle: "Research & Build",
    tagline: "Research buyer demand, shape your offer, and build export-ready digital products.",
    description:
      "Unifies CreatorWorks positioning, DemandWorks market validation, OfferWorks pricing architecture, and ProductWorks digital product creation into one continuous workflow.",
    canonicalRoute: "/apps/productworks",
    workflowSummary: "Research → Opportunity → Offer → Product → Launch",
    stages: [
      {
        id: "research",
        label: "Research",
        description: "Clarify positioning, brand voice, audience pain points, and buyer interviews.",
        sourceIds: ["creatorworks", "demandworks"]
      },
      {
        id: "opportunity",
        label: "Opportunity",
        description: "Score validated demand, organize customer language, and confirm buyer urgency.",
        sourceIds: ["demandworks"]
      },
      {
        id: "offer",
        label: "Offer",
        description: "Design core promise, deliverables, pricing tiers, bonuses, and guarantees.",
        sourceIds: ["offerworks"]
      },
      {
        id: "product",
        label: "Product",
        description: "Generate, edit, validate, and export playbooks, ebooks, workbooks, and carousels.",
        sourceIds: ["productworks"]
      },
      {
        id: "launch",
        label: "Launch",
        description: "Hand off storefront copy to SalesWorks and promotional drafts to ThreadsWorks.",
        sourceIds: ["productworks", "offerworks"]
      }
    ],
    capabilities: [
      "Market & customer research",
      "Demand validation & interviews",
      "Brand positioning & audience clarity",
      "Offer creation & pricing tiers",
      "Digital product generation & editing",
      "Product validation, design & export"
    ],
    consolidatedEcosystemAppIds: ["creatorworks", "demandworks", "offerworks", "productworks"],
    consolidatedToolIds: ["creatorworks", "demandworks", "offerworks", "productworks"],
    legacyRouteAliases: [
      "/apps/creatorworks",
      "/apps/demandworks",
      "/apps/offerworks",
      "/apps/productworks",
      "/workspace?app=creatorworks",
      "/workspace?app=demandworks",
      "/workspace?app=offerworks",
      "/workspace?app=productworks"
    ],
    sharedIntelligenceDomains: ["identity", "business", "audience", "projects", "products"],
    accent: "indigo",
    icon: "package"
  },
  {
    id: "threadsworks",
    order: 2,
    objective: "Create",
    name: "ThreadsWorks",
    subtitle: "Create & Publish",
    tagline: "Create, organize, schedule, and publish Threads, articles, visuals, audio, and video.",
    description:
      "Unifies ThreadsWorks and ContentWorks into 9 cohesive creator studios sharing one voice-preserved AI engine and scheduling pipeline.",
    canonicalRoute: "/create",
    workflowSummary: "Idea → Create → Improve → Organize → Schedule → Publish → Analyze",
    stages: [
      {
        id: "idea",
        label: "Idea",
        description: "Generate ideas, angles, and 30-day content requests from a single seed topic.",
        sourceIds: ["content-request-generator", "contentworks"]
      },
      {
        id: "create",
        label: "Create",
        description: "Write posts, threads, articles, visuals, videos, and narrated audio in your voice.",
        sourceIds: [
          "create-content",
          "create-best-post",
          "article-generator",
          "article-to-audio",
          "creator-photo-studio",
          "thumbnail-studio",
          "social-video-maker"
        ]
      },
      {
        id: "improve",
        label: "Improve",
        description: "Refine hooks, CTAs, replies, DMs, and thread structure with AI editorial checks.",
        sourceIds: ["post-responder", "messenger", "create-content"]
      },
      {
        id: "organize",
        label: "Organize",
        description: "Plan multi-asset campaigns, manage your Creator Profile, and curate library drafts.",
        sourceIds: ["campaign-generator", "contentworks", "memory"]
      },
      {
        id: "schedule",
        label: "Schedule",
        description: "Assign optimal time slots across daily, weekly, and monthly calendars.",
        sourceIds: ["calendar"]
      },
      {
        id: "publish",
        label: "Publish",
        description: "Dispatch reliably to Meta Threads via official OAuth with retry and cancellation guards.",
        sourceIds: ["calendar", "threadsworks"]
      },
      {
        id: "analyze",
        label: "Analyze",
        description: "Review synced performance and feed winning patterns back into Shared Intelligence.",
        sourceIds: ["analytics"]
      }
    ],
    capabilities: [
      "AI Writing Studio (posts, hooks, threads, formatter, splitter)",
      "Idea & Campaign Studios",
      "Conversation Studio (post & DM replies)",
      "Visual, Media & Article Studios",
      "Creator Profile & Shared Intelligence",
      "Publishing Studio, Library & Meta Threads Scheduler"
    ],
    consolidatedEcosystemAppIds: ["threadsworks", "contentworks"],
    consolidatedToolIds: [
      "threadsworks",
      "contentworks",
      "create-content",
      "create-best-post",
      "post-responder",
      "messenger",
      "article-generator",
      "article-to-audio",
      "campaign-generator",
      "content-request-generator",
      "social-video-maker",
      "creator-photo-studio",
      "thumbnail-studio",
      "calendar",
      "memory"
    ],
    legacyRouteAliases: [
      "/apps/threadsworks",
      "/apps/contentworks",
      "/create",
      "/create-best-post",
      "/post-responder",
      "/messenger",
      "/article-generator",
      "/article-to-audio",
      "/campaign-generator",
      "/content-request-generator",
      "/social-video-maker",
      "/creator-photo-studio",
      "/thumbnail-studio",
      "/calendar",
      "/saved-content",
      "/memory"
    ],
    sharedIntelligenceDomains: ["identity", "business", "audience", "content", "performance", "products"],
    accent: "purple",
    icon: "sparkles"
  },
  {
    id: "salesworks",
    order: 3,
    objective: "Monetize",
    name: "SalesWorks",
    subtitle: "Monetize",
    tagline: "Turn audience attention into storefronts, funnels, sales conversations, and fulfillment.",
    description:
      "Unifies FunnelWorks, SalesWorks CRM, StoreWorks marketplace storefronts, DeliveryWorks fulfillment, AffiliateWorks, Partner Hub, and Creator Toolkit.",
    canonicalRoute: "/apps/salesworks",
    workflowSummary: "Lead → Conversation → Offer → Checkout → Delivery → Follow-up",
    stages: [
      {
        id: "lead",
        label: "Lead",
        description: "Capture leads with landing pages, funnels, and transparent opt-ins.",
        sourceIds: ["funnelworks"]
      },
      {
        id: "conversation",
        label: "Conversation",
        description: "Track prospects in CRM, answer objections, and craft ethical sales follow-ups.",
        sourceIds: ["salesworks"]
      },
      {
        id: "offer",
        label: "Offer",
        description: "Present digital products, toolkits, and commercial bundles cleanly.",
        sourceIds: ["storeworks", "creator-toolkit"]
      },
      {
        id: "checkout",
        label: "Checkout",
        description: "Manage digital storefronts, Marketplace listings, and Stripe Connect sales.",
        sourceIds: ["storeworks"]
      },
      {
        id: "delivery",
        label: "Delivery",
        description: "Fulfill digital assets, buyer onboarding sequences, and support playbooks.",
        sourceIds: ["deliveryworks"]
      },
      {
        id: "follow-up",
        label: "Follow-up",
        description: "Manage affiliate partners, commissions, referrals, and repeat buyer journeys.",
        sourceIds: ["affiliateworks", "partner-hub", "share-earn"]
      }
    ],
    capabilities: [
      "Sales funnels & landing pages",
      "Digital storefronts & Marketplace",
      "Stripe Connect checkout & Creator Toolkit",
      "CRM lead tracking & sales scripts",
      "Digital product delivery & onboarding",
      "Affiliate & Partner Hub management"
    ],
    consolidatedEcosystemAppIds: [
      "funnelworks",
      "salesworks",
      "storeworks",
      "deliveryworks",
      "affiliateworks"
    ],
    consolidatedToolIds: [
      "funnelworks",
      "salesworks",
      "storeworks",
      "deliveryworks",
      "affiliateworks",
      "creator-toolkit",
      "partner-hub",
      "share-earn"
    ],
    legacyRouteAliases: [
      "/apps/salesworks",
      "/apps/funnelworks",
      "/apps/storeworks",
      "/apps/deliveryworks",
      "/apps/affiliateworks",
      "/creator-toolkit",
      "/partner-hub",
      "/share-earn",
      "/workspace?app=funnelworks",
      "/workspace?app=salesworks",
      "/workspace?app=storeworks",
      "/workspace?app=deliveryworks",
      "/workspace?app=affiliateworks"
    ],
    sharedIntelligenceDomains: ["identity", "business", "audience", "projects", "products"],
    accent: "teal",
    icon: "briefcase"
  },
  {
    id: "communityworks",
    order: 4,
    objective: "Connect",
    name: "CommunityWorks",
    subtitle: "Connect",
    tagline: "Manage your creator community, meetings, team collaboration, and shared projects.",
    description:
      "Unifies CommunityWorks member spaces, MeetingWorks sessions and agendas, TeamWorks collaboration, and Shared Creator Projects.",
    canonicalRoute: "/apps/communityworks",
    workflowSummary: "Onboard → Engage → Meet → Collaborate → Deliver",
    stages: [
      {
        id: "onboard",
        label: "Onboard",
        description: "Welcome members, organize spaces, and enforce community safety norms.",
        sourceIds: ["communityworks"]
      },
      {
        id: "engage",
        label: "Engage",
        description: "Host discussions, creator challenges, and peer feedback threads.",
        sourceIds: ["communityworks"]
      },
      {
        id: "meet",
        label: "Meet",
        description: "Schedule discovery calls, prep agendas, and summarize action items.",
        sourceIds: ["meetingworks"]
      },
      {
        id: "collaborate",
        label: "Collaborate",
        description: "Coordinate teammates, roles, approvals, and operational checklists.",
        sourceIds: ["teamworks"]
      },
      {
        id: "deliver",
        label: "Deliver",
        description: "Track cross-app Shared Creator Projects linking products, campaigns, and revenue.",
        sourceIds: ["projects", "teamworks"]
      }
    ],
    capabilities: [
      "Community management & member engagement",
      "Meeting scheduling, agendas & action summaries",
      "Team workspaces & collaborator roles",
      "Shared Creator Projects across apps",
      "Member onboarding & moderation safeguards"
    ],
    consolidatedEcosystemAppIds: ["communityworks", "meetingworks", "teamworks"],
    consolidatedToolIds: ["communityworks", "meetingworks", "teamworks", "projects"],
    legacyRouteAliases: [
      "/apps/communityworks",
      "/apps/meetingworks",
      "/apps/teamworks",
      "/projects",
      "/workspace?app=communityworks",
      "/workspace?app=meetingworks",
      "/workspace?app=teamworks"
    ],
    sharedIntelligenceDomains: ["identity", "business", "audience", "projects"],
    accent: "indigo",
    icon: "messages-square"
  },
  {
    id: "growthworks",
    order: 5,
    objective: "Grow",
    name: "GrowthWorks",
    subtitle: "Grow",
    tagline: "Discover buyers, capture social proof, measure real analytics, and optimize growth.",
    description:
      "Unifies GrowthWorks experiments, Growth Operator daily missions, TopicSniper conversation discovery, Influencer Intelligence, ProofWorks testimonials, AdsWorks planning, and Analytics.",
    canonicalRoute: "/apps/growthworks",
    workflowSummary: "Discover → Engage → Acquire → Measure → Optimize",
    stages: [
      {
        id: "discover",
        label: "Discover",
        description: "Spot buyer intent, trending topics, and creator partnership opportunities.",
        sourceIds: ["topic-sniper", "growth", "influencer-intel"]
      },
      {
        id: "engage",
        label: "Engage",
        description: "Execute daily Growth Operator missions and targeted creator outreach.",
        sourceIds: ["growth", "influencer-intel"]
      },
      {
        id: "acquire",
        label: "Acquire",
        description: "Collect verified social proof, case studies, and ad creative test plans.",
        sourceIds: ["proofworks", "adsworks"]
      },
      {
        id: "measure",
        label: "Measure",
        description: "Review verified Meta Threads analytics, attribution, and conversion metrics.",
        sourceIds: ["analytics", "growthworks"]
      },
      {
        id: "optimize",
        label: "Optimize",
        description: "Run structured growth experiments and apply AI performance recommendations.",
        sourceIds: ["growthworks", "analytics"]
      }
    ],
    capabilities: [
      "Customer discovery & buyer intent signals (TopicSniper + Growth Operator)",
      "Creator & competitor outreach intelligence",
      "Verified testimonials & social proof (ProofWorks)",
      "Ad creative & campaign planning (AdsWorks)",
      "Marketing analytics, SEO & conversion optimization"
    ],
    consolidatedEcosystemAppIds: ["growthworks", "proofworks", "adsworks", "topic-sniper"],
    consolidatedToolIds: [
      "growthworks",
      "proofworks",
      "adsworks",
      "topic-sniper",
      "growth",
      "influencer-intel",
      "analytics"
    ],
    legacyRouteAliases: [
      "/apps/growthworks",
      "/apps/proofworks",
      "/apps/adsworks",
      "/apps/topic-sniper",
      "/topic-sniper",
      "/growth",
      "/growth-operator",
      "/influencer",
      "/analytics",
      "/workspace?app=growthworks",
      "/workspace?app=proofworks",
      "/workspace?app=adsworks",
      "/workspace?app=topic-sniper"
    ],
    sharedIntelligenceDomains: ["identity", "business", "audience", "content", "performance", "products"],
    accent: "blue",
    icon: "trending-up"
  },
  {
    id: "automationworks",
    order: 6,
    objective: "Automate",
    name: "AutomationWorks",
    subtitle: "Automate",
    tagline: "Coordinate approved workflows, event triggers, and feature-flagged AI lab experiments.",
    description:
      "Unifies AutomationWorks internal workflows, cross-app handoff templates, execution monitoring, and strictly feature-flagged Project Z AI agent experiments.",
    canonicalRoute: "/apps/automationworks",
    workflowSummary: "Trigger → Approve → Execute → Monitor",
    stages: [
      {
        id: "trigger",
        label: "Trigger",
        description: "Configure scheduled or event-driven triggers from product, content, and sales events.",
        sourceIds: ["automationworks"]
      },
      {
        id: "approve",
        label: "Approve",
        description: "Enforce explicit human approval gates before external publishing or financial actions.",
        sourceIds: ["automationworks"]
      },
      {
        id: "execute",
        label: "Execute",
        description: "Run safe internal automation templates and cross-application workflows.",
        sourceIds: ["automationworks"]
      },
      {
        id: "monitor",
        label: "Monitor & AI Lab",
        description: "Inspect execution logs, retry bounds, and (when enabled) isolated Project Z agent prototypes.",
        sourceIds: ["automationworks", "projectz"],
        experimentalFlag: "experimentalAutomationAgents"
      }
    ],
    capabilities: [
      "Event-triggered & scheduled internal workflows",
      "Cross-application handoff orchestration",
      "Human approval gates & bounded retries",
      "Execution monitoring & audit trail",
      "Isolated Experimental AI Lab (Project Z — feature-flagged)"
    ],
    consolidatedEcosystemAppIds: ["automationworks", "projectz"],
    consolidatedToolIds: ["automationworks", "projectz"],
    legacyRouteAliases: [
      "/apps/automationworks",
      "/apps/projectz",
      "/workspace?app=automationworks",
      "/workspace?app=projectz"
    ],
    sharedIntelligenceDomains: ["business", "projects", "content", "products"],
    accent: "purple",
    icon: "workflow"
  },
  {
    id: "financeworks",
    order: 7,
    objective: "Manage",
    name: "FinanceWorks",
    subtitle: "Manage",
    tagline: "Track creator revenue, expenses, profitability, subscriptions, and financial performance.",
    description:
      "Dedicated financial management workspace tracking revenue entries, operating expenses, margins, subscription analytics, and creator business performance.",
    canonicalRoute: "/apps/financeworks",
    workflowSummary: "Revenue → Expenses → Profitability → Subscriptions → Reports",
    stages: [
      {
        id: "revenue",
        label: "Revenue",
        description: "Track verified product sales, affiliate payouts, and creator income streams.",
        sourceIds: ["financeworks"]
      },
      {
        id: "expenses",
        label: "Expenses",
        description: "Log software, production, and operating costs by category and project.",
        sourceIds: ["financeworks"]
      },
      {
        id: "profitability",
        label: "Profitability",
        description: "Measure net profit, margins, and unit economics across offers and projects.",
        sourceIds: ["financeworks"]
      },
      {
        id: "subscriptions",
        label: "Subscriptions",
        description: "Monitor active plans, recurring revenue, and membership billing posture.",
        sourceIds: ["financeworks"]
      },
      {
        id: "reports",
        label: "Reports",
        description: "Generate exportable financial summaries and budget forecasts.",
        sourceIds: ["financeworks"]
      }
    ],
    capabilities: [
      "Revenue & payout tracking",
      "Expense ledger & categorization",
      "Profitability & margin analysis",
      "Subscription & billing analytics",
      "Financial forecasting & reporting"
    ],
    consolidatedEcosystemAppIds: ["financeworks"],
    consolidatedToolIds: ["financeworks"],
    legacyRouteAliases: ["/apps/financeworks", "/workspace?app=financeworks"],
    sharedIntelligenceDomains: ["business", "projects", "products"],
    accent: "teal",
    icon: "dollar-sign"
  }
];

export interface LegacyResolutionResult {
  unifiedApp: UnifiedAppDefinition;
  stageId: string;
  studioId?: ThreadsWorksStudioId;
  legacyId: string;
  isExperimental?: boolean;
}

const LEGACY_TO_UNIFIED_MAP: Record<
  string,
  { appId: UnifiedAppId; stageId: string; studioId?: ThreadsWorksStudioId; isExperimental?: boolean }
> = {
  // 1. ProductWorks (Build)
  productworks: { appId: "productworks", stageId: "product" },
  creatorworks: { appId: "productworks", stageId: "research" },
  demandworks: { appId: "productworks", stageId: "opportunity" },
  offerworks: { appId: "productworks", stageId: "offer" },

  // 2. ThreadsWorks (Create)
  threadsworks: { appId: "threadsworks", stageId: "create", studioId: "ai-writing" },
  contentworks: { appId: "threadsworks", stageId: "organize", studioId: "campaign" },
  "create-content": { appId: "threadsworks", stageId: "create", studioId: "ai-writing" },
  "create-best-post": { appId: "threadsworks", stageId: "create", studioId: "ai-writing" },
  "content-request-generator": { appId: "threadsworks", stageId: "idea", studioId: "idea" },
  "campaign-generator": { appId: "threadsworks", stageId: "organize", studioId: "campaign" },
  "post-responder": { appId: "threadsworks", stageId: "improve", studioId: "conversation" },
  messenger: { appId: "threadsworks", stageId: "improve", studioId: "conversation" },
  "creator-photo-studio": { appId: "threadsworks", stageId: "create", studioId: "visual" },
  "thumbnail-studio": { appId: "threadsworks", stageId: "create", studioId: "visual" },
  "social-video-maker": { appId: "threadsworks", stageId: "create", studioId: "media" },
  "article-to-audio": { appId: "threadsworks", stageId: "create", studioId: "media" },
  "article-generator": { appId: "threadsworks", stageId: "create", studioId: "article" },
  memory: { appId: "threadsworks", stageId: "organize", studioId: "creator-profile" },
  calendar: { appId: "threadsworks", stageId: "schedule", studioId: "publishing" },

  // 3. SalesWorks (Monetize)
  salesworks: { appId: "salesworks", stageId: "conversation" },
  crmworks: { appId: "salesworks", stageId: "conversation" },
  funnelworks: { appId: "salesworks", stageId: "lead" },
  storeworks: { appId: "salesworks", stageId: "checkout" },
  deliveryworks: { appId: "salesworks", stageId: "delivery" },
  affiliateworks: { appId: "salesworks", stageId: "follow-up" },
  "creator-toolkit": { appId: "salesworks", stageId: "offer" },
  "partner-hub": { appId: "salesworks", stageId: "follow-up" },
  "share-earn": { appId: "salesworks", stageId: "follow-up" },

  // 4. CommunityWorks (Connect)
  communityworks: { appId: "communityworks", stageId: "engage" },
  meetingworks: { appId: "communityworks", stageId: "meet" },
  teamworks: { appId: "communityworks", stageId: "collaborate" },
  projects: { appId: "communityworks", stageId: "deliver" },

  // 5. GrowthWorks (Grow)
  growthworks: { appId: "growthworks", stageId: "optimize" },
  proofworks: { appId: "growthworks", stageId: "acquire" },
  adsworks: { appId: "growthworks", stageId: "acquire" },
  "topic-sniper": { appId: "growthworks", stageId: "discover" },
  growth: { appId: "growthworks", stageId: "engage" },
  "growth-operator": { appId: "growthworks", stageId: "engage" },
  "influencer-intel": { appId: "growthworks", stageId: "discover" },
  analytics: { appId: "growthworks", stageId: "measure" },
  intelligenceworks: { appId: "growthworks", stageId: "optimize" },

  // 6. AutomationWorks (Automate)
  automationworks: { appId: "automationworks", stageId: "execute" },
  projectz: { appId: "automationworks", stageId: "monitor", isExperimental: true },

  // 7. FinanceWorks (Manage)
  financeworks: { appId: "financeworks", stageId: "revenue" }
};

export function getUnifiedAppById(id: string | null | undefined): UnifiedAppDefinition | undefined {
  if (!id) return undefined;
  const clean = id.trim().toLowerCase();
  return UNIFIED_APPLICATIONS.find((app) => app.id === clean);
}

export function getUnifiedAppByObjective(objective: string): UnifiedAppDefinition | undefined {
  const clean = objective.trim().toLowerCase();
  return UNIFIED_APPLICATIONS.find((app) => app.objective.toLowerCase() === clean);
}

export function getThreadsWorksStudioById(
  studioId: string | null | undefined
): ThreadsWorksStudioDefinition | undefined {
  if (!studioId) return undefined;
  const clean = studioId.trim().toLowerCase();
  return THREADSWORKS_UNIFIED_STUDIOS.find((s) => s.id === clean);
}

export function resolveLegacyIdToUnifiedApp(
  legacyId: string | null | undefined
): LegacyResolutionResult | null {
  if (!legacyId) return null;
  const clean = legacyId.trim().toLowerCase();
  const mapping = LEGACY_TO_UNIFIED_MAP[clean];
  if (!mapping) return null;
  const unifiedApp = getUnifiedAppById(mapping.appId);
  if (!unifiedApp) return null;
  return {
    unifiedApp,
    stageId: mapping.stageId,
    studioId: mapping.studioId,
    legacyId: clean,
    isExperimental: mapping.isExperimental
  };
}

export function getAllLegacyIdsMappedToUnifiedApp(appId: UnifiedAppId): string[] {
  return Object.entries(LEGACY_TO_UNIFIED_MAP)
    .filter(([, target]) => target.appId === appId)
    .map(([legacyId]) => legacyId);
}

export function searchUnifiedCapabilities(query: string): {
  apps: UnifiedAppDefinition[];
  studios: ThreadsWorksStudioDefinition[];
} {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return {
      apps: [...UNIFIED_APPLICATIONS],
      studios: [...THREADSWORKS_UNIFIED_STUDIOS]
    };
  }
  const tokens = clean.split(/\s+/).filter(Boolean);
  const matchesAll = (haystack: string) => {
    const lower = haystack.toLowerCase();
    return tokens.every((t) => lower.includes(t));
  };

  const apps = UNIFIED_APPLICATIONS.filter((app) =>
    matchesAll(
      [
        app.id,
        app.objective,
        app.name,
        app.subtitle,
        app.tagline,
        app.description,
        app.workflowSummary,
        ...app.capabilities,
        ...app.consolidatedEcosystemAppIds,
        ...app.consolidatedToolIds,
        ...app.stages.map((s) => `${s.label} ${s.description}`)
      ].join(" ")
    )
  );

  const studios = THREADSWORKS_UNIFIED_STUDIOS.filter((studio) =>
    matchesAll(
      [
        studio.id,
        studio.name,
        studio.shortName,
        studio.tagline,
        studio.description,
        ...studio.modes,
        ...studio.legacyToolIds
      ].join(" ")
    )
  );

  return { apps, studios };
}
