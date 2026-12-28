import {test} from "node:test";
import assert from "node:assert/strict";
import {configuredArticleUrls,inspectMarketingArticles} from "../server/growthIntelligenceIndexing";
import {readBingQueryStats} from "../server/growthIntelligenceBing";
test("article inspection only accepts configured first-party blog URLs",()=>{
  const valid="https://threadsworks.com/blog/example";
  assert.deepEqual(configuredArticleUrls([valid,valid,"https://evil.example/blog/example","https://threadsworks.com/blog/example?x=1","https://threadsworks.com/account"].join(",")),[valid]);
  assert.equal(configuredArticleUrls(Array.from({length:12},(_,i)=>"https://threadsworks.com/blog/article-"+i).join(",")).length,9);
});
test("indexing reports failed URLs without aborting remaining inspections",async()=>{
  let calls=0;
  const results=await inspectMarketingArticles("token",["https://threadsworks.com/blog/a","https://threadsworks.com/blog/b"],async()=>{
    if(++calls===1)return new Response("",{status:403});
    return new Response(JSON.stringify({inspectionResult:{indexStatusResult:{verdict:"PASS"}}}));
  });
  assert.equal(results[0].status,"unavailable");
  assert.equal(results[1].verdict,"PASS");
});
test("Bing errors do not disclose credentials",async()=>{
  await assert.rejects(readBingQueryStats("private-key",async()=>{throw new Error("private-key");}),{message:"Bing Webmaster data unavailable"});
});
