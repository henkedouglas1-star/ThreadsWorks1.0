import {
  CONTENT_PAYS_US_APPS,
  FIRST_SALE_ENGINE_WORKFLOW,
  type AppAvailabilityStatus,
  type EcosystemApp
} from "./contentPaysUsRegistry";
import type { CommerceEntitlementsSummary } from "../types/commerce";

export type AppHubSectionId =
  | "quick-access"
  | "core-tools"
  | "create-and-sell"
  | "connect-and-grow"
  | "automate-and-scale";

export type AppHubAccent = "purple" | "indigo" | "blue" | "teal";

export type AppHubIconName =
  | "rocket"
  | "handshake"
  | "share-2"
  | "folder-kanban"
  | "graduation-cap"
  | "brain"
  | "settings"
  | "sparkles"
  | "wand-2"
  | "message-square-reply"
  | "message-circle"
  | "users"
  | "crosshair"
  | "calendar"
  | "bar-chart-3"
  | "user-check"
  | "package"
  | "store"
  | "layers"
  | "tag"
  | "briefcase"
  | "send"
  | "file-text"
  | "at-sign"
  | "messages-square"
  | "video"
  | "award"
  | "users-round"
  | "link-2"
  | "search"
  | "trending-up"
  | "megaphone"
  | "dollar-sign"
  | "workflow"
  | "flask-conical"
  | "compass";

export type AppHubActionTarget =
  | { type: "route"; path: string }
  | { type: "tab"; tab: string; engineMode?: "create" | "responder" | "messenger" }
  | { type: "subtab"; subtab: "first-sale" | "projects" | "academy" | "memory" | "memberships" | "settings" | "partner-hub" | "post-responder" | "messenger" | "create-best-post" }
  | { type: "ecosystem"; appId: string }
  | { type: "marketplace"; path: string };

export type AppHubMembershipState = "Available" | "Membership Required" | "In Development";

export interface AppHubEntry {
  id: string;
  name: string;
  shortName: string;
  section: AppHubSectionId;
  icon: AppHubIconName;
  accent: AppHubAccent;
  tagline: string;
  description: string;
  availability: AppAvailabilityStatus;
  availabilityNote?: string;
  requiresMembership: boolean;
  entitlementAppId?: string;
  canonicalRoute: string;
  legacyRoutes?: string[];
  action: AppHubActionTarget;
  keywords: string[];
  problemSolved?: string;
  intendedOutputs?: string[];
  connectedAppIds?: string[];
  ecosystemAppId?: string;
}

export interface AppHubSectionMeta {
  id: AppHubSectionId;
  label: string;
  description: string;
  defaultOpen: boolean;
}

export const APP_HUB_SECTIONS: ReadonlyArray<AppHubSectionMeta> = [
  {
    id: "quick-access",
    label: "Quick Access",
    description: "Onboarding, affiliate hub, projects, learning, memory, and settings",
    defaultOpen: true
  },
  {
    id: "core-tools",
    label: "Core Tools",
    description: "Daily Threads creation, replies, DMs, outreach, calendar, and analytics",
    defaultOpen: true
  },
  {
    id: "create-and-sell",
    label: "Create & Sell",
    description: "Brand identity, digital products, marketplace storefront, offers, and delivery",
    defaultOpen: true
  },
  {
    id: "connect-and-grow",
    label: "Connect & Grow",
    description: "Audience channels, community, meetings, proof, team, and affiliate growth",
    defaultOpen: true
  },
  {
    id: "automate-and-scale",
    label: "Automate & Scale",
    description: "Demand research, growth loops, paid ads, finance, automation, and AI lab",
    defaultOpen: true
  }
];

export const APP_HUB_FIRST_SALE_FEATURE = {
  id: FIRST_SALE_ENGINE_WORKFLOW.id,
  name: FIRST_SALE_ENGINE_WORKFLOW.name,
  tagline: "Turn your knowledge into income.",
  description: FIRST_SALE_ENGINE_WORKFLOW.description,
  keywords: [
    "first sale",
    "make my first sale",
    "earn income",
    "monetize",
    "roadmap",
    "turn knowledge into income",
    "guided workflow",
    "launch"
  ]
};

const ECOSYSTEM_HUB_METADATA: Record<
  string,
  {
    section: AppHubSectionId;
    shortName: string;
    icon: AppHubIconName;
    accent: AppHubAccent;
    requiresMembership: boolean;
    canonicalRoute: string;
    legacyRoutes?: string[];
    action: AppHubActionTarget;
    extraKeywords: string[];
  }
