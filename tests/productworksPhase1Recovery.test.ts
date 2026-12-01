import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import {
  clearProductFetchFailure,
  createGuardedPollController,
  createInitialPollingState,
  MAX_CONSECUTIVE_POLL_FAILURES,
  recordPollFailure,
  recordPollSuccess,
  recordProductFetchFailure
} from "../src/components/ecosystem/productworks/pollingState";
import {
  fetchWithSingleAuthRefresh,
  formatHttpFallbackError
} from "../src/services/productworksClient";
import {
  createFunnelworksRouter,
  FUNNELWORKS_AI_TIMEOUT_MS
} from "../server/funnelworksRoutes";

function assertNoUndefined(value: unknown, path = "$"): void {
  if (value === undefined) assert.fail(`Firestore rejects undefined at ${path}`);
  if (Array.isArray(value)) {
    value.forEach((v, idx) => assertNoUndefined(v, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return;
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) assert.fail(`Firestore rejects undefined at ${path}.${k}`);
      assertNoUndefined(v, `${path}.${k}`);
    }
  }
}

function createStrictFunnelMockFirestore() {
  const store = new Map<string, Map<string, Record<string, any>>>();
  const getCol = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };
  const makeCol = (name: string): any => ({
    doc(id?: string) {
      const docId = id || `doc_${Math.random().toString(36).slice(2, 10)}`;
      return {
        id: docId,
        async get() {
          const data = getCol(name).get(docId);
          return {
            id: docId,
            exists: Boolean(data),
            data: () => (data ? structuredClone(data) : undefined)
          };
        },
        async set(payload: Record<string, any>, opts?: { merge?: boolean }) {
          assertNoUndefined(payload, `${name}/${docId}`);
          const col = getCol(name);
          const prev = col.get(docId) || {};
          col.set(
            docId,
            opts?.merge ? { ...prev, ...structuredClone(payload) } : structuredClone(payload)
          );
        },
        async delete() {
          getCol(name).delete(docId);
        },
        collection(sub: string) {
          return makeCol(`${name}/${docId}/${sub}`);
        }
      };
    },
    where(field: string, _op: string, value: any) {
      const filters = [{ field, value }];
      const run = async () => {
        const matched = Array.from(getCol(name).entries()).filter(([, d]) =>
          filters.every((f) => d[f.field] === f.value)
        );
        return {
          empty: matched.length === 0,
          size: matched.length,
          docs: matched.map(([id, data]) => ({ id, data: () => structuredClone(data) }))
        };
      };
      const q: any = {
        where(f2: string, _o2: string, v2: any) {
          filters.push({ field: f2, value: v2 });
          return q;
        },
        limit() {
          return { get: run };
        },
        get: run
      };
      return q;
    },
    orderBy() {
      return {
        limit() {
          return {
            async get() {
              const entries = Array.from(getCol(name).entries());
              return {
                empty: entries.length === 0,
                docs: entries.map(([id, data]) => ({ id, data: () => structuredClone(data) }))
              };
            }
          };
        }
      };
    }
  });

  return {
    _store: store,
    collection: makeCol,
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, payload: any, opts?: any) => ref.set(payload, opts)
      };
      return fn(tx);
    }
  } as any;
}

function createValidFunnelPackageJson(title = "Solo Consultant Playbook") {
  return JSON.stringify({
    slides: Array.from({ length: 7 }, (_, i) => ({
      slideNumber: i + 1,
      role: i === 0 ? "hook" : i === 6 ? "cta" : "step",
      eyebrow: i === 0 ? "PLAYBOOK" : i === 6 ? "NEXT STEP" : `STEP 0${i}`,
      headline: `Clear headline ${i + 1}`,
      body: `Actionable body text for slide ${i + 1}.`
    })),
    playbook: {
      title,
      subtitle: "Ship a practical digital guide in 48 hours",
      pages: [1, 2].map((pageNumber) => ({
        pageNumber,
        sectionTitle: `Part ${pageNumber}: Execution`,
        summary: "Concrete steps for buyers.",
        blocks: [{ heading: "Action Checklist", bullets: ["Define scope", "Ship fast"] }]
      }))
    },
    companionPosts: {
      threads: "Turn client questions into a clean 2-page playbook.",
      x: "Ship a 2-page playbook in one weekend.",
      linkedin: "How independent consultants package repeatable answers into starter products."
    },
    storefront: {
      productTitle: title,
      suggestedPrice: "$29",
      outcomeBullets: [
        "Define a fixed-scope buyer outcome",
        "Draft a 2-page actionable playbook",
        "Prepare launch copy without hype"
      ],
      checkoutDescription: "A concise digital playbook built from real consulting workflows.",
      orderBumpPitch: "Add the editable client walkthrough checklist.",
      ctaKeyword: "GUIDE"
    }
  });
}

// ============================================================================
// 1. Bounded Polling, Overlap Guard & Product Retrieval Recovery Tests
// ============================================================================

