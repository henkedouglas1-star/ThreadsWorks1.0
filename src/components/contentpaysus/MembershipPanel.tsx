import React from "react";
import PricingView from "../PricingView";

/**
 * Ecosystem Memberships tab inside ContentPaysUs Unified Workspace.
 * Delegates to the universal Manage Your Subscriptions view so every
 * plan card, checkout button, active entitlement, and purchase record
 * stays synchronized across the entire workspace.
 */
export function MembershipPanel({
  onOpenThreadsWorksPricing: _onOpenThreadsWorksPricing,
}: {
  onOpenThreadsWorksPricing: () => void;
}) {
  return <PricingView />;
}