> = {
  // Core Tools (canonical single entry for TopicSniper)
  "topic-sniper": {
    section: "core-tools",
    shortName: "TopicSniper",
    icon: "crosshair",
    accent: "teal",
    requiresMembership: false,
    canonicalRoute: "/apps/topic-sniper",
    legacyRoutes: ["/workspace?app=topic-sniper", "/topic-sniper"],
    action: { type: "ecosystem", appId: "topic-sniper" },
    extraKeywords: ["topics", "ideas", "trending", "hooks", "content ideas", "viral topics"]
  },

  // Create & Sell (8 apps)
  creatorworks: {
    section: "create-and-sell",
    shortName: "CreatorWorks",
    icon: "user-check",
    accent: "purple",
    requiresMembership: true,
    canonicalRoute: "/apps/creatorworks",
    legacyRoutes: ["/workspace?app=creatorworks"],
    action: { type: "ecosystem", appId: "creatorworks" },
    extraKeywords: ["brand", "positioning", "voice", "bio", "identity", "niche"]
  },
  productworks: {
    section: "create-and-sell",
    shortName: "ProductWorks",
    icon: "package",
    accent: "indigo",
    requiresMembership: true,
    canonicalRoute: "/apps/productworks",
    legacyRoutes: ["/workspace?app=productworks"],
    action: { type: "ecosystem", appId: "productworks" },
    extraKeywords: [
      "create a product",
      "digital product",
      "ebook",
      "workbook",
      "pdf",
      "guide",
      "template",
      "export",
      "course"
    ]
  },
  storeworks: {
    section: "create-and-sell",
    shortName: "StoreWorks",
    icon: "store",
    accent: "purple",
    requiresMembership: false,
    canonicalRoute: "/marketplace",
    legacyRoutes: ["/apps/storeworks", "/workspace?app=storeworks", "/storeworks"],
    action: { type: "marketplace", path: "/marketplace" },
    extraKeywords: [
      "marketplace",
      "storefront",
      "free product",
      "publish product",
      "download",
      "sell",
      "my products",
      "store"
    ]
  },
  funnelworks: {
    section: "create-and-sell",
    shortName: "FunnelWorks",
    icon: "layers",
    accent: "blue",
    requiresMembership: true,
    canonicalRoute: "/apps/funnelworks",
    legacyRoutes: ["/workspace?app=funnelworks"],
    action: { type: "ecosystem", appId: "funnelworks" },
    extraKeywords: ["funnel", "landing page", "sales page", "email sequence", "lead capture", "conversion"]
  },
  offerworks: {
    section: "create-and-sell",
    shortName: "OfferWorks",
    icon: "tag",
    accent: "indigo",
    requiresMembership: true,
    canonicalRoute: "/apps/offerworks",
    legacyRoutes: ["/workspace?app=offerworks"],
    action: { type: "ecosystem", appId: "offerworks" },
    extraKeywords: ["offer", "pricing", "lead magnet", "make my first sale", "value proposition", "bonus"]
  },
  salesworks: {
    section: "create-and-sell",
    shortName: "SalesWorks",
    icon: "briefcase",
    accent: "teal",
    requiresMembership: true,
    canonicalRoute: "/apps/salesworks",
    legacyRoutes: ["/workspace?app=salesworks"],
    action: { type: "ecosystem", appId: "salesworks" },
    extraKeywords: [
      "find customers",
      "crm",
      "crmworks",
      "leads",
      "pipeline",
      "sales",
      "outreach",
      "make my first sale",
      "close clients"
    ]
  },
  deliveryworks: {
    section: "create-and-sell",
    shortName: "DeliveryWorks",
    icon: "send",
    accent: "blue",
    requiresMembership: true,
    canonicalRoute: "/apps/deliveryworks",
    legacyRoutes: ["/workspace?app=deliveryworks"],
    action: { type: "ecosystem", appId: "deliveryworks" },
    extraKeywords: ["deliver", "onboarding", "course hosting", "downloads", "fulfillment", "buyers"]
  },
  contentworks: {
    section: "create-and-sell",
    shortName: "ContentWorks",
    icon: "file-text",
    accent: "purple",
    requiresMembership: true,
    canonicalRoute: "/apps/contentworks",
    legacyRoutes: ["/workspace?app=contentworks"],
    action: { type: "ecosystem", appId: "contentworks" },
    extraKeywords: ["write a post", "repurpose", "newsletter", "blog", "content strategy", "multi-channel"]
  },

  // Connect & Grow (6 apps)
  threadsworks: {
    section: "connect-and-grow",
    shortName: "ThreadsWorks",
    icon: "at-sign",
    accent: "purple",
    requiresMembership: false,
    canonicalRoute: "/apps/threadsworks",
    legacyRoutes: ["/workspace?app=threadsworks"],
    action: { type: "tab", tab: "engine", engineMode: "create" },
    extraKeywords: ["write a post", "threads", "schedule content", "social posts", "meta threads"]
  },
  communityworks: {
    section: "connect-and-grow",
    shortName: "Community",
    icon: "messages-square",
    accent: "indigo",
    requiresMembership: true,
    canonicalRoute: "/apps/communityworks",
    legacyRoutes: ["/workspace?app=communityworks"],
    action: { type: "ecosystem", appId: "communityworks" },
    extraKeywords: ["community", "members", "group", "engagement", "discussions", "buyers and sellers"]
  },
  meetingworks: {
    section: "connect-and-grow",
    shortName: "MeetingWorks",
    icon: "video",
    accent: "blue",
    requiresMembership: true,
    canonicalRoute: "/apps/meetingworks",
    legacyRoutes: ["/workspace?app=meetingworks"],
    action: { type: "ecosystem", appId: "meetingworks" },
    extraKeywords: ["meetings", "discovery calls", "booking", "coaching", "calendar calls"]
  },
  proofworks: {
    section: "connect-and-grow",
    shortName: "ProofWorks",
    icon: "award",
    accent: "teal",
    requiresMembership: true,
    canonicalRoute: "/apps/proofworks",
    legacyRoutes: ["/workspace?app=proofworks"],
    action: { type: "ecosystem", appId: "proofworks" },
    extraKeywords: ["testimonials", "case studies", "social proof", "reviews", "trust"]
  },
  teamworks: {
    section: "connect-and-grow",
    shortName: "TeamWorks",
    icon: "users-round",
    accent: "indigo",
    requiresMembership: true,
    canonicalRoute: "/apps/teamworks",
    legacyRoutes: ["/workspace?app=teamworks"],
    action: { type: "ecosystem", appId: "teamworks" },
    extraKeywords: ["team", "collaborators", "tasks", "delegation", "operations"]
  },
  affiliateworks: {
    section: "connect-and-grow",
    shortName: "AffiliateWorks",
    icon: "link-2",
    accent: "purple",
    requiresMembership: true,
    canonicalRoute: "/apps/affiliateworks",
    legacyRoutes: ["/workspace?app=affiliateworks"],
    action: { type: "ecosystem", appId: "affiliateworks" },
    extraKeywords: ["affiliate marketing", "referrals", "partners", "commissions", "ambassadors"]
  },

  // Automate & Scale (6 apps)
  demandworks: {
    section: "automate-and-scale",
    shortName: "DemandWorks",
    icon: "search",
    accent: "blue",
    requiresMembership: true,
    canonicalRoute: "/apps/demandworks",
    legacyRoutes: ["/workspace?app=demandworks"],
    action: { type: "ecosystem", appId: "demandworks" },
    extraKeywords: ["find customers", "market research", "buyer problems", "validate idea", "interviews"]
  },
  growthworks: {
    section: "automate-and-scale",
    shortName: "GrowthWorks",
    icon: "trending-up",
    accent: "teal",
    requiresMembership: true,
    canonicalRoute: "/apps/growthworks",
    legacyRoutes: ["/workspace?app=growthworks"],
    action: { type: "ecosystem", appId: "growthworks" },
    extraKeywords: ["growth", "experiments", "conversion", "retention", "scale", "kpis"]
  },
  adsworks: {
    section: "automate-and-scale",
    shortName: "AdsWorks",
    icon: "megaphone",
    accent: "indigo",
    requiresMembership: true,
    canonicalRoute: "/apps/adsworks",
    legacyRoutes: ["/workspace?app=adsworks"],
    action: { type: "ecosystem", appId: "adsworks" },
    extraKeywords: ["paid ads", "meta ads", "campaigns", "ad copy", "traffic", "advertising"]
  },
  financeworks: {
    section: "automate-and-scale",
    shortName: "FinanceWorks",
    icon: "dollar-sign",
    accent: "teal",
    requiresMembership: true,
    canonicalRoute: "/apps/financeworks",
    legacyRoutes: ["/workspace?app=financeworks"],
    action: { type: "ecosystem", appId: "financeworks" },
    extraKeywords: ["finance", "revenue", "expenses", "profit", "accounting", "income tracking"]
  },
  automationworks: {
    section: "automate-and-scale",
    shortName: "Automation",
    icon: "workflow",
    accent: "purple",
    requiresMembership: true,
    canonicalRoute: "/apps/automationworks",
    legacyRoutes: ["/workspace?app=automationworks"],
    action: { type: "ecosystem", appId: "automationworks" },
    extraKeywords: ["automate", "workflows", "handoffs", "triggers", "systems", "repeat"]
  },
  projectz: {
    section: "automate-and-scale",
    shortName: "Project Z",
    icon: "flask-conical",
    accent: "blue",
    requiresMembership: true,
    canonicalRoute: "/apps/projectz",
    legacyRoutes: ["/workspace?app=projectz"],
    action: { type: "ecosystem", appId: "projectz" },
    extraKeywords: ["experimental", "ai lab", "future", "prototype", "beta", "intelligenceworks"]
  }
};

