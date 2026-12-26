export type ToolkitItemType =
  | "affiliate_tool"
  | "my_product"
  | "course"
  | "free_resource"
  | "service"
  | "partner_offer";

export const TOOLKIT_ITEM_TYPES: Array<{ id: ToolkitItemType; label: string; defaultAffiliate: boolean }> = [
  { id: "affiliate_tool", label: "Affiliate Tool", defaultAffiliate: true },
  { id: "my_product", label: "My Product", defaultAffiliate: false },
  { id: "course", label: "Course", defaultAffiliate: false },
  { id: "free_resource", label: "Free Resource", defaultAffiliate: false },
  { id: "service", label: "Service", defaultAffiliate: false },
  { id: "partner_offer", label: "Partner Offer", defaultAffiliate: true },
];

export type ToolkitVisibility = "draft" | "published";
export type ToolkitTheme = "light" | "dark" | "brand";
export type ToolkitTrackingMode = "direct" | "tracked";
export type ToolkitClickSource = "toolkit_page" | "first_reply" | "post" | "profile" | "direct";
export type ToolkitRecommendationFrequency = "no_limit" | "max_1_per_day" | "max_3_per_week";

export const DEFAULT_AFFILIATE_DISCLOSURE =
  "Some links on this page may be affiliate links. I may earn a commission at no additional cost to you.";

export const CREATOR_TOOLKIT_ENTITLEMENTS = {
  free: {
    maxToolkits: 1,
    maxActiveItems: 5,
    aiSuggestionsEnabled: false,
    advancedAnalyticsEnabled: false,
    customThemesEnabled: false,
    tierLabel: "Free",
  },
  proOrBundle: {
    maxToolkits: 1,
    maxActiveItems: 250,
    aiSuggestionsEnabled: true,
    advancedAnalyticsEnabled: true,
    customThemesEnabled: true,
    tierLabel: "Pro / Bundle",
  },
} as const;

export interface ToolkitEntitlementSummary {
  tier: "free" | "pro_or_bundle";
  tierLabel: string;
  maxActiveItems: number;
  activeItemCount: number;
  canAddActiveItem: boolean;
  aiSuggestionsEnabled: boolean;
  advancedAnalyticsEnabled: boolean;
  customThemesEnabled: boolean;
}

export interface CreatorToolkit {
  id: string;
  ownerId: string;
  handle: string;
  creatorName: string;
  title: string;
  subtitle: string;
  bio: string;
  avatarUrl: string;
  threadsHandle: string;
  theme: ToolkitTheme;
  visibility: ToolkitVisibility;
  defaultDisclosure: string;
  recommendationFrequency: ToolkitRecommendationFrequency;
  recentRecommendationUses?: string[];
  showThreadsWorksCta: boolean;
  pageViews: number;
  totalClicks?: number;
  clicksBySourceAggregate?: Partial<Record<ToolkitClickSource, number>>;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface ToolkitItem {
  id: string;
  toolkitId: string;
  ownerId: string;
  type: ToolkitItemType;
  title: string;
  destinationUrl: string;
  publicSlug: string;
  category: string;
  tags: string[];
  shortDescription: string;
  whyIRecommend: string;
  ctaLabel: string;
  imageUrl: string;
  featured: boolean;
  active: boolean;
  sortOrder: number;
  affiliateDisclosureRequired: boolean;
  disclosureText: string;
  confirmedPersonalUse: boolean;
  trackingMode: ToolkitTrackingMode;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ToolkitClickEvent {
  id: string;
  toolkitId: string;
  itemId: string;
  source: ToolkitClickSource;
  sourcePostId?: string;
  sourceDraftId?: string;
  createdAt: string;
}

export interface ToolkitAnalyticsSummary {
  pageViews: number;
  totalClicks: number;
  clickThroughRatePct: number;
  advancedAnalyticsLocked?: boolean;
  topItem: { id: string; title: string; clicks: number } | null;
  topCategory: { category: string; clicks: number } | null;
  clicksBySource: Record<ToolkitClickSource, number>;
  clicksOverTime: Array<{ date: string; clicks: number }>;
  topSourcePost: { sourceId: string; clicks: number } | null;
  recentEvents: Array<{ id: string; itemId: string; itemTitle: string; source: ToolkitClickSource; createdAt: string }>;
}

/** Public-safe projection stripped of ownerId and private config. */
export interface PublicToolkitPayload {
  handle: string;
  creatorName: string;
  title: string;
  subtitle: string;
  bio: string;
  avatarUrl: string;
  threadsHandle: string;
  theme: ToolkitTheme;
  defaultDisclosure: string;
  showThreadsWorksCta: boolean;
  publishedAt: string | null;
  items: Array<{
    id: string;
    type: ToolkitItemType;
    title: string;
    destinationUrl: string;
    publicSlug: string;
    category: string;
    tags: string[];
    shortDescription: string;
    whyIRecommend: string;
    ctaLabel: string;
    imageUrl: string;
    featured: boolean;
    sortOrder: number;
    affiliateDisclosureRequired: boolean;
    disclosureText: string;
    confirmedPersonalUse: boolean;
    trackingMode: ToolkitTrackingMode;
  }>;
}

export interface ToolkitContentMatch {
  item: ToolkitItem;
  matchScore: number;
  reason: string;
}
