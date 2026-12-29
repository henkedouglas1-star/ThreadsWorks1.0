/**
 * Centralized Application Monetization & Upgrade Registry (Upgrade to Pro V2)
 *
 * Single source of truth for application-level upgrade copy, verified pricing,
 * free vs. premium capabilities, access states, bundle ecosystem mapping, and
 * contextual modal messaging.
 *
 * All pricing and free allowances are sourced strictly from THREADSWORKS_PLAN_CONFIG
 * and existing server-verified Stripe plans — never invent discounts or prices.
 */
import { THREADSWORKS_PLAN_CONFIG } from "./threadsWorksPlans";
import {
  CONTENT_PAYS_US_APPS,
  type AppAvailabilityStatus,
  type EcosystemCategory
} from "../data/contentPaysUsRegistry";
import {
  APP_HUB_REGISTRY,
  type AppHubIconName
} from "../data/appHubRegistry";
import type {
  CommerceEntitlementsSummary,
  CommercePlanDefinition,
  CommerceUsageSnapshot
} from "../types/commerce";
import { hasConsolidatedAppAccess } from "../../shared/unifiedEntitlementMapper";

export type AppAccessState =
  | "Free"
  | "Free Access Remaining"
  | "Pro"
  | "Included in Bundle"
  | "Upgrade Available"
  | "Limit Reached"
  | "Coming Soon";

export type AppRecommendedAction =
  | "Open App"
  | "Try Free"
  | "Upgrade"
  | "Manage Subscription"
  | "View Benefits"
  | "Coming Soon";

export interface AppUpgradeConfig {
  appId: string;
  planId: string;
  name: string;
  proPlanName: string;
  icon: AppHubIconName;
  description: string;
  primaryOutcome: string;
  availability: AppAvailabilityStatus;
  bundleEligible: boolean;
  monthlyPriceLabel: string;
  annualPriceLabel?: string;
  trialLabel?: string;
  trialDisclosure?: string;
  freeFeatures: string[];
  premiumFeatures: string[];
  usageLimitLabel: string;
  upgradeHeadline: string;
  upgradeSubheadline: string;
  limitModalHeadline: string;
  limitModalDescription: string;
  limitModalPrimaryCta: string;
  upgradeButtonLabel: string;
}

export interface FeatureComparisonRow {
  category: string;
  feature: string;
  free: string;
  pro: string;
  bundle: string;
}

export interface BundleEcosystemGroup {
  category: EcosystemCategory;
  tagline: string;
  apps: Array<{
    id: string;
    name: string;
    availability: AppAvailabilityStatus;
    headline: string;
  }>;
}