const QUICK_ACCESS_ENTRIES: AppHubEntry[] = [
  {
    id: "start",
    name: "Start",
    shortName: "Start",
    section: "quick-access",
    icon: "rocket",
    accent: "purple",
    tagline: "Step-by-step setup and creator launch guide",
    description:
      "Learn how to set up your account, write your first post, create your first digital product, publish a free product on StoreWorks, and work toward your first sale.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/how-to-start",
    legacyRoutes: ["/start", "/how-to-start"],
    action: { type: "route", path: "/how-to-start" },
    keywords: [
      "start",
      "how to start",
      "onboarding",
      "tutorial",
      "guide",
      "setup account",
      "first post",
      "first digital product",
      "publish free product",
      "make my first sale"
    ]
  },
  {
    id: "partner-hub",
    name: "Partner Hub",
    shortName: "Partner Hub",
    section: "quick-access",
    icon: "handshake",
    accent: "indigo",
    tagline: "Centralized affiliate dashboard & 50% recurring commissions",
    description:
      "Manage your referral links, track signups and commissions, review commission history, access promotional resources, and configure your affiliate account.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/partner-hub",
    legacyRoutes: ["/partner", "/affiliate", "/affiliates", "/workspace?tab=partner-hub"],
    action: { type: "subtab", subtab: "partner-hub" },
    keywords: [
      "partner hub",
      "affiliate marketing",
      "referral links",
      "commissions",
      "commission history",
      "earnings",
      "partner",
      "share and earn",
      "promote threadsworks"
    ]
  },
  {
    id: "share-earn",
    name: "Share & Earn",
    shortName: "Share & Earn",
    section: "quick-access",
    icon: "share-2",
    accent: "teal",
    tagline: "Quick shortcut to your referral link & promo tools",
    description:
      "Copy your personal ThreadsWorks referral link and share ready-to-use promotional messages connected directly to your Partner Hub affiliate account.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/share-earn",
    legacyRoutes: ["/share"],
    action: { type: "tab", tab: "share" },
    keywords: [
      "share and earn",
      "share & earn",
      "referral link",
      "affiliate marketing",
      "invite creators",
      "commission"
    ]
  },
  {
    id: "projects",
    name: "Projects",
    shortName: "Projects",
    section: "quick-access",
    icon: "folder-kanban",
    accent: "blue",
    tagline: "Shared creator projects across all apps",
    description:
      "Organize launches, offers, digital products, and campaigns into persistent projects shared across every ContentPaysUs application.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/projects",
    legacyRoutes: ["/workspace#projects", "/workspace?tab=projects"],
    action: { type: "subtab", subtab: "projects" },
    keywords: ["projects", "workspace", "campaigns", "organize", "launches"]
  },
  {
    id: "academy",
    name: "Academy",
    shortName: "Academy",
    section: "quick-access",
    icon: "graduation-cap",
    accent: "purple",
    tagline: "Free interactive courses & first-sale lessons",
    description:
      "Free, practical creator education including 'How to Get Your First Sale' and 'How to Get Your First 1,000 Followers' with worksheets and persistent progress.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/academy",
    legacyRoutes: ["/learn", "/workspace?tab=academy"],
    action: { type: "subtab", subtab: "academy" },
    keywords: ["academy", "courses", "learn", "education", "first 1000 followers", "make my first sale"]
  },
  {
    id: "memory",
    name: "Memory",
    shortName: "Memory",
    section: "quick-access",
    icon: "brain",
    accent: "indigo",
    tagline: "Shared creator intelligence & business discovery",
    description:
      "Review and manage your centralized Shared Intelligence profile, AI Business Discovery facts, audience insights, and reusable creator assets.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/memory",
    legacyRoutes: ["/workspace#memory", "/workspace?tab=memory", "/content-memory", "/memory-workflow"],
    action: { type: "subtab", subtab: "memory" },
    keywords: [
      "memory",
      "shared intelligence",
      "intelligenceworks",
      "brain",
      "business discovery",
      "creator context",
      "knowledge"
    ]
  },
  {
    id: "settings",
    name: "Settings",
    shortName: "Settings",
    section: "quick-access",
    icon: "settings",
    accent: "blue",
    tagline: "Account, Meta Threads connection, theme & membership",
    description:
      "Manage your account details, connected Meta Threads social account, global Light/Dark appearance, memberships, and workspace preferences in one place.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/settings",
    legacyRoutes: ["/workspace#settings", "/workspace?tab=settings"],
    action: { type: "subtab", subtab: "settings" },
    keywords: [
      "settings",
      "account",
      "appearance",
      "dark mode",
      "light mode",
      "theme",
      "meta connection",
      "threads connection",
      "membership",
      "billing"
    ]
  }
];

