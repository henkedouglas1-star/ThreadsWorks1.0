import { CONTENT_PAYS_US_APPS } from "../src/data/contentPaysUsRegistry";

export interface BillingPlanDefinition {
  id: string;
  name: string;
  type: "app_subscription" | "bundle" | "club" | "pro";
  appId?: string;
  monthlyCents: number;
  stripePriceIdEnv: string;
  defaultPriceId: string;
  includesApps: readonly string[];
  description: string;
}

// Default Stripe price IDs (test / live configurable via env)
export const DEFAULT_BILLING_PRICES: Record<string, string> = {
  "threadsworks-pro": "price_1UgkProK7Obw8ICyaThread",
  "contentpaysclub": "price_1UgkNQK7Obw8ICyaGjM9Gz6S",
  "contentpaysbundle": "price_1UgkO5K7Obw8ICyaajSKqsvp",
};

export function getBillingRegistry(): readonly BillingPlanDefinition[] {
  const plans: BillingPlanDefinition[] = [
    {
      id: "threadsworks-pro",
      name: "ThreadsWorks Pro",
      type: "pro",
      appId: "threadsworks",
      monthlyCents: 700,
      stripePriceIdEnv: "STRIPE_THREADSWORKS_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["threadsworks-pro"],
      includesApps: ["threadsworks"],
      description: "Create unlimited posts and build a consistent Threads publishing workflow."
    },
    {
      id: "contentpaysclub",
      name: "ContentPaysClub",
      type: "club",
      monthlyCents: 2900,
      stripePriceIdEnv: "STRIPE_CLUB_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["contentpaysclub"],
      includesApps: ["club"],
      description: "Learn through weekly practical business courses and apply that knowledge to your creator business."
    },
    {
      id: "contentpaysbundle",
      name: "ContentPaysBundle",
      type: "bundle",
      monthlyCents: 10000,
      stripePriceIdEnv: "STRIPE_BUNDLE_PRICE_ID",
      defaultPriceId: DEFAULT_BILLING_PRICES["contentpaysbundle"],
      includesApps: ["club", ...CONTENT_PAYS_US_APPS.map(app => app.id)],
      description: "Use all 20 connected applications and ContentPaysClub in one unified workspace."
    }
  ];

  // Add individual app subscriptions for all 20 ContentPaysUs apps
  for (const app of CONTENT_PAYS_US_APPS) {
    plans.push({
      id: `app-${app.id}`,
      name: `${app.name} Pro`,
      type: "app_subscription",
      appId: app.id,
      monthlyCents: app.id === "productworks" ? 900 : 700,
      stripePriceIdEnv: `STRIPE_APP_${app.id.toUpperCase()}_PRICE_ID`,
      defaultPriceId: app.id === "productworks" ? "" : `price_app_${app.id}`,
      includesApps: [app.id],
      description: app.problemSolved
    });
  }

  return plans;
}

export function resolvePlanAccess(planIds: readonly string[]): string[] {
  const registry = getBillingRegistry();
  const accessedApps = new Set<string>();

  for (const planId of planIds) {
    const plan = registry.find(p => p.id === planId);
    if (plan) {
      for (const appId of plan.includesApps) {
        accessedApps.add(appId);
      }
    }
  }

  return Array.from(accessedApps).sort();
}
