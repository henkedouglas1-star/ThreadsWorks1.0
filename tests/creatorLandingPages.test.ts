import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PublicMarketingPage from "../src/components/PublicMarketingPage";
import { PUBLIC_MARKETING_ROUTES, buildSitemapXml, getPublicMarketingRoute, buildStructuredDataForRoute } from "../src/marketing/marketingRoutes";
import { getPublicGuideByPath } from "../src/marketing/guidesRegistry";

for (const path of ["/30-days-of-threads-posts", "/compare/threadsworks-vs-windsor-ai"]) {
  test(path + " is discoverable and renders useful content before hydration", () => {
    const route = getPublicMarketingRoute(path);
    assert.ok(route);
    assert.equal(route.outputFile, path.slice(1) + ".html");
    assert.equal(buildSitemapXml().split(path + "</loc>").length, 2);
    assert.ok(buildStructuredDataForRoute(route).length);
    assert.ok(PUBLIC_MARKETING_ROUTES.some(r => r.path !== path && r.relatedLinks.some(link => link.path === path)));
    for (const link of route.relatedLinks) {
      assert.ok(getPublicMarketingRoute(link.path) || getPublicGuideByPath(link.path), link.path);
    }
    const html = renderToStaticMarkup(React.createElement(PublicMarketingPage, { route }));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    assert.ok(html.includes(route.h1));
    if (path.startsWith("/30-")) {
      assert.deepEqual(Array.from(html.matchAll(/Day (\d+)\./g), m => Number(m[1])), Array.from({ length: 30 }, (_, i) => i + 1));
      assert.match(html, /id="free-generator-workspace"/);
    } else {
      assert.match(html, /Try Windsor.ai/);
      assert.match(html, /Try ThreadsWorks/);
    }
  });
}
