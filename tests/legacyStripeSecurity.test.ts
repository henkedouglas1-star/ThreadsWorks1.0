import test from "node:test";
import assert from "node:assert/strict";
import {
  handleLegacyCheckoutSession,
  resolveTrustedCheckoutOrigin
} from "../stripeCheckoutHandler";
import { handleLegacyPortalSession } from "../stripePortalHandler";

function createMockFirestore(docs: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(
    Object.entries(docs).map(([k, v]) => [k, structuredClone(v)])
  );

  const makeQuery = (prefix: string, filters: Array<{ field: string; val: any }> = []) => ({
    where(field: string, _op: string, val: any) {
      return makeQuery(prefix, [...filters, { field, val }]);
    },
    async get() {
      const matched: Array<{ id: string; exists: boolean; data: () => Record<string, any> }> = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(`${prefix}/`)) continue;
        const id = k.slice(prefix.length + 1);
        if (id.includes("/")) continue;
        if (filters.every((f) => v[f.field] === f.val)) {
          matched.push({ id, exists: true, data: () => structuredClone(v) });
        }
      }
      return { empty: matched.length === 0, size: matched.length, docs: matched };
    }
  });

  return {
    collection(name: string) {
      return {
        doc(id: string) {
          const full = `${name}/${id}`;
          return {
            async get() {
              const found = store.get(full);
              return { id, exists: found !== undefined, data: () => (found ? structuredClone(found) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              const prev = opts?.merge ? store.get(full) || {} : {};
              store.set(full, structuredClone({ ...prev, ...data }));
            }
          };
        },
        where(field: string, _op: string, val: any) {
          return makeQuery(name, [{ field, val }]);
        }
      };
    }
  } as any;
}

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

test("SEC-004: Legacy Stripe handlers ignore attacker Origin/Referer and enforce trusted APP_URL", () => {
  const req = {
    headers: {
      origin: "https://evil.attacker.example",
      referer: "https://evil.attacker.example/phish",
      host: "threadsworks.com"
    },
    get: (name: string) => (name.toLowerCase() === "host" ? "threadsworks.com" : undefined)
  } as any;

  assert.equal(
    resolveTrustedCheckoutOrigin(req, { APP_URL: "https://threadsworks.com/some/path" }),
    "https://threadsworks.com"
  );
  assert.equal(resolveTrustedCheckoutOrigin(req, {}), "https://threadsworks.com");
});

test("SEC-004: Legacy Stripe portal rejects email-only customer hijack and requires verified server customer mapping", async () => {
  const db = createMockFirestore({
    "stripe_customers_by_user/victim_uid": {
      userId: "victim_uid",
      customerId: "cus_victim_123456",
      livemode: false
    }
  });

  let listedByEmail = false;
  const stripe = {
    customers: {
      async list() {
        listedByEmail = true;
        return { data: [{ id: "cus_victim_123456", livemode: false }] };
      }
    },
    billingPortal: {
      sessions: {
        async create() {
          throw new Error("Should not create portal for unmapped attacker");
        }
      }
    }
  };

  const req = {
    headers: {
      authorization: "Bearer attacker_token",
      origin: "https://evil.attacker.example",
      host: "threadsworks.com"
    },
    get: (h: string) => (h.toLowerCase() === "host" ? "threadsworks.com" : undefined)
  } as any;
  const res = createMockRes();

  await handleLegacyPortalSession(req, res, {
    db,
    stripe,
    env: { MEMBERSHIP_STRIPE_MODE: "test", APP_URL: "https://threadsworks.com" },
    verifyToken: async () => ({ uid: "attacker_uid", email: "victim@example.com", email_verified: false })
  });

  assert.equal(listedByEmail, false);
  assert.equal(res.statusCode, 404);
});

test("SEC-004: Legacy Stripe checkout delegates to Universal Commerce, enforces allowlisted price, and ignores unverified email", async () => {
  const db = createMockFirestore();
  let capturedCheckoutParams: any = null;
  let listedByEmail = false;

  const stripe = {
    customers: {
      async list() {
        listedByEmail = true;
        return { data: [] };
      }
    },
    prices: {
      async retrieve(priceId: string) {
        return {
          id: priceId,
          active: true,
          currency: "usd",
          unit_amount: 700,
          livemode: false,
          recurring: { interval: "month", interval_count: 1 }
        };
      }
    },
    checkout: {
      sessions: {
        async create(params: any) {
          capturedCheckoutParams = params;
          return {
            id: "cs_test_legacy_delegated",
            url: "https://checkout.stripe.com/c/pay/cs_test_legacy_delegated",
            livemode: false
          };
        }
      }
    }
  };

  const req = {
    headers: {
      authorization: "Bearer valid_token",
      origin: "https://evil.attacker.example",
      host: "threadsworks.com"
    },
    body: { billingCycle: "monthly" },
    get: (h: string) => (h.toLowerCase() === "host" ? "threadsworks.com" : undefined)
  } as any;
  const res = createMockRes();

  await handleLegacyCheckoutSession(req, res, {
    db,
    stripe,
    env: {
      MEMBERSHIP_STRIPE_MODE: "test",
      APP_URL: "https://threadsworks.com",
      STRIPE_MONTHLY_PRICE_ID: "price_1ValidMonthlyTest123"
    },
    verifyToken: async () => ({ uid: "user_123", email: "unverified@example.com", email_verified: false })
  });

  assert.equal(res.statusCode, 200);
  assert.equal(listedByEmail, false);
  assert.equal(res.body.sessionId, "cs_test_legacy_delegated");
  assert.match(capturedCheckoutParams.success_url, /^https:\/\/threadsworks\.com\/pricing\?checkout=success/);
  assert.equal(capturedCheckoutParams.cancel_url, "https://threadsworks.com/pricing?checkout=cancel");
  assert.equal(capturedCheckoutParams.customer_email, undefined);
});
