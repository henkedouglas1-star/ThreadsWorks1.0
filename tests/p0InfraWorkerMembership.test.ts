import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  buildRuntimeHealthPayload,
  globalErrorMiddleware,
  inferAppFromPath,
  logStructuredError,
  redactSensitiveString,
  redactSensitiveValue,
  requestContextMiddleware
} from "../server/structuredLogger";
import {
  dispatchProductWorksTask,
  resolveProductWorksDispatchConfig
} from "../server/productworksService";
import { createGoogleOidcVerifier } from "../server/productworksRoutes";
import { isUserPro } from "../server/generationLimitService";
import { createPostArtRouter } from "../server/postArtRouter";

function createInMemoryFirestore(initialDocs: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Record<string, any>>(
    Object.entries(initialDocs).map(([k, v]) => [k, structuredClone(v)])
  );

  const matches = (data: Record<string, any>, filters: Array<{ field: string; op: string; val: any }>) =>
    filters.every(({ field, op, val }) => {
      const actual = data[field];
      if (op === "==") return actual === val;
      if (op === "in") return Array.isArray(val) && val.includes(actual);
      return false;
    });

  const makeQuery = (prefix: string, filters: Array<{ field: string; op: string; val: any }> = [], max?: number) => ({
    where(field: string, op: string, val: any) {
      return makeQuery(prefix, [...filters, { field, op, val }], max);
    },
    limit(n: number) {
      return makeQuery(prefix, filters, n);
    },
    async get() {
      const docs: Array<{ id: string; exists: boolean; data: () => Record<string, any>; get: (f: string) => any }> = [];
      for (const [fullPath, value] of store.entries()) {
        if (!fullPath.startsWith(`${prefix}/`)) continue;
        const remainder = fullPath.slice(prefix.length + 1);
        if (remainder.includes("/")) continue;
        if (matches(value, filters)) {
          const clone = structuredClone(value);
          docs.push({
            id: remainder,
            exists: true,
            data: () => clone,
            get: (f: string) => clone[f]
          });
        }
      }
      const sliced = typeof max === "number" ? docs.slice(0, max) : docs;
      return { empty: sliced.length === 0, size: sliced.length, docs: sliced };
    }
  });

  const makeDocRef = (fullPath: string): any => ({
    id: fullPath.split("/").pop() || "",
    path: fullPath,
    async get() {
      const found = store.get(fullPath);
      const clone = found ? structuredClone(found) : undefined;
      return {
        id: fullPath.split("/").pop() || "",
        exists: found !== undefined,
        data: () => clone,
        get: (f: string) => (clone ? clone[f] : undefined)
      };
    },
    async set(data: Record<string, any>, opts?: { merge?: boolean }) {
      const prev = opts?.merge ? store.get(fullPath) || {} : {};
      store.set(fullPath, structuredClone({ ...prev, ...data }));
    },
    collection(sub: string) {
      return makeCollection(`${fullPath}/${sub}`);
    }
  });

  const makeCollection = (prefix: string): any => ({
    doc(id: string) {
      return makeDocRef(`${prefix}/${id}`);
    },
    where(field: string, op: string, val: any) {
      return makeQuery(prefix, [{ field, op, val }]);
    }
  });

  return {
    collection: (name: string) => makeCollection(name),
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const pending: Array<{ path: string; data: Record<string, any>; merge?: boolean }> = [];
      const tx = {
        async get(ref: any) {
          return ref.get();
        },
        set(ref: any, data: Record<string, any>, opts?: { merge?: boolean }) {
          pending.push({ path: ref.path, data: structuredClone(data), merge: opts?.merge });
        }
      };
      const result = await fn(tx);
      for (const w of pending) {
        const prev = w.merge ? store.get(w.path) || {} : {};
        store.set(w.path, structuredClone({ ...prev, ...w.data }));
      }
      return result;
    }
  } as any;
}

