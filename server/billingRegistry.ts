import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";
import { THREADSWORKS_PLAN_CONFIG } from "../src/config/threadsWorksPlans";
import { MEMBERSHIP_STRIPE_IDS } from "./membershipStripeConfig";
import type {
  CommerceAvailabilityStatus,
  CommercePlanDefinition,
  FreePlanAllowances
} from "../src/types/commerce";

export interface BillingPlanDefinition {
  id: string;
  name: string;
  type: "app_subscription" | "bundle" | "club" | "pro";
  appId?: string;
  monthlyCents: number;
  annualCents?: number;
  stripePriceIdEnv: string;
  stripeAnnualPriceIdEnv?: string;
  defaultPriceId: string;
  includesApps: readonly string[];
  description: string;
  availabilityStatus?: CommerceAvailabilityStatus;
  bundleEligible?: boolean;
}

export const PRO_TRIAL_DAYS = THREADSWORKS_PLAN_CONFIG.pro.trialDays;

export const FREE_PLAN_ALLOWANCES: FreePlanAllowances = {
  aiGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
  scheduledPostsPerDay: THREADSWORKS_PLAN_CONFIG.free.scheduledPostsPerDay,
  productWorksGenerationsPerMonth: THREADSWORKS_PLAN_CONFIG.free.productWorksGenerationsPerMonth,
};

// Verified Stripe default price IDs for established plans.
// Unreleased apps intentionally have no placeholder price IDs in live checkout resolution.
export const DEFAULT_BILLING_PRICES: Record<string, string> = {
  "threadsworks-pro": "",
  "contentpaysclub": MEMBERSHIP_STRIPE_IDS.contentpaysclub.priceId,
  "contentpaysbundle": MEMBERSHIP_STRIPE_IDS.contentpaysbundle.priceId,
};

const PLACEHOLDER_PRICE_PREFIX = "price_app_";

export function isRealStripePriceId(value: string | undefined | null): value is string {
  const trimmed = (value || "").trim();
  if (!trimmed.startsWith("price_")) return false;
  if (trimmed.startsWith(PLACEHOLDER_PRICE_PREFIX)) return false;
  if (trimmed === "price_1UgkProK7Obw8ICyaThread") return false;
  return trimmed.length > 10;
}

export function resolveStripeMode(env: NodeJS.ProcessEnv = process.env): "live" | "test" {
  const explicit = (env.MEMBERSHIP_STRIPE_MODE || "").trim().toLowerCase();
  if (explicit === "live") return "live";
  if (explicit === "test") return "test";
  const secretKey = (env.STRIPE_SECRET_KEY || "").trim();
  if (secretKey.startsWith("sk_live_")) return "live";
  return "test";
}

export function calculateAnnualSavings(
  monthlyCents: number | null,
  annualCents: number | null
): { savingsCents: number | null; savingsPercent: number | null } {
  if (!monthlyCents || !annualCents || monthlyCents <= 0 || annualCents <= 0) {
    return { savingsCents: null, savingsPercent: null };
  }
  const annualEquivalent = monthlyCents * 12;
  const savingsCents = Math.max(0, annualEquivalent - annualCents);
  const savingsPercent = annualEquivalent > 0 ? Math.round((savingsCents / annualEquivalent) * 100) : 0;
  return { savingsCents, savingsPercent };
}

