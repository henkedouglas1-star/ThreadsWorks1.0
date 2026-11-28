import { createHash } from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import {
  normalizeWebsiteUrl,
  type DiscoveredBrandColor,
  type DiscoveredSocialLink,
  type SocialPlatform
} from "../src/types/businessDiscovery";

export interface ExtractedPageSnapshot {
  url: string;
  finalUrl: string;
  pageType: "homepage" | "about" | "products" | "services" | "pricing" | "founder" | "mission" | "contact" | "faq" | "other";
  statusCode: number;
  title: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogSiteName: string;
  faviconUrl: string;
  logoUrls: string[];
  headings: string[];
  visibleText: string;
  ctas: string[];
  jsonLd: Array<Record<string, unknown>>;
  socialLinks: DiscoveredSocialLink[];
  verifiedCssColors: DiscoveredBrandColor[];
  verifiedFonts: string[];
  brandImageryUrls: string[];
  internalLinks: Array<{ url: string; anchorText: string }>;
}

export interface WebsiteCrawlResult {
  normalizedUrl: string;
  finalOrigin: string;
  pagesDiscovered: number;
  pagesAnalyzed: number;
  pages: ExtractedPageSnapshot[];
  warnings: string[];
  blockedByRobots: boolean;
  accessDenied: boolean;
  partialSuccess: boolean;
  cached: boolean;
  retrievedAt: string;
}

export interface WebsiteRetrievalOptions {
  maxPages?: number;
  timeoutMs?: number;
  maxHtmlBytes?: number;
  maxCssBytes?: number;
  maxRedirects?: number;
  signal?: AbortSignal;
  bypassCache?: boolean;
  /** Injectable hooks for deterministic security & network unit tests */
  fetchFn?: typeof fetch;
  dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export interface WebsiteRetrievalProvider {
  readonly providerName: string;
  crawlWebsite(rawUrl: string, options?: WebsiteRetrievalOptions): Promise<WebsiteCrawlResult>;
}

export class UnsafeUrlError extends Error {
  code: string;
  constructor(message: string, code = "UNSAFE_URL") {
    super(message);
    this.name = "UnsafeUrlError";
    this.code = code;
  }
}

export class WebsiteAccessError extends Error {
  code: string;
  statusCode?: number;
  constructor(message: string, code = "WEBSITE_ACCESS_DENIED", statusCode?: number) {
    super(message);
    this.name = "WebsiteAccessError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const DEFAULT_MAX_PAGES = 6;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_HTML_BYTES = 512 * 1024; // 512 KB
const DEFAULT_MAX_CSS_BYTES = 128 * 1024; // 128 KB
const DEFAULT_MAX_REDIRECTS = 4;
const USER_AGENT = "ContentPaysUsBot/1.0 (+https://threadsworks.com; Business Discovery)";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
  "instance-data"
]);

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, private, link-local,
 * carrier-grade NAT, multicast, unspecified, or cloud-metadata address space.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = String(ipRaw || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateOrReservedIp(v4);
      }
    }
    return true;
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b, c] = parts;
    if (a === 0) return true; // 0.0.0.0/8 "this network"
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF protocol / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // Unique local fc00::/7 (includes fd00:ec2::254)
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) return true; // Link-local fe80::/10
    if (ip.startsWith("ff")) return true; // Multicast
    if (ip.startsWith("2001:db8:")) return true; // Documentation
    if (ip.startsWith("100::")) return true; // Discard
    return false;
  }

  return true;
}

/**
 * Validates that a URL uses http/https, has no embedded credentials or blocked hostname,
 * resolves DNS, and verifies ALL resolved IP addresses are strictly public unicast.
 */
