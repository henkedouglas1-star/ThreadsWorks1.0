import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildThreadsAuthorizeUrl,
  buildThreadsConnectionKey,
  consumeThreadsOAuthNonce,
  fetchVerifiedThreadsProfile,
  normalizeThreadsUsername,
  resetConsumedThreadsOAuthNoncesForTests,
  stripThreadsOAuthCodeFragment,
  THREADS_ACCOUNT_MISMATCH_ERROR,
  THREADS_OAUTH_APP_ID,
  THREADS_OAUTH_AUTHORIZE_URL,
  THREADS_OAUTH_REDIRECT_URI,
  validateReturnedThreadsAccount,
} from "../server/threadsOAuth";

function createMockNonceFirestore() {
  const docs = new Map<string, Record<string, any>>();
  return {
    collection: (col: string) => ({
      doc: (id: string) => ({
        path: `${col}/${id}`,
        async get() {
          const val = docs.get(`${col}/${id}`);
          return { exists: val !== undefined, data: () => val };
        },
        set(val: Record<string, any>) {
          docs.set(`${col}/${id}`, val);
        },
      }),
    }),
    async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, val: any) => ref.set(val),
      };
      return await fn(tx);
    },
  } as any;
}

test("1 & 2. Authorization URL uses canonical threads.com host (not legacy threads.net) and preserves redirect URI", () => {
  const urlStr = buildThreadsAuthorizeUrl({
    clientId: THREADS_OAUTH_APP_ID,
    scope: "threads_basic,threads_content_publish,threads_manage_insights",
    state: "signed.state",
  });
  const parsed = new URL(urlStr);
  assert.equal(`${parsed.origin}${parsed.pathname}`, THREADS_OAUTH_AUTHORIZE_URL);
  assert.equal(parsed.hostname, "threads.com");
  assert.equal(parsed.searchParams.get("client_id"), THREADS_OAUTH_APP_ID);
  assert.equal(parsed.searchParams.get("redirect_uri"), THREADS_OAUTH_REDIRECT_URI);
  assert.equal(parsed.searchParams.get("response_type"), "code");
  assert.equal(parsed.searchParams.get("state"), "signed.state");
  assert.equal(stripThreadsOAuthCodeFragment("AQCode123#_"), "AQCode123");
});

test("1 & 2. Verified profile lookup connects whichever Threads account is authorized (@contentpaysyou or @contentpaysapp)", async () => {
  const profileYou = await fetchVerifiedThreadsProfile("fresh-token-you", async () =>
    new Response(
      JSON.stringify({
        id: "900111222333",
        username: "contentpaysyou",
        threads_profile_picture_url: "https://cdn.example/you.jpg",
        threads_biography: "Creator OS",
      }),
      { status: 200 }
    )
  );
  assert.ok(profileYou);
  assert.equal(profileYou.threadsUserId, "900111222333");
  assert.equal(profileYou.threadsUsername, "contentpaysyou");

  const validYou = validateReturnedThreadsAccount({ profile: profileYou });
  assert.equal(validYou.ok, true);

  const profileApp = await fetchVerifiedThreadsProfile("fresh-token-app", async () =>
    new Response(
      JSON.stringify({
        id: "900999888777",
        username: "contentpaysapp",
      }),
      { status: 200 }
    )
  );
  assert.ok(profileApp);
  assert.equal(profileApp.threadsUserId, "900999888777");
  assert.equal(profileApp.threadsUsername, "contentpaysapp");

  const validApp = validateReturnedThreadsAccount({ profile: profileApp });
  assert.equal(validApp.ok, true);
});

test("3 & 5. Existing @contentpaysapp connection is never silently overwritten without explicit replaceConnection", () => {
  const profileYou = {
    threadsUserId: "900111222333",
    threadsUsername: "contentpaysyou",
    threadsProfilePictureUrl: "",
    threadsBiography: "",
  };

  // Without explicit replaceConnection, refuse silent overwrite
  const blocked = validateReturnedThreadsAccount({
    profile: profileYou,
    existingThreadsUserId: "900999888777",
    existingThreadsUsername: "contentpaysapp",
    replaceConnection: false,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 409);
    assert.equal(blocked.code, "THREADS_CONNECTION_REPLACE_REQUIRED");
  }

  // With explicit Reconnect / Replace connection, allow switching to @contentpaysyou
  const allowed = validateReturnedThreadsAccount({
    profile: profileYou,
    existingThreadsUserId: "900999888777",
    existingThreadsUsername: "contentpaysapp",
    replaceConnection: true,
  });
  assert.equal(allowed.ok, true);
});