export function getBillingRegistry(): readonly BillingPlanDefinition[] {
  const plans: BillingPlanDefinition[] = [
    {
      id: "threadsworks-pro",
      name: THREADSWORKS_PLAN_CONFIG.pro.name,
      type: "pro",
      appId: "threadsworks",
      monthlyCents: THREADSWORKS_PLAN_CONFIG.pro.monthlyCents,
      annualCents: THREADSWORKS_PLAN_CONFIG.pro.annualCents,
      stripePriceIdEnv: "STRIPE_MONTHLY_PRICE_ID",
      stripeAnnualPriceIdEnv: "STRIPE_YEARLY_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["threadsworks-pro"],
      includesApps: ["threadsworks"],
      description: "Unlimited AI post generation, advanced scheduling, analytics, and Threads publishing workflows.",
      availabilityStatus: "available",
      bundleEligible: true,
    },
    {
      id: "contentpaysclub",
      name: "ContentPaysClub",
      type: "club",
      monthlyCents: 2900,
      stripePriceIdEnv: "STRIPE_CLUB_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["contentpaysclub"],
      includesApps: ["club"],
      description: "Weekly practical business courses, monetization systems, and guided creator training inside ContentPaysUs.",
      availabilityStatus: "available",
      bundleEligible: true,
    },
    {
      id: "contentpaysbundle",
      name: "ContentPaysBundle",
      type: "bundle",
      monthlyCents: 10000,
      stripePriceIdEnv: "STRIPE_BUNDLE_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["contentpaysbundle"],
      includesApps: ["club", ...CONTENT_PAYS_US_APPS.map(app => app.id)],
      description: "Unified access to ContentPaysClub and all eligible ContentPaysUs applications as they become available.",
      availabilityStatus: "available",
      bundleEligible: false,
    },
  ];

  // Add individual app subscriptions for all 20 ContentPaysUs apps
  for (const app of CONTENT_PAYS_US_APPS) {
    const isProductWorks = app.id === "productworks";
    plans.push({
      id: `app-${app.id}`,
      name: `${app.name} Pro`,
      type: "app_subscription",
      appId: app.id,
      monthlyCents: isProductWorks ? 900 : 700,
      stripePriceIdEnv: `STRIPE_APP_${app.id.toUpperCase()}_PRICE_ID`,
      defaultPriceId: "",
      includesApps: [app.id],
      description: isProductWorks
        ? "Unlimited AI digital product creation, editing, DOCX and PDF exports, and ecosystem handoffs."
        : app.problemSolved,
      availabilityStatus: isProductWorks ? "available" : "coming_soon",
      bundleEligible: true,
    });
  }

  return plans;
}

export interface ResolvedPriceConfig {
  priceId: string | null;
  expectedAmountCents: number;
  expectedInterval: "month" | "year" | "one_time";
  envVarHint: string;
}

export function resolvePlanPriceConfig(
  planId: string,
  billingInterval: "monthly" | "yearly" | "one_time" = "monthly",
  env: NodeJS.ProcessEnv = process.env,
  extraPlans: readonly CommercePlanDefinition[] = []
): ResolvedPriceConfig | null {
  if (planId === "threadsworks-pro") {
    if (billingInterval === "yearly") {
      const candidate = (env.STRIPE_YEARLY_PRICE_ID || env.STRIPE_THREADSWORKS_YEARLY_PRICE_ID || "").trim();
      return {
        priceId: isRealStripePriceId(candidate) ? candidate : null,
        expectedAmountCents: 5900,
        expectedInterval: "year",
        envVarHint: "STRIPE_YEARLY_PRICE_ID",
      };
    }
    const candidate = (env.STRIPE_MONTHLY_PRICE_ID || env.STRIPE_THREADSWORKS_PRICE_ID || "").trim();
    return {
      priceId: isRealStripePriceId(candidate) ? candidate : null,
      expectedAmountCents: 700,
      expectedInterval: "month",
      envVarHint: "STRIPE_MONTHLY_PRICE_ID",
    };
  }

  if (planId === "app-productworks") {
    const candidate = (env.STRIPE_APP_PRODUCTWORKS_PRICE_ID || "").trim();
    return {
      priceId: isRealStripePriceId(candidate) ? candidate : null,
      expectedAmountCents: 900,
      expectedInterval: "month",
      envVarHint: "STRIPE_APP_PRODUCTWORKS_PRICE_ID",
    };
  }

  if (planId === "contentpaysclub") {
    const candidate = (env.STRIPE_CLUB_PRICE_ID || DEFAULT_BILLING_PRICES["contentpaysclub"] || "").trim();
    return {
      priceId: isRealStripePriceId(candidate) ? candidate : null,
      expectedAmountCents: 2900,
      expectedInterval: "month",
      envVarHint: "STRIPE_CLUB_PRICE_ID",
    };
  }

  if (planId === "contentpaysbundle") {
    const candidate = (env.STRIPE_BUNDLE_PRICE_ID || DEFAULT_BILLING_PRICES["contentpaysbundle"] || "").trim();
    return {
      priceId: isRealStripePriceId(candidate) ? candidate : null,
      expectedAmountCents: 10000,
      expectedInterval: "month",
      envVarHint: "STRIPE_BUNDLE_PRICE_ID",
    };
  }

  // Check dynamically registered future plans
  const custom = extraPlans.find(p => p.id === planId);
  if (custom) {
    const envName = `STRIPE_APP_${(custom.appId || custom.id.replace(/^app-/, "")).toUpperCase().replace(/[^A-Z0-9]/g, "_")}_PRICE_ID`;
    const candidate = (env[envName] || "").trim();
    const expectedAmountCents =
      billingInterval === "one_time"
        ? (custom.oneTimeCents ?? 0)
        : billingInterval === "yearly"
        ? (custom.annualCents ?? custom.monthlyCents ?? 0)
        : (custom.monthlyCents ?? 0);
    return {
      priceId: isRealStripePriceId(candidate) ? candidate : null,
      expectedAmountCents,
      expectedInterval: billingInterval === "one_time" ? "one_time" : billingInterval === "yearly" ? "year" : "month",
      envVarHint: envName,
    };
  }

  // Check remaining registry plans
  const regPlan = getBillingRegistry().find(p => p.id === planId);
  if (!regPlan) return null;
  const candidate = (env[regPlan.stripePriceIdEnv] || "").trim();
  return {
    priceId: isRealStripePriceId(candidate) ? candidate : null,
    expectedAmountCents: regPlan.monthlyCents,
    expectedInterval: "month",
    envVarHint: regPlan.stripePriceIdEnv,
  };
}