test("Polling controller bounds consecutive failures, prevents infinite spinners, and resumes on manual status check", async () => {
  let shouldFail = true;
  let calls = 0;

  const controller = createGuardedPollController(
    async () => {
      calls++;
      if (shouldFail) throw new Error("Network temporarily offline");
    },
    { maxFailures: MAX_CONSECUTIVE_POLL_FAILURES }
  );

  // Run up to MAX_CONSECUTIVE_POLL_FAILURES automatic polls
  for (let i = 1; i < MAX_CONSECUTIVE_POLL_FAILURES; i++) {
    const res = await controller.runOnce();
    assert.equal(res.skipped, false);
    assert.equal(res.state.paused, false);
    assert.equal(res.state.consecutiveFailures, i);
  }

  // Final failure triggers paused state & actionable pollError
  const pausedRes = await controller.runOnce();
  assert.equal(pausedRes.skipped, false);
  assert.equal(pausedRes.state.paused, true);
  assert.match(pausedRes.state.pollError || "", /Check Status Again/);

  // Subsequent automatic ticks are skipped while paused (no infinite spinner / request storm)
  const skippedRes = await controller.runOnce();
  assert.equal(skippedRes.skipped, true);
  assert.equal(calls, MAX_CONSECUTIVE_POLL_FAILURES);

  // Manual "Check Status Again" executes cleanly without starting a new job and unpauses on success
  shouldFail = false;
  const recovered = await controller.runOnce({ manual: true });
  assert.equal(recovered.skipped, false);
  assert.equal(recovered.state.paused, false);
  assert.equal(recovered.state.consecutiveFailures, 0);
  assert.equal(recovered.state.pollError, null);
  assert.equal(calls, MAX_CONSECUTIVE_POLL_FAILURES + 1);
});

test("Polling controller strictly prevents overlapping status requests", async () => {
  let activeCalls = 0;
  let totalCalls = 0;
  let releaseFirst!: () => void;

  const controller = createGuardedPollController(async () => {
    totalCalls++;
    activeCalls++;
    assert.equal(activeCalls, 1, "Polling must never run overlapping requests");
    await new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    activeCalls--;
  });

  const firstPromise = controller.runOnce();
  assert.equal(controller.isInFlight(), true);

  // Overlapping automatic and manual calls must be skipped while first request is in flight
  const overlapAuto = await controller.runOnce();
  const overlapManual = await controller.runOnce({ manual: true });
  assert.equal(overlapAuto.skipped, true);
  assert.equal(overlapManual.skipped, true);

  releaseFirst();
  await firstPromise;
  assert.equal(controller.isInFlight(), false);
  assert.equal(totalCalls, 1);
});

test("Failed product retrieval after successful generation sets recoverable error and clears on retry", () => {
  let state = createInitialPollingState();
  state = recordPollFailure(state, "timeout", 4);
  state = recordPollSuccess(state);
  assert.equal(state.consecutiveFailures, 0);

  state = recordProductFetchFailure(state, "503 Service Unavailable");
  assert.match(state.productFetchError || "", /finished generating/i);
  assert.match(state.productFetchError || "", /Open Product/i);

  state = clearProductFetchFailure(state);
  assert.equal(state.productFetchError, null);
});

// ============================================================================
// 2. Single HTTP 401 Auth Refresh & Safe Non-JSON Error Formatting Tests
// ============================================================================

