#!/usr/bin/env node
/**
 * Reusable Headless Browser Responsive Layout Audit for ThreadsWorks & ContentPaysUs.
 *
 * Verifies real Chromium DOM geometry across 7 canonical viewports:
 *   320px, 375px, 390px, 430px, 768px, 1024px, 1440px
 * across 3 membership states (Free Plan, Pro Active, Founder Access)
 * and 2 themes (light, dark) against the compiled production CSS bundle.
 *
 * Checks:
 *  - Zero horizontal document overflow (`scrollWidth <= innerWidth`)
 *  - Zero App Hub header, global TopNav, and StoreWorks MarketplaceShell overflow
 *  - Zero bounding-box overlap between brand, utility actions, and membership badges
 *  - Mobile (<768px): Row 1 (brand + theme/settings) and Row 2 (membership badges) strictly separated
 *  - Desktop (>=768px): Single-row aligned header preserved
 *  - Search input placeholder fits without clipping; mobile placeholder is "Search apps or goals"
 *  - All primary controls visible and clickable (>=30px touch/button bounds)
 *
 * Usage:
 *   npm run build && npm run test:layout
 *   # or: npx tsx scripts/verify-responsive-layout.ts [--chrome /path/to/chrome]
 */
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppHubLauncher } from "../src/components/apphub/AppHubLauncher";
import TopNav from "../src/components/TopNav";
import { MarketplaceShell } from "../src/components/storeworks/MarketplaceShell";
import { ThemeProvider } from "../src/context/ThemeContext";
import { ThreadsConnectionProvider } from "../src/context/ThreadsConnectionContext";
import { createDefaultAppHubPreferences } from "../src/lib/appHubPreferences";

export const AUDIT_VIEWPORT_WIDTHS = [320, 375, 390, 430, 768, 1024, 1440] as const;
export const AUDIT_THEMES = ["light", "dark"] as const;
export const AUDIT_MEMBERSHIP_STATES = [
  {
    key: "free",
    expectedLabel: "Free Plan",
    subscriptionStatus: "free",
    entitlements: {
      userId: "audit-free-user",
      activePlanIds: [] as string[],
      accessibleAppIds: [] as string[],
      isOwner: false,
      isBundleSubscriber: false,
      isClubSubscriber: false,
      isProSubscriber: false,
      mode: "free" as const
    }
  },
  {
    key: "pro",
    expectedLabel: "Pro Active",
    subscriptionStatus: "active",
    entitlements: {
      userId: "audit-pro-user",
      activePlanIds: ["threadsworks_pro"],
      accessibleAppIds: ["threadsworks"],
      isOwner: false,
      isBundleSubscriber: false,
      isClubSubscriber: false,
      isProSubscriber: true,
      mode: "live" as const
    }
  },
  {
    key: "founder",
    expectedLabel: "Founder Access",
    subscriptionStatus: "active",
    entitlements: {
      userId: "audit-founder-user",
      activePlanIds: ["owner"],
      accessibleAppIds: [] as string[],
      isOwner: true,
      isBundleSubscriber: false,
      isClubSubscriber: false,
      isProSubscriber: true,
      mode: "live" as const
    }
  }
] as const;

function resolveChromeBinary(): string {
  const argIdx = process.argv.indexOf("--chrome");
  if (argIdx >= 0 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1];
  }
  if (process.env.CHROME_BIN) {
    return process.env.CHROME_BIN;
  }
  for (const candidate of [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync("which", ["google-chrome"], { encoding: "utf8" }).trim();
  } catch {
    throw new Error(
      "Headless Chrome/Chromium binary not found. Set CHROME_BIN or pass --chrome /path/to/chrome."
    );
  }
}

