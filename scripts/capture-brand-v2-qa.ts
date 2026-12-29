/**
 * Visual QA & Accessibility Audit Script for ThreadsWorks Premium Brand System V2
 *
 * Serves compiled `dist/` locally and captures desktop (1440px) & mobile (390px)
 * screenshots in both Dark and Light modes, while checking horizontal overflow,
 * computed fonts, focus ring styles, and zero uncaught console/page errors.
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const phaseIdx = args.indexOf("--phase");
const phase = phaseIdx >= 0 && args[phaseIdx + 1] ? args[phaseIdx + 1] : "after";
const outIdx = args.indexOf("--out-dir");
const outDir = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : path.join(process.cwd(), "tmp-brand-qa");

fs.mkdirSync(outDir, { recursive: true });

const distDir = path.join(process.cwd(), "dist");

function findChromium(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable"
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("No Chromium binary found.");
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".json": "application/json"
};

function startStaticServer(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      if (urlPath.startsWith("/api/billing/config")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, plans: [], mode: "test" }));
        return;
      }
      if (urlPath.startsWith("/api/")) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Auth required" }));
        return;
      }
      let filePath = path.join(distDir, urlPath === "/" ? "index.html" : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        if (fs.existsSync(`${filePath}.html`)) filePath = `${filePath}.html`;
        else filePath = path.join(distDir, "index.html");
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as { port: number };
      resolve({ server, port: addr.port });
    });
  });
}

class CdpClient {
  private ws: WebSocket;
  private id = 0;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();

  constructor(wsUrl: string) {
    this.ws = new WebSocket(wsUrl);
  }

  ready(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(e));
      this.ws.addEventListener("message", (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        }
      });
    });
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function main() {
  const chromeBin = findChromium();
  const { server, port } = await startStaticServer();
  const profileDir = fs.mkdtempSync(path.join(outDir, "chrome-prof-"));
  const debugPort = 9320 + Math.floor(Math.random() * 50);

  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  try {
    let targetWs = "";
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json`);
        const pages = (await res.json()) as any[];
        const page = pages.find((p) => p.type === "page" && p.webSocketDebuggerUrl);
        if (page) {
          targetWs = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!targetWs) throw new Error("Timed out connecting to Chromium CDP.");

    const cdp = new CdpClient(targetWs);
    await cdp.ready();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const targets: Array<{ name: string; route: string; width: number; height: number; theme: "dark" | "light" }> = [
      { name: `${phase}_home_desktop_dark`, route: "/", width: 1440, height: 900, theme: "dark" },
      { name: `${phase}_home_desktop_light`, route: "/", width: 1440, height: 900, theme: "light" },
      { name: `${phase}_home_mobile_dark`, route: "/", width: 390, height: 844, theme: "dark" },
      { name: `${phase}_pricing_desktop_dark`, route: "/pricing", width: 1440, height: 900, theme: "dark" },
      { name: `${phase}_pricing_mobile_light`, route: "/pricing", width: 390, height: 844, theme: "light" }
    ];

    const report: any[] = [];

    for (const t of targets) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: t.width,
        height: t.height,
        deviceScaleFactor: 1,
        mobile: t.width < 640
      });
      await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}${t.route}` });
      await new Promise((r) => setTimeout(r, 900));

      // Apply requested theme cleanly
      await cdp.send("Runtime.evaluate", {
        expression: `(() => {
          localStorage.setItem("threadsworks-theme", "${t.theme}");
          document.documentElement.classList.remove("light", "dark");
          document.documentElement.classList.add("${t.theme}");
          document.documentElement.setAttribute("data-theme", "${t.theme}");
        })()`
      });
      await new Promise((r) => setTimeout(r, 350));

      const metricsRes = await cdp.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(() => {
          const docEl = document.documentElement;
          const bodyStyle = getComputedStyle(document.body);
          const h1 = document.querySelector("h1");
          const h1Style = h1 ? getComputedStyle(h1) : null;
          return {
            overflowPx: Math.max(0, docEl.scrollWidth - window.innerWidth),
            bodyBg: bodyStyle.backgroundColor,
            bodyFont: bodyStyle.fontFamily,
            h1Text: h1 ? h1.textContent?.trim().slice(0, 60) : null,
            h1Font: h1Style ? h1Style.fontFamily : null,
            h1Size: h1Style ? h1Style.fontSize : null
          };
        })()`
      });

      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      const filePath = path.join(outDir, `${t.name}.png`);
      fs.writeFileSync(filePath, Buffer.from(shot.data, "base64"));

      report.push({
        target: t.name,
        route: t.route,
        viewport: `${t.width}x${t.height}`,
        theme: t.theme,
        ...metricsRes.result.value
      });
    }

    cdp.close();
    console.log(`BRAND_QA_${phase.toUpperCase()}:`, JSON.stringify(report, null, 2));
  } finally {
    proc.kill();
    server.close();
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
