import { auth } from "../firebase";
import type {
  CheckoutSessionStatusResponse,
  CommerceAccountSnapshot,
  CommerceErrorCode,
  CommercePlanDefinition,
} from "../types/commerce";

const ALLOWED_STRIPE_HOSTS = new Set([
  "checkout.stripe.com",
  "billing.stripe.com",
  "buy.stripe.com",
]);

export class CommerceClientError extends Error {
  readonly code: CommerceErrorCode;
  readonly status: number;

  constructor(code: CommerceErrorCode, status: number, message: string) {
    super(message);
    this.name = "CommerceClientError";
    this.code = code;
    this.status = status;
  }
}

export function validateStripeRedirectUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new CommerceClientError(
      "STRIPE_CHECKOUT_ERROR",
      502,
      "Received an invalid checkout destination URL."
    );
  }
  if (
    parsed.protocol !== "https:" ||
    !ALLOWED_STRIPE_HOSTS.has(parsed.hostname) ||
    parsed.username ||
    parsed.password
  ) {
    throw new CommerceClientError(
      "STRIPE_CHECKOUT_ERROR",
      502,
      "Blocked unexpected checkout redirect destination."
    );
  }
  return parsed.toString();
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new CommerceClientError(
      "AUTH_REQUIRED",
      401,
      "Please sign in to manage subscriptions or start checkout."
    );
  }
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchPublicCommerceCatalog(options?: {
  includeComingSoon?: boolean;
}): Promise<{ plans: CommercePlanDefinition[]; mode: "live" | "test" }> {
  const qs = options?.includeComingSoon ? "?includeComingSoon=true" : "";
  const res = await fetch(`/api/billing/config${qs}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new CommerceClientError(
      "NETWORK_ERROR",
      res.status || 500,
      data?.error || "Unable to load available plans right now."
    );
  }
  return {
    plans: Array.isArray(data.plans) ? data.plans : [],
    mode: data.mode === "live" ? "live" : "test",
  };
}

export async function fetchCommerceEntitlements(): Promise<CommerceAccountSnapshot["entitlements"]> {
  const headers = await getBearerHeaders();
  const res = await fetch("/api/billing/entitlements", { headers, cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data.entitlements) {
    throw new CommerceClientError("NETWORK_ERROR", res.status, "Unable to verify membership.");
  }
  return data.entitlements;
}

export async function fetchCommerceSummary(options?: {
  includeComingSoon?: boolean;
}): Promise<CommerceAccountSnapshot> {
  const headers = await getBearerHeaders();
  const qs = options?.includeComingSoon ? "?includeComingSoon=true" : "";
  const res = await fetch(`/api/billing/summary${qs}`, { headers });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.summary) {
    throw new CommerceClientError(
      (data?.code as CommerceErrorCode) || "NETWORK_ERROR",
      res.status || 500,
      data?.error || "Unable to load your subscription details. Please refresh and try again."
    );
  }
  return data.summary as CommerceAccountSnapshot;
}

export async function startPlanCheckout(params: {
  planId: string;
  billingInterval?: "monthly" | "yearly" | "one_time";
  returnPath?: string;
}): Promise<{ sessionId: string; url: string; overlappingPlanIds: string[] }> {
  const headers = await getBearerHeaders();
  const returnPath = params.returnPath || window.location.pathname || "/pricing";
  const base = new URL(returnPath, window.location.origin);
  const successUrl = new URL(base);
  successUrl.searchParams.set("checkout", "success");
  const cancelUrl = new URL(base);
  cancelUrl.searchParams.set("checkout", "cancel");

  const idempotencyKey = `chk_${params.planId}_${params.billingInterval || "monthly"}_${Math.floor(Date.now() / 5000)}`;

  let res: Response;
  try {
    res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers,
      body: JSON.stringify({
        planId: params.planId,
        billingInterval: params.billingInterval || "monthly",
        successUrl: successUrl.toString(),
        cancelUrl: cancelUrl.toString(),
        idempotencyKey,
      }),
    });
  } catch {
    throw new CommerceClientError(
      "NETWORK_ERROR",
      0,
      "Network connection failed while opening secure checkout. Please check your connection and try again."
    );
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.url) {
    const code: CommerceErrorCode =
      (data?.code as CommerceErrorCode) ||
      (res.status === 401
        ? "AUTH_REQUIRED"
        : res.status === 409
        ? "ALREADY_SUBSCRIBED"
        : res.status === 503
        ? "MISSING_CHECKOUT_CONFIG"
        : "STRIPE_CHECKOUT_ERROR");
    const message =
      typeof data?.error === "string" && data.error.trim()
        ? data.error.trim()
        : "Unable to open Stripe Checkout right now. Please try again.";
    throw new CommerceClientError(code, res.status || 500, message);
  }

  const safeUrl = validateStripeRedirectUrl(data.url);
  window.location.assign(safeUrl);
  return {
    sessionId: data.sessionId || "",
    url: safeUrl,
    overlappingPlanIds: Array.isArray(data.overlappingPlanIds) ? data.overlappingPlanIds : [],
  };
}

export async function openBillingPortal(returnPath?: string): Promise<string> {
  const headers = await getBearerHeaders();
  const safeReturn = new URL(returnPath || window.location.pathname || "/pricing", window.location.origin).toString();

  let res: Response;
  try {
    res = await fetch("/api/billing/portal", {
      method: "POST",
      headers,
      body: JSON.stringify({ returnUrl: safeReturn }),
    });
  } catch {
    throw new CommerceClientError(
      "NETWORK_ERROR",
      0,
      "Network error while opening Stripe Billing Portal. Please try again."
    );
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.url) {
    throw new CommerceClientError(
      (data?.code as CommerceErrorCode) || "BILLING_PORTAL_UNAVAILABLE",
      res.status || 500,
      data?.error || "Unable to open Stripe Billing Portal. Please try again."
    );
  }

  const safeUrl = validateStripeRedirectUrl(data.url);
  window.location.assign(safeUrl);
  return safeUrl;
}

export async function fetchCheckoutSessionStatus(
  sessionId: string
): Promise<CheckoutSessionStatusResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/billing/session-status?sessionId=${encodeURIComponent(sessionId)}`, {
    headers,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new CommerceClientError(
      (data?.code as CommerceErrorCode) || "ENTITLEMENT_SYNC_ERROR",
      res.status || 500,
      data?.error || "Unable to confirm membership status right now."
    );
  }
  return {
    sessionId: data.sessionId || sessionId,
    status: data.status || "pending",
    planId: data.planId || null,
    active: Boolean(data.active),
    message: data.message || "Confirming your membership…",
    ...(typeof data.amountPaidCents === "number" ? { amountPaidCents: data.amountPaidCents } : {}),
    ...(typeof data.currency === "string" ? { currency: data.currency } : {}),
    ...(typeof data.isTrialStart === "boolean" ? { isTrialStart: data.isTrialStart } : {}),
  };
}
