import {test} from "node:test";
import assert from "node:assert/strict";
import {parseContent,exportContent,contentKey} from "../src/utils/contentPortability";
test("CSV and JSON preserve multipart text",()=>{const posts=[{title:"Example",parts:['Hello, "world"\nNext line',"Second part"]}];for(const f of ["csv","json"] as const) assert.deepEqual(parseContent(exportContent(posts,f),f),posts);});
test("plain CSV and paste",()=>{assert.deepEqual(parseContent('title,content\r\nA,"line 1\nline 2"',"csv")[0].parts,["line 1\nline 2"]);assert.equal(parseContent("First\n---\nSecond","paste").length,2);});
test("reject invalid content",()=>{assert.throws(()=>parseContent(JSON.stringify([{parts:["a".repeat(501)]}]),"json"));assert.throws(()=>parseContent('[{"parts":[]}]',"json"));assert.throws(()=>parseContent('content\n"unclosed',"csv"));});
test("duplicate keys normalize line endings",()=>assert.equal(contentKey([" a\r\nb "]),contentKey(["a\nb"])));