function loadBuiltCss(repoRoot: string): string {
  const assetsDir = path.join(repoRoot, "dist", "assets");
  if (!fs.existsSync(assetsDir)) {
    throw new Error("dist/assets not found. Run `npm run build` before `npm run test:layout`.");
  }
  const cssFile = fs.readdirSync(assetsDir).find((f) => f.startsWith("index-") && f.endsWith(".css"));
  if (!cssFile) {
    throw new Error("Built index-*.css bundle not found in dist/assets. Run `npm run build` first.");
  }
  return fs.readFileSync(path.join(assetsDir, cssFile), "utf8");
}

function renderAuditHtml(
  builtCss: string,
  state: (typeof AUDIT_MEMBERSHIP_STATES)[number],
  theme: (typeof AUDIT_THEMES)[number],
  width: number,
  surface: "apphub" | "marketplace"
): string {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k === "threadsworks_theme" ? theme : null),
    setItem: () => {},
    removeItem: () => {}
  };

  if (surface === "marketplace") {
    const mpHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(MarketplaceShell, {
          activeSection: "discover",
          user: null,
          myCreatorId: "audit-creator-1",
          myCreatorName: "Douglas Henke",
          onNavigate: () => {},
          onRequestSignIn: () => {},
          children: React.createElement("div", { className: "p-4 text-sm" }, "StoreWorks Audit Content")
        })
      )
    );
    return `<!doctype html>
<html lang="en" class="${theme}" data-theme="${theme}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><style>${builtCss}</style></head>
<body class="bg-bg-app text-text-primary ${theme}" style="margin:0;">${mpHtml}</body>
</html>`;
  }

  const placeholder =
    width >= 1024
      ? 'Search apps or goals (e.g. "Create a product")'
      : "Search apps or goals";

  const topNavHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        ThreadsConnectionProvider,
        null,
        React.createElement(TopNav, {
          activeTab: "apps",
          setActiveTab: () => {},
          userEmail: "founder@threadsworks.com",
          subscriptionStatus: state.subscriptionStatus,
          profile: null
        })
      )
    )
  );

  let launcherHtml = renderToStaticMarkup(
    React.createElement(AppHubLauncher, {
      entitlements: state.entitlements as any,
      subscriptionStatus: state.subscriptionStatus,
      activeProjectsCount: 3,
      preferences: createDefaultAppHubPreferences(),
      onLaunchEntry: () => {},
      onOpenFirstSaleEngine: () => {},
      onOpenMemberships: () => {},
      onOpenSettings: () => {},
      onToggleFavorite: () => {},
      onToggleSection: () => {}
    })
  );

  launcherHtml = launcherHtml.replace(
    'placeholder="Search apps or goals"',
    `placeholder="${placeholder.replace(/"/g, "&quot;")}"`
  );

  return `<!doctype html>
<html lang="en" class="${theme}" data-theme="${theme}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${builtCss}</style>
</head>
<body class="bg-bg-app text-text-primary ${theme}" style="margin:0;">
  <div class="flex min-h-screen flex-col bg-bg-app text-text-primary ${theme}">
    ${topNavHtml}
    <main class="flex-1 overflow-y-auto px-4 pt-6 pb-8 md:px-8 lg:px-10">
      <div class="max-w-7xl mx-auto space-y-6">
        ${launcherHtml}
      </div>
    </main>
  </div>
</body>
</html>`;
}

