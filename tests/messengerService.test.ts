import { test } from "node:test";
import assert from "node:assert/strict";
import { executeMessenger, MessengerAccessError, MessengerInputError, type MessengerDependencies } from "../server/messengerService";

const result = {
  inputType: "direct message", primaryObjective: "Clarify", relationshipState: null,
  evidence: [], inferences: [], unknowns: [], strengths: [], weaknesses: [],
  buyingReadiness: null, trustAssessment: null, primaryConstraint: null,
  primaryOpportunity: null, commercialRisk: null, recommendedAction: "Ask a question",
  strategicRationale: "Understand the recipient.", suggestedResponse: "What matters most to you?",
  futureDirection: null
};

function setup(access = true) {
  const calls: string[] = [];
  const deps: MessengerDependencies = {
    hasAccess: async uid => { calls.push("access:" + uid); return access; },
    getContext: async uid => { calls.push("context:" + uid); return { context: { owner: uid }, bannedWords: [] }; },
    generate: async request => {
      calls.push("generate");
      assert.equal(JSON.parse(request.contents).creatorContext.owner, "owner");
      return JSON.stringify(result);
    }
  };
  return { deps, calls };
}

test("anonymous, malformed and unentitled requests cannot invoke model", async () => {
  const { deps, calls } = setup(false);
  await assert.rejects(executeMessenger("anonymous", { conversation: "Hello" }, deps), MessengerAccessError);
  await assert.rejects(executeMessenger("owner", { conversation: "" }, deps), MessengerInputError);
  await assert.rejects(executeMessenger("owner", { conversation: "Hello" }, deps), MessengerAccessError);
  assert.deepEqual(calls, ["access:owner"]);
});

test("Messenger uses authenticated owner regardless of client supplied identity", async () => {
  const { deps, calls } = setup();
  const response = await executeMessenger("owner", { userId: "other", conversation: "Hello", creatorContext: { owner: "other" } }, deps);
  assert.equal(response.suggestedResponse, result.suggestedResponse);
  assert.deepEqual(calls, ["access:owner", "context:owner", "generate"]);
});

test("Messenger fails closed on access errors and model errors without retries", async () => {
  const { deps, calls } = setup();
  await assert.rejects(executeMessenger("owner", { conversation: "Hello" }, {
    ...deps, hasAccess: async () => { throw new Error("Database unavailable"); }
  }), /Database unavailable/);
  assert.deepEqual(calls, []);
  let attempts = 0;
  await assert.rejects(executeMessenger("owner", { conversation: "Hello" }, {
    ...deps, generate: async () => { attempts++; throw new Error("Provider unavailable"); }
  }), /Provider unavailable/);
  assert.equal(attempts, 1);
});
