import test from "node:test";
import assert from "node:assert/strict";
import { postArtAllowance, POST_ART_IMAGES_PER_REQUEST, postArtRequestUrl, parsePostArtAsset, parsePostArtList } from "../src/lib/postArtPolicy";
test("art requests produce exactly one image", () => assert.equal(POST_ART_IMAGES_PER_REQUEST, 1));
test("free art allowance resets Monday UTC", () => {
  const a = postArtAllowance(false, new Date("2026-11-29T23:59:59Z"));
  assert.equal(a.limit, 1);
  assert.equal(a.start, "2026-11-23T00:00:00.000Z");
  assert.equal(a.end, "2026-11-30T00:00:00.000Z");
});
test("pro art allowance resets daily UTC", () => {
  const a = postArtAllowance(true, new Date("2026-11-29T23:59:59Z"));
  assert.equal(a.limit, 1);
  assert.equal(a.start, "2026-11-29T00:00:00.000Z");
  assert.equal(a.end, "2026-11-30T00:00:00.000Z");
});

test("artwork requests use an absolute same-origin URL and reject malformed paths", () => {
  const origin = "https://example.run.app";
  assert.equal(postArtRequestUrl(origin), origin + "/api/post-art");
  assert.equal(postArtRequestUrl(origin, "/" + "a".repeat(64) + "/image"), origin + "/api/post-art/" + "a".repeat(64) + "/image");
  assert.throws(() => postArtRequestUrl(origin, "/undefined/image"));
  assert.throws(() => postArtRequestUrl(origin, "//other.example/image"));
});
test("artwork responses reject malformed assets and allow recovery from album", () => {
  const a = { id: "a".repeat(64), postId: "draft-1" };
  assert.deepEqual(parsePostArtAsset(a), a);
  assert.deepEqual(parsePostArtList({ images: [a] }), [a]);
  assert.throws(() => parsePostArtAsset({ postId: "draft-1" }));
  assert.throws(() => parsePostArtList({}));
});