const CORE_APP_OVERRIDES: Record<string, Partial<AppUpgradeConfig>> = {
  threadsworks: {
    planId: "threadsworks-pro",
    name: "ThreadsWorks",
    proPlanName: THREADSWORKS_PLAN_CONFIG.pro.name,
    icon: "sparkles",
    description:
      "AI-powered Meta Threads content studio, scheduling calendar, hook workspace, and growth workflows.",
    primaryOutcome:
      "Create consistent, high-engagement Threads content in your authentic voice without staring at a blank page.",
    availability: "Available",
    bundleEligible: true,
    monthlyPriceLabel: THREADSWORKS_PLAN_CONFIG.pro.priceMonthlyLabel,
    annualPriceLabel: THREADSWORKS_PLAN_CONFIG.pro.priceAnnualLabel,
    trialLabel: THREADSWORKS_PLAN_CONFIG.pro.trialLabel,
    trialDisclosure: THREADSWORKS_PLAN_CONFIG.pro.trialDisclosure,
    freeFeatures: [
      THREADSWORKS_PLAN_CONFIG.free.monthlyAllowanceLabel,
      THREADSWORKS_PLAN_CONFIG.free.dailyScheduleLabel,
      "Creator Profile & brand voice memory",
      "Content library & draft workspace"
    ],
    premiumFeatures: [
      "Unlimited AI post & thread generation",
      "Unlimited scheduled Threads posts & full calendar",
      "Advanced rewriting, hooks & viral conversation engine",
      "Creator Toolkit source attribution & advanced analytics",
      "Priority access to Growth Operator, Campaign & Request tools"
    ],
    usageLimitLabel: THREADSWORKS_PLAN_CONFIG.free.monthlyAllowanceLabel,
    upgradeHeadline: "Unlock More of What You Can Create on ThreadsWorks.",
    upgradeSubheadline:
      "Generate unlimited posts in your authentic voice, schedule ahead without daily caps, and grow your audience faster.",
    limitModalHeadline: "You’ve Got More Ideas to Share.",
    limitModalDescription:
      "You've reached your free monthly content generation limit. Upgrade to ThreadsWorks Pro to keep creating and planning your next posts.",
    limitModalPrimaryCta: "Keep Creating with Pro",
    upgradeButtonLabel: "Upgrade to ThreadsWorks Pro"
  },
  productworks: {
    planId: "app-productworks",
    name: "ProductWorks",
    proPlanName: "ProductWorks Pro",
    icon: "package",
    description:
      "Transform your knowledge, offers, and posts into downloadable digital products with automated launch drafts.",
    primaryOutcome:
      "Turn what you already know into sellable ebooks, playbooks, workbooks, and carousels in a fraction of the time.",
    availability: "Available",
    bundleEligible: true,
    monthlyPriceLabel: "$9/month",
    freeFeatures: [
      `${THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth} free digital product generation per month`,
      "Structured outline & editor workspace",
      "Connected to your Shared Intelligence profile"
    ],
    premiumFeatures: [
      "Unlimited AI digital product creation",
      "Full DOCX, PDF & carousel export workflows",
      "Automatic promotional Threads drafts",
      "Direct StoreWorks & DeliveryWorks handoffs"
    ],
    usageLimitLabel: `${THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth} digital product generation per month`,
    upgradeHeadline: "Turn Your Expertise Into Digital Products Faster.",
    upgradeSubheadline:
      "Create unlimited playbooks, guides, workbooks, and launch promotions with ProductWorks Pro.",
    limitModalHeadline: "Ready to Create Your Next Digital Product?",
    limitModalDescription:
      "You've used your free product generation for this month. Upgrade to ProductWorks Pro to continue turning your knowledge into digital products.",
    limitModalPrimaryCta: "Unlock ProductWorks Pro",
    upgradeButtonLabel: "Upgrade to ProductWorks Pro"
  }
};

// Map ThreadsWorks sub-tools & workspace tabs to their parent commercial app
const TOOL_TO_PARENT_APP: Record<string, { appId: string; displayName: string; icon: AppHubIconName; outcome: string }> = {
  engine: {
    appId: "threadsworks",
    displayName: "ThreadsWorks",
    icon: "sparkles",
    outcome: "Create consistent, conversation-worthy Meta Threads posts in your voice."
  },
  create: {
    appId: "threadsworks",
    displayName: "ThreadsWorks",
    icon: "sparkles",
    outcome: "Create consistent, conversation-worthy Meta Threads posts in your voice."
  },
  calendar: {
    appId: "threadsworks",
    displayName: "ThreadsWorks Calendar",
    icon: "calendar",
    outcome: "Schedule your Threads posts consistently without daily Free-plan caps."
  },
  growth: {
    appId: "threadsworks",
    displayName: "Growth Operator",
    icon: "trending-up",
    outcome: "Turn daily social media into a guided growth mission with real conversation opportunities."
  },
  "article-generator": {
    appId: "threadsworks",
    displayName: "Article Generator",
    icon: "file-text",
    outcome: "Generate, validate, and publish SEO articles directly to your blog."
  },
  "creator-toolkit": {
    appId: "threadsworks",
    displayName: "Creator Toolkit",
    icon: "sparkles",
    outcome: "Turn trusted tool and product recommendations into tracked revenue."
  },
  "campaign-generator": {
    appId: "threadsworks",
    displayName: "Campaign Generator",
    icon: "layers",
    outcome: "Turn one idea into a coordinated campaign of posts, articles, and conversations."
  },
  "content-request-generator": {
    appId: "threadsworks",
    displayName: "Content Request Generator",
    icon: "sparkles",
    outcome: "Start with one word and plan 30 days of structured creator content."
  },
  "social-video-maker": {
    appId: "threadsworks",
    displayName: "Social Video Maker",
    icon: "video",
    outcome: "Compose short-form social videos directly in your browser without paid video credits."
  },
  "creator-photo-studio": {
    appId: "threadsworks",
    displayName: "Creator Photo Studio",
    icon: "sparkles",
    outcome: "Turn one creator photo into a branded visual and platform-ready post."
  },
  "thumbnail-studio": {
    appId: "threadsworks",
    displayName: "Thumbnail Studio",
    icon: "sparkles",
    outcome: "Create high-curiosity, truthful 16:9 YouTube thumbnails from your photo and title."
  },
  responder: {
    appId: "threadsworks",
    displayName: "Post Responder",
    icon: "message-square-reply",
    outcome: "Reply to Threads conversations faster in your authentic voice."
  },
  messenger: {
    appId: "threadsworks",
    displayName: "Messenger",
    icon: "message-circle",
    outcome: "Craft natural, human DM replies that move conversations forward."
  }
};

