import React, { memo } from "react";
import { UpgradePage } from "./upgrade/UpgradePage";

interface PricingViewProps {
  subscriptionStatus?: string;
  contextAppId?: string | null;
  onContinueToPath?: (path: string) => void;
}

const SUBSCRIPTION_PAGE_COPY = {
  managementHeading: "Manage Your Subscriptions",
  managementDescription:
    "Manage your memberships, discover available applications, and unlock the tools you need to build your creator business.",
  sections: {
    subscriptions: "Your Subscriptions",
    plans: "Available Plans",
    purchases: "Your Purchases"
  }
} as const;

const PricingView = memo(function PricingView({
  subscriptionStatus,
  contextAppId,
  onContinueToPath
}: PricingViewProps) {
  return (
    <UpgradePage
      subscriptionStatus={subscriptionStatus}
      contextAppId={contextAppId}
      onContinueToPath={onContinueToPath}
      sectionCopy={SUBSCRIPTION_PAGE_COPY}
    />
  );
});

export default PricingView;
