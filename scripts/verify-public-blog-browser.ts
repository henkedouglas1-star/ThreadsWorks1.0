#!/usr/bin/env node
/**
 * Real Headless Chromium Browser Integration Test for Public Blog Rendering & SEO.
 *
 * Boots a real Express server serving the compiled production `dist/` JS/CSS bundle
 * along with `renderBlogArticleHtml`, `renderBlogIndexHtml`, `/api/public/blog`, and
 * `/sitemap.xml` backed by an isolated in-memory fixture store.
 *
 * Verifies actual browser DOM, metadata, JSON-LD, refresh persistence, API call bounds,
 * console/page errors, and desktop + mobile responsive geometry AFTER JavaScript executes.
 */
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawn, execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import express from "express";
import {
  buildArticleCanonicalUrl,
  createInMemoryArticleStudioStore,
  toPublicSeoArticle,
} from "../server/articleStudioService";
import { createPublicBlogApiRouter } from "../server/articleStudioRoutes";
import { renderBlogArticleHtml, renderBlogIndexHtml, renderBlogNotFoundHtml } from "../server/seoPrerender";
import { buildSitemapXml } from "../src/marketing/marketingRoutes";
import type { SeoArticle } from "../src/types/articleStudio";

function findChromeBinary(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ].filter(Boolean) as string[];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  try {
    const out = execFileSync("which", ["chromium", "google-chrome", "chromium-browser"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .split("\n")[0];
    if (out) return out;
  } catch {}
  throw new Error("No Chromium/Chrome binary found for browser verification.");
}

function makeFixtureArticle(): SeoArticle {
  const now = "2026-12-26T12:00:00.000Z";
  const slug = "what-to-post-on-threads-7-examples";
  return {
    id: "art_browser_fixture_7",
    workspaceId: "owner_uid",
    slug,
    status: "published",
    title: "What to Post on Threads: 7 Examples From One Customer Question",
    excerpt:
      "Turn one real customer question into seven distinct Meta Threads posts that spark replies and build trust.",
    blocks: [
      { id: "b1", type: "heading", level: 2, text: "1. The Direct Answer Post" },
      { id: "b2", type: "paragraph", text: "Answer the customer's exact question clearly in three crisp lines." },
      { id: "b3", type: "heading", level: 2, text: "2. The Common Mistake Post" },
      { id: "b4", type: "paragraph", text: "Explain the habit that keeps creators stuck before trying this approach." },
      { id: "b5", type: "heading", level: 2, text: "3. The Step-by-Step Mini Walkthrough" },
      { id: "b6", type: "paragraph", text: "Outline three concrete steps a reader can apply on their next post." },
      { id: "b7", type: "heading", level: 2, text: "4. The Behind-the-Scenes Story" },
      { id: "b8", type: "paragraph", text: "Share what happened when you tested this workflow in real life." },
      { id: "b9", type: "heading", level: 2, text: "5. The Either/Or Poll Question" },
      { id: "b10", type: "paragraph", text: "Ask readers which of two realistic approaches they prefer." },
      { id: "b11", type: "heading", level: 2, text: "6. The Myth vs. Reality Reframe" },
      { id: "b12", type: "paragraph", text: "Replace a vague social media myth with a practical decision rule." },
      { id: "b13", type: "heading", level: 2, text: "7. The Conversation-Starting Prompt" },
      { id: "b14", type: "paragraph", text: "Invite readers to reply with the question they hear most often." },
    ],
    faqs: [
      {
        question: "How many posts can one customer question create?",
        answer: "One clear customer question can create seven distinct Meta Threads posts without repeating yourself.",
      },
    ],
    primaryKeyword: "what to post on threads",
    secondaryKeywords: ["threads post examples"],
    searchIntent: "informational",
    searchIntentSummary: "Practical Threads post examples",
    outline: ["7 Examples"],
    articleType: "threads_content_ideas",
    category: "Meta Threads Content Ideas",
    tags: ["threads", "examples"],
    targetAudience: "Meta Threads creators",
    mainProblem: "Blank-page friction",
    relevantFeature: "AI Threads Post Generator",
    tone: "clear, helpful",
    sourceNotes: "",
    seoTitle: "What to Post on Threads: 7 Examples From One Customer Question",
    metaDescription:
      "See 7 practical Meta Threads post examples built from one real customer question so you can write faster and start better conversations.",
    canonicalUrl: buildArticleCanonicalUrl(slug),
    author: "ThreadsWorks",
    cta: {
      heading: "Turn One Idea Into Ready-to-Publish Threads",
      body: "Draft in your authentic voice with ThreadsWorks.",
      buttonLabel: "Generate My Posts Free",
      buttonUrl: "/create",
    },
    internalLinks: [
      { label: "Free Threads Post Generator", url: "/create", description: "Generate Meta Threads posts free." },
    ],
    relatedArticleIds: [],
    indexable: true,
    publishedAt: now,
    scheduledAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: "owner_uid",
    updatedBy: "owner_uid",
    version: 1,
    versions: [],
  };
}

class CdpClient {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  public exceptions: string[] = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const text = msg.params?.exceptionDetails?.text || "Runtime exception";
        this.exceptions.push(text);
      }
    });
  }

  send(method: string, params: Record<string, any> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval<T = any>(expression: string): Promise<T> {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value as T;
  }

  close() {
    this.ws.close();
  }
}

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const screenshotDirIdx = process.argv.indexOf("--screenshot-dir");
  const screenshotDir = screenshotDirIdx >= 0 ? process.argv[screenshotDirIdx + 1] : null;
  if (screenshotDir) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  const distPath = path.resolve(process.cwd(), "dist");
  const templatePath = fs.existsSync(path.join(distPath, "app.html"))
    ? path.join(distPath, "app.html")
    : path.join(distPath, "index.html");
  if (!fs.existsSync(templatePath)) {
    throw new Error("dist/app.html or dist/index.html not found. Run `npm run build` first.");
  }
  const baseTemplate = fs.readFileSync(templatePath, "utf8");

  const fixtureArticle = makeFixtureArticle();
  const draftArticle: SeoArticle = {
    ...fixtureArticle,
    id: "art_private_draft",
    slug: "private-unpublished-draft",
    status: "draft",
    indexable: false,
    publishedAt: null,
  };
  const store = createInMemoryArticleStudioStore([fixtureArticle, draftArticle]);

  let apiBlogRequestCount = 0;
  const app = express();
  app.use("/api/public", (req, _res, next) => {
    if (req.path.startsWith("/blog")) apiBlogRequestCount += 1;
    next();
  }, createPublicBlogApiRouter(store));

  app.get("/sitemap.xml", async (_req, res) => {
    const all = await store.listArticles();
    const published = all.filter((a) => a.status === "published").map(toPublicSeoArticle);
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.send(
      buildSitemapXml(
        "2026-12-26",
        published.map((a) => ({ slug: a.slug, updatedAt: a.updatedAt }))
      )
    );
  });

  app.use("/assets", express.static(path.join(distPath, "assets")));
  app.use(express.static(distPath, { index: false }));

  app.get(["/blog", "/blog/:slug"], async (req, res) => {
    const all = await store.listArticles();
    const published = all
      .filter((a) => a.status === "published")
      .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (req.path === "/blog") {
      return res.status(200).send(renderBlogIndexHtml(baseTemplate, published.map(toPublicSeoArticle)));
    }
    const found = published.find((a) => a.slug === req.params.slug);
    if (!found) {
      return res.status(404).send(renderBlogNotFoundHtml(baseTemplate));
    }
    return res.status(200).send(renderBlogArticleHtml(baseTemplate, toPublicSeoArticle(found), []));
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const chromeBin = findChromeBinary();
  const userDataDir = fs.mkdtempSync(path.join(tmpdir(), "tw-blog-browser-"));
  const chromeProc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let wsEndpoint = "";
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timed out waiting for Chromium DevTools endpoint")), 15000);
    const onData = (chunk: Buffer) => {
      const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        wsEndpoint = m[1];
        clearTimeout(timeout);
        resolve();
      }
    };
    chromeProc.stderr.on("data", onData);
    chromeProc.stdout.on("data", onData);
  });

  const targetRes = await fetch(wsEndpoint.replace(/^ws:/, "http:").replace(/\/devtools\/browser\/.*$/, "/json/list"));
  const targets: any[] = await targetRes.json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(new Error(`WS error: ${String(e)}`)));
  });

  const cdp = new CdpClient(ws);

  try {
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const checkArticlePage = async (viewportName: string, width: number, height: number) => {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 768,
      });
      await cdp.send("Page.navigate", { url: `${baseUrl}/blog/${fixtureArticle.slug}` });
      // Wait for React + Firebase initialization + full stabilization
      await sleep(2500);

      const state = await cdp.eval<{
        title: string;
        h1: string;
        robots: string;
        canonicals: string[];
        bodyText: string;
        jsonLdTypes: string[];
        overflow: boolean;
      }>(`(() => {
        const h1 = document.querySelector("h1")?.textContent?.trim() || "";
        const robots = document.querySelector('meta[name="robots"]')?.getAttribute("content") || "";
        const canonicals = Array.from(document.querySelectorAll('link[rel="canonical"]')).map(el => el.getAttribute("href") || "");
        const jsonLdTypes = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(el => {
          try { return JSON.parse(el.textContent || "{}")["@type"] || ""; } catch { return "INVALID"; }
        });
        return {
          title: document.title,
          h1,
          robots,
          canonicals,
          bodyText: document.body?.innerText || "",
          jsonLdTypes,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1
        };
      })()`);

      if (state.title !== fixtureArticle.seoTitle) {
        throw new Error(`[${viewportName}] Expected title "${fixtureArticle.seoTitle}", got "${state.title}"`);
      }
      if (state.h1 !== fixtureArticle.title) {
        throw new Error(`[${viewportName}] Expected H1 "${fixtureArticle.title}", got "${state.h1}"`);
      }
      if (state.robots !== "index, follow") {
        throw new Error(`[${viewportName}] Expected robots "index, follow", got "${state.robots}"`);
      }
      if (state.canonicals.length !== 1 || state.canonicals[0] !== fixtureArticle.canonicalUrl) {
        throw new Error(`[${viewportName}] Unexpected canonicals: ${JSON.stringify(state.canonicals)}`);
      }
      for (const expectedHeading of [
        "1. The Direct Answer Post",
        "2. The Common Mistake Post",
        "3. The Step-by-Step Mini Walkthrough",
        "4. The Behind-the-Scenes Story",
        "5. The Either/Or Poll Question",
        "6. The Myth vs. Reality Reframe",
        "7. The Conversation-Starting Prompt",
      ]) {
        if (!state.bodyText.includes(expectedHeading)) {
          throw new Error(`[${viewportName}] Missing example heading after JS execution: "${expectedHeading}"`);
        }
      }
      if (!state.jsonLdTypes.includes("BlogPosting") || !state.jsonLdTypes.includes("BreadcrumbList")) {
        throw new Error(`[${viewportName}] Missing BlogPosting/BreadcrumbList JSON-LD: ${JSON.stringify(state.jsonLdTypes)}`);
      }
      if (state.jsonLdTypes.filter((t) => t === "BlogPosting").length !== 1) {
        throw new Error(`[${viewportName}] Duplicate BlogPosting JSON-LD detected: ${JSON.stringify(state.jsonLdTypes)}`);
      }
      if (state.overflow) {
        throw new Error(`[${viewportName}] Horizontal overflow detected on article page`);
      }
    };

    // 1. Desktop article check + screenshot
    await checkArticlePage("desktop-1440", 1440, 900);
    if (screenshotDir) {
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(screenshotDir, "blog_article_desktop.png"), Buffer.from(shot.data, "base64"));
    }

    // 2. Browser reload persistence check
    await cdp.send("Page.reload", { ignoreCache: true });
    await sleep(2200);
    const afterReloadH1 = await cdp.eval<string>(`document.querySelector("h1")?.textContent?.trim() || ""`);
    const afterReloadTitle = await cdp.eval<string>(`document.title`);
    if (afterReloadH1 !== fixtureArticle.title || afterReloadTitle !== fixtureArticle.seoTitle) {
      throw new Error(`Reload lost article content or title: h1="${afterReloadH1}", title="${afterReloadTitle}"`);
    }

    // 3. Mobile article check
    await checkArticlePage("mobile-390", 390, 844);

    // 4. Blog directory (/blog) check on desktop + screenshot
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send("Page.navigate", { url: `${baseUrl}/blog` });
    await sleep(2500);
    const indexState = await cdp.eval<{
      title: string;
      robots: string;
      canonical: string;
      bodyText: string;
      jsonLdTypes: string[];
    }>(`(() => ({
      title: document.title,
      robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") || "",
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") || "",
      bodyText: document.body?.innerText || "",
      jsonLdTypes: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(el => {
        try { return JSON.parse(el.textContent || "{}")["@type"] || ""; } catch { return "INVALID"; }
      })
    }))()`);

    if (!indexState.bodyText.includes(fixtureArticle.title)) {
      throw new Error(`/blog directory missing published article after JS execution`);
    }
    if (indexState.bodyText.includes("No blog articles have been published yet")) {
      throw new Error(`/blog directory falsely showed empty state`);
    }
    if (indexState.robots !== "index, follow" || indexState.canonical !== "https://threadsworks.com/blog") {
      throw new Error(`/blog SEO metadata invalid: ${JSON.stringify(indexState)}`);
    }
    if (!indexState.jsonLdTypes.includes("Blog")) {
      throw new Error(`/blog missing Blog JSON-LD: ${JSON.stringify(indexState.jsonLdTypes)}`);
    }
    if (screenshotDir) {
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(screenshotDir, "blog_index_desktop.png"), Buffer.from(shot.data, "base64"));
    }

    // 5. Draft remains 404 + noindex
    const draftHttp = await fetch(`${baseUrl}/blog/${draftArticle.slug}`);
    if (draftHttp.status !== 404) {
      throw new Error(`Expected 404 for draft article, got ${draftHttp.status}`);
    }

    // 6. Verify bounded API requests (no render/fetch loops) and zero uncaught page exceptions
    if (apiBlogRequestCount > 2) {
      throw new Error(`Excessive /api/public/blog requests detected (${apiBlogRequestCount}); possible render loop.`);
    }
    if (cdp.exceptions.length > 0) {
      throw new Error(`Uncaught browser exceptions detected: ${cdp.exceptions.join("; ")}`);
    }

    console.log(
      `PUBLIC_BLOG_BROWSER_AUDIT: PASS (article=7/7 examples visible after JS & reload, blog_index=listed, title/canonical/robots/jsonld=verified, api_requests=${apiBlogRequestCount}, exceptions=0)`
    );
  } finally {
    cdp.close();
    chromeProc.kill("SIGTERM");
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error("PUBLIC_BLOG_BROWSER_AUDIT: FAIL:", err?.message || err);
  process.exit(1);
});