const CORE_TOOL_ENTRIES: AppHubEntry[] = [
  {
    id: "create-content",
    name: "Create Content",
    shortName: "Create Content",
    section: "core-tools",
    icon: "sparkles",
    accent: "purple",
    tagline: "Generate 1, 4, or 7 voice-preserved Threads posts",
    description:
      "Draft attention, trust, and sales posts or multi-part threads grounded in your Creator Context with durable chunked generation.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/create",
    legacyRoutes: ["/ai-threads-post-generator", "/content-ideas", "/threads-hook-generator"],
    action: { type: "tab", tab: "engine", engineMode: "create" },
    keywords: [
      "write a post",
      "create content",
      "threads posts",
      "ai writer",
      "generate posts",
      "hooks",
      "threads"
    ]
  },
  {
    id: "article-generator",
    name: "Article Generator",
    shortName: "Articles",
    section: "core-tools",
    icon: "file-text",
    accent: "indigo",
    tagline: "Generate, validate, and publish SEO articles without code",
    description:
      "Turn a keyword or idea into a structured SEO article, review quality warnings, preview, publish or schedule to threadsworks.com/blog, and repurpose to Threads.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/article-generator",
    legacyRoutes: ["/dashboard/content", "/seo-content-studio"],
    action: { type: "tab", tab: "article-generator" },
    keywords: [
      "article generator",
      "seo content studio",
      "blog",
      "seo article",
      "publish article",
      "guides",
      "repurpose to threads"
    ]
  },
  {
    id: "article-to-audio",
    name: "Article to Audio",
    shortName: "Audio Studio",
    section: "core-tools",
    icon: "sparkles",
    accent: "indigo",
    tagline: "Turn your written content into natural, professional audio in minutes.",
    description:
      "Turn articles, newsletters, lessons, stories, and recurring shows into natural-sounding downloadable MP3 and WAV episodes with AI script optimization and reusable show profiles.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/article-to-audio",
    legacyRoutes: ["/audio-studio", "/article-audio"],
    action: { type: "tab", tab: "article-to-audio" },
    keywords: [
      "article to audio",
      "audio studio",
      "podcast",
      "text to speech",
      "narration",
      "mp3",
      "voice studio",
      "audiobook"
    ]
  },
  {
    id: "creator-toolkit",
    name: "Creator Toolkit",
    shortName: "Toolkit",
    section: "create-and-sell",
    icon: "sparkles",
    accent: "teal",
    tagline: "Share trusted tools, products, and affiliate recommendations",
    description:
      "Publish a clean public recommendation page for affiliate tools, products, courses, and resources connected to ThreadsWorks content, first replies, and click analytics.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/creator-toolkit",
    legacyRoutes: ["/monetize/creator-toolkit", "/my-toolkit"],
    action: { type: "tab", tab: "creator-toolkit" },
    keywords: [
      "creator toolkit",
      "monetize",
      "affiliate",
      "recommendations",
      "resources",
      "links",
      "first reply"
    ]
  },
  {
    id: "campaign-generator",
    name: "Campaign Generator",
    shortName: "Campaigns",
    section: "core-tools",
    icon: "layers",
    accent: "purple",
    tagline: "Turn one idea into a complete coordinated campaign",
    description:
      "Turn one idea into a complete campaign of posts, articles, images, conversations, and scheduled content from a single editable strategy brief.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/campaign-generator",
    legacyRoutes: ["/campaigns", "/campaign-studio"],
    action: { type: "tab", tab: "campaign-generator" },
    keywords: [
      "campaign generator",
      "content campaign",
      "launch campaign",
      "multi-asset",
      "schedule campaign"
    ]
  },
  {
    id: "content-request-generator",
    name: "Content Request Generator",
    shortName: "Requests",
    section: "core-tools",
    icon: "sparkles",
    accent: "indigo",
    tagline: "Start with one word. Create 30 days of content.",
    description:
      "Turn one word or a rough idea into a 30-day content request calendar or a structured ready-to-run request connected directly to every ThreadsWorks generator.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/content-request-generator",
    legacyRoutes: ["/request-generator", "/one-word-30-days"],
    action: { type: "tab", tab: "content-request-generator" },
    keywords: [
      "content request",
      "idea generator",
      "one word",
      "30 days",
      "content calendar",
      "prompt builder"
    ]
  },
  {
    id: "social-video-maker",
    name: "Social Video Maker",
    shortName: "Video Maker",
    section: "core-tools",
    icon: "sparkles",
    accent: "teal",
    tagline: "Free browser-based short social videos—zero paid video credits",
    description:
      "Turn one content idea into a short social video with scenes, captions, free browser motion effects, voice, and a call to action.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/social-video-maker",
    legacyRoutes: ["/video-maker", "/short-video"],
    action: { type: "tab", tab: "social-video-maker" },
    keywords: [
      "social video maker",
      "free video",
      "short video",
      "reels",
      "captions",
      "storyboard"
    ]
  },
  {
    id: "creator-photo-studio",
    name: "Creator Photo Studio",
    shortName: "Photo Studio",
    section: "core-tools",
    icon: "sparkles",
    accent: "purple",
    tagline: "Upload one photo. Turn it into something worth posting.",
    description:
      "Turn one selfie or creator photo into a branded visual, deterministic editable text overlay, and platform-ready social content while preserving your identity.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/creator-photo-studio",
    legacyRoutes: ["/photo-studio", "/selfie-studio"],
    action: { type: "tab", tab: "creator-photo-studio" },
    keywords: [
      "creator photo studio",
      "selfie",
      "photo",
      "branded visual",
      "quote card",
      "instagram",
      "threads"
    ]
  },
  {
    id: "thumbnail-studio",
    name: "Thumbnail Studio",
    shortName: "Thumbnails",
    section: "core-tools",
    icon: "sparkles",
    accent: "indigo",
    tagline: "Turn any photo and video idea into a high-click YouTube thumbnail",
    description:
      "Image-first YouTube Thumbnail Studio: transform your photo across 4 truthful curiosity concepts with deterministic 16:9 typography, mobile feed previews, and alignment checks.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/thumbnail-studio",
    legacyRoutes: ["/youtube-thumbnails", "/thumbnails"],
    action: { type: "tab", tab: "thumbnail-studio" },
    keywords: [
      "thumbnail studio",
      "youtube thumbnail",
      "16:9",
      "ctr",
      "video thumbnail",
      "youtube"
    ]
  },
  {
    id: "create-best-post",
    name: "Create Best Post",
    shortName: "Best Post",
    section: "core-tools",
    icon: "wand-2",
    accent: "indigo",
    tagline: "Synthesize your strongest single next post",
    description:
      "Combine your Creator Profile, content library history, and performance signals to synthesize one high-leverage Threads post.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/create-best-post",
    legacyRoutes: ["/workspace?tool=create-best-post", "/apps/create-best-post"],
    action: { type: "subtab", subtab: "create-best-post" },
    keywords: ["write a post", "best post", "single post", "viral post", "next post", "synthesizer"]
  },
  {
    id: "post-responder",
    name: "Post Responder",
    shortName: "Responder",
    section: "core-tools",
    icon: "message-square-reply",
    accent: "blue",
    tagline: "Reply to Threads posts & screenshots in your voice",
    description:
      "Paste a Threads post or upload a screenshot image (PNG/JPEG/WebP) to generate thoughtful, high-signal replies that start real conversations.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/post-responder",
    legacyRoutes: ["/workspace?tool=post-responder", "/apps/post-responder"],
    action: { type: "subtab", subtab: "post-responder" },
    keywords: [
      "reply to posts",
      "post responder",
      "comments",
      "screenshot",
      "reply",
      "engage",
      "conversations"
    ]
  },
  {
    id: "messenger",
    name: "Messenger",
    shortName: "Messenger",
    section: "core-tools",
    icon: "message-circle",
    accent: "teal",
    tagline: "Draft authentic DMs and buyer conversations",
    description:
      "Craft respectful, non-pushy direct messages and follow-ups that turn replies and audience interest into qualified conversations.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/messenger",
    legacyRoutes: ["/workspace?tool=messenger", "/apps/messenger"],
    action: { type: "subtab", subtab: "messenger" },
    keywords: ["messenger", "dm", "direct messages", "find customers", "reply to posts", "conversations", "outreach"]
  },
  {
    id: "influencer-intel",
    name: "Influencer Intelligence",
    shortName: "Influencers",
    section: "core-tools",
    icon: "users",
    accent: "purple",
    tagline: "Discover creators, audience overlap & outreach",
    description:
      "Find relevant creators in your niche, analyze strategic profile overlap, and manage creator outreach campaigns.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/influencer",
    legacyRoutes: ["/influencers", "/influencer-intelligence"],
    action: { type: "tab", tab: "influencer" },
    keywords: ["find customers", "influencers", "creator discovery", "outreach", "partnerships", "collaborations"]
  },
  {
    id: "calendar",
    name: "Calendar",
    shortName: "Calendar",
    section: "core-tools",
    icon: "calendar",
    accent: "blue",
    tagline: "Plan, queue, and auto-schedule Threads posts",
    description:
      "Organize saved posts, plan weekly publishing gaps, and schedule single posts or multi-part threads directly to Meta Threads.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/calendar",
    legacyRoutes: ["/schedule", "/content-calendar", "/threads-scheduler"],
    action: { type: "tab", tab: "calendar" },
    keywords: ["schedule content", "calendar", "queue", "publish", "posts", "planner", "saved posts"]
  },
  {
    id: "analytics",
    name: "Analytics",
    shortName: "Analytics",
    section: "core-tools",
    icon: "bar-chart-3",
    accent: "indigo",
    tagline: "Real Meta Threads performance & growth metrics",
    description:
      "Track synced Meta Threads views, replies, likes, reposts, follower growth, and post-level performance intelligence.",
    availability: "Available",
    requiresMembership: false,
    canonicalRoute: "/analytics",
    legacyRoutes: ["/threads-analytics"],
    action: { type: "tab", tab: "analytics" },
    keywords: ["analytics", "metrics", "views", "followers", "performance", "insights", "stats"]
  }
];

