/** Server-only helpers. Never expose token results to browser clients. */
export function canReadGrowthIntelligence(identity: {uid: string; admin?: boolean} | null, allowedUid: string | undefined): boolean {
  return Boolean(identity?.uid && identity.admin === true && allowedUid?.trim() && identity.uid === allowedUid.trim());
}
export async function refreshMarketingGoogleToken(config: {clientId: string; clientSecret: string; refreshToken: string}, transport: typeof fetch = fetch): Promise<string> {
  if (!config.clientId.trim() || !config.clientSecret.trim() || !config.refreshToken.trim()) throw new Error("Google marketing authorization not configured");
  const response = await transport("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({client_id: config.clientId, client_secret: config.clientSecret, refresh_token: config.refreshToken, grant_type: "refresh_token"}),
    signal: AbortSignal.timeout(15000),
    redirect: "error"
  });
  if (!response.ok) throw new Error("Google marketing authorization failed (" + response.status + ")");
  const payload = await response.json() as {access_token?: unknown};
  if (typeof payload.access_token !== "string" || !payload.access_token.trim()) throw new Error("Google marketing authorization returned no token");
  return payload.access_token;
}