export async function validatePublicUrlAndResolve(
  rawUrl: string,
  dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>
): Promise<{ url: URL; resolvedAddresses: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError("Invalid URL syntax.", "INVALID_URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnsafeUrlError("Only http:// and https:// URLs are permitted.", "UNSUPPORTED_PROTOCOL");
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URLs containing credentials are not permitted.", "CREDENTIALS_BLOCKED");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) {
    throw new UnsafeUrlError("Missing hostname.", "INVALID_HOST");
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    throw new UnsafeUrlError("Access to local or internal hostnames is blocked.", "PRIVATE_HOST_BLOCKED");
  }

  // Block raw IPv4/IPv6 literals that are private or numeric IP obfuscation (e.g. 2130706433 / 0x7f000001)
  const unbracketed = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(unbracketed)) {
    if (isPrivateOrReservedIp(unbracketed)) {
      throw new UnsafeUrlError("Access to private, loopback, or metadata IP addresses is blocked.", "PRIVATE_IP_BLOCKED");
    }
    return { url: parsed, resolvedAddresses: [unbracketed] };
  }
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(unbracketed)) {
    throw new UnsafeUrlError("Numeric IP hostnames are not permitted.", "NUMERIC_IP_BLOCKED");
  }

  const lookup =
    dnsLookupFn ||
    (async (host: string) => {
      const records = await dns.lookup(host, { all: true, verbatim: true });
      return records.map((r) => ({ address: r.address, family: r.family }));
    });

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookup(hostname);
  } catch {
    throw new WebsiteAccessError(`Could not resolve domain "${hostname}". Check the spelling and try again.`, "DNS_RESOLUTION_FAILED");
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new WebsiteAccessError(`Domain "${hostname}" did not resolve to any public address.`, "DNS_EMPTY");
  }

  for (const record of addresses) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new UnsafeUrlError(
        "Destination resolves to a private, loopback, or restricted network address.",
        "DNS_PRIVATE_IP_BLOCKED"
      );
    }
  }

  return { url: parsed, resolvedAddresses: addresses.map((a) => a.address) };
}

/**
 * Safely fetches a public HTTP/HTTPS resource with manual redirect validation,
 * DNS/IP verification on every redirect hop, timeout enforcement, and streaming byte cap.
 */
export async function safePublicFetch(
  initialUrl: string,
  options: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    allowedContentTypes?: string[];
    signal?: AbortSignal;
    fetchFn?: typeof fetch;
    dnsLookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  } = {}
): Promise<{
  finalUrl: string;
  statusCode: number;
  contentType: string;
  body: string;
  truncated: boolean;
}> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_HTML_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const fetchImpl = options.fetchFn || fetch;
  const allowedTypes = options.allowedContentTypes || [
    "text/html",
    "application/xhtml+xml",
    "text/plain",
    "text/css"
  ];

  let currentUrl = initialUrl;
  let redirectsFollowed = 0;

  while (true) {
    await validatePublicUrlAndResolve(currentUrl, options.dnsLookupFn);

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        throw new WebsiteAccessError("Analysis was cancelled.", "CANCELLED");
      }
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,text/css,text/plain;q=0.9,*/*;q=0.1",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
      if (options.signal?.aborted) {
        throw new WebsiteAccessError("Analysis was cancelled.", "CANCELLED");
      }
      if (err?.name === "AbortError") {
        throw new WebsiteAccessError("The website took too long to respond.", "TIMEOUT");
      }
      throw new WebsiteAccessError(
        `Could not connect to ${new URL(currentUrl).hostname}.`,
        "NETWORK_ERROR"
      );
    }

    // Handle 3xx redirects manually and revalidate EVERY destination
    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
      const location = response.headers.get("location");
      if (!location) {
        throw new WebsiteAccessError("Website returned an incomplete redirect.", "INVALID_REDIRECT", response.status);
      }
      redirectsFollowed += 1;
      if (redirectsFollowed > maxRedirects) {
        throw new WebsiteAccessError("Website redirected too many times.", "TOO_MANY_REDIRECTS", response.status);
      }
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        throw new UnsafeUrlError("Invalid redirect target URL.", "INVALID_REDIRECT_URL");
      }
      continue;
    }

    if (response.status === 401 || response.status === 403 || response.status === 429) {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
      throw new WebsiteAccessError(
        `Website restricted automated access (HTTP ${response.status}).`,
        "ACCESS_DENIED",
        response.status
      );
    }

    if (response.status >= 400) {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
      throw new WebsiteAccessError(
        `Page returned HTTP ${response.status}.`,
        "HTTP_ERROR",
        response.status
      );
    }

    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    const mimeMatches =
      !contentType ||
      allowedTypes.some((allowed) => contentType.includes(allowed));
    if (!mimeMatches) {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
      throw new WebsiteAccessError(
        `Unsupported content type (${contentType.split(";")[0]}).`,
        "UNSUPPORTED_CONTENT_TYPE",
        response.status
      );
    }

    // Read response incrementally with strict byte cap
    let body = "";
    let truncated = false;
    try {
      const contentLengthHeader = Number(response.headers.get("content-length") || "0");
      if (contentLengthHeader > maxBytes * 4) {
        throw new WebsiteAccessError("Website response exceeded maximum allowed size.", "RESPONSE_TOO_LARGE");
      }

      if (response.body && typeof (response.body as any).getReader === "function") {
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8", { fatal: false });
        let bytesRead = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          if (bytesRead + value.byteLength > maxBytes) {
            const remaining = Math.max(0, maxBytes - bytesRead);
            if (remaining > 0) {
              body += decoder.decode(value.subarray(0, remaining), { stream: false });
            }
            truncated = true;
            try {
              await reader.cancel();
            } catch {
              // ignore cancel error
            }
            break;
          }
          bytesRead += value.byteLength;
          body += decoder.decode(value, { stream: true });
        }
        if (!truncated) {
          body += decoder.decode();
        }
      } else {
        const text = await response.text();
        if (Buffer.byteLength(text, "utf-8") > maxBytes) {
          body = text.slice(0, maxBytes);
          truncated = true;
        } else {
          body = text;
        }
      }
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
    }

    return {
      finalUrl: currentUrl,
      statusCode: response.status,
      contentType,
      body,
      truncated
    };
  }
}

/**
 * Parses basic Disallow rules from robots.txt for User-agent: * or ContentPaysUsBot.
 */
