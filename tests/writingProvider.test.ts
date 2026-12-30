import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOpenAIWritingRequest, callOpenAIWriting, convertWritingSchema, dailyWritingCallLimit, globalDailyWritingCallLimit,
  normalizeWritingProvider, openAIWritingAvailable, parseOpenAIWritingResponse, reserveOpenAIWritingCall } from "../server/writingProvider.ts";

const pilot = { THREADSWORKS_OPENAI_WRITING_ENABLED: "true", OPENAI_API_KEY: "test-only-key", OPENAI_WRITING_MODEL: "test-model" };
const params = { contents: "Creator context", config: { systemInstruction: "Write a grounded draft.", responseMimeType: "application/json",
  responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { title: { type: "STRING" }, optional: { type: "STRING" } }, required: ["title"] } }, maxOutputTokens: 1500 } };
const responseBody = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ result: [{ title: "Draft" }] }) }] }], usage: { input_tokens: 40, output_tokens: 20 } };

test("default and availability are fail-closed", () => {
  assert.equal(normalizeWritingProvider(undefined), "gemini");
  assert.equal(normalizeWritingProvider("arbitrary"), "gemini");
  assert.equal(normalizeWritingProvider("openai"), "openai");
  assert.equal(openAIWritingAvailable({ OPENAI_API_KEY: "test" }), true);
  assert.equal(openAIWritingAvailable({ OPENAI_API_KEY: "test", THREADSWORKS_OPENAI_WRITING_ENABLED: "false" }), false);
  assert.equal(openAIWritingAvailable({ THREADSWORKS_OPENAI_WRITING_ENABLED: "true" }), false);
  assert.equal(openAIWritingAvailable(pilot), true);
  assert.equal(dailyWritingCallLimit({}), 20);
  assert.equal(dailyWritingCallLimit({ OPENAI_WRITING_DAILY_CALL_LIMIT: "10000" }), 100);
  assert.equal(globalDailyWritingCallLimit({}), 20);
  assert.equal(globalDailyWritingCallLimit({ OPENAI_WRITING_GLOBAL_DAILY_CALL_LIMIT: "10000" }), 1000);
});

test("strict JSON schema wraps arrays and converts optional fields to nullable", () => {
  const request = buildOpenAIWritingRequest(params, "test-model");
  assert.equal(request.model, "test-model");
  assert.equal(request.store, false);
  assert.equal(request.max_output_tokens, 1500);
  assert.deepEqual(request.text.format.schema.required, ["result"]);
  assert.deepEqual(convertWritingSchema(params.config.responseSchema), {
    type: "array", items: { type: "object", properties: { title: { type: "string" },
      optional: { anyOf: [{ type: "string" }, { type: "null" }] } }, required: ["title", "optional"], additionalProperties: false }
  });
  assert.throws(() => buildOpenAIWritingRequest({ ...params, contents: "x".repeat(81_000) }, "test-model"), /input limit/);
  assert.throws(() => convertWritingSchema({ type: "unsupported" }), /Unsupported/);
});

test("OpenAI adapter calls Responses only after a quota reservation", async () => {
  const events: string[] = [];
  const response = await callOpenAIWriting(params, async () => { events.push("reserve"); }, {
    env: pilot, fetcher: async (url, init) => {
      events.push("fetch");
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer test-only-key");
      assert.equal(JSON.parse(String(init?.body)).model, "test-model");
      return new Response(JSON.stringify(responseBody), { status: 200 });
    }
  });
  assert.deepEqual(events, ["reserve", "fetch"]);
  assert.deepEqual(JSON.parse(response.text), [{ title: "Draft" }]);
  assert.equal(response.isSimulated, false);
  assert.equal(response.usageMetadata.promptTokenCount, 40);
});

test("disabled provider, exhausted quota and elapsed deadline never make paid requests", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => { calls++; throw new Error("unexpected"); };
  await assert.rejects(callOpenAIWriting(params, async () => {}, { env: {}, fetcher }), /unavailable/);
  await assert.rejects(callOpenAIWriting(params, async () => { throw new Error("quota"); }, { env: pilot, fetcher }), /quota/);
  await assert.rejects(callOpenAIWriting({ ...params, deadlineAtMs: 10 }, async () => {}, { env: pilot, fetcher, now: () => 20 }), /deadline/);
  assert.equal(calls, 0);
});

