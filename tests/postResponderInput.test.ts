import test from "node:test";
import assert from "node:assert/strict";
import { parseResponderInput, validateResponderImage } from "../server/postResponderInput";
const png = { mimeType: "image/png", data: Buffer.from([137,80,78,71,13,10,26,10]).toString("base64") };
test("post responder accepts text, screenshot, and both", () => {
  assert.deepEqual(parseResponderInput({post:" hi "}), {post:"hi",image:undefined});
  assert.deepEqual(parseResponderInput({image:png}), {post:"",image:png});
  assert.deepEqual(parseResponderInput({post:"reply to last message",image:png}), {post:"reply to last message",image:png});
});
test("post responder rejects invalid or oversized screenshot before model use", () => {
  assert.throws(() => parseResponderInput({post:" "}));
  assert.throws(() => parseResponderInput({post:"a".repeat(5001)}));
  assert.throws(() => validateResponderImage({...png,mimeType:"image/svg+xml"}));
  assert.throws(() => validateResponderImage({...png,mimeType:"image/jpeg"}));
  assert.throws(() => validateResponderImage({...png,data:"!!"}));
  assert.throws(() => validateResponderImage({...png,data:"A".repeat(7*1024*1024)}));
});