test("fetchWithSingleAuthRefresh refreshes auth token exactly once on HTTP 401 and recovers", async () => {
  const refreshFlags: boolean[] = [];
  const authHeadersSeen: string[] = [];

  const response = await fetchWithSingleAuthRefresh(
    "/api/productworks/status",
    (headers) => ({ method: "GET", headers }),
    true,
    {
      getHeaders: async (_includeJson, forceRefresh) => {
        refreshFlags.push(forceRefresh);
        return {
          "Content-Type": "application/json",
          Authorization: forceRefresh ? "Bearer fresh_token" : "Bearer expired_token"
        };
      },
      fetchImpl: async (_url, init) => {
        const hdrs = (init?.headers || {}) as Record<string, string>;
        authHeadersSeen.push(hdrs.Authorization);
        if (hdrs.Authorization === "Bearer expired_token") {
          return new Response(JSON.stringify({ error: "Expired token" }), { status: 401 });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
    }
  );

  assert.equal(response.status, 200);
  assert.deepEqual(refreshFlags, [false, true]);
  assert.deepEqual(authHeadersSeen, ["Bearer expired_token", "Bearer fresh_token"]);
});

test("fetchWithSingleAuthRefresh never loops infinitely when 401 persists after refresh", async () => {
  let fetchCount = 0;

  const response = await fetchWithSingleAuthRefresh(
    "/api/productworks/status",
    (headers) => ({ method: "GET", headers }),
    true,
    {
      getHeaders: async (_includeJson, forceRefresh) => ({
        Authorization: forceRefresh ? "Bearer refreshed" : "Bearer initial"
      }),
      fetchImpl: async () => {
        fetchCount++;
        return new Response("<html>401 Unauthorized</html>", { status: 401 });
      }
    }
  );

  assert.equal(response.status, 401);
  assert.equal(fetchCount, 2);
  assert.match(formatHttpFallbackError(504, "ProductWorks"), /temporarily unavailable \(504\)/);
  assert.match(formatHttpFallbackError(401, "ProductWorks"), /session expired/i);
});

// ============================================================================
// 3. Launch Kit (FunnelWorks) HTTP Contract, Backward Compatibility & Masking
// ============================================================================

test("Launch Kit routes accept idea/source, persist storefront/storefrontCopy, enforce timeoutMs, and mask internal errors", async () => {
  const db = createStrictFunnelMockFirestore();
  // Grant authoritative server-verified ProductWorks subscription for multi-request contract testing
  await db.collection("stripe_subscriptions").doc("sub_creator_lk_pw").set({
    userId: "creator_lk",
    planId: "app-productworks",
    status: "active",
    active: true,
    livemode: false
  });

  const mockAuth = {
    async verifyIdToken(token: string) {
      if (token === "valid_token") return { uid: "creator_lk", email: "creator@example.com" };
      throw new Error("Invalid token");
    }
  } as any;

  const observedAiParams: Array<Record<string, any>> = [];
  let aiBehavior: "ok" | "secret_crash" | "timeout" = "ok";

  const app = express();
  app.use(express.json());
  app.use(
    "/api/funnelworks",
    createFunnelworksRouter(db, mockAuth, {
      generateAiContent: async (params) => {
        observedAiParams.push(params);
        if (aiBehavior === "secret_crash") {
          throw new Error("INTERNAL_DB_SECRET_LEAK: postgres://admin:pw@internal-host");
        }
        if (aiBehavior === "timeout") {
          const err: any = new Error("Gemini request timed out after 45s.");
          err.code = "ETIMEDOUT";
          throw err;
        }
        return { text: createValidFunnelPackageJson("Launch Kit Verified Playbook") };
      }
    })
  );

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api/funnelworks`;

  try {
    // 1. Legacy ProductWorksEnhancedPanel payload using { idea } succeeds (no longer HTTP 400)
    const legacyGenRes = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({
        sourceMode: "idea",
        idea: "Turn consulting discovery calls into a $29 starter playbook",
        audience: "Solo consultants",
        outcome: "Ship a 2-page playbook in 48 hours",
        goal: "impulse_product"
      })
    });
    assert.equal(legacyGenRes.status, 200);
    const legacyGenBody = await legacyGenRes.json();
    assert.ok(legacyGenBody.project?.id);
    assert.equal(observedAiParams[0].timeoutMs, FUNNELWORKS_AI_TIMEOUT_MS);
    assert.equal(observedAiParams[0].strictContentGeneration, true);

    const projectId = legacyGenBody.project.id;

    // 2. Canonical { concept: { source } } payload also succeeds
    const canonicalGenRes = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({
        concept: {
          source: "Build a repeatable client onboarding guide",
          audience: "Freelance designers",
          outcome: "Reduce onboarding time by half",
          goal: "lead_magnet",
          price: "$19"
        }
      })
    });
    assert.equal(canonicalGenRes.status, 200);

    // 3. PUT with canonical `storefront` persists updates and bumps version
    const putCanonicalRes = await fetch(`${baseUrl}/projects/${projectId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({
        storefront: {
          ...legacyGenBody.project.storefront,
          checkoutDescription: "Updated canonical storefront description."
        }
      })
    });
    assert.equal(putCanonicalRes.status, 200);
    const putCanonicalBody = await putCanonicalRes.json();
    assert.equal(putCanonicalBody.project.version, 2);
    assert.equal(
      putCanonicalBody.project.storefront.checkoutDescription,
      "Updated canonical storefront description."
    );

    // 4. PUT with backward-compatible `storefrontCopy` also persists to `storefront`
    const putLegacyRes = await fetch(`${baseUrl}/projects/${projectId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({
        storefrontCopy: {
          ...putCanonicalBody.project.storefront,
          checkoutDescription: "Updated via legacy storefrontCopy field."
        }
      })
    });
    assert.equal(putLegacyRes.status, 200);
    const putLegacyBody = await putLegacyRes.json();
    assert.equal(putLegacyBody.project.version, 3);
    assert.equal(
      putLegacyBody.project.storefront.checkoutDescription,
      "Updated via legacy storefrontCopy field."
    );

    // 5. Internal provider exceptions are masked (never leak raw internals to client)
    aiBehavior = "secret_crash";
    const maskedErrRes = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({ source: "Test error masking" })
    });
    assert.equal(maskedErrRes.status, 502);
    const maskedErrBody = await maskedErrRes.json();
    assert.ok(!String(maskedErrBody.error).includes("INTERNAL_DB_SECRET_LEAK"));
    assert.match(maskedErrBody.error, /allowance was not used/i);

    // 6. Timeouts return clean HTTP 504 without consuming allowance
    aiBehavior = "timeout";
    const timeoutRes = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid_token" },
      body: JSON.stringify({ source: "Test timeout handling" })
    });
    assert.equal(timeoutRes.status, 504);
    const timeoutBody = await timeoutRes.json();
    assert.match(timeoutBody.error, /timed out/i);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
