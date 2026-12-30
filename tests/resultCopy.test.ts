import "./setupDom";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import CopyableResult, { ResultCopyButton } from "../src/components/CopyableResult";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("Generated results copy exact text independently, retain edits and report denial without false success", async () => {
  const target = document.createElement("div");
  const root = createRoot(target);
  const saved = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const writes: string[] = [];
  const draft = "  Prefix\n\n**draft**  🏔️\n";
  let denied = false, events = 0;
  const clipboard = { writeText: async (text: string) => {
    if (denied) throw new Error("denied");
    writes.push(text);
  }};
  const render = (text: string) => act(async () => root.render(React.createElement(React.Fragment, null,
    React.createElement(CopyableResult, { text: draft, title: "Part 1", onEdit: () => {} }),
    React.createElement(ResultCopyButton, { text, onCopied: () => { events++; }}))));
  const buttons = () => [...target.querySelectorAll("button")];
  try {
    Object.defineProperty(navigator, "clipboard", {value: clipboard, configurable: true});
    await render("other");
    await act(async () => buttons()[1].click());
    assert.deepEqual(writes, [draft]);
    assert.equal(buttons()[1].textContent, "Copied");
    assert.equal(buttons()[2].textContent, "Copy");
    await act(async () => buttons()[0].click());
    assert.equal(target.querySelector("textarea")?.value, draft);
    denied = true;
    await act(async () => buttons()[2].click());
    assert.match(target.querySelector('[role="alert"]')?.textContent || "", /manually/);
    assert.equal(buttons()[2].textContent, "Copy");
    assert.equal(events, 0);
    denied = false;
    await act(async () => buttons()[2].click());
    assert.equal(events, 1);
    assert.equal(target.querySelector('[role="alert"]'), null);
    assert.deepEqual(writes, [draft, "other"]);
    await render("   ");
    assert.equal(buttons()[2].disabled, true);
    assert.equal(buttons()[2].textContent, "Copy");
    let resolve!: () => void;
    clipboard.writeText = () => new Promise<void>(r => { resolve = r; });
    await render("original");
    await act(async () => buttons()[2].click());
    assert.equal(buttons()[2].disabled, true);
    await render("replacement");
    await act(async () => resolve());
    assert.equal(buttons()[2].textContent, "Copy");
    assert.equal(events, 1);
  } finally {
    await act(async () => root.unmount());
    if (saved) Object.defineProperty(navigator,"clipboard",saved);
    else Reflect.deleteProperty(navigator,"clipboard");
  }
});
