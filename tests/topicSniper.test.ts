import test from "node:test";
import assert from "node:assert/strict";
import {parseTopicSearches} from "../server/topicSniper";
const items = Array.from({length:10}, (_,i)=>({query:"need creator tool "+i,intent:"solution_seeking",reason:"Find expressed demand"}));
test("TopicSniper validates ten distinct search suggestions",()=>assert.equal(parseTopicSearches(JSON.stringify(items)).length,10));
test("TopicSniper rejects duplicates, malformed and URL suggestions",()=>{
  assert.throws(()=>parseTopicSearches(JSON.stringify(Array(10).fill(items[0]))));
  assert.throws(()=>parseTopicSearches(JSON.stringify([{...items[0],query:"https://example.com"},...items.slice(1)])));
  assert.throws(()=>parseTopicSearches("{}"));
});
