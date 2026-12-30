import { canReadGrowthIntelligence, refreshMarketingGoogleToken } from "./growthIntelligenceAccess";
import { readSearchPerformance, readAnalyticsReport, readYouTubeChannels, MarketingProviderError } from "./growthIntelligenceProviders";
import { readBingQueryStats } from "./growthIntelligenceBing";
import { configuredArticleUrls, inspectMarketingArticles } from "./growthIntelligenceIndexing";

type Identity = { uid: string; admin?: boolean };
type Provider = { status: "ok" | "unavailable" | "not_configured" | "partial"; data?: unknown; reason?: string };
type Dependencies = {
  env: NodeJS.ProcessEnv;
  verify: (token: string) => Promise<Identity>;
  readThreads: () => Promise<unknown>;
  readRevenue: () => Promise<unknown>;
  transport?: typeof fetch;
  now?: () => number;
  audit: (outcome: "unauthenticated" | "denied" | "cache_hit" | "read" | "failed") => void;
};
const EXPECTED_CHANNEL = "UCLWcSIGhrCwcXtS5aiq2YnA";
const CACHE_MS = 5 * 60 * 1000;
const credentialsMissing = { status: "not_configured", reason: "Configure read-only Google authorization." } as const;

async function readProvider(fn: () => Promise<unknown>): Promise<Provider> {
  try { return { status: "ok", data: await fn() }; }
  catch (error) {
    const status = error instanceof MarketingProviderError ? error.status : 0;
    const reason = status === 401 || status === 403 ? "Check provider permission and credentials."
      : status === 429 ? "Provider quota reached. Try again later."
      : "Provider unavailable. Check server configuration or retry later.";
    return { status: "unavailable", reason };
  }
}

export async function collectGrowthIntelligence(deps: Pick<Dependencies, "env" | "transport" | "now" | "readThreads" | "readRevenue">) {
  const env = deps.env;
  const transport = deps.transport ?? fetch;
  const now = deps.now ?? Date.now;
  const end = new Date(now());
  end.setUTCDate(end.getUTCDate() - 3);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const config = {
    clientId: env.GROWTH_GOOGLE_CLIENT_ID?.trim() || "",
    clientSecret: env.GROWTH_GOOGLE_CLIENT_SECRET?.trim() || "",
    refreshToken: env.GROWTH_GOOGLE_REFRESH_TOKEN?.trim() || "",
  };
  const googleConfigured = Boolean(config.clientId && config.clientSecret && config.refreshToken);
  let google: Promise<string> | undefined;
  // Lazily share one token exchange; no promise is created when every Google read is disabled.
  const token = () => (google ??= refreshMarketingGoogleToken(config, transport));
  const googleRead = (fn: (accessToken: string) => Promise<unknown>): Promise<Provider> =>
    googleConfigured ? readProvider(async () => fn(await token())) : Promise.resolve(credentialsMissing);
  const articles = configuredArticleUrls(env.GROWTH_ARTICLE_URLS || "");
  const indexingRead = async (): Promise<Provider> => {
    if (!articles.length) return { status: "not_configured", reason: "Configure the published article URLs." };
    const result = await googleRead(t => inspectMarketingArticles(t, articles, transport));
    if (result.status !== "ok") return result;
    const rows = result.data as Awaited<ReturnType<typeof inspectMarketingArticles>>;
    const healthy = rows.filter(row => row.status === "ok").length;
    if (!healthy) return { status: "unavailable", data: rows, reason: "No article inspection succeeded. Check Search Console access." };
    if (healthy < rows.length || rows.length !== 9) return { status: "partial", data: rows, reason: "Some of the nine article inspections are missing or failed." };
    return result;
  };
  const bingKey = env.GROWTH_BING_API_KEY?.trim();
  const gaProperty = env.GROWTH_GA4_PROPERTY_ID?.trim() || "";
  const [search, analytics, youtube, bing, indexing, threads, revenue] = await Promise.all([
    googleRead(async t => {
      const result = await readSearchPerformance(t, "sc-domain:threadsworks.com", startDate, endDate, transport) as { rows?: unknown };
      if (!result || (result.rows !== undefined && !Array.isArray(result.rows))) throw new Error("Unexpected Search Console response");
      return { rows: result.rows ?? [] };
    }),
    /^\d+$/.test(gaProperty) ? googleRead(async t => {
      const result = await readAnalyticsReport(t, gaProperty, startDate, endDate, transport) as { rows?: unknown; rowCount?: unknown };
      if (!result || (result.rows !== undefined && !Array.isArray(result.rows))) throw new Error("Unexpected Analytics response");
      return { rows: result.rows ?? [], rowCount: typeof result.rowCount === "number" ? result.rowCount : 0 };
    }) : Promise.resolve({ status: "not_configured", reason: "Configure the numeric GA4 property ID." } as Provider),
    googleRead(async t => {
      const result = await readYouTubeChannels(t, transport) as { items?: Array<{ id?: string; statistics?: unknown }> };
      const channel = result.items?.find(item => item.id === EXPECTED_CHANNEL);
      if (!channel) throw new Error("Expected channel unavailable");
      return { id: channel.id, statistics: channel.statistics ?? {} };
    }),
    bingKey ? readProvider(() => readBingQueryStats(bingKey, transport)) : Promise.resolve({ status: "not_configured", reason: "Configure the Bing Webmaster API key." } as Provider),
    indexingRead(),
    readProvider(deps.readThreads),
    readProvider(deps.readRevenue),
  ]);
  return { startDate, endDate, search, analytics, youtube, bing, indexing, threads, revenue, lastSync: new Date(now()).toISOString() };
}

export function createGrowthIntelligenceService(deps: Dependencies) {
  const env = { ...deps.env }; // A credential or owner change requires a server restart.
  const transport = deps.transport ?? fetch;
  const now = deps.now ?? Date.now;
  let cached: { expires: number; value: Awaited<ReturnType<typeof collect>> } | undefined;
  let pending: Promise<Awaited<ReturnType<typeof collect>>> | undefined;

  const collect = () => collectGrowthIntelligence({ ...deps, env, transport, now });

  function audit(outcome: Parameters<Dependencies["audit"]>[0]) {
    // Never include upstream errors, tokens, provider payloads or request URLs.
    try { deps.audit(outcome); } catch { /* Logging failure must not expose data or break authentication. */ }
  }

  return async function overview(header: string) {
    if (!header.startsWith("Bearer ") || !header.slice(7).trim()) {
      audit("unauthenticated");
      return { status: 401, body: { error: "Authentication required" } };
    }
    let identity: Identity;
    try { identity = await deps.verify(header.slice(7)); }
    catch { audit("unauthenticated"); return { status: 401, body: { error: "Invalid authentication" } }; }
    if (!canReadGrowthIntelligence(identity, env.GROWTH_INTELLIGENCE_ADMIN_UID)) {
      audit("denied");
      return { status: 403, body: { error: "Access denied" } };
    }
    // Authorize every request, including cache hits and requests sharing an in-flight refresh.
    try {
      if (cached && cached.expires > now()) {
        audit("cache_hit");
        return { status: 200, body: cached.value };
      }
      if (!pending) pending = collect().then(value => {
        cached = { expires: now() + CACHE_MS, value };
        return value;
      }).finally(() => { pending = undefined; });
      const body = await pending;
      audit("read");
      return { status: 200, body };
    } catch {
      audit("failed");
      return { status: 503, body: { error: "Marketing data unavailable" } };
    }
  };
}
