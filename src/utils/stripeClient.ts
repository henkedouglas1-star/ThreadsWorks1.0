import { openBillingPortal, startPlanCheckout } from "../services/commerceClient";

/**
 * Initiates a verified Stripe Checkout session for ThreadsWorks Pro
 * through the unified ContentPaysUs commerce API.
 */
export async function redirectToStripeCheckout(
  billingCycle: "monthly" | "yearly" = "monthly"
): Promise<void> {
  await startPlanCheckout({
    planId: "threadsworks-pro",
    billingInterval: billingCycle,
    returnPath: "/pricing",
  });
}

/**
 * Opens the verified Stripe Billing Portal for the authenticated user
 * through the unified ContentPaysUs commerce API.
 */
export async function redirectToCustomerPortal(): Promise<void> {
  await openBillingPortal("/pricing");
}