export function getCommerceCatalog(options?: {
  env?: NodeJS.ProcessEnv;
  includeComingSoon?: boolean;
  extraPlans?: readonly CommercePlanDefinition[];
}): CommercePlanDefinition[] {
  const env = options?.env ?? process.env;
  const includeComingSoon = options?.includeComingSoon ?? false;
  const extraPlans = options?.extraPlans ?? [];

  const twMonthlyCfg = resolvePlanPriceConfig("threadsworks-pro", "monthly", env);
  const twYearlyCfg = resolvePlanPriceConfig("threadsworks-pro", "yearly", env);
  const twSavings = calculateAnnualSavings(700, 5900);
  const pwCfg = resolvePlanPriceConfig("app-productworks", "monthly", env);
  const clubCfg = resolvePlanPriceConfig("contentpaysclub", "monthly", env);
  const bundleCfg = resolvePlanPriceConfig("contentpaysbundle", "monthly", env);
  const hasStripeKey = Boolean((env.STRIPE_SECRET_KEY || "").trim());

  const established: CommercePlanDefinition[] = [
    {
      id: "free",
      appId: "threadsworks",
      name: "Free",
      description: "Start building your Threads workflow and test ProductWorks with core monthly allowances.",
      category: "free",
      monthlyCents: 0,
      annualCents: null,
      oneTimeCents: null,
      currency: "usd",
      billingType: "free",
      supportsAnnualOption: false,
      annualSavingsCents: null,
      annualSavingsPercent: null,
      includedEntitlements: ["threadsworks-free", "productworks-free"],
      features: [
        `${FREE_PLAN_ALLOWANCES.aiGenerationsPerMonth} AI generations per month`,
        `${FREE_PLAN_ALLOWANCES.scheduledPostsPerDay} scheduled posts per day`,
        `${FREE_PLAN_ALLOWANCES.productWorksGenerationsPerMonth} monthly ProductWorks generation`,
        "Creator Context & Shared Brain profile",
      ],
      availabilityStatus: "available",
      displayOrder: 1,
      bundleEligible: false,
      purchasable: false,
      checkoutReady: false,
      ctaLabel: "Current Plan",
      activeLabel: "Current Plan",
    },
    {
      id: "threadsworks-pro",
      appId: "threadsworks",
      name: "ThreadsWorks Pro",
      description: "Unlimited AI content generation, full scheduling capacity, analytics, and direct Threads publishing.",
      category: "app",
      monthlyCents: 700,
      annualCents: 5900,
      oneTimeCents: null,
      currency: "usd",
      billingType: "recurring",
      supportsAnnualOption: true,
      annualSavingsCents: twSavings.savingsCents,
      annualSavingsPercent: twSavings.savingsPercent,
      includedEntitlements: ["threadsworks"],
      features: [
        "Unlimited AI thread & reply generations",
        "Unlimited scheduled Threads posts & queue",
        "Full Threads analytics & strategy recommendations",
        "Saved hooks, voice memory & Creator Context",
      ],
      availabilityStatus: "available",
      displayOrder: 2,
      bundleEligible: true,
      purchasable: true,
      checkoutReady: hasStripeKey && Boolean(twMonthlyCfg?.priceId || twYearlyCfg?.priceId),
      checkoutUnavailableReason: !hasStripeKey
        ? "Stripe billing is not configured on this server."
        : !(twMonthlyCfg?.priceId || twYearlyCfg?.priceId)
        ? "Configure STRIPE_MONTHLY_PRICE_ID or STRIPE_YEARLY_PRICE_ID to enable checkout."
        : undefined,
      ctaLabel: "Get ThreadsWorks Pro",
      activeLabel: "Manage Subscription",
    },
    {
      id: "app-productworks",
      appId: "productworks",
      name: "ProductWorks Pro",
      description: "Turn what you know into finished digital products with guided blueprints, editing, and exports.",
      category: "app",
      monthlyCents: 900,
      annualCents: null,
      oneTimeCents: null,
      currency: "usd",
      billingType: "recurring",
      supportsAnnualOption: false,
      annualSavingsCents: null,
      annualSavingsPercent: null,
      includedEntitlements: ["productworks"],
      features: [
        "Unlimited monthly digital product generations",
        "Guided Idea → Blueprint → Draft → Polish studio",
        "Versioned PDF & DOCX document exports",
        "Saved knowledge library & ecosystem handoffs",
      ],
      availabilityStatus: "available",
      displayOrder: 3,
      bundleEligible: true,
      purchasable: true,
      checkoutReady: hasStripeKey && Boolean(pwCfg?.priceId),
      checkoutUnavailableReason: !hasStripeKey
        ? "Stripe billing is not configured on this server."
        : !pwCfg?.priceId
        ? "Configure STRIPE_APP_PRODUCTWORKS_PRICE_ID ($9/month) to enable checkout."
        : undefined,
      ctaLabel: "Get ProductWorksPro $9/month",
      activeLabel: "ProductWorksPro Active",
    },
    {
      id: "contentpaysclub",
      appId: "club",
      name: "ContentPaysClub",
      description: "Structured creator business education and practical monetization courses inside ContentPaysUs.",
      category: "club",
      monthlyCents: 2900,
      annualCents: null,
      oneTimeCents: null,
      currency: "usd",
      billingType: "recurring",
      supportsAnnualOption: false,
      annualSavingsCents: null,
      annualSavingsPercent: null,
      includedEntitlements: ["club"],
      features: [
        "ContentPaysClub course library & practical lessons",
        "Step-by-step creator monetization frameworks",
        "Progress tracking inside your ContentPaysUs workspace",
      ],
      availabilityStatus: "available",
      displayOrder: 4,
      bundleEligible: true,
      purchasable: true,
      checkoutReady: hasStripeKey && Boolean(clubCfg?.priceId),
      checkoutUnavailableReason: !hasStripeKey
        ? "Stripe billing is not configured on this server."
        : !clubCfg?.priceId
        ? "Configure STRIPE_CLUB_PRICE_ID ($29/month) to enable checkout."
        : undefined,
      ctaLabel: "Join ContentPaysClub",
      activeLabel: "Manage Subscription",
    },
    {
      id: "contentpaysbundle",
      name: "ContentPaysBundle",
      description: "All-in-one membership covering ThreadsWorks Pro, ProductWorks Pro, ContentPaysClub, and future eligible ContentPaysUs apps.",
      category: "bundle",
      monthlyCents: 10000,
      annualCents: null,
      oneTimeCents: null,
      currency: "usd",
      billingType: "recurring",
      supportsAnnualOption: false,
      annualSavingsCents: null,
      annualSavingsPercent: null,
      includedEntitlements: ["club", ...CONTENT_PAYS_US_APPS.map(app => app.id)],
      features: [
        "Includes ThreadsWorks Pro ($7/mo value)",
        "Includes ProductWorks Pro ($9/mo value)",
        "Includes ContentPaysClub ($29/mo value)",
        "Automatic access to newly released ContentPaysUs apps",
      ],
      availabilityStatus: "available",
      displayOrder: 5,
      bundleEligible: false,
      purchasable: true,
      checkoutReady: hasStripeKey && Boolean(bundleCfg?.priceId),
      checkoutUnavailableReason: !hasStripeKey
        ? "Stripe billing is not configured on this server."
        : !bundleCfg?.priceId
        ? "Configure STRIPE_BUNDLE_PRICE_ID ($100/month) to enable checkout."
        : undefined,
      ctaLabel: "Get ContentPaysBundle",
      activeLabel: "Manage Subscription",
    },
  ];

  // Merge any additional dynamically registered plans (e.g., newly launched apps)
  const merged = [...established];
  for (const extra of extraPlans) {
    if (extra.availabilityStatus === "hidden") continue;
    const cfg = resolvePlanPriceConfig(extra.id, extra.billingType === "one_time" ? "one_time" : "monthly", env, extraPlans);
    const computedReady = extra.purchasable && extra.availabilityStatus === "available" && hasStripeKey && Boolean(cfg?.priceId);
    const idx = merged.findIndex(p => p.id === extra.id);
    const normalized: CommercePlanDefinition = {
      ...extra,
      checkoutReady: extra.checkoutReady ?? computedReady,
      checkoutUnavailableReason:
        extra.checkoutUnavailableReason ||
        (extra.availabilityStatus === "coming_soon"
          ? "Coming soon."
          : !computedReady && extra.purchasable
          ? `Configure ${cfg?.envVarHint || "Stripe price ID"} to enable checkout.`
          : undefined),
    };
    if (idx >= 0) {
      merged[idx] = normalized;
    } else {
      merged.push(normalized);
    }
  }

  if (includeComingSoon) {
    let order = 100;
    for (const app of CONTENT_PAYS_US_APPS) {
      if (app.id === "threadsworks" || app.id === "productworks") continue;
      const planId = `app-${app.id}`;
      if (merged.some(p => p.id === planId)) continue;
      const envKey = `STRIPE_APP_${app.id.toUpperCase()}_PRICE_ID`;
      const configuredPrice = (env[envKey] || "").trim();
      const isReleased = isRealStripePriceId(configuredPrice);
      merged.push({
        id: planId,
        appId: app.id,
        name: `${app.name} Pro`,
        description: app.problemSolved,
        category: "app",
        monthlyCents: isReleased ? 700 : null,
        annualCents: null,
        oneTimeCents: null,
        currency: "usd",
        billingType: "recurring",
        supportsAnnualOption: false,
        annualSavingsCents: null,
        annualSavingsPercent: null,
        includedEntitlements: [app.id],
        features: [app.problemSolved],
        availabilityStatus: isReleased ? "available" : "coming_soon",
        displayOrder: order++,
        bundleEligible: true,
        purchasable: isReleased,
        checkoutReady: hasStripeKey && isReleased,
        checkoutUnavailableReason: isReleased ? undefined : "Coming soon.",
        ctaLabel: isReleased ? `Get ${app.name} Pro` : "Coming Soon",
        activeLabel: "Manage Subscription",
      });
    }
  }

  return merged
    .filter(p => p.availabilityStatus !== "hidden")
    .filter(p => includeComingSoon || p.availabilityStatus === "available")
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function resolvePlanAccess(planIds: readonly string[], extraPlans: readonly CommercePlanDefinition[] = []): string[] {
  const registry = getBillingRegistry();
  const accessedApps = new Set<string>();

  for (const planId of planIds) {
    const plan = registry.find(p => p.id === planId);
    if (plan) {
      for (const appId of plan.includesApps) {
        accessedApps.add(appId);
      }
      continue;
    }
    const extra = extraPlans.find(p => p.id === planId);
    if (extra) {
      for (const ent of extra.includedEntitlements) {
        accessedApps.add(ent);
      }
    }
  }

  return Array.from(accessedApps).sort();
}

export function findPlanDisplayMeta(
  planId: string,
  extraPlans: readonly CommercePlanDefinition[] = []
): { name: string; appName: string; entitlementLabel: string; features: string[]; bundleEligible: boolean; defaultMonthlyCents: number | null } {
  const catalog = getCommerceCatalog({ includeComingSoon: true, extraPlans });
  const match = catalog.find(p => p.id === planId);
  if (match) {
    return {
      name: match.name,
      appName:
        match.id === "threadsworks-pro"
          ? "ThreadsWorks"
          : match.id === "app-productworks"
          ? "ProductWorks"
          : match.id === "contentpaysclub"
          ? "ContentPaysClub"
          : match.id === "contentpaysbundle"
          ? "ContentPaysUs Ecosystem"
          : match.name.replace(/\s+Pro$/, ""),
      entitlementLabel: match.name,
      features: match.features,
      bundleEligible: match.bundleEligible,
      defaultMonthlyCents: match.monthlyCents,
    };
  }
  const fallback = getBillingRegistry().find(p => p.id === planId);
  return {
    name: fallback?.name || planId,
    appName: fallback?.appId || "ContentPaysUs",
    entitlementLabel: fallback?.name || planId,
    features: fallback ? [fallback.description] : [],
    bundleEligible: fallback?.bundleEligible ?? true,
    defaultMonthlyCents: fallback?.monthlyCents ?? null,
  };
}