test("4. Mismatched account returned by Threads is rejected without saving and returns exact guidance message", () => {
  const profileApp = {
    threadsUserId: "900999888777",
    threadsUsername: "contentpaysapp",
    threadsProfilePictureUrl: "",
    threadsBiography: "",
  };

  const mismatch = validateReturnedThreadsAccount({
    profile: profileApp,
    expectedUsername: "@contentpaysyou",
    replaceConnection: true,
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) {
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.code, "THREADS_ACCOUNT_MISMATCH");
    assert.equal(mismatch.error, THREADS_ACCOUNT_MISMATCH_ERROR);
    assert.equal(mismatch.returnedUsername, "contentpaysapp");
    assert.equal(mismatch.expectedUsername, "contentpaysyou");
  }
});

test("6. Composite connection keys isolate two different ThreadsWorks users cleanly", () => {
  const keyA = buildThreadsConnectionKey("firebase-user-a", "900111222333");
  const keyB = buildThreadsConnectionKey("firebase-user-b", "900999888777");
  assert.equal(keyA, "firebase-user-a__900111222333");
  assert.equal(keyB, "firebase-user-b__900999888777");
  assert.notEqual(keyA, keyB);
});

test("7. Duplicate or replayed OAuth callback nonce is rejected atomically", async () => {
  resetConsumedThreadsOAuthNoncesForTests();
  const db = createMockNonceFirestore();
  const nonce = "a1b2c3d4e5f6a1b2c3d4e5f6";

  const first = await consumeThreadsOAuthNonce(nonce, db);
  const second = await consumeThreadsOAuthNonce(nonce, db);
  assert.equal(first, true, "First callback execution should claim the nonce");
  assert.equal(second, false, "Duplicate/replayed callback must be rejected");
});

test("9. Unverifiable profile (API failure, missing username, or synthetic 'me'/'threads_user') fails safely without saving", async () => {
  const failedApi = await fetchVerifiedThreadsProfile("bad-token", async () =>
    new Response(JSON.stringify({ error: { code: 190, type: "OAuthException" } }), { status: 401 })
  );
  assert.equal(failedApi, null);

  const syntheticProfile = await fetchVerifiedThreadsProfile("partial-token", async () =>
    new Response(JSON.stringify({ id: "me", username: "threads_user" }), { status: 200 })
  );
  assert.equal(syntheticProfile, null);
  assert.equal(normalizeThreadsUsername("threads_user"), "");

  const validation = validateReturnedThreadsAccount({ profile: null });
  assert.equal(validation.ok, false);
  if (!validation.ok) {
    assert.equal(validation.status, 502);
    assert.equal(validation.code, "THREADS_PROFILE_VERIFICATION_FAILED");
    assert.match(validation.error, /unchanged/i);
  }
});

test("8 & 10. Source contracts enforce no legacy threads.net authorize, no localStorage resurrection, no cancelled-popup false success, and clear Connected as @ UI", () => {
  const server = readFileSync("server.ts", "utf8");
  const client = readFileSync("src/utils/threadsApi.ts", "utf8");
  const settingsModal = readFileSync("src/components/SettingsModal.tsx", "utf8");
  const appHubSettings = readFileSync("src/components/apphub/AppHubSettingsPanel.tsx", "utf8");

  // No legacy threads.net/oauth/authorize URLs anywhere in active server or client OAuth initiation
  assert.ok(!server.includes("threads.net/oauth/authorize"), "server.ts must not use legacy threads.net/oauth/authorize");
  assert.ok(!client.includes("threads.net/oauth/authorize"), "threadsApi.ts must not use legacy threads.net/oauth/authorize");

  // Server enforces nonce replay protection and no-store caching
  assert.ok(server.includes("consumeThreadsOAuthNonce(verifiedState.nonce, serverDb)"));
  assert.ok(server.includes('Cache-Control", "no-store, no-cache, must-revalidate, private"'));

  // Client never resurrects stale localStorage connections and never treats popup close as OAuth success
  assert.ok(!client.includes("falling back to cached local connection state"));
  assert.ok(!client.includes("if (verified.connected)"));
  assert.ok(client.includes("clearPendingThreadsOAuthState(userId)"));
  assert.ok(client.includes("`ThreadsAuthorization_${Date.now()}`"));

  // UI explicitly displays Connected as @username and Try another Threads account
  assert.ok(settingsModal.includes("Connected as @{username}"));
  assert.ok(settingsModal.includes("Try another Threads account"));
  assert.ok(appHubSettings.includes("Connected as @{username}"));
  assert.ok(appHubSettings.includes("Try another Threads account"));
});
