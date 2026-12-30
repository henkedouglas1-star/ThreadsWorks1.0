import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

test("OpenAI business profile verification asset retains the exact 266-byte candidate", () => {
  const html = readFileSync(new URL("../public/openai-business-profile-4439a8e27b394f506fb1cb23467fccda6c141ba6f814d843ea2d313fd36466ea.html", import.meta.url));
  assert.equal(html.length, 266);
  assert.equal(createHash("sha256").update(html).digest("hex"), "339ecbe62c5fcbc1936d55bb14dd9d720cbc972f08c37a3bfafc86d7d4b5cf9a");
});
