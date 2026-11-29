export const RESPONDER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const RESPONDER_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ResponderImage = { mimeType: typeof RESPONDER_IMAGE_TYPES[number]; data: string };

export function validateResponderImage(value: unknown): ResponderImage | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") throw new Error("Invalid screenshot.");
  const { mimeType, data } = value as Record<string, unknown>;
  if (typeof mimeType !== "string" || !RESPONDER_IMAGE_TYPES.some(t => t === mimeType) ||
      typeof data !== "string" || !data || data.length > Math.ceil(RESPONDER_IMAGE_MAX_BYTES / 3) * 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) throw new Error("Upload a PNG, JPEG or WebP screenshot up to 5 MB.");
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > RESPONDER_IMAGE_MAX_BYTES || bytes.toString("base64") !== data) throw new Error("Invalid screenshot.");
  const valid = mimeType === "image/png" ? bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) :
    mimeType === "image/jpeg" ? bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
    bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  if (!valid) throw new Error("Screenshot format does not match its contents.");
  return { mimeType: mimeType as ResponderImage["mimeType"], data };
}
export function parseResponderInput(body: unknown) {
  if (!body || typeof body !== "object") throw new Error("Enter a post or upload a screenshot.");
  const input = body as Record<string, unknown>;
  const post = input.post === undefined ? "" : input.post;
  if (typeof post !== "string" || post.length > 5000) throw new Error("Enter a post up to 5000 characters.");
  const image = validateResponderImage(input.image);
  if (!post.trim() && !image) throw new Error("Enter a post or upload a screenshot.");
  return { post: post.trim(), image };
}