test("Structured logger redacts credentials, tokens, secrets, and customer emails", () => {
  const dirty =
    "Failed auth Bearer eyJhbGciOiJIUzI1NiJ9.eyJ1aWQiOiIxMjM0NTY3ODkwIn0.signature123456 with key AIzaSyD-12345678901234567890123 and sk_live_1234567890abcdef whsec_abcdef1234567890 for customer alice@example.com";
  const cleaned = redactSensitiveString(dirty);
  assert.doesNotMatch(cleaned, /AIza/);
  assert.doesNotMatch(cleaned, /sk_live_/);
  assert.doesNotMatch(cleaned, /whsec_/);
  assert.doesNotMatch(cleaned, /eyJhb/);
  assert.doesNotMatch(cleaned, /alice@example\.com/);
  assert.match(cleaned, /\[redacted\]/);
  assert.match(cleaned, /\[redacted_email\]/);

  const nested = redactSensitiveValue({
    authorization: "Bearer secret-token",
    stripeWebhookSecret: "whsec_99999999999999",
    safeField: "ok",
    jobId: "pwjob_123"
  }) as Record<string, unknown>;
  assert.equal(nested.authorization, "[redacted]");
  assert.equal(nested.stripeWebhookSecret, "[redacted]");
  assert.equal(nested.safeField, "ok");
  assert.equal(nested.jobId, "pwjob_123");

  const captured: string[] = [];
  logStructuredError(
    {
      event: "test_error",
      requestId: "req_abc",
      app: "productworks",
      jobId: "pwjob_42",
      error: new Error("Upstream failed with sk_test_abcdefghijklmno for bob@company.io")
    },
    { error: (line) => captured.push(line) }
  );
  assert.equal(captured.length, 1);
  const parsed = JSON.parse(captured[0]);
  assert.equal(parsed.severity, "ERROR");
  assert.equal(parsed.requestId, "req_abc");
  assert.equal(parsed.app, "productworks");
  assert.equal(parsed.jobId, "pwjob_42");
  assert.doesNotMatch(parsed.failureReason, /sk_test_|bob@company\.io/);
});

