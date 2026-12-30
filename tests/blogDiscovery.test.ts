import test from "node:test";
import assert from "node:assert/strict";
import { selectRelatedArticles } from "../server/relatedArticles";
import { captureAttributionFromUrl, identifyAiSource, sanitizeAnalyticsParams } from "../src/utils/analytics";

const articles = [
  "best-ai-tool-for-threads", "what-is-the-best-threads-scheduler",
  "how-to-schedule-threads-posts-automatically", "best-content-calendar-for-threads",
  "affordable-buffer-alternatives", "how-can-i-generate-a-week-of-social-media-content",
  "ai-tools-help-creators-post-consistently", "best-social-media-scheduling-software",
  "best-ai-content-creation-platforms", "what-to-post-on-threads-7-examples"
].map(slug => ({ id: slug, slug, category: slug, status: "published" as const, relatedArticleIds: [] as string[] }));

test("all ten posts link to three distinct live articles and are reachable", () => {
  for (const start of articles) {
    const visited = new Set([start]);
    for (const post of visited) {
      const links = selectRelatedArticles(post, articles);
      assert.equal(new Set(links).size, 3);
      assert.ok(!links.includes(post));
      links.forEach(link => visited.add(link));
    }
    assert.equal(visited.size, articles.length);
  }
});

test("manual order wins, duplicates, self and drafts never leak", () => {
  const [a,b,c,d] = articles;
  const draft = { ...c, status: "draft" as const };
  assert.deepEqual(selectRelatedArticles({ ...a, relatedArticleIds: [d.id,a.id,c.id,b.id,b.id] },
    [a,b,d,draft]), [d,b]);
  assert.deepEqual(selectRelatedArticles(a, [a,draft]), []);
});

test("category fallback is deterministic and newest first", () => {
  const [a,b,c] = articles.map(x => ({ ...x, category: "tips" }));
  const latest = { ...b, publishedAt: "2026-12-22" };
  assert.deepEqual(selectRelatedArticles(a, [c,latest]), [latest,c]);
});

test("only recognized providers count, explicit campaigns win", () => {
  assert.equal(identifyAiSource(null,"https://chatgpt.com/c/private?token=abc"),"chatgpt");
  assert.equal(identifyAiSource("perplexity.ai",""),"perplexity");
  assert.equal(identifyAiSource("newsletter","https://claude.ai/"),undefined);
  for (const url of ["https://chatgpt.com.fake.example", "https://evilchatgpt.com", "", "https://google.com/"]) {
    assert.equal(identifyAiSource(null,url),undefined);
  }
  assert.deepEqual(sanitizeAnalyticsParams({ai_source:"secret",referrer:"secret"}),{});
});

test("session carries safe AI label and landing path through navigation, respecting opt out", () => {
  const data = new Map<string,string>();
  const location = { pathname: "/blog/best-ai-tool-for-threads", search: "" };
  const env = { location, __TW_ANALYTICS_OPT_OUT__: false };
  const doc = { referrer: "https://gemini.google.com/app/private" };
  const values = { window: env, document: doc, navigator: {doNotTrack:"0"},
    sessionStorage: { getItem:(k:string)=>data.get(k), setItem:(k:string,v:string)=>data.set(k,v) } };
  const before = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [key,value] of Object.entries(values)) Object.defineProperty(globalThis,key,{value,configurable:true});
    const first = captureAttributionFromUrl();
    assert.equal(first.ai_source,"gemini");
    assert.ok(![...data.values()].join("").includes("private"));
    location.pathname = "/pricing";
    doc.referrer = "https://threadsworks.com/";
    assert.deepEqual(sanitizeAnalyticsParams(captureAttributionFromUrl()),{ai_source:"gemini",landing_page:first.landing_page});
    data.clear();
    env.__TW_ANALYTICS_OPT_OUT__ = true;
    assert.deepEqual(captureAttributionFromUrl(),{});
    assert.equal(data.size,0);
  } finally {
    for (const key of Object.keys(values)) {
      if (before[key]) Object.defineProperty(globalThis,key,before[key]);
      else Reflect.deleteProperty(globalThis,key);
    }
  }
});