function mapEcosystemAppToHubEntry(app: EcosystemApp): AppHubEntry {
  const meta = ECOSYSTEM_HUB_METADATA[app.id] || {
    section:
      app.category === "Create & Sell"
        ? "create-and-sell"
        : app.category === "Connect & Grow"
        ? "connect-and-grow"
        : "automate-and-scale",
    shortName: app.name,
    icon: "sparkles" as AppHubIconName,
    accent: "purple" as AppHubAccent,
    requiresMembership: true,
    canonicalRoute: `/apps/${encodeURIComponent(app.id)}`,
    legacyRoutes: [`/workspace?app=${encodeURIComponent(app.id)}`],
    action: { type: "ecosystem" as const, appId: app.id },
    extraKeywords: []
  };

  return {
    id: app.id,
    name: app.name,
    shortName: meta.shortName,
    section: meta.section,
    icon: meta.icon,
    accent: meta.accent,
    tagline: app.headline,
    description: app.shortDescription,
    availability: app.id === "storeworks" ? "Available" : app.availability,
    availabilityNote:
      app.id === "storeworks"
        ? "Connected free digital marketplace, ProductWorks direct import, public storefronts, and ThreadsWorks promo handoff are live. Paid checkout/payouts remain deferred."
        : app.availabilityNote,
    requiresMembership: meta.requiresMembership,
    entitlementAppId: app.id,
    canonicalRoute: meta.canonicalRoute,
    legacyRoutes: meta.legacyRoutes,
    action: meta.action,
    keywords: [
      app.name.toLowerCase(),
      app.id.toLowerCase(),
      app.category.toLowerCase(),
      app.journeyStage.toLowerCase(),
      ...meta.extraKeywords
    ],
    problemSolved: app.problemSolved,
    intendedOutputs: app.intendedOutputs,
    connectedAppIds: app.connectedAppIds,
    ecosystemAppId: app.id
  };
}

