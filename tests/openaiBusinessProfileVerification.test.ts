import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

test("OpenAI business profile verification asset retains the exact 267-byte original including final LF", () => {
  const html = readFileSync(new URL("../public/openai-business-profile-4439a8e27b394f506fb1cb23467fccda6c141ba6f814d843ea2d313fd36466ea.html", import.meta.url));
  assert.equal(html.length, 267);
  assert.equal(createHash("sha256").update(html).digest("hex"), "5ed6773de29593345098933135d86deea19d816936cc3a7474f9e4fa3beb166f");
});
