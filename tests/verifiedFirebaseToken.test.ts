import test from "node:test";
import assert from "node:assert/strict";
import { verifyFirebaseBearerToken } from "../server/verifiedFirebaseToken";

test("Firebase bearer token verification trusts only the server verifier", async () => {
  let calls = 0;
  const verify = async (token: string) => {
    calls++;
    assert.equal(token, "valid-firebase-token");
    return { uid: "verified-user", email: "verified@example.com" };
  };

  assert.deepEqual(
    await verifyFirebaseBearerToken("Bearer valid-firebase-token", verify),
    { uid: "verified-user", email: "verified@example.com" }
  );
  assert.equal(calls, 1);
});

test("missing or malformed bearer headers never invoke Firebase token verification", async () => {
  let calls = 0;
  const verify = async () => { calls++; return { uid: "verified-user" }; };

  assert.equal(await verifyFirebaseBearerToken(undefined, verify), null);
  assert.equal(await verifyFirebaseBearerToken("Basic user:password", verify), null);
  assert.equal(await verifyFirebaseBearerToken("Bearer", verify), null);
  assert.equal(calls, 0);
});

test("an unsigned JWT payload containing a user ID is rejected when Firebase verification fails", async () => {
  const forgedPayload = Buffer.from(JSON.stringify({ uid: "attacker", email: "owner@example.com" })).toString("base64url");
  const forgedToken = `eyJhbGciOiJub25lIn0.${forgedPayload}.`;
  let verifiedToken = "";

  const result = await verifyFirebaseBearerToken(`Bearer ${forgedToken}`, async token => {
    verifiedToken = token;
    throw new Error("Firebase signature verification failed");
  });

  assert.equal(verifiedToken, forgedToken);
  assert.equal(result, null);
});