const ECOSYSTEM_ENTRIES: AppHubEntry[] = CONTENT_PAYS_US_APPS.map(mapEcosystemAppToHubEntry);

/**
 * Single centralized App Hub registry combining Quick Access, Core Tools, and
 * all 21 specialized ContentPaysUs applications with zero duplicate IDs.
 */
export const APP_HUB_REGISTRY: ReadonlyArray<AppHubEntry> = [
  ...QUICK_ACCESS_ENTRIES,
  ...CORE_TOOL_ENTRIES,
  ...ECOSYSTEM_ENTRIES
];

export function getAppHubEntryById(id: string): AppHubEntry | undefined {
  return APP_HUB_REGISTRY.find((entry) => entry.id === id);
}

export function getAppHubEntriesBySection(section: AppHubSectionId): AppHubEntry[] {
  return APP_HUB_REGISTRY.filter((entry) => entry.section === section);
}

export function getAppHubInventoryStats() {
  const bySection: Record<AppHubSectionId, number> = {
    "quick-access": 0,
    "core-tools": 0,
    "create-and-sell": 0,
    "connect-and-grow": 0,
    "automate-and-scale": 0
  };
  let availableCount = 0;
  let inDevelopmentCount = 0;
  for (const entry of APP_HUB_REGISTRY) {
    bySection[entry.section] += 1;
    if (entry.availability === "Available") availableCount += 1;
    else inDevelopmentCount += 1;
  }
  return {
    totalEntries: APP_HUB_REGISTRY.length,
    ecosystemAppCount: CONTENT_PAYS_US_APPS.length,
    bySection,
    availableCount,
    inDevelopmentCount
  };
}

