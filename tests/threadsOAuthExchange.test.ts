import test from "node:test";
import assert from "node:assert/strict";
import {
  exchangeThreadsOAuthCode,
  getThreadsOAuthConfig,
  sanitizeThreadsOAuthDiagnostics,
  THREADS_OAUTH_APP_ID,
  ThreadsOAuthConfigError,
  ThreadsOAuthExchangeError,
  toThreadsOAuthErrorResponse
} from "../server/threadsOAuth";

const REDIRECT_URI = "https://ThreadsWorks.com/auth/threads/callback";

function makeEnv(secret?: string): NodeJS.ProcessEnv {
  return {
    THREADS_APP_ID: THREADS_OAUTH_APP_ID,
    ...(secret === undefined ? {} : { THREADS_APP_SECRET: secret })
  };
}

test("server-side OAuth exchange sends the configured T-Works credentials and returns both tokens", async () => {
  const secret = "test-meta-app-secret";
  const config = getThreadsOAuthConfig(makeEnv(secret));
  const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];

  const result = await exchangeThreadsOAuthCode({
    code: "authorization-code",
    config,
    redirectUri: REDIRECT_URI,
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (calls.length === 1) {
        return new Response(JSON.stringify({ access_token: "short-lived-token", user_id: "123456" }), { status: 200 });
      }
      return new Response(JSON.stringify({ access_token: "long-lived-token", expires_in: 5_184_000 }), { status: 200 });
    }
  });

  assert.deepEqual(result, {
    shortLivedToken: "short-lived-token",
    longLivedToken: "long-lived-token",
    expiresIn: 5_184_000,
    userId: "123456"
  });
  assert.equal(calls.length, 2);

  const shortRequest = new URLSearchParams(String(calls[0].init?.body));
  assert.equal(calls[0].input.toString(), "https://graph.threads.net/oauth/access_token");
  assert.equal(shortRequest.get("client_id"), THREADS_OAUTH_APP_ID);
  assert.equal(shortRequest.get("client_secret"), secret);
  assert.equal(shortRequest.get("grant_type"), "authorization_code");
  assert.equal(shortRequest.get("redirect_uri"), REDIRECT_URI);
  assert.equal(shortRequest.get("code"), "authorization-code");

  const longRequest = new URL(calls[1].input.toString());
  assert.equal(longRequest.searchParams.get("grant_type"), "th_exchange_token");
  assert.equal(longRequest.searchParams.get("client_secret"), secret);
  assert.equal(longRequest.searchParams.get("access_token"), "short-lived-token");
});

test("missing THREADS_APP_SECRET fails closed without a fallback secret", () => {
  let thrown: unknown;
  try {
    getThreadsOAuthConfig(makeEnv());
  } catch (error) {
    thrown = error;
  }

  assert.ok(thrown instanceof ThreadsOAuthConfigError);
  assert.equal(thrown.code, "missing_app_secret");
  assert.deepEqual(thrown.missingEnv, ["THREADS_APP_SECRET"]);
  const response = toThreadsOAuthErrorResponse(thrown);
  assert.equal(response.status, 503);
  assert.equal(response.body.code, "THREADS_OAUTH_CONFIGURATION_MISSING");
  assert.deepEqual(response.body.configuration, ["THREADS_APP_SECRET"]);
});

test("a stale or parent App ID is rejected instead of being silently substituted", () => {
  assert.throws(
    () => getThreadsOAuthConfig({ THREADS_APP_ID: "1688886785689455", THREADS_APP_SECRET: "test-secret" }),
    (error: unknown) => error instanceof ThreadsOAuthConfigError && error.code === "invalid_app_id"
  );
});

test("Meta invalid credentials produce a safe diagnostic and response", async () => {
  const secret = "test-meta-app-secret";
  const config = getThreadsOAuthConfig(makeEnv(secret));
  let thrown: unknown;

  try {
    await exchangeThreadsOAuthCode({
      code: "authorization-code",
      config,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: {
              type: "OAuthException",
              code: 101,
              message: `Invalid client_secret: ${secret}`
            }
          }),
          { status: 400 }
        )
    });
  } catch (error) {
    thrown = error;
  }

  assert.ok(thrown instanceof ThreadsOAuthExchangeError);
  assert.equal(thrown.stage, "short_lived");
  assert.equal(thrown.status, 400);
  assert.equal(thrown.credentialsRejected, true);
  const response = toThreadsOAuthErrorResponse(thrown);
  const serializedResponse = JSON.stringify(response);
  assert.equal(response.status, 400);
  assert.equal(response.body.code, "THREADS_OAUTH_INVALID_CREDENTIALS");
  assert.match(String(response.body.error), /THREADS_APP_SECRET/);
  assert.doesNotMatch(serializedResponse, /Invalid client_secret/);
  assert.doesNotMatch(serializedResponse, new RegExp(secret));
});

test("OAuth diagnostics never serialize secrets, tokens, raw errors, or arbitrary sensitive values", () => {
  const secret = "test-meta-app-secret";
  const diagnostics = sanitizeThreadsOAuthDiagnostics({
    appSecret: secret,
    client_secret: secret,
    accessToken: secret,
    rawProviderError: secret,
    userId: "firebase-user",
    status: 400,
    missingEnv: ["THREADS_APP_SECRET"]
  });
  const serializedDiagnostics = JSON.stringify(diagnostics);

  assert.deepEqual(diagnostics, {
    userId: "firebase-user",
    status: 400,
    missingEnv: ["THREADS_APP_SECRET"]
  });
  assert.doesNotMatch(serializedDiagnostics, new RegExp(secret));
});
