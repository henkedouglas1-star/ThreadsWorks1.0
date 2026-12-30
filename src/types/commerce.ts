export type CommerceBillingInterval = "monthly" | "yearly" | "one_time" | "free";

export type CommercePlanCategory = "free" | "app" | "club" | "bundle";

export type CommerceAvailabilityStatus = "available" | "coming_soon" | "hidden";

export type CommerceErrorCode =
  | "AUTH_REQUIRED"
  | "MISSING_CHECKOUT_CONFIG"
  | "INVALID_PLAN_ID"
  | "UNRELEASED_PLAN"
  | "INVALID_STRIPE_PRICE"
  | "ALREADY_SUBSCRIBED"
  | "COVERED_BY_BUNDLE"
  | "STRIPE_CUSTOMER_ERROR"
  | "STRIPE_CHECKOUT_ERROR"
  | "BILLING_PORTAL_UNAVAILABLE"
  | "INVALID_RETURN_URL"
  | "FORBIDDEN"
  | "NETWORK_ERROR"
  | "PAYMENT_PENDING"
  | "WEBHOOK_ERROR"
  | "ENTITLEMENT_SYNC_ERROR";

export interface FreePlanAllowances {
  aiGenerationsPerMonth: number;
  scheduledPostsPerDay: number;
  productWorksGenerationsPerMonth: number;
}

export interface CommercePlanDefinition {
  id: string;
  appId?: string;
  name: string;
  description: string;
  category: CommercePlanCategory;
  monthlyCents: number | null;
  annualCents: number | null;
  oneTimeCents: number | null;
  currency: "usd";
  billingType: "free" | "recurring" | "one_time";
  supportsAnnualOption: boolean;
  annualSavingsCents: number | null;
  annualSavingsPercent: number | null;
  includedEntitlements: string[];
  features: string[];
  availabilityStatus: CommerceAvailabilityStatus;
  displayOrder: number;
  bundleEligible: boolean;
  purchasable: boolean;
  checkoutReady: boolean;
  checkoutUnavailableReason?: string;
  ctaLabel: string;
  activeLabel: string;
}

export interface UserSubscriptionRecord {
  subscriptionId: string;
  planId: string;
  appId?: string | null;
  name: string;
  status: string;
  active: boolean;
  priceCents: number | null;
  currency: string;
  billingInterval: CommerceBillingInterval;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  includedBenefits: string[];
  coveredByBundle: boolean;
  canManageBilling: boolean;
  source: "stripe_subscriptions" | "membership_subscriptions" | "founder";
}

export interface UserPurchaseRecord {
  id: string;
  userId: string;
  planId: string;
  appId?: string | null;
  productName: string;
  purchaseDate: string;
  amountPaidCents: number;
  currency: string;
  status: "paid" | "pending" | "failed" | "refunded";
  receiptUrl: string | null;
  associatedApplication: string;
  associatedEntitlement: string;
  billingType: "recurring" | "one_time";
  invoiceId?: string | null;
  sessionId?: string | null;
}

export interface CommerceOverlapWarning {
  bundlePlanId: string;
  overlappingPlanIds: string[];
  overlappingPlanNames: string[];
  message: string;
}

export interface CommerceEntitlementsSummary {
  userId: string;
  activePlanIds: string[];
  accessibleAppIds: string[];
  isOwner?: boolean;
  isBundleSubscriber: boolean;
  isClubSubscriber: boolean;
  isProSubscriber: boolean;
  isTrialingPro?: boolean;
  proTrialEligible?: boolean;
  mode: "live" | "test" | "free";
}

export interface CommerceUsageSnapshot {
  periodKey: string;
  postsUsed: number;
  postsLimit: number;
  postsRemaining: number;
  postsPercentage: number;
  isUnlimited: boolean;
  resetDateIso: string;
  scheduledPostsPerDayLimit: number;
  productWorksFreeLimit: number;
}

export interface CommerceAccountSnapshot {
  mode: "live" | "test";
  plans: CommercePlanDefinition[];
  subscriptions: UserSubscriptionRecord[];
  purchases: UserPurchaseRecord[];
  entitlements: CommerceEntitlementsSummary;
  freeAllowances: FreePlanAllowances;
  overlapWarning: CommerceOverlapWarning | null;
  hasBillingPortal: boolean;
  usage?: CommerceUsageSnapshot;
}

export interface CheckoutSessionStatusResponse {
  sessionId: string;
  status: "pending" | "confirmed" | "failed" | "unknown";
  planId: string | null;
  active: boolean;
  message: string;
  amountPaidCents?: number;
  currency?: string;
  isTrialStart?: boolean;
}