export function parseRobotsDisallowPaths(robotsTxt: string): string[] {
  const disallowed: string[] = [];
  const lines = String(robotsTxt || "").split(/\r?\n/);
  let applies = false;

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === "user-agent") {
      const ua = value.toLowerCase();
      applies = ua === "*" || ua.includes("contentpaysus");
    } else if (applies && directive === "disallow" && value) {
      disallowed.push(value);
    }
  }
  return disallowed;
}

export function isPathBlockedByRobots(pathname: string, disallowedPrefixes: string[]): boolean {
  for (const rule of disallowedPrefixes) {
    if (rule === "/") return true;
    const cleanRule = rule.replace(/\*.*$/, "");
    if (cleanRule && pathname.startsWith(cleanRule)) {
      return true;
    }
  }
  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : " ";
    });
}

function cleanWhitespace(text: string): string {
  return decodeHtmlEntities(text)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveSafeAssetUrl(raw: string, baseUrl: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed || /^javascript:|^data:|^mailto:|^tel:/i.test(trimmed)) return "";
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return "";
    return resolved.toString();
  } catch {
    return "";
  }
}

function extractMetaContent(html: string, attrName: "name" | "property", targetValue: string): string {
  const regex = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${targetValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
    "gi"
  );
  const match = regex.exec(html);
  if (!match) return "";
  const contentMatch = match[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return cleanWhitespace(contentMatch?.[1] || contentMatch?.[2] || "");
}

function extractMetaContentReverse(html: string, attrName: "name" | "property", targetValue: string): string {
  const direct = extractMetaContent(html, attrName, targetValue);
  if (direct) return direct;
  const tagRegex = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(html)) !== null) {
    const tag = m[0];
    const attrRe = new RegExp(`\\b${attrName}\\s*=\\s*["']${targetValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i");
    if (attrRe.test(tag)) {
      const c = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      if (c) return cleanWhitespace(c[1] || c[2] || "");
    }
  }
  return "";
}

function classifyPageType(urlStr: string, anchorText = ""): ExtractedPageSnapshot["pageType"] {
  let pathname = "/";
  try {
    pathname = new URL(urlStr).pathname.toLowerCase();
  } catch {
    pathname = urlStr.toLowerCase();
  }
  if (pathname === "/" || pathname === "" || pathname === "/index.html") return "homepage";
  const combined = `${pathname} ${anchorText.toLowerCase()}`;
  if (/\b(founder|story|bio|meet|who-i-am)\b/.test(combined)) return "founder";
  if (/\b(about|aboutwork|our-story|company|who-we-are)\b/.test(combined)) return "about";
  if (/\b(pricing|plans|membership|subscribe|tiers)\b/.test(combined)) return "pricing";
  if (/\b(product|products|shop|store|courses|offers|programs|templates|apps|applications)\b/.test(combined)) return "products";
  if (/\b(service|services|consulting|coaching|work-with|solutions|features)\b/.test(combined)) return "services";
  if (/\b(mission|vision|values|philosophy)\b/.test(combined)) return "mission";
  if (/\b(faq|faqs|questions|help|how-it-works|how-to-start)\b/.test(combined)) return "faq";
  if (/\b(contact|connect|book|call|inquire)\b/.test(combined)) return "contact";
  return "other";
}

const PAGE_TYPE_PRIORITY: Record<ExtractedPageSnapshot["pageType"], number> = {
  homepage: 100,
  about: 95,
  products: 90,
  services: 88,
  pricing: 85,
  founder: 82,
  mission: 78,
  faq: 74,
  contact: 70,
  other: 10
};

function detectSocialLinkFromHref(href: string, sourceUrl: string): DiscoveredSocialLink | null {
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const pathSegs = parsed.pathname.split("/").filter(Boolean);
  if (pathSegs.length === 0) return null;
  const firstSeg = pathSegs[0].toLowerCase();
  // Skip generic share/intent links
  if (["share", "sharer", "intent", "hashtag", "search", "watch", "privacy", "terms", "login", "signup"].includes(firstSeg)) {
    return null;
  }

  let platform: DiscoveredSocialLink["platform"] | null = null;
  if (host === "threads.net" || host === "threads.com") platform = "threads";
  else if (host === "instagram.com" || host === "instagr.am") platform = "instagram";
  else if (host === "facebook.com" || host === "fb.com") platform = "facebook";
  else if (host === "linkedin.com") platform = "linkedin";
  else if (host === "youtube.com" || host === "youtu.be") platform = "youtube";
  else if (host === "tiktok.com") platform = "tiktok";
  else if (host === "x.com" || host === "twitter.com") platform = "x";
  else if (host === "pinterest.com") platform = "pinterest";

  if (!platform) return null;
  const handle =
    platform === "linkedin" && (pathSegs[0] === "in" || pathSegs[0] === "company") && pathSegs[1]
      ? pathSegs[1]
      : pathSegs[0].replace(/^@/, "");

  return {
    platform,
    url: parsed.toString(),
    handle,
    sourceUrl,
    isAuthenticatedConnection: false
  };
}

/**
 * Extracts verified CSS custom property colors, theme-color meta, and declared font families
 * without claiming every incidental hex color on a page is a brand color.
 */
export function extractVerifiedCssBrandSignals(
  html: string,
  cssText: string,
  sourceUrl: string
): { colors: DiscoveredBrandColor[]; fonts: string[] } {
  const colors: DiscoveredBrandColor[] = [];
  const seenHex = new Set<string>();

  const pushColor = (hexRaw: string, role: DiscoveredBrandColor["role"]) => {
    const clean = hexRaw.trim().toUpperCase();
    if (!/^#(?:[0-9A-F]{3}|[0-9A-F]{6})$/.test(clean)) return;
    const normalized =
      clean.length === 4
        ? `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`
        : clean;
    if (seenHex.has(`${role}:${normalized}`)) return;
    seenHex.add(`${role}:${normalized}`);
    colors.push({
      hex: normalized,
      role,
      verification: "verified_css",
      sourceUrl
    });
  };

  // 1. <meta name="theme-color" content="#...">
  const themeColor = extractMetaContentReverse(html, "name", "theme-color");
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(themeColor)) {
    pushColor(themeColor, "primary");
  }

  // 2. Semantic CSS variables from inline <style> blocks + fetched stylesheet
  const inlineStyles: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = styleRe.exec(html)) !== null) {
    inlineStyles.push(sm[1]);
  }
  const combinedCss = `${inlineStyles.join("\n")}\n${cssText}`;

  const varRegex = /--([a-z0-9_-]{2,48})\s*:\s*(#[0-9a-fA-F]{3,6})\b/g;
  let vm: RegExpExecArray | null;
  while ((vm = varRegex.exec(combinedCss)) !== null && colors.length < 10) {
    const varName = vm[1].toLowerCase();
    const hex = vm[2];
    if (/(accent|highlight|cta)/.test(varName)) pushColor(hex, "accent");
    else if (/(secondary)/.test(varName)) pushColor(hex, "secondary");
    else if (/(^bg$|background|surface|canvas)/.test(varName)) pushColor(hex, "background");
    else if (/(^text|foreground|ink)/.test(varName)) pushColor(hex, "text");
    else if (/(primary|brand|main)/.test(varName)) pushColor(hex, "primary");
  }

  // 3. Declared font families (from Google Fonts <link> and CSS font-family)
  const fonts = new Set<string>();
  const googleFontsRe = /fonts\.googleapis\.com\/css2?\?[^"']*family=([^"'&]+)/gi;
  let gfm: RegExpExecArray | null;
  while ((gfm = googleFontsRe.exec(html)) !== null) {
    const rawFam = decodeURIComponent(gfm[1]).split(":")[0].replace(/\+/g, " ").trim();
    if (rawFam && rawFam.length <= 60) fonts.add(rawFam);
  }

  const fontFamRe = /font-family\s*:\s*([^;}{]+)/gi;
  let ffm: RegExpExecArray | null;
  const genericFonts = new Set([
    "sans-serif",
    "serif",
    "monospace",
    "system-ui",
    "-apple-system",
    "blinkmacsystemfont",
    "segoe ui",
    "inherit",
    "ui-sans-serif",
    "ui-serif",
    "ui-monospace"
  ]);
  while ((ffm = fontFamRe.exec(combinedCss)) !== null && fonts.size < 6) {
    const first = ffm[1]
      .split(",")[0]
      .replace(/["']/g, "")
      .trim();
    if (first && first.length >= 2 && first.length <= 50 && !genericFonts.has(first.toLowerCase()) && !first.startsWith("var(")) {
      fonts.add(first);
    }
  }

  return {
    colors: colors.slice(0, 8),
    fonts: Array.from(fonts).slice(0, 6)
  };
}

/**
 * Extracts structured page information from raw HTML while stripping scripts, styles,
 * hidden boilerplate, repeated navigation clutter, and unrelated markup.
 */
export function parseHtmlPageSnapshot(
  html: string,
  requestedUrl: string,
  finalUrl: string,
  statusCode: number,
  extraCss = ""
): ExtractedPageSnapshot {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = cleanWhitespace(titleMatch?.[1] || "");
  const metaDescription = extractMetaContentReverse(html, "name", "description");
  const ogTitle = extractMetaContentReverse(html, "property", "og:title");
  const ogDescription = extractMetaContentReverse(html, "property", "og:description");
  const ogImage = resolveSafeAssetUrl(extractMetaContentReverse(html, "property", "og:image"), finalUrl);
  const ogSiteName = extractMetaContentReverse(html, "property", "og:site_name");

  // Favicon
  let faviconUrl = "";
  const iconRe = /<link\b[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/gi;
  const iconMatch = iconRe.exec(html);
  if (iconMatch) {
    const hrefMatch = iconMatch[0].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    faviconUrl = resolveSafeAssetUrl(hrefMatch?.[1] || hrefMatch?.[2] || "", finalUrl);
  }
  if (!faviconUrl) {
    faviconUrl = resolveSafeAssetUrl("/favicon.ico", finalUrl);
  }

  // JSON-LD structured data
  const jsonLd: Array<Record<string, unknown>> = [];
  const ldRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldm: RegExpExecArray | null;
  while ((ldm = ldRe.exec(html)) !== null && jsonLd.length < 8) {
    try {
      const parsed = JSON.parse(ldm[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed.slice(0, 4)) {
          if (item && typeof item === "object") jsonLd.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === "object") {
        jsonLd.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore malformed JSON-LD on third-party websites
    }
  }

  // Logo & brand imagery URLs
  const logoUrls = new Set<string>();
  const brandImageryUrls = new Set<string>();
  for (const ld of jsonLd) {
    const logo = (ld as any).logo;
    const logoCandidate = typeof logo === "string" ? logo : typeof logo?.url === "string" ? logo.url : "";
    const resolvedLogo = resolveSafeAssetUrl(logoCandidate, finalUrl);
    if (resolvedLogo) logoUrls.add(resolvedLogo);
  }

  const imgRe = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRe.exec(html)) !== null && (logoUrls.size < 4 || brandImageryUrls.size < 6)) {
    const tag = im[0];
    const srcM = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const resolved = resolveSafeAssetUrl(srcM?.[1] || srcM?.[2] || "", finalUrl);
    if (!resolved) continue;
    if (/\b(logo|brand|mark|wordmark)\b/i.test(tag) || /logo/i.test(resolved)) {
      if (logoUrls.size < 4) logoUrls.add(resolved);
    } else if (brandImageryUrls.size < 6 && !/pixel|tracker|spacer|1x1/i.test(resolved)) {
      brandImageryUrls.add(resolved);
    }
  }

  // Headings (h1 - h3)
  const headings: string[] = [];
  const headingRe = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(html)) !== null && headings.length < 30) {
    const text = cleanWhitespace(hm[1].replace(/<[^>]+>/g, " "));
    if (text && text.length >= 2 && text.length <= 220) {
      headings.push(text);
    }
  }

  // Links: internal links for prioritized discovery + social links + CTAs
  const finalOrigin = new URL(finalUrl).origin;
  const internalLinksMap = new Map<string, string>();
  const socialLinksMap = new Map<string, DiscoveredSocialLink>();
  const ctas = new Set<string>();

  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = anchorRe.exec(html)) !== null) {
    const attrs = am[1];
    const label = cleanWhitespace(am[2].replace(/<[^>]+>/g, " "));
    const hrefM = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const resolved = resolveSafeAssetUrl(hrefM?.[1] || hrefM?.[2] || "", finalUrl);
    if (!resolved) continue;

    const social = detectSocialLinkFromHref(resolved, finalUrl);
    if (social && !socialLinksMap.has(social.url)) {
      socialLinksMap.set(social.url, social);
      continue;
    }

    try {
      const u = new URL(resolved);
      if (u.origin === finalOrigin) {
        u.hash = "";
        const cleanInternal = u.toString();
        if (
          !internalLinksMap.has(cleanInternal) &&
          !/\.(?:png|jpe?g|gif|svg|webp|pdf|zip|mp4|mp3|css|js|xml|json)$/i.test(u.pathname)
        ) {
          internalLinksMap.set(cleanInternal, label.slice(0, 80));
        }
      }
    } catch {
      // ignore
    }

    if (
      label.length >= 3 &&
      label.length <= 70 &&
      /\b(get started|start|join|buy|subscribe|book|schedule|download|try|explore|sign up|enroll|shop|order|learn more|free)\b/i.test(
        label
      )
    ) {
      ctas.add(label);
    }
  }

  // Button CTAs
  const btnRe = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = btnRe.exec(html)) !== null && ctas.size < 16) {
    const label = cleanWhitespace(bm[1].replace(/<[^>]+>/g, " "));
    if (
      label.length >= 3 &&
      label.length <= 70 &&
      /\b(get started|start|join|buy|subscribe|book|schedule|download|try|sign up|enroll|shop|order|free)\b/i.test(label)
    ) {
      ctas.add(label);
    }
  }

  // Also check JSON-LD sameAs for social profiles
  for (const ld of jsonLd) {
    const sameAs = (ld as any).sameAs;
    const list = Array.isArray(sameAs) ? sameAs : typeof sameAs === "string" ? [sameAs] : [];
    for (const entry of list) {
      if (typeof entry !== "string") continue;
      const social = detectSocialLinkFromHref(entry, finalUrl);
      if (social && !socialLinksMap.has(social.url)) {
        socialLinksMap.set(social.url, social);
      }
    }
  }

  // Visible text: remove scripts, styles, noscript, iframe, svg, comments, nav/footer boilerplate
  const bodyOnly = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html;
  const cleanedHtml = bodyOnly
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|svg|canvas|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|section|article|h[1-6]|tr|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const visibleText = cleanedHtml
    .split(/\n+/)
    .map((line) => cleanWhitespace(line))
    .filter((line) => line.length >= 3)
    .join("\n")
    .slice(0, 9000);

  const cssSignals = extractVerifiedCssBrandSignals(html, extraCss, finalUrl);

  return {
    url: requestedUrl,
    finalUrl,
    pageType: classifyPageType(finalUrl),
    statusCode,
    title,
    metaDescription,
    ogTitle,
    ogDescription,
    ogImage,
    ogSiteName,
    faviconUrl,
    logoUrls: Array.from(logoUrls),
    headings,
    visibleText,
    ctas: Array.from(ctas).slice(0, 12),
    jsonLd,
    socialLinks: Array.from(socialLinksMap.values()),
    verifiedCssColors: cssSignals.colors,
    verifiedFonts: cssSignals.fonts,
    brandImageryUrls: Array.from(brandImageryUrls),
    internalLinks: Array.from(internalLinksMap.entries()).map(([url, anchorText]) => ({
      url,
      anchorText
    }))
  };
}

function looksLikeAccessWall(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    lower.includes("cf-browser-verification") ||
    lower.includes("attention required! | cloudflare") ||
    lower.includes("verify you are human") ||
    lower.includes("enable javascript and cookies to continue") ||
    (lower.includes("captcha") && lower.length < 15_000)
  );
}

// Short-TTL public crawl cache (stores ONLY raw public page snapshots, zero private user data)
const PUBLIC_CRAWL_CACHE = new Map<string, { result: WebsiteCrawlResult; expiresAt: number }>();
const PUBLIC_CRAWL_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getCrawlCacheKey(normalizedUrl: string, maxPages: number): string {
  return createHash("sha256").update(`${normalizedUrl}|${maxPages}`).digest("hex").slice(0, 32);
}

export function clearWebsiteCrawlCache(): void {
  PUBLIC_CRAWL_CACHE.clear();
}

/**
 * Default HTTP Website Retrieval Provider using secure bounded fetching.
 * Modular design: swap this provider later to integrate a headless/rendering extractor without changing synthesis.
 */
export class DefaultHttpWebsiteRetrievalProvider implements WebsiteRetrievalProvider {
  readonly providerName = "default_http_bounded_crawler";

  async crawlWebsite(
    rawUrl: string,
    options: WebsiteRetrievalOptions = {}
  ): Promise<WebsiteCrawlResult> {
    const norm = normalizeWebsiteUrl(rawUrl);
    if (!norm.valid || !norm.normalizedUrl) {
      throw new UnsafeUrlError(norm.error || "Invalid website URL.", "INVALID_URL");
    }

    const maxPages = Math.max(1, Math.min(options.maxPages ?? DEFAULT_MAX_PAGES, 10));
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxHtmlBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;
    const maxCssBytes = options.maxCssBytes ?? DEFAULT_MAX_CSS_BYTES;
    const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
    const cacheKey = getCrawlCacheKey(norm.normalizedUrl, maxPages);

    if (!options.bypassCache && !options.fetchFn) {
      const cached = PUBLIC_CRAWL_CACHE.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return { ...cached.result, cached: true };
      }
    }

    const warnings: string[] = [];
    const targetUrl = new URL(norm.normalizedUrl);

    // 1. Respect robots.txt best-effort
    let disallowedPrefixes: string[] = [];
    try {
      const robotsUrl = `${targetUrl.origin}/robots.txt`;
      const robotsRes = await safePublicFetch(robotsUrl, {
        timeoutMs: Math.min(timeoutMs, 3500),
        maxBytes: 32 * 1024,
        maxRedirects: 2,
        allowedContentTypes: ["text/plain", "text/html"],
        signal: options.signal,
        fetchFn: options.fetchFn,
        dnsLookupFn: options.dnsLookupFn
      });
      if (robotsRes.statusCode >= 200 && robotsRes.statusCode < 300) {
        disallowedPrefixes = parseRobotsDisallowPaths(robotsRes.body);
      }
    } catch (err: any) {
      if (err instanceof UnsafeUrlError) throw err;
      // Missing robots.txt is standard; proceed normally
    }

    if (isPathBlockedByRobots(targetUrl.pathname || "/", disallowedPrefixes)) {
      return {
        normalizedUrl: norm.normalizedUrl,
        finalOrigin: targetUrl.origin,
        pagesDiscovered: 1,
        pagesAnalyzed: 0,
        pages: [],
        warnings: ["This website's robots.txt disallows automated reading of the requested URL. You can enter your business details manually instead."],
        blockedByRobots: true,
        accessDenied: true,
        partialSuccess: false,
        cached: false,
        retrievedAt: new Date().toISOString()
      };
    }

    // 2. Fetch primary landing page / homepage
    let homeFetch;
    try {
      homeFetch = await safePublicFetch(norm.normalizedUrl, {
        timeoutMs,
        maxBytes: maxHtmlBytes,
        maxRedirects,
        allowedContentTypes: ["text/html", "application/xhtml+xml"],
        signal: options.signal,
        fetchFn: options.fetchFn,
        dnsLookupFn: options.dnsLookupFn
      });
    } catch (err: any) {
      if (err instanceof UnsafeUrlError) throw err;
      if (err instanceof WebsiteAccessError) throw err;
      throw new WebsiteAccessError(err?.message || "Could not fetch website.", "FETCH_FAILED");
    }

    if (looksLikeAccessWall(homeFetch.body)) {
      return {
        normalizedUrl: norm.normalizedUrl,
        finalOrigin: new URL(homeFetch.finalUrl).origin,
        pagesDiscovered: 1,
        pagesAnalyzed: 0,
        pages: [],
        warnings: ["This website displays a bot verification or access challenge. Automated analysis respected the site's access controls — you can enter details manually."],
        blockedByRobots: false,
        accessDenied: true,
        partialSuccess: false,
        cached: false,
        retrievedAt: new Date().toISOString()
      };
    }

    // Best-effort fetch of primary linked stylesheet (1 file max) for verified CSS tokens
    let extraCss = "";
    const stylesheetMatch = homeFetch.body.match(
      /<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')/i
    );
    const cssHref = resolveSafeAssetUrl(stylesheetMatch?.[1] || stylesheetMatch?.[2] || "", homeFetch.finalUrl);
    if (cssHref && new URL(cssHref).origin === new URL(homeFetch.finalUrl).origin) {
      try {
        const cssRes = await safePublicFetch(cssHref, {
          timeoutMs: Math.min(timeoutMs, 3500),
          maxBytes: maxCssBytes,
          maxRedirects: 2,
          allowedContentTypes: ["text/css", "text/plain"],
          signal: options.signal,
          fetchFn: options.fetchFn,
          dnsLookupFn: options.dnsLookupFn
        });
        extraCss = cssRes.body;
      } catch {
        // Non-critical; continue with inline CSS
      }
    }

    const homeSnapshot = parseHtmlPageSnapshot(
      homeFetch.body,
      norm.normalizedUrl,
      homeFetch.finalUrl,
      homeFetch.statusCode,
      extraCss
    );
    const finalOrigin = new URL(homeFetch.finalUrl).origin;
    const pages: ExtractedPageSnapshot[] = [homeSnapshot];

    // 3. Discover and rank priority internal pages (About, Products, Services, Pricing, Founder, Mission, Contact, FAQ)
    const visited = new Set<string>([
      norm.normalizedUrl.replace(/\/$/, ""),
      homeFetch.finalUrl.replace(/\/$/, "")
    ]);

    const candidates = homeSnapshot.internalLinks
      .map((link) => ({
        url: link.url,
        anchorText: link.anchorText,
        pageType: classifyPageType(link.url, link.anchorText)
      }))
      .filter((c) => c.pageType !== "other" && !visited.has(c.url.replace(/\/$/, "")))
      .filter((c) => {
        try {
          const p = new URL(c.url).pathname;
          return !isPathBlockedByRobots(p, disallowedPrefixes);
        } catch {
          return false;
        }
      });

    // Sort by priority and pick up to one per category first so we get broad business coverage
    candidates.sort((a, b) => PAGE_TYPE_PRIORITY[b.pageType] - PAGE_TYPE_PRIORITY[a.pageType]);
    const selectedUrls: Array<{ url: string; pageType: ExtractedPageSnapshot["pageType"] }> = [];
    const usedTypes = new Set<string>();
    for (const c of candidates) {
      if (selectedUrls.length >= maxPages - 1) break;
      const key = c.url.replace(/\/$/, "");
      if (visited.has(key)) continue;
      if (!usedTypes.has(c.pageType)) {
        usedTypes.add(c.pageType);
        visited.add(key);
        selectedUrls.push({ url: c.url, pageType: c.pageType });
      }
    }
    for (const c of candidates) {
      if (selectedUrls.length >= maxPages - 1) break;
      const key = c.url.replace(/\/$/, "");
      if (visited.has(key)) continue;
      visited.add(key);
      selectedUrls.push({ url: c.url, pageType: c.pageType });
    }

    const pagesDiscovered = 1 + selectedUrls.length;
    let failedSubpages = 0;

    // 4. Bounded concurrency = 2 for additional priority pages (graceful partial success on failures)
    const CONCURRENCY = 2;
    for (let i = 0; i < selectedUrls.length; i += CONCURRENCY) {
      if (options.signal?.aborted) {
        throw new WebsiteAccessError("Analysis was cancelled.", "CANCELLED");
      }
      const batch = selectedUrls.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map(async (item) => {
          try {
            const res = await safePublicFetch(item.url, {
              timeoutMs,
              maxBytes: maxHtmlBytes,
              maxRedirects,
              allowedContentTypes: ["text/html", "application/xhtml+xml"],
              signal: options.signal,
              fetchFn: options.fetchFn,
              dnsLookupFn: options.dnsLookupFn
            });
            if (looksLikeAccessWall(res.body)) {
              failedSubpages += 1;
              warnings.push(`Skipped ${new URL(item.url).pathname} due to access verification wall.`);
              return null;
            }
            const snap = parseHtmlPageSnapshot(res.body, item.url, res.finalUrl, res.statusCode);
            snap.pageType = item.pageType;
            return snap;
          } catch (err: any) {
            if (err instanceof WebsiteAccessError && err.code === "CANCELLED") {
              throw err;
            }
            failedSubpages += 1;
            warnings.push(`Could not retrieve ${new URL(item.url).pathname}: ${err?.message || "unavailable"}`);
            return null;
          }
        })
      );

      for (const snap of batchResults) {
        if (snap) pages.push(snap);
      }
    }

    const result: WebsiteCrawlResult = {
      normalizedUrl: norm.normalizedUrl,
      finalOrigin,
      pagesDiscovered,
      pagesAnalyzed: pages.length,
      pages,
      warnings: warnings.slice(0, 8),
      blockedByRobots: false,
      accessDenied: false,
      partialSuccess: failedSubpages > 0 && pages.length > 0,
      cached: false,
      retrievedAt: new Date().toISOString()
    };

    if (!options.fetchFn && result.pagesAnalyzed > 0) {
      PUBLIC_CRAWL_CACHE.set(cacheKey, {
        result,
        expiresAt: Date.now() + PUBLIC_CRAWL_CACHE_TTL_MS
      });
      if (PUBLIC_CRAWL_CACHE.size > 100) {
        const firstKey = PUBLIC_CRAWL_CACHE.keys().next().value;
        if (firstKey) PUBLIC_CRAWL_CACHE.delete(firstKey);
      }
    }

    return result;
  }
}

export const defaultWebsiteRetrievalProvider = new DefaultHttpWebsiteRetrievalProvider();
