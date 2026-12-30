/**
 * Single Source of Truth for ThreadsWorks Free & Pro plan pricing, allowances,
 * trial duration, CTAs, and customer-facing disclosures.
 *
 * Shared safely across server billing services, client UI, public marketing
 * routes, and build-time SEO prerendering. Never include secrets or private
 * Stripe price IDs here.
 */
export const THREADSWORKS_PLAN_CONFIG = {
  free: {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    priceLabel: "$0/month",
    generatedPostsPerMonth: 15,
    scheduledPostsPerDay: 5,
    productWorksGenerationsPerMonth: 1,
    requiresCreditCard: false,
    creditCardDisclosure: "No credit card required",
    ctaLabel: "Get Started Free",
    shortAllowanceLabel: "15 free generated posts/month",
    monthlyAllowanceLabel: "15 generated posts per month",
    dailyScheduleLabel: "5 scheduled Threads posts per day",
    heroOfferLine: "15 FREE GENERATED POSTS EVERY MONTH ON THREADSWORKS.",
    promoHeading: "15 FREE GENERATED POSTS. EVERY MONTH.",
  },
  pro: {
    id: "threadsworks-pro",
    name: "ThreadsWorks Pro",
    monthlyCents: 700,
    annualCents: 5900,
    priceMonthlyLabel: "$7/month",
    priceAnnualLabel: "$59/year",
    priceCombinedLabel: "$7/month or $59/year",
    trialDays: 7,
    trialLabel: "7-day free trial",
    requiresPaymentMethod: true,
    ctaLabel: "Start your 7-day Pro trial",
    manageCtaLabel: "Manage Subscription",
    trialDisclosure:
      "Payment method required. Free for 7 days, then $7/month or $59/year depending on your selected plan. Cancel before your trial ends to avoid being charged.",
    shortTrialDisclosure:
      "No charge today. Your existing Pro subscription price begins after the trial. Cancel anytime.",
    upgradePathMonthly: "/pricing?start_trial=pro&interval=monthly",
    upgradePathAnnual: "/pricing?start_trial=pro&interval=annual",
  },
} as const;
