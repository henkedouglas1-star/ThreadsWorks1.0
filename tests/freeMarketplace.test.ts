import test from "node:test";
import assert from "node:assert/strict";
import { matchesFreebie, webLink, type Freebie } from "../src/types/freeMarketplace";
const item: Freebie = { id: "1", title: "First Sale", description: "A creator workbook", category: "Workbook", format: "pdf", bytes: 100,
  creator: { id: "2", name: "Douglas", website: "", socials: [] } };
test("Marketplace combines search words, category, and file format", () => {
  assert.equal(matchesFreebie(item, "douglas Sale", "Workbook", "pdf"), true);
  assert.equal(matchesFreebie(item, "guide", "", ""), false);
  assert.equal(matchesFreebie(item, "", "Guide", "pdf"), false);
  assert.equal(matchesFreebie(item, "", "", "zip"), false);
  assert.equal(matchesFreebie(item, "", "", ""), true);
});
test("Public profiles accept optional web links and reject executable or credential-bearing URLs", () => {
  assert.equal(webLink(""), "");
  assert.equal(webLink("https://threads.com/@creator"), "https://threads.com/@creator");
  for (const value of ["javascript:alert(1)", "file:///private", "https://name:pass@example.com", "invalid", 12]) assert.throws(() => webLink(value));
});
