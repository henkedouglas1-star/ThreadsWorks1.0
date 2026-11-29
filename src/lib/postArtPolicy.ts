/** Server-side policy for optional post artwork. UTC calendar periods. */
export const POST_ART_IMAGES_PER_REQUEST = 1;
export function postArtAllowance(isPro: boolean, now: Date = new Date()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  if (!isPro) start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + (isPro ? 1 : 7));
  return { limit: 1, period: isPro ? "day" : "week", start: start.toISOString(), end: end.toISOString() };
}

export function postArtRequestUrl(origin: string, path = ""): string {
  if (path !== "" && !/^\/[a-f0-9]{64}\/image$/.test(path)) throw new Error("Invalid artwork path.");
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol)) throw new Error("Invalid artwork origin.");
  return new URL("/api/post-art" + path, base.origin).href;
}
export function parsePostArtAsset(value: unknown): { id: string; postId: string; createdAt?: string } {
  const a = value as Record<string, unknown> | null;
  if (!a || typeof a.id !== "string" || !/^[a-f0-9]{64}$/.test(a.id) || typeof a.postId !== "string" || !a.postId.trim()) throw new Error("Artwork server returned an invalid asset. Check the album before retrying.");
  return { id: a.id, postId: a.postId, ...(typeof a.createdAt === "string" ? { createdAt: a.createdAt } : {}) };
}
export function parsePostArtList(value: unknown): ReturnType<typeof parsePostArtAsset>[] {
  const data = value as { images?: unknown } | null;
  if (!data || !Array.isArray(data.images)) throw new Error("Unable to verify saved artwork. Retry when connected.");
  return data.images.map(parsePostArtAsset);
}