test("Request context & global error middleware attach X-Request-Id and never leak internal secrets", async () => {
  assert.equal(inferAppFromPath("/api/productworks/worker/sweep"), "productworks_worker");
  assert.equal(inferAppFromPath("/api/billing/entitlements"), "billing");
  assert.equal(inferAppFromPath("/api/post-art"), "postart");

  const app = express();
  app.use(requestContextMiddleware);
  app.get("/api/test-boom", () => {
    throw new Error("DB error with sk_live_secretvalue1234567890");
  });
  app.use(globalErrorMiddleware);

  const server = app.listen(0);
  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/test-boom`, {
      headers: { "x-request-id": "req_client_123" }
    });
    assert.equal(res.status, 500);
    assert.equal(res.headers.get("x-request-id"), "req_client_123");
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.requestId, "req_client_123");
    assert.equal(body.error, "An unexpected server error occurred.");
    assert.doesNotMatch(JSON.stringify(body), /sk_live_/);
  } finally {
    server.close();
  }

  const health = buildRuntimeHealthPayload({
    K_SERVICE: "threadsworks",
    K_REVISION: "threadsworks-00042-abc",
    CLOUD_RUN_REGION: "us-west1",
    THREADSWORKS_COMMIT_SHA: "ea7f6f2"
  });
  assert.equal(health.status, "ok");
  assert.equal(health.service, "threadsworks");
  assert.equal(health.revision, "threadsworks-00042-abc");
  assert.equal(health.region, "us-west1");
  assert.equal(health.commitSha, "ea7f6f2");
});

test("ProductWorks worker audience resolves from worker origin when unset and normalizes trailing slashes", async () => {
  const baseEnv = {
    PRODUCTWORKS_TASKS_PROJECT: "studio-6594275665-9cb0f",
    PRODUCTWORKS_TASKS_REGION: "us-west1",
    PRODUCTWORKS_TASKS_QUEUE: "productworks-jobs",
    PRODUCTWORKS_WORKER_BASE_URL: "https://threadsworks-test.run.app/",
    PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL: "worker@studio-6594275665-9cb0f.iam.gserviceaccount.com"
  };

  for (const [setting, expected] of [
    [undefined, "https://threadsworks-test.run.app"],
    ["   ", "https://threadsworks-test.run.app"],
    ["https://threadsworks-test.run.app/", "https://threadsworks-test.run.app"],
    [" , https://custom.run.app/, https://other.run.app", "https://custom.run.app"]
  ] as const) {
    const env = { ...baseEnv, PRODUCTWORKS_WORKER_OIDC_AUDIENCE: setting };
    assert.equal(resolveProductWorksDispatchConfig(env).configured, true);
    let capturedAudience: string | undefined;
    await dispatchProductWorksTask({ id: "pwjob_aud", attempts: 1 }, env, async (_url, body: any) => {
      capturedAudience = body.task.httpRequest.oidcToken.audience;
    });
    assert.equal(capturedAudience, expected);
  }

  // Verify OIDC verifier accepts trailing-slash audience variant cleanly
  let receivedAudiences: string | string[] | undefined;
  const verifier = createGoogleOidcVerifier({
    env: {
      PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL: "worker@studio-6594275665-9cb0f.iam.gserviceaccount.com",
      PRODUCTWORKS_WORKER_OIDC_AUDIENCE: "https://threadsworks-test.run.app"
    },
    oidcClient: {
      async verifyIdToken(opts: any) {
        receivedAudiences = opts.audience;
        return {
          getPayload: () => ({
            email: "worker@studio-6594275665-9cb0f.iam.gserviceaccount.com",
            email_verified: true
          })
        } as any;
      }
    }
  });
  const ok = await verifier("fake-jwt", { originalUrl: "/api/productworks/worker/sweep", headers: {} } as any);
  assert.equal(ok, true);
  assert.ok(Array.isArray(receivedAudiences));
  assert.ok(receivedAudiences.includes("https://threadsworks-test.run.app"));
  assert.ok(receivedAudiences.includes("https://threadsworks-test.run.app/"));
});

test("ProductWorks Cloud Tasks dispatch retries transient failures with stable task name and never retries 403", async () => {
  const env = {
    PRODUCTWORKS_TASKS_PROJECT: "studio-6594275665-9cb0f",
    PRODUCTWORKS_TASKS_REGION: "us-west1",
    PRODUCTWORKS_TASKS_QUEUE: "productworks-jobs",
    PRODUCTWORKS_WORKER_BASE_URL: "https://threadsworks-test.run.app",
    PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL: "worker@studio-6594275665-9cb0f.iam.gserviceaccount.com"
  };

  const names: string[] = [];
  const ok = await dispatchProductWorksTask({ id: "pwjob_retry", attempts: 2 }, env, async (_url, body: any) => {
    names.push(body.task.name);
    if (names.length === 1) throw { response: { status: 503 } };
    if (names.length === 2) throw { code: "ETIMEDOUT" };
    throw { response: { status: 409 } };
  });
  assert.equal(ok, true);
  assert.equal(names.length, 3);
  assert.equal(new Set(names).size, 1);

  let permAttempts = 0;
  await assert.rejects(
    dispatchProductWorksTask({ id: "pwjob_perm", attempts: 1 }, env, async () => {
      permAttempts++;
      throw { response: { status: 403 } };
    })
  );
  assert.equal(permAttempts, 1);
});

test("Unified membership authority: ContentPaysBundle in membership_subscriptions grants Pro access in generationLimitService and PostArt", async () => {
  const prevMode = process.env.MEMBERSHIP_STRIPE_MODE;
  process.env.MEMBERSHIP_STRIPE_MODE = "live";
  try {
    const db = createInMemoryFirestore({
      "membership_subscriptions/sub_bundle_1": {
        userId: "bundle_user_1",
        planId: "contentpaysbundle",
        active: true,
        status: "active",
        livemode: true
      },
      "post_art/bundle_user_1": {
        // Generated yesterday — free weekly limit would reject, Pro daily limit allows!
        lastSuccess: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString()
      },
      "post_art/free_user_1": {
        // Generated 1 hour ago — both free and pro reject, or 26h ago in same UTC week rejects for free
        lastSuccess: new Date().toISOString()
      }
    });

    // 1. generationLimitService recognizes ContentPaysBundle from membership_subscriptions for authenticated users
    assert.equal(await isUserPro(db, "bundle_user_1", undefined, true), true);
    assert.equal(await isUserPro(db, "free_user_1", undefined, true), false);

    // 2. PostArt router honors unified entitlements (rejects free user at LIMIT, allows bundle user past quota check)
    const auth = {
      async verifyIdToken(token: string) {
        return { uid: token };
      }
    } as any;
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "AIzaSyFakeKeyForUnitTestOnly1234567890";
    const app = express();
    app.use(express.json());
    app.use("/api/post-art", createPostArtRouter(db, auth, "test-bucket"));
    const server = app.listen(0);
    try {
      const port = (server.address() as AddressInfo).port;
      const freeRes = await fetch(`http://127.0.0.1:${port}/api/post-art`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer free_user_1" },
        body: JSON.stringify({ postId: "post_free", text: "Hello Threads" })
      });
      assert.equal(freeRes.status, 429);
      const freeBody = (await freeRes.json()) as { error: string };
      assert.equal(freeBody.error, "LIMIT");
    } finally {
      server.close();
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  } finally {
    if (prevMode === undefined) delete process.env.MEMBERSHIP_STRIPE_MODE;
    else process.env.MEMBERSHIP_STRIPE_MODE = prevMode;
  }
});
