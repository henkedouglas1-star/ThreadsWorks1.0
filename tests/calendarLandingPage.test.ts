import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "../src/components/PublicMarketingPage";
import { getPublicMarketingRoute } from "../src/marketing/marketingRoutes";
import { buildThreadsContentPlan } from "../src/utils/threadsToolUtils";

test("calendar CTA targets the actual planner and explains the signup handoff", () => {
  const route = getPublicMarketingRoute("/threads-content-planner");
  assert.ok(route);
  const html = renderToStaticMarkup(React.createElement(Page, { route }));
  assert.match(html, /href="#free-generator-workspace"/);
  assert.equal(html.match(/id="free-generator-workspace"/g)?.length, 1);
  assert.match(html, /Copy Full Calendar Plan/);
  assert.match(html, /Save (?:first 7|[357]) ideas at signup/);
  for (const weeks of [1, 2, 4]) {
    for (const postsPerWeek of [3, 5, 7]) {
      const slots = buildThreadsContentPlan({ niche: "writing", weeks, postsPerWeek });
      assert.equal(slots.length, weeks * postsPerWeek);
      assert.equal(new Set(slots.map(slot => slot.dayLabel)).size, slots.length);
    }
  }
});