/**
 * Resolves the canonical upgrade configuration for any registered application or workspace tab.
 * Future applications added to CONTENT_PAYS_US_APPS or APP_HUB_REGISTRY work automatically.
 */
export function getAppUpgradeConfig(
  appIdOrTab?: string | null,
  livePlans?: readonly CommercePlanDefinition[]
): AppUpgradeConfig {
  const rawKey = String(appIdOrTab || "threadsworks").trim().toLowerCase();
  const toolAlias = TOOL_TO_PARENT_APP[rawKey];
  const canonicalId = toolAlias?.appId || rawKey || "threadsworks";

  const override = CORE_APP_OVERRIDES[canonicalId];
  const ecoApp = CONTENT_PAYS_US_APPS.find((a) => a.id === canonicalId);
  const hubEntry = APP_HUB_REGISTRY.find((e) => e.id === rawKey || e.id === canonicalId);

  const planId =
    override?.planId ||
    (canonicalId === "threadsworks" ? "threadsworks-pro" : `app-${canonicalId}`);
  const livePlan = livePlans?.find((p) => p.id === planId);

  const monthlyPriceLabel = livePlan?.monthlyCents
    ? `$${Math.round(livePlan.monthlyCents / 100)}/month`
    : override?.monthlyPriceLabel || "$7/month";

  const appName = override?.name || ecoApp?.name || hubEntry?.name || "ThreadsWorks";
  const availability: AppAvailabilityStatus =
    override?.availability || ecoApp?.availability || hubEntry?.availability || "Available";

  const base: AppUpgradeConfig = {
    appId: canonicalId,
    planId,
    name: toolAlias?.displayName || appName,
    proPlanName: override?.proPlanName || `${appName} Pro`,
    icon: toolAlias?.icon || override?.icon || hubEntry?.icon || "sparkles",
    description:
      override?.description ||
      ecoApp?.shortDescription ||
      hubEntry?.description ||
      "AI-powered creator tools built to help you publish consistently and grow your business.",
    primaryOutcome:
      toolAlias?.outcome ||
      override?.primaryOutcome ||
      ecoApp?.headline ||
      hubEntry?.tagline ||
      "Create faster, stay consistent, and grow your creator business.",
    availability,
    bundleEligible: override?.bundleEligible ?? true,
    monthlyPriceLabel,
    annualPriceLabel: override?.annualPriceLabel,
    trialLabel: override?.trialLabel,
    trialDisclosure: override?.trialDisclosure,
    freeFeatures: override?.freeFeatures || [
      "Explore workspace & Shared Intelligence profile",
      "Starter access where available"
    ],
    premiumFeatures:
      override?.premiumFeatures ||
      (livePlan?.features?.length
        ? livePlan.features
        : ecoApp?.intendedOutputs || [
            `Full access to ${appName} workflows`,
            "Connected to Shared Intelligence across ContentPaysUs"
          ]),
    usageLimitLabel: override?.usageLimitLabel || "Starter free allowance",
    upgradeHeadline:
      override?.upgradeHeadline || `Unlock More of What You Can Create with ${appName}.`,
    upgradeSubheadline:
      override?.upgradeSubheadline ||
      "Create faster, stay consistent, and grow your business with AI-powered tools built for creators.",
    limitModalHeadline:
      override?.limitModalHeadline || `Keep Moving Forward in ${appName}.`,
    limitModalDescription:
      override?.limitModalDescription ||
      `You've reached your free allowance in ${appName}. Upgrade to ${appName} Pro to continue without interruption.`,
    limitModalPrimaryCta: override?.limitModalPrimaryCta || `Upgrade to ${appName} Pro`,
    upgradeButtonLabel: override?.upgradeButtonLabel || `Upgrade to ${appName} Pro`
  };

  return base;
}