test("provider failures do not leak response bodies, and incomplete/refused results never become drafts", async () => {
  await assert.rejects(callOpenAIWriting(params, async () => {}, { env: pilot,
    fetcher: async () => new Response("secret from upstream", { status: 401 }) }), error => {
      assert.match(String(error), /401/);
      assert.doesNotMatch(String(error), /secret from upstream/);
      return true;
    });
  assert.throws(() => parseOpenAIWritingResponse({ status: "incomplete" }), /incomplete/);
  assert.throws(() => parseOpenAIWritingResponse({ status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] }), /declined/);
  assert.throws(() => parseOpenAIWritingResponse({ status: "completed", output: [] }), /malformed/);
});

test("durable account and global limits prevent spending beyond the cap across users", async () => {
  const counts = new Map<string, number>();
  const collection = (path: string) => ({ doc: (id: string) => {
    const ref = path + "/" + id;
    return { ref, collection: (name: string) => ({ doc: (day: string) => ({ ref: ref + "/" + name + "/" + day }) }) };
  } });
  const db = {
    collection,
    runTransaction: async (callback: (tx: any) => Promise<void>) => callback({
      get: async (ref: { ref: string }) => ({ data: () => ({ calls: counts.get(ref.ref) || 0 }) }),
      set: (ref: { ref: string }, data: { calls: number }) => { counts.set(ref.ref, data.calls); }
    })
  };
  const env = { OPENAI_WRITING_DAILY_CALL_LIMIT: "2", OPENAI_WRITING_GLOBAL_DAILY_CALL_LIMIT: "3" };
  await reserveOpenAIWritingCall(db as any, "customer-a", env);
  await reserveOpenAIWritingCall(db as any, "customer-a", env);
  await assert.rejects(reserveOpenAIWritingCall(db as any, "customer-a", env), /daily call cap/);
  await reserveOpenAIWritingCall(db as any, "customer-b", env);
  await assert.rejects(reserveOpenAIWritingCall(db as any, "customer-c", env), /shared capacity/);
  assert.equal([...counts.entries()].find(([key]) => key.startsWith("ai_provider_usage/"))?.[1], 3);
  assert.equal([...counts.keys()].some(key => key.includes("customer-c")), false);
});

test("the public provider setting is authenticated and not restricted to founder accounts", () => {
  const source = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
  const routes = source.slice(source.indexOf("async function getVerifiedWritingProvider"), source.indexOf('app.post("/api/generate-posts-batch"'));
  assert.equal((routes.match(/await resolveOptionalVerifiedUid\(req\)/g) || []).length, 2);
  assert.equal((routes.match(/if \(!uid\) return res.status\(401\)/g) || []).length, 2);
  assert.doesNotMatch(routes, /hasOwnerEntitlement|CONTENTPAYS_FOUNDER_UID/);
  assert.match(routes, /saveWritingProvider\(serverDb, uid, provider\)/);
  assert.match(routes, /reserveOpenAIWritingCall\(serverDb, uid\)/);
});

test("sync and resumable post generation share the same provider adapter and persist a server selection", () => {
  const source = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
  const sync = source.slice(source.indexOf("async function executeBatchGenerationCore"), source.indexOf("async function resolveOptionalVerifiedUid"));
  const durable = source.slice(source.indexOf("async function executeDurableGenerationStep"), source.indexOf('app.post("/api/generate-posts-jobs"'));
  assert.equal((sync.match(/await callWriter\(/g) || []).length, 4);
  assert.equal((durable.match(/await callWriter\(/g) || []).length, 4);
  assert.match(durable, /state\.writingProvider === "openai"/);
  assert.match(source, /writingProvider,\s+body: sanitizeExecutionBodyForDurableJob\(body\)/);
  assert.doesNotMatch(source, /writingProvider = (?:req\.body|body)\.?/);
});
