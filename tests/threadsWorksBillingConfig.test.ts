import test from "node:test";
import assert from "node:assert/strict";
import { BillingConfigurationError, resolveConfiguredThreadsWorksPrice, resolveTrustedAppOrigin } from "../server/threadsWorksBillingConfig";

function mockStripe(price: any) {
  let requestedId = "";
  return {
    stripe: { prices: { async retrieve(id: string) { requestedId = id; return { id, ...price }; } } },
    requested: () => requestedId
  };
}

test("ThreadsWorks checkout accepts only the explicit configured $7/month price", async () => {
  const fake = mockStripe({ active: true, currency: "usd", unit_amount: 700, recurring: { interval: "month", interval_count: 1 } });
  const priceId = await resolveConfiguredThreadsWorksPrice(fake.stripe, "monthly", { STRIPE_MONTHLY_PRICE_ID: "price_monthly123" } as NodeJS.ProcessEnv);
  assert.equal(priceId, "price_monthly123");
  assert.equal(fake.requested(), "price_monthly123");
});

test("ThreadsWorks checkout accepts only the explicit $59/year price", async () => {
  const fake = mockStripe({ active: true, currency: "usd", unit_amount: 5900, recurring: { interval: "year", interval_count: 1 } });
  const priceId = await resolveConfiguredThreadsWorksPrice(fake.stripe, "yearly", { STRIPE_YEARLY_PRICE_ID: "price_yearly123" } as NodeJS.ProcessEnv);
  assert.equal(priceId, "price_yearly123");
});

test("missing, inactive, wrong-amount, wrong-currency, or wrong-interval prices fail closed", async () => {
  const fake = mockStripe({ active: true, currency: "usd", unit_amount: 700, recurring: { interval: "month", interval_count: 1 } });
  await assert.rejects(() => resolveConfiguredThreadsWorksPrice(fake.stripe, "monthly", {} as NodeJS.ProcessEnv), BillingConfigurationError);
  await assert.rejects(() => resolveConfiguredThreadsWorksPrice(fake.stripe, "monthly", { STRIPE_MONTHLY_PRICE_ID: "not-a-price" } as NodeJS.ProcessEnv), BillingConfigurationError);

  for (const badPrice of [
    { active: false, currency: "usd", unit_amount: 700, recurring: { interval: "month", interval_count: 1 } },
    { active: true, currency: "usd", unit_amount: 1, recurring: { interval: "month", interval_count: 1 } },
    { active: true, currency: "eur", unit_amount: 700, recurring: { interval: "month", interval_count: 1 } },
    { active: true, currency: "usd", unit_amount: 700, recurring: { interval: "year", interval_count: 1 } },
    { active: true, currency: "usd", unit_amount: 700, recurring: { interval: "month", interval_count: 12 } }
  ]) {
    const bad = mockStripe(badPrice);
    await assert.rejects(() => resolveConfiguredThreadsWorksPrice(bad.stripe, "monthly", { STRIPE_MONTHLY_PRICE_ID: "price_configured123" } as NodeJS.ProcessEnv), BillingConfigurationError);
  }
});

test("return origins stay on the allowlist and untrusted request origins fall back safely", () => {
  const env = { APP_URL: "https://app-123.run.app", THREADSWORKS_ALLOWED_ORIGINS: "https://preview.example.com" } as NodeJS.ProcessEnv;
  assert.equal(resolveTrustedAppOrigin("https://preview.example.com", env, "production"), "https://preview.example.com");
  assert.equal(resolveTrustedAppOrigin("https://evil.example/path", env, "production"), "https://app-123.run.app");
  assert.equal(resolveTrustedAppOrigin("https://threadsworks.ai.studio", env, "production"), "https://threadsworks.ai.studio");
  assert.equal(resolveTrustedAppOrigin("http://localhost:3000", {} as NodeJS.ProcessEnv, "development"), "http://localhost:3000");
  assert.equal(resolveTrustedAppOrigin("http://localhost:3000", {} as NodeJS.ProcessEnv, "production"), "https://threadsworks.com");
});
