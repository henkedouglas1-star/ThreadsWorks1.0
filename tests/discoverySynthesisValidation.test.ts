import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDiscoverySynthesis } from "../server/discoverySynthesisValidation";
const fact = { value: "Creator software", confidence: "verified_from_source", explicit: true };
test("empty or malformed results cannot report successful synthesis", () => {
  for (const raw of [null, [], {}, { website: [] }, { website: { businessInformation: { businessName: { value: 42 } } } }]) {
    assert.deepEqual(validateDiscoverySynthesis(raw, true, false), { data: null, incomplete: true });
  }
});
test("valid website fields survive while a missing social section is partial", () => {
  const result = validateDiscoverySynthesis({ website: { businessInformation: { businessName: fact, industry: 42 } } }, true, true);
  assert.deepEqual(result, { data: { website: { businessInformation: { businessName: fact } } }, incomplete: true });
});
test("valid requested social results are accepted without unrelated website data", () => {
  assert.deepEqual(validateDiscoverySynthesis({ website: { businessInformation: { businessName: fact } }, social: { profileBiography: fact } }, false, true), { data: { social: { profileBiography: fact } }, incomplete: false });
});