/**
 * Resolves the accurate, non-misleading App Hub access state for any application card.
 */
export function resolveAppAccessState(
  appId: string,
  entitlements: CommerceEntitlementsSummary | null | undefined,
  usage?: CommerceUsageSnapshot | null
): AppAccessState {
  const cfg = getAppUpgradeConfig(appId);
  const hubEntry = APP_HUB_REGISTRY.find((e) => e.id === appId);
  const ecoApp = CONTENT_PAYS_US_APPS.find((e) => e.id === appId);
  const availability = ecoApp?.availability || hubEntry?.availability || cfg.availability;

  if (availability === "Planned" || availability === "In Development") {
    // Allow Founder/Bundle/Pro owners to see In Development as Coming Soon unless explicitly launched
    if (appId !== "threadsworks" && availability === "Planned") {
      return "Coming Soon";
    }
    if (hubEntry?.availability === "Planned") {
      return "Coming Soon";
    }
  }

  const isOwner = Boolean(entitlements?.isOwner);
  const isBundle = Boolean(entitlements?.isBundleSubscriber);
  const activePlans = entitlements?.activePlanIds || [];
  const accessibleApps = entitlements?.accessibleAppIds || [];

  const hasDirectPro =
    isOwner ||
    activePlans.includes(cfg.planId) ||
    (cfg.appId === "threadsworks" && Boolean(entitlements?.isProSubscriber)) ||
    accessibleApps.includes(cfg.appId) ||
    hasConsolidatedAppAccess(cfg.appId, entitlements ?? {});

  if (isBundle && cfg.bundleEligible && !activePlans.includes(cfg.planId)) {
    return "Included in Bundle";
  }
  if (hasDirectPro) {
    return "Pro";
  }

  // ThreadsWorks core tools track monthly post generation usage
  if (cfg.appId === "threadsworks" && usage && !usage.isUnlimited) {
    if (usage.postsRemaining <= 0) return "Limit Reached";
    if (usage.postsUsed > 0) return "Free Access Remaining";
    return "Free";
  }

  if (hubEntry && !hubEntry.requiresMembership) {
    return "Free";
  }

  return "Upgrade Available";
}

/**
 * Returns the primary CTA label for an App Hub card based on its verified access state.
 */
export function getRecommendedActionForApp(
  state: AppAccessState
): AppRecommendedAction {
  switch (state) {
    case "Pro":
    case "Included in Bundle":
      return "Open App";
    case "Free":
      return "Try Free";
    case "Free Access Remaining":
      return "Open App";
    case "Limit Reached":
    case "Upgrade Available":
      return "Upgrade";
    case "Coming Soon":
      return "Coming Soon";
  }
}

/**
 * Returns whether the user already owns access to the given app/plan (so unnecessary upgrade prompts are suppressed).
 */
export function userHasAppEntitlement(
  appIdOrTab: string,
  entitlements: CommerceEntitlementsSummary | null | undefined
): boolean {
  if (!entitlements) return false;
  if (entitlements.isOwner || entitlements.isBundleSubscriber) return true;
  const cfg = getAppUpgradeConfig(appIdOrTab);
  if (cfg.appId === "threadsworks" && entitlements.isProSubscriber) return true;
  if (entitlements.activePlanIds.includes(cfg.planId)) return true;
  if (entitlements.accessibleAppIds.includes(cfg.appId)) return true;
  return false;
}

