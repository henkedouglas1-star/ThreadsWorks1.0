/** Server-only read adapters. Tokens must be obtained by authorized callers. */
export class MarketingProviderError extends Error {
  constructor(public readonly status: number) {
    super("Marketing provider request failed (" + status + ")");
  }
}
async function request(url: URL, token: string, body?: unknown, transport: typeof fetch = fetch): Promise<unknown> {
  if (!token.trim()) throw new MarketingProviderError(401);
  const response = await transport(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    cache: "no-store"
  });
  if (!response.ok) throw new MarketingProviderError(response.status);
  return response.json();
}
export function readSearchPerformance(token: string, site: string, startDate: string, endDate: string, transport: typeof fetch = fetch) {
  const url = new URL("https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(site) + "/searchAnalytics/query");
  return request(url, token, { startDate, endDate, dimensions: ["date"], rowLimit: 1000 }, transport);
}
export function inspectSearchUrl(token: string, siteUrl: string, inspectionUrl: string, transport: typeof fetch = fetch) {
  return request(new URL("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"), token, { siteUrl, inspectionUrl }, transport);
}
export function readYouTubeChannels(token: string, transport: typeof fetch = fetch) {
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.search = new URLSearchParams({ part: "snippet,statistics", mine: "true" }).toString();
  return request(url, token, undefined, transport);
}
export function readAnalyticsReport(token: string, propertyId: string, startDate: string, endDate: string, transport: typeof fetch = fetch) {
  if (!/^\d+$/.test(propertyId)) throw new Error("Invalid GA4 property ID");
  return request(new URL("https://analyticsdata.googleapis.com/v1beta/properties/" + propertyId + ":runReport"), token, {
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: "sessionSourceMedium" }],
    metrics: [{ name: "sessions" }, { name: "keyEvents" }],
    limit: 100
  }, transport);
}
