import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRuntimeHealthPayload} from "../server/structuredLogger";

const commit = "a".repeat(40);
const repository = "henkedouglas1-star/ThreadsWorks1.0";
const env = {THREADSWORKS_COMMIT_SHA: commit};
test("health distinguishes image identity from mutable runtime labels", () => {
  const payload = buildRuntimeHealthPayload(env, {commit, repository});
  assert.equal(payload.buildCommitSha, commit);
  assert.equal(payload.buildRepository, repository);
  assert.equal(payload.runtimeCommitSha, commit);
  assert.equal(payload.commitMetadataMismatch, false);
  const different = buildRuntimeHealthPayload(env, {commit: "b".repeat(40), repository});
  assert.equal(different.commitMetadataMismatch, true);
  assert.equal(different.commitSha, "b".repeat(40));
});
test("runtime labels, malformed metadata and unrelated images never prove a build", () => {
  for (const source of [null, {commit: "1234", repository}, {commit, repository: "unrelated/app"}]) {
    const payload = buildRuntimeHealthPayload(env, source);
    assert.equal(payload.commitSha, commit);
    assert.equal(payload.buildRepository, null);
    assert.equal(payload.buildCommitSha, null);
  }
});
