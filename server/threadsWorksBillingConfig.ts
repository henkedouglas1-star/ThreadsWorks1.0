export type ThreadsWorksBillingCycle = "monthly" | "yearly";

export class BillingConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BillingConfigurationError";
  }
}

const PRICE_CONFIGURATION: Record<ThreadsWorksBillingCycle, { envKey: string; amount: number; interval: "month" | "year" }> = {
  monthly: { envKey: "STRIPE_MONTHLY_PRICE_ID", amount: 700, interval: "month" },
  yearly: { envKey: "STRIPE_YEARLY_PRICE_ID", amount: 5900, interval: "year" }
};

export async function resolveConfiguredThreadsWorksPrice(
  stripe: { prices: { retrieve: (id: string) => Promise<any> } },
  billingCycle: ThreadsWorksBillingCycle,
  env: NodeJS.ProcessEnv = process.env
): Promise<string> {
  const config = PRICE_CONFIGURATION[billingCycle];
  const priceId = env[config.envKey]?.trim();
  if (!priceId || !/^price_[A-Za-z0-9]+$/.test(priceId)) {
    throw new BillingConfigurationError(`Missing configured Stripe price for ${billingCycle} billing.`);
  }

  let price: any;
  try {
    price = await stripe.prices.retrieve(priceId);
  } catch {
    throw new BillingConfigurationError(`Configured Stripe price for ${billingCycle} billing could not be verified.`);
  }

  if (
    price?.id !== priceId || price?.active !== true || price?.currency !== "usd" ||
    price?.unit_amount !== config.amount || price?.recurring?.interval !== config.interval ||
    price?.recurring?.interval_count !== 1
  ) {
    throw new BillingConfigurationError(`Configured Stripe price for ${billingCycle} billing is invalid.`);
  }
  return priceId;
}

const DEFAULT_ALLOWED_ORIGINS = ["https://threadsworks.com", "https://threadsworks.ai.studio"];

function normalizeOrigin(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Uses only server-configured/known origins; request headers can never select an arbitrary redirect target. */
export function resolveTrustedAppOrigin(
  requestOrigin: unknown,
  env: NodeJS.ProcessEnv = process.env,
  nodeEnv = process.env.NODE_ENV
): string {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  const configured = [env.APP_URL, ...(env.THREADSWORKS_ALLOWED_ORIGINS || "").split(",")];
  for (const candidate of configured) {
    const origin = normalizeOrigin(candidate);
    if (origin) allowed.add(origin);
  }
  if (nodeEnv !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }

  const safeDefault = normalizeOrigin(env.THREADSWORKS_DEFAULT_ORIGIN) ||
    normalizeOrigin(env.APP_URL) || "https://threadsworks.com";
  const validDefault = allowed.has(safeDefault) ? safeDefault : "https://threadsworks.com";
  const requested = normalizeOrigin(requestOrigin);
  return requested && allowed.has(requested) ? requested : validDefault;
}