/**
 * Determines whether to visually recommend the ContentPaysUs Bundle over an individual app plan.
 * Strategic rule: Individual Pro ($7/mo) is primary for single-app users; recommend Bundle ($100/mo)
 * when the customer already holds 2+ paid plans or explicitly opened a multi-app/bundle entry point.
 */
export function shouldRecommendBundle(
  entitlements: CommerceEntitlementsSummary | null | undefined,
  entryPoint?: string
): boolean {
  if (entitlements?.isBundleSubscriber || entitlements?.isOwner) return false;
  if (entryPoint === "bundle" || entryPoint === "ecosystem_hub") return true;
  const activeCount = (entitlements?.activePlanIds || []).length;
  return activeCount >= 2;
}

/**
 * Dynamically groups all registered ContentPaysUs applications by customer outcome
 * (Create & Sell, Connect & Grow, Automate & Scale) and preserves verified availability status.
 */
export function getBundleEcosystemGroups(): BundleEcosystemGroup[] {
  const taglines: Record<EcosystemCategory, string> = {
    "Create & Sell": "Brand positioning, offers, digital products, funnels, sales, and delivery",
    "Connect & Grow": "Threads audience growth, community, meetings, social proof, and teams",
    "Automate & Scale": "Demand validation, analytics, finances, ads planning, and AI automation"
  };

  const categories: EcosystemCategory[] = [
    "Create & Sell",
    "Connect & Grow",
    "Automate & Scale"
  ];

  return categories.map((category) => ({
    category,
    tagline: taglines[category],
    apps: CONTENT_PAYS_US_APPS.filter((a) => a.category === category).map((a) => ({
      id: a.id,
      name: a.name,
      availability: a.availability,
      headline: a.headline
    }))
  }));
}

/**
 * Dynamically builds mobile-friendly feature comparison rows from verified capabilities.
 */
export function buildFeatureComparisonRows(
  appConfig: AppUpgradeConfig
): FeatureComparisonRow[] {
  const isProductWorks = appConfig.appId === "productworks";

  return [
    {
      category: "Usage Allowances",
      feature: "Monthly AI Content Generations",
      free: `${THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth} posts / month`,
      pro: isProductWorks ? "15 ThreadsWorks posts / mo" : "Unlimited",
      bundle: "Unlimited across eligible apps"
    },
    {
      category: "Scheduling",
      feature: "Meta Threads Scheduled Posts",
      free: `Up to ${THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay} / day`,
      pro: isProductWorks ? "Up to 5 / day" : "Unlimited scheduling & calendar",
      bundle: "Unlimited scheduling & calendar"
    },
    {
      category: "Digital Products",
      feature: "ProductWorks Digital Product Creation",
      free: `${THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth} / month`,
      pro: isProductWorks ? "Unlimited + DOCX/PDF exports" : `${THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth} / month`,
      bundle: "Unlimited + DOCX/PDF exports"
    },
    {
      category: "Intelligence & Voice",
      feature: "Shared Intelligence & Brand Voice",
      free: "Included",
      pro: "Full creator personalization",
      bundle: "Synced across all apps"
    },
    {
      category: "Monetization & Growth",
      feature: "Creator Toolkit & Source Attribution",
      free: "Basic public page & clicks",
      pro: "Full source attribution & AI assist",
      bundle: "Full source attribution & AI assist"
    },
    {
      category: "Ecosystem Access",
      feature: "ContentPaysClub & Ecosystem Apps",
      free: "Free starter access",
      pro: `${appConfig.name} Pro only`,
      bundle: "ContentPaysClub + all available apps as released"
    }
  ];
}

/**
 * Computes usage threshold tier for non-intrusive UsageIndicator feedback.
 */
export function getUsageThresholdLevel(
  percentage: number,
  isUnlimited: boolean
): "unlimited" | "normal" | "awareness" | "recommend" | "reached" {
  if (isUnlimited) return "unlimited";
  if (percentage >= 100) return "reached";
  if (percentage >= 90) return "recommend";
  if (percentage >= 75) return "awareness";
  return "normal";
}