/**
 * Resolves visible status badge strictly from server-authoritative entitlements.
 * Active complimentary founder accounts and Bundle subscribers are never shown
 * membership locks or unnecessary upgrade prompts.
 */
export function resolveAppHubMembershipState(
  entry: AppHubEntry,
  entitlements?: CommerceEntitlementsSummary | null
): AppHubMembershipState {
  if (entry.availability !== "Available") {
    return "In Development";
  }
  if (!entry.requiresMembership) {
    return "Available";
  }
  if (!entitlements) {
    return "Available";
  }
  if (entitlements.isOwner || entitlements.isBundleSubscriber) {
    return "Available";
  }
  if (
    entry.entitlementAppId &&
    Array.isArray(entitlements.accessibleAppIds) &&
    entitlements.accessibleAppIds.includes(entry.entitlementAppId)
  ) {
    return "Available";
  }
  return "Membership Required";
}

export function hasActiveFullAccessMembership(
  entitlements?: CommerceEntitlementsSummary | null,
  subscriptionStatus?: string
): boolean {
  if (entitlements?.isOwner || entitlements?.isBundleSubscriber || entitlements?.isClubSubscriber) {
    return true;
  }
  if (entitlements?.isProSubscriber) return true;
  return subscriptionStatus === "active";
}

