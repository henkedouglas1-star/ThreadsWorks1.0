import "./setupDom";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { auth } from "../src/firebase";
import ConnectIntegrationsPage from "../src/components/connect/ConnectIntegrationsPage";

test("connect restores the pending request after sign-in and requires explicit native consent", async (t) => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  await auth.authStateReady();
  let notify: (user: any) => void;
  let current: any = null;
  const original = Object.getOwnPropertyDescriptor(auth, "currentUser");
  Object.defineProperty(auth, "currentUser", { configurable: true, get: () => current });
  t.mock.method(auth, "onAuthStateChanged", (cb: typeof notify) => {
    notify = cb;
    return () => {};
  });
  const requests: string[] = [];
  const approvals: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push(url);
    const authenticated = new Headers(init.headers).get("Authorization") === "Bearer restored";
    if (url === "/api/mcp/oauth/approve") {
      approvals.push(JSON.parse(String(init.body)));
      return Response.json({ redirectUrl: "#callback-from-server" });
    }
    return Response.json({
      enabled: true, authenticated, connections: [], activity: [],
      pendingRequest: authenticated && url.endsWith("=req_test") ? {
        requestId: "req_test", clientName: "ChatGPT", scopes: ["schedule:write", "schedule:native"],
      } : null,
    });
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (original) Object.defineProperty(auth, "currentUser", original);
    else Reflect.deleteProperty(auth, "currentUser");
  });
  const button = (label: string) => {
    const found = Array.from(container.querySelectorAll("button")).find(b => b.textContent?.includes(label));
    assert.ok(found, label);
    return found;
  };
  const click = async (el: HTMLElement) => act(async () => { el.click(); });
  const session = async (user: any) => act(async () => { current = user; notify(user); });
  window.history.replaceState(null, "", "/connect?oauth_request=req_test");
  await act(async () => root.render(React.createElement(ConnectIntegrationsPage, {
    onNavigate: () => assert.fail("must stay on the review page"),
  })));
  assert.equal(requests.length, 0);
  await session(null);
  assert.doesNotMatch(container.textContent!, /Back to Workspace|Ready to Connect|Approve & Connect/);
  await click(button("Sign in to continue"));
  assert.ok(container.querySelector("#auth-card"));
  assert.equal(window.location.search, "?oauth_request=req_test");
  await session({ uid: "owner", getIdToken: async () => "restored" });
  assert.deepEqual(requests, Array(2).fill("/api/mcp/status?oauth_request=req_test"));
  const [write, native] = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  assert.ok(write.checked && !native.checked);
  await click(native);
  assert.ok(native.checked);
  await click(write);
  assert.ok(native.disabled && !native.checked);
  await click(write);
  assert.ok(!native.checked);
  await click(native);
  assert.equal(approvals.length, 0);
  await click(button("Approve & Connect"));
  assert.equal(window.location.hash, "#callback-from-server");
  assert.deepEqual(approvals, [{ requestId: "req_test", approvedScopes: ["schedule:write", "schedule:native"] }]);
  await act(async () => {
    window.history.replaceState(null, "", "/connect?oauth_request=expired");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  assert.match(container.textContent!, /expired or is unavailable/);
  assert.doesNotMatch(container.textContent!, /Approve & Connect|Ready to Connect/);
});
