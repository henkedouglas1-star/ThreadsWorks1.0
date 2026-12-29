import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCloudRunProviderConfig } from "../scripts/growth-intelligence-live-smoke";
import { runGrowthIntelligenceProviderSmoke } from "../server/growthIntelligenceLiveSmoke";

test("Cloud Run config loader reads only six allowlisted values and requires a single live revision", () => {
  const calls: string[][] = [];
  const result = loadCloudRunProviderConfig(args => {
    calls.push(args);
    if (args[1] === "services") return JSON.stringify({status: {traffic: [
      {revisionName:"threadsworks-live",percent:100},{revisionName:"threadsworks-preview",percent:0},
    ]}});
    if (args[1] === "revisions") {
      assert.equal(args[3], "threadsworks-live");
      return JSON.stringify({
        metadata: {annotations: {"run.googleapis.com/secrets": "client-alias:projects/509495617419/secrets/growth-client"}},
        spec: {containers:[{env:[
          {name:"GROWTH_GOOGLE_CLIENT_ID",value:"client"},
          {name:"GROWTH_GOOGLE_CLIENT_SECRET",valueFrom:{secretKeyRef:{name:"client-alias",key:"3"}}},
          {name:"GROWTH_GOOGLE_REFRESH_TOKEN",valueFrom:{secretKeyRef:{name:"growth-refresh",key:"latest"}}},
          {name:"GROWTH_GA4_PROPERTY_ID",value:"123"},
          {name:"GROWTH_BING_API_KEY",value:"plaintext-must-not-be-used"},
          {name:"GROWTH_ARTICLE_URLS",value:"https://threadsworks.com/blog/a"},
          {name:"STRIPE_SECRET_KEY",valueFrom:{secretKeyRef:{name:"stripe",key:"latest"}}},
        ]}]},
      });
    }
    assert.equal(args[0], "secrets");
    return args.includes("growth-refresh") ? "refresh\n" : "client-secret\n";
  });
  assert.equal(result.revision, "threadsworks-live");
  assert.equal(result.env.GROWTH_GOOGLE_CLIENT_SECRET, "client-secret");
  assert.equal(result.env.GROWTH_GOOGLE_REFRESH_TOKEN, "refresh");
  assert.equal(result.env.GROWTH_BING_API_KEY, undefined);
  assert.equal(result.env.STRIPE_SECRET_KEY, undefined);
  assert.equal(calls.filter(args => args[0] === "secrets").length, 2);
  assert.ok(!calls.flat().includes("stripe"));
  assert.throws(() => loadCloudRunProviderConfig(() => JSON.stringify({status:{traffic:[{percent:50,revisionName:"threadsworks-one"},{percent:50,revisionName:"threadsworks-two"}]}})), /single production revision/);
});

test("Cloud Run config loader refuses cross-project secret references", () => {
  assert.throws(() => loadCloudRunProviderConfig(args => {
    if (args[1] === "services") return JSON.stringify({status:{traffic:[{percent:100,revisionName:"threadsworks-live"}]}});
    return JSON.stringify({spec:{containers:[{env:[{name:"GROWTH_GOOGLE_CLIENT_SECRET",valueFrom:{secretKeyRef:{name:"projects/other-project/secrets/client",key:"latest"}}}]}]}});
  }), /Secret project/);
});

test("provider smoke reports only statuses and inspection counts, uses real read implementation", async () => {
  let inspected = 0;
  const env = {
    GROWTH_GOOGLE_CLIENT_ID: "test-client-id", GROWTH_GOOGLE_CLIENT_SECRET: "test-secret", GROWTH_GOOGLE_REFRESH_TOKEN: "test-refresh",
    GROWTH_GA4_PROPERTY_ID: "123", GROWTH_BING_API_KEY: "test-bing",
    GROWTH_ARTICLE_URLS: Array.from({length:9},(_,i)=>"https://threadsworks.com/blog/a-"+i).join(","),
  };
  const result = await runGrowthIntelligenceProviderSmoke(env, async (url, init) => {
    const host = new URL(String(url)).hostname;
    assert.equal(init?.redirect, "error");
    const data = (value:unknown) => new Response(JSON.stringify(value));
    if (host === "oauth2.googleapis.com") return data({access_token:"private-access-token"});
    if (host === "ssl.bing.com") return data({d:[{Query:"private-query",Clicks:5}]});
    if (host === "analyticsdata.googleapis.com") return data({rows:[],rowCount:0});
    if (host === "searchconsole.googleapis.com") return data({inspectionResult:{indexStatusResult:{verdict: ++inspected===1?"FAIL":"PASS"}}});
    if (String(url).includes("searchAnalytics")) return data({rows:[{clicks:2,impressions:10}]});
    if (String(url).includes("/channels")) return data({items:[{id:"UCLWcSIGhrCwcXtS5aiq2YnA",statistics:{viewCount:"1000"}}]});
    throw new Error("Unexpected endpoint");
  });
  assert.equal(result.providerReadPass, true);
  assert.deepEqual(result.articleInspections, {expected:9,inspected:9,indexed:8,needsReview:1});
  assert.equal(Object.values(result.providers).every(p=>p.status==="ok"), true);
  assert.doesNotMatch(JSON.stringify(result), /test-secret|test-bing|private-query|private-access-token|UCLWcSIG|https:\/\/threadsworks/);
  const unavailable = await runGrowthIntelligenceProviderSmoke({}, async () => { throw new Error("Should not call provider"); });
  assert.equal(unavailable.providerReadPass, false);
  assert.equal(unavailable.articleInspections.inspected, 0);
});