export function getMembershipSummaryLabel(
  entitlements?: CommerceEntitlementsSummary | null,
  subscriptionStatus?: string
): { label: string; isPremium: boolean; isOwner: boolean } {
  if (entitlements?.isOwner) {
    return { label: "Founder Access", isPremium: true, isOwner: true };
  }
  if (entitlements?.isBundleSubscriber) {
    return { label: "ContentPaysBundle", isPremium: true, isOwner: false };
  }
  if (entitlements?.isClubSubscriber) {
    return { label: "ContentPaysClub", isPremium: true, isOwner: false };
  }
  if (entitlements?.isProSubscriber || subscriptionStatus === "active") {
    return { label: "Pro Active", isPremium: true, isOwner: false };
  }
  return { label: "Free Plan", isPremium: false, isOwner: false };
}

/**
 * Deterministic, outcome-aware registry search supporting app names,
 * functionality, keywords, and natural creator goals.
 */
export function searchAppHubEntries(rawQuery: string): {
  matchesFirstSale: boolean;
  entries: AppHubEntry[];
} {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return { matchesFirstSale: false, entries: [...APP_HUB_REGISTRY] };
  }
  const tokens = q
    .replace(/[^a-z0-9\s&-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !["to", "my", "the", "for", "and", "in", "on", "of"].includes(w));
  const effectiveTokens = tokens.length > 0 ? tokens : [q];

  const firstSaleHaystack = [
    APP_HUB_FIRST_SALE_FEATURE.name,
    APP_HUB_FIRST_SALE_FEATURE.tagline,
    APP_HUB_FIRST_SALE_FEATURE.description,
    ...APP_HUB_FIRST_SALE_FEATURE.keywords
  ]
    .join(" ")
    .toLowerCase();
  const matchesFirstSale =
    firstSaleHaystack.includes(q) || effectiveTokens.every((t) => firstSaleHaystack.includes(t));

  const scored: Array<{ entry: AppHubEntry; score: number }> = [];
  for (const entry of APP_HUB_REGISTRY) {
    const nameLower = entry.name.toLowerCase();
    const shortLower = entry.shortName.toLowerCase();
    const kwText = entry.keywords.join(" ").toLowerCase();
    const bodyText = [entry.tagline, entry.description, entry.problemSolved || ""].join(" ").toLowerCase();
    const fullHaystack = `${nameLower} ${shortLower} ${kwText} ${bodyText}`;

    let score = 0;
    if (nameLower === q || shortLower === q) score += 100;
    else if (nameLower.startsWith(q) || shortLower.startsWith(q)) score += 70;
    else if (nameLower.includes(q)) score += 50;

    if (entry.keywords.some((k) => k.toLowerCase() === q || k.toLowerCase().includes(q))) {
      score += 45;
    }

    const allMatch = effectiveTokens.every((t) => fullHaystack.includes(t));
    if (allMatch) {
      score += 30;
      for (const token of effectiveTokens) {
        if (nameLower.includes(token)) score += 12;
        if (kwText.includes(token)) score += 8;
        if (bodyText.includes(token)) score += 3;
      }
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));
  return { matchesFirstSale, entries: scored.map((s) => s.entry) };
}
