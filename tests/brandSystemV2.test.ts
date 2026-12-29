import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as UI from "../src/components/ui";

function readRepo(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

test("Brand System V2: signature colors, dark/light tokens, 4 gradients, 10 textures, and reduced-motion rules exist in src/index.css", () => {
  const css = readRepo("src/index.css");

  // Signature palette & refined dark/light base tokens
  for (const token of [
    "#635bff",
    "#4f46e5",
    "#8b5cf6",
    "#3b82f6",
    "#22d3ee",
    "#080a10",
    "#10131c",
    "#f8fafc",
    "#f8f9fc",
    "#111827"
  ]) {
    assert.ok(css.toLowerCase().includes(token), `Missing color token ${token} in src/index.css`);
  }

  // Typography
  assert.ok(css.includes("Plus Jakarta Sans"), "Display font Plus Jakarta Sans required");
  assert.ok(css.includes("Inter"), "Body font Inter required");

  // 4 Signature gradients
  for (const grad of [
    ".tw-gradient-signature",
    ".tw-gradient-ai",
    ".tw-gradient-pro",
    ".tw-gradient-creative"
  ]) {
    assert.ok(css.includes(grad), `Missing gradient utility ${grad}`);
  }

  // 10 Lightweight materials & textures
  for (const mat of [
    ".tw-surface-matte",
    ".tw-texture-grain",
    ".tw-texture-grid",
    ".tw-texture-dots",
    ".tw-surface-glass",
    ".tw-surface-mesh",
    ".tw-surface-elevated",
    ".tw-surface-satin",
    ".tw-surface-ai",
    ".tw-surface-editorial"
  ]) {
    assert.ok(css.includes(mat), `Missing material/texture utility ${mat}`);
  }

  // Accessibility & mobile safeguards
  assert.ok(css.includes("prefers-reduced-motion: reduce"), "Reduced motion media query required");
  assert.ok(css.includes("font-size: 16px"), "Mobile 16px input anti-zoom safeguard required");
});

test("Brand System V2: index.html loads Plus Jakarta Sans + Inter and prevents theme FOUC", () => {
  const html = readRepo("index.html");
  assert.ok(html.includes("Plus+Jakarta+Sans"), "index.html must load Plus Jakarta Sans");
  assert.ok(html.includes("Inter"), "index.html must load Inter");
  assert.ok(html.includes("threadsworks-theme"), "index.html must include anti-flash theme script");
});

test("Brand System V2: shared UI component library exports all core primitives", () => {
  assert.equal(typeof UI.Button, "object"); // forwardRef
  assert.equal(typeof UI.Card, "function");
  assert.equal(typeof UI.Badge, "function");
  assert.equal(typeof UI.Input, "object"); // forwardRef
  assert.equal(typeof UI.Textarea, "object"); // forwardRef
  assert.equal(typeof UI.FieldLabel, "function");
  assert.equal(typeof UI.FieldError, "function");
  assert.equal(typeof UI.Skeleton, "function");
  assert.equal(typeof UI.EmptyStateCard, "function");
});

test("Brand System V2: Homepage & TopNav preserve canonical contracts and workflow clarity", () => {
  const home = readRepo("src/components/contentpaysus/ContentPaysUsHome.tsx");
  assert.ok(home.includes("hero-get-started-cta"));
  assert.ok(home.includes("hero-start-pro-trial-cta"));
  assert.ok(home.includes("tw-surface-mesh"));
  assert.ok(home.includes("tw-surface-satin"));
  for (const step of ["Idea", "Create", "Organize", "Schedule", "Publish", "Improve"]) {
    assert.ok(home.includes(step), `Homepage workflow strip should include ${step}`);
  }

  const topNav = readRepo("src/components/TopNav.tsx");
  assert.ok(topNav.includes("<span>App Hub</span>"), "TopNav must preserve literal <span>App Hub</span>");
  assert.ok(topNav.includes("tw-surface-glass"), "TopNav should use Brand System V2 frosted glass");
});
