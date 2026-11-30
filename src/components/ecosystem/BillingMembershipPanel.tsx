import React from "react";
import PricingView from "../PricingView";

/**
 * Unified billing and membership panel rendered inside ecosystem views.
 * Delegates directly to the universal "Manage Your Subscriptions" dashboard
 * so every billing entry point shares one authenticated checkout, portal,
 * entitlement, and purchase history implementation.
 */
export function BillingMembershipPanel() {
  return <PricingView />;
}