export async function runResponsiveLayoutAudit(repoRoot = process.cwd()) {
  const builtCss = loadBuiltCss(repoRoot);
  const chromeBin = resolveChromeBinary();
  const debugPort = 9230 + Math.floor(Math.random() * 500);

  const server = http.createServer((req, res) => {
    const u = new URL(req.url || "/", "http://127.0.0.1");
    const stateKey = u.searchParams.get("state") || "founder";
    const theme = (u.searchParams.get("theme") === "dark" ? "dark" : "light") as "light" | "dark";
    const width = Number(u.searchParams.get("w") || "375");
    const surface = u.searchParams.get("surface") === "marketplace" ? "marketplace" : "apphub";
    const state =
      AUDIT_MEMBERSHIP_STATES.find((s) => s.key === stateKey) || AUDIT_MEMBERSHIP_STATES[2];
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderAuditHtml(builtCss, state, theme, width, surface));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  const profileDir = fs.mkdtempSync(path.join(tmpdir(), "threadsworks-layout-"));
  const chrome = spawn(
    chromeBin,
    [
      "--headless=new",
      `--user-data-dir=${profileDir}`,
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${debugPort}`,
      "about:blank"
    ],
    { stdio: ["ignore", "ignore", "inherit"] }
  );

  chrome.once("close", () => {
    void fs.promises.rm(profileDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  });

  let wsUrl: string | null = null;
  for (let i = 0; i < 200 && chrome.exitCode === null && chrome.signalCode === null; i++) {
    try {
      const payload = await new Promise<string>((resolve, reject) => {
        const request = http.get(`http://127.0.0.1:${debugPort}/json/list`, (response) => {
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => { body += chunk; });
          response.on("end", () => resolve(body));
          response.on("error", reject);
        });
        request.setTimeout(1000, () => request.destroy(new Error("CDP discovery timed out")));
        request.on("error", reject);
      });
      const list = JSON.parse(payload) as Array<{ type?: string; webSocketDebuggerUrl?: string }>;
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // wait for CDP startup
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  if (!wsUrl) {
    chrome.kill();
    server.close();
    throw new Error("Headless Chrome DevTools Protocol did not become ready.");
  }

  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (err) => reject(err));
  });

  let msgId = 1;
  const pending = new Map<number, { resolve: (val: any) => void; reject: (err: Error) => void }>();
  ws.addEventListener("message", (ev) => {
    const data = JSON.parse(ev.data.toString());
    if (data.id && pending.has(data.id)) {
      const entry = pending.get(data.id)!;
      pending.delete(data.id);
      if (data.error) entry.reject(new Error(data.error.message));
      else entry.resolve(data.result);
    }
  });

  const cdp = (method: string, params: Record<string, unknown> = {}) => {
    const id = msgId++;
    return new Promise<any>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };

  await cdp("Page.enable");
  await cdp("Runtime.enable");

  async function navigateAndWait(url: string) {
    const navigation = await cdp("Page.navigate", { url });
    if (navigation.errorText) throw new Error(navigation.errorText);
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const ready = await cdp("Runtime.evaluate", {
        expression: `location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`,
        returnByValue: true
      });
      if (ready.result.value === true) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Layout audit page did not finish loading: ${url}`);
  }

  const failures: Array<Record<string, unknown>> = [];
  let checked = 0;

  try {
    for (const width of AUDIT_VIEWPORT_WIDTHS) {
      await cdp("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 2,
        mobile: width < 768
      });

      for (const theme of AUDIT_THEMES) {
        // 1. Audit App Hub + Global TopNav across all 3 membership states
        for (const state of AUDIT_MEMBERSHIP_STATES) {
          const url = `http://127.0.0.1:${port}/?surface=apphub&state=${state.key}&theme=${theme}&w=${width}`;
          await navigateAndWait(url);

          const evalRes = await cdp("Runtime.evaluate", {
            returnByValue: true,
            expression: `(() => {
              const rect = (el) => {
                if (!el) return null;
                const r = el.getBoundingClientRect();
                return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
              };
              const overlaps = (a, b) => {
                if (!a || !b) return false;
                const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                return xOverlap > 1 && yOverlap > 1;
              };

              const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
              const appHeader = document.querySelector('[data-testid="apphub-header"]');
              const brand = document.querySelector('[data-testid="apphub-header-brand"]');
              const actions = document.querySelector('[data-testid="apphub-header-actions"]');
              const badges = document.querySelector('[data-testid="apphub-header-badges"]');
              const badgeBtn = document.getElementById('apphub-membership-badge');
              const themeBtn = document.getElementById('apphub-theme-toggle');
              const settingsBtn = document.getElementById('apphub-settings-btn');
              const searchInput = document.getElementById('apphub-search-input');
              const topNav = document.querySelector('[data-testid="global-topnav-header"]');
              const topNavBrand = topNav?.querySelector('[data-testid="topnav-brand"]');
              const topNavControls = topNav?.querySelector('[data-testid="topnav-controls"]');

              const bR = rect(brand);
              const aR = rect(actions);
              const gR = rect(badges);
              const tR = rect(themeBtn);
              const sR = rect(settingsBtn);
              const mR = rect(badgeBtn);
              const topLogoR = rect(topNavBrand);
              const topRightR = rect(topNavControls);

              let placeholderFits = true;
              let placeholderWidth = 0;
              let inputInnerWidth = 0;
              if (searchInput) {
                const cs = getComputedStyle(searchInput);
                const sRect = searchInput.getBoundingClientRect();
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                ctx.font = cs.font || (cs.fontSize + ' ' + cs.fontFamily);
                placeholderWidth = ctx.measureText(searchInput.placeholder || '').width;
                inputInnerWidth =
                  sRect.width -
                  parseFloat(cs.paddingLeft) -
                  parseFloat(cs.paddingRight) -
                  parseFloat(cs.borderLeftWidth) -
                  parseFloat(cs.borderRightWidth);
                placeholderFits = placeholderWidth <= inputInnerWidth + 2;
              }

              const appHeaderCard = appHeader?.closest('header');
              const headerOverflow = appHeaderCard ? appHeaderCard.scrollWidth > appHeaderCard.clientWidth + 1 : true;
              const topNavOverflow = topNav ? topNav.scrollWidth > topNav.clientWidth + 1 : true;
              const isMobile = window.innerWidth < 768;
              const row1Aligned = bR && aR && Math.abs((bR.top + bR.height/2) - (aR.top + aR.height/2)) < 16;
              const badgesOnRow2Mobile = !isMobile || (gR && bR && aR && gR.top >= Math.max(bR.bottom, aR.bottom) - 1);
              const singleRowDesktop = isMobile || (bR && gR && aR && Math.abs((bR.top + bR.height/2) - (gR.top + gR.height/2)) < 16 && bR.right <= gR.left + 1 && gR.right <= aR.left + 1);

              return {
                width: window.innerWidth,
                docScrollWidth: document.documentElement.scrollWidth,
                docOverflow,
                headerOverflow,
                topNavOverflow,
                brandActionsOverlap: overlaps(bR, aR),
                brandBadgesOverlap: overlaps(bR, gR),
                actionsBadgesOverlap: overlaps(aR, gR),
                topNavOverlap: overlaps(topLogoR, topRightR),
                row1Aligned,
                badgesOnRow2Mobile,
                singleRowDesktop,
                placeholder: searchInput?.placeholder || '',
                placeholderFits,
                placeholderWidth: Math.round(placeholderWidth),
                inputInnerWidth: Math.round(inputInnerWidth),
                badgeText: badgeBtn?.textContent?.trim() || '',
                themeBtnVisible: Boolean(tR && tR.width >= 32 && tR.height >= 32),
                settingsBtnVisible: Boolean(sR && sR.width >= 32 && sR.height >= 32),
                badgeVisible: Boolean(mR && mR.width > 40 && mR.height >= 30)
              };
            })()`
          });

          const m = evalRes.result.value;
          checked++;
          const errs: string[] = [];
          if (m.docOverflow) errs.push(`docOverflow(${m.docScrollWidth}>${m.width})`);
          if (m.headerOverflow) errs.push("appHubHeaderOverflow");
          if (m.topNavOverflow) errs.push("topNavOverflow");
          if (m.brandActionsOverlap) errs.push("brandActionsOverlap");
          if (m.brandBadgesOverlap) errs.push("brandBadgesOverlap");
          if (m.actionsBadgesOverlap) errs.push("actionsBadgesOverlap");
          if (m.topNavOverlap) errs.push("topNavBrandControlsOverlap");
          if (!m.row1Aligned) errs.push("row1NotAligned");
          if (!m.badgesOnRow2Mobile) errs.push("badgesNotOnRow2Mobile");
          if (!m.singleRowDesktop) errs.push("desktopNotSingleRow");
          if (!m.placeholderFits) errs.push(`placeholderClipped(${m.placeholderWidth}>${m.inputInnerWidth})`);
          if (width < 768 && m.placeholder !== "Search apps or goals") errs.push(`wrongMobilePlaceholder(${m.placeholder})`);
          if (m.badgeText !== state.expectedLabel) errs.push(`wrongBadge(${m.badgeText})`);
          if (!m.themeBtnVisible || !m.settingsBtnVisible || !m.badgeVisible) errs.push("controlsNotVisible");

          if (errs.length > 0) {
            failures.push({ surface: "apphub", width, theme, state: state.key, errs, m });
          }
        }

        // 2. Audit StoreWorks MarketplaceShell header overflow & unclipped Publish & Import nav across all widths & themes
        const mpUrl = `http://127.0.0.1:${port}/?surface=marketplace&theme=${theme}&w=${width}`;
        await navigateAndWait(mpUrl);
        const mpEval = await cdp("Runtime.evaluate", {
          returnByValue: true,
          expression: `(() => {
            const header = document.querySelector('header');
            const subnav = document.querySelector('[data-testid="marketplace-subnav"]');
            const publishBtn = document.querySelector('[data-testid="marketplace-nav-publish"]');
            const navLinks = Array.from(subnav ? subnav.querySelectorAll('a') : []);
            const clippedLinks = navLinks
              .map((el) => {
                const r = el.getBoundingClientRect();
                return {
                  text: (el.textContent || '').trim(),
                  left: Math.round(r.left),
                  right: Math.round(r.right),
                  width: Math.round(r.width),
                  clipped: r.right > window.innerWidth + 1 || r.left < -1 || r.width < 20
                };
              })
              .filter((x) => x.clipped);
            const pubRect = publishBtn ? publishBtn.getBoundingClientRect() : null;
            return {
              width: window.innerWidth,
              docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
              headerOverflow: header ? header.scrollWidth > header.clientWidth + 1 : true,
              subnavOverflow: subnav ? subnav.scrollWidth > subnav.clientWidth + 1 : true,
              publishVisible: Boolean(pubRect && pubRect.width >= 60 && pubRect.right <= window.innerWidth + 1),
              clippedLinks
            };
          })()`
        });
        checked++;
        const mp = mpEval.result.value;
        const mpErrs: string[] = [];
        if (mp.docOverflow) mpErrs.push("marketplaceDocOverflow");
        if (mp.headerOverflow) mpErrs.push("marketplaceHeaderOverflow");
        if (mp.subnavOverflow) mpErrs.push("marketplaceSubnavOverflow");
        if (!mp.publishVisible) mpErrs.push("publishAndImportClipped");
        if (mp.clippedLinks && mp.clippedLinks.length > 0) {
          mpErrs.push(`clippedNavLinks(${mp.clippedLinks.map((c: any) => c.text).join(",")})`);
        }
        if (mpErrs.length > 0) {
          failures.push({ surface: "marketplace", width, theme, errs: mpErrs, mp });
        }
      }
    }
  } finally {
    ws.close();
    chrome.kill();
    server.close();
  }

  return { checked, passed: checked - failures.length, failed: failures.length, failures };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]).endsWith("verify-responsive-layout.ts");

if (isDirectRun) {
  runResponsiveLayoutAudit()
    .then((summary) => {
      console.log(
        `RESPONSIVE_LAYOUT_AUDIT: checked=${summary.checked} passed=${summary.passed} failed=${summary.failed}`
      );
      if (summary.failed > 0) {
        console.error(JSON.stringify(summary.failures, null, 2));
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error("[verify-responsive-layout] Audit failed:", err);
      process.exit(1);
    });
}
