import { test } from "node:test";
import assert from "node:assert/strict";
import { isStandaloneWebApp } from "../src/lib/standaloneAuth";
const view = (matches: boolean) => ({matchMedia: () => ({matches}) as MediaQueryList});
test("recognizes iOS home-screen apps and standard standalone display mode", () => {
  assert.equal(isStandaloneWebApp(view(false), {standalone:true} as Navigator & {standalone:boolean}),true);
  assert.equal(isStandaloneWebApp(view(true), {} as Navigator),true);
});
test("ordinary browsers and unavailable media queries do not activate standalone fallback", () => {
  assert.equal(isStandaloneWebApp(view(false), {} as Navigator),false);
  assert.equal(isStandaloneWebApp({matchMedia:()=>{throw new Error("unavailable");}}, {} as Navigator),false);
});
