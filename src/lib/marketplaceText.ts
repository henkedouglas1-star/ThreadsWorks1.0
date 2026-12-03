/**
 * Shared client + server Unicode, rich-text sanitization, formatting AST,
 * deterministic short-description generation, and field-level validation
 * for StoreWorks Digital Marketplace.
 *
 * Zero DOM or Node-only dependencies so frontend and backend apply identical
 * counting, sanitization, and validation rules.
 */

export const MAX_TITLE_CHARS = 160;
export const MAX_FULL_DESCRIPTION_CHARS = 10_000;
export const MAX_SHORT_DESCRIPTION_CHARS = 240;
export const MAX_TARGET_AUDIENCE_CHARS = 240;
export const MAX_BIO_CHARS = 600;
export const MAX_CREATOR_NAME_CHARS = 80;
export const MAX_REPORT_DETAILS_CHARS = 1_000;

let cachedSegmenter: Intl.Segmenter | null | undefined;

function getGraphemeSegmenter(): Intl.Segmenter | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      cachedSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    } else {
      cachedSegmenter = null;
    }
  } catch {
    cachedSegmenter = null;
  }
  return cachedSegmenter;
}

/**
 * Normalizes line endings (\r\n and \r -> \n) and removes unsafe ASCII control
 * characters while preserving tabs, newlines, emojis (including ZWJ sequences),
 * trademark/copyright/currency/math/arrow symbols, curly quotes, accented
 * characters, and all international scripts.
 */
export function normalizeMarketplaceText(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/\r\n?/g, "\n")
    // Strip ASCII control bytes except \t (0x09) and \n (0x0A), plus C1 controls and BOM
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFEFF]/g, "");
}

/**
 * Counts user-perceived Unicode grapheme clusters identically on frontend and backend.
 * Combined emoji sequences (e.g. family emoji, flags, skin-tone modifiers) count as 1.
 * Normalizes CRLF -> LF before counting so multipart form submission never drifts.
 */
export function countUnicodeCharacters(input: unknown): number {
  const normalized = normalizeMarketplaceText(input);
  if (!normalized) return 0;
  const segmenter = getGraphemeSegmenter();
  if (segmenter) {
    let count = 0;
    for (const _seg of segmenter.segment(normalized)) {
      count += 1;
    }
    return count;
  }
  return Array.from(normalized).length;
}

/**
 * Safely slices text to a maximum grapheme cluster length without splitting
 * surrogate pairs, combining marks, or ZWJ emoji sequences.
 */
export function sliceUnicodeCharacters(input: string, maxChars: number): string {
  const normalized = normalizeMarketplaceText(input);
  if (!normalized || maxChars <= 0) return "";
  const segmenter = getGraphemeSegmenter();
  if (segmenter) {
    let out = "";
    let count = 0;
    for (const seg of segmenter.segment(normalized)) {
      if (count >= maxChars) break;
      out += seg.segment;
      count += 1;
    }
    return out;
  }
  return Array.from(normalized).slice(0, maxChars).join("");
}

/**
 * Validates that a URL is safe for public rendering as a clickable hyperlink.
 * Strictly allows http:// and https:// with no embedded credentials.
 */
export function isSafeMarketplaceHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (/[\u0000-\u001F\s]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export interface SanitizeRichTextResult {
  text: string;
  hadDangerousHtml: boolean;
  strippedPatterns: string[];
}

/**
 * Converts pasted safe formatting where present and strips/neutralizes dangerous
 * HTML, script tags, event handlers, and unsafe URI schemes while preserving
 * legitimate Unicode, emojis, math/arrows/symbols, and Markdown formatting.
 */
export function sanitizeMarketplaceRichText(input: unknown): SanitizeRichTextResult {
  let text = normalizeMarketplaceText(input);
  const strippedPatterns: string[] = [];

  if (!text) {
    return { text: "", hadDangerousHtml: false, strippedPatterns };
  }

  // 1. Remove dangerous executable/embedded tag blocks completely (including inner code)
  const dangerousBlockRegex =
    /<\s*(script|style|iframe|object|embed|svg|math|form|meta|link|base|template|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
  if (dangerousBlockRegex.test(text)) {
    strippedPatterns.push("dangerous_tag_block");
    text = text.replace(dangerousBlockRegex, "");
  }

  // 2. Remove standalone / unclosed dangerous tags
  const dangerousSingleRegex =
    /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|meta|link|base|img|video|audio|source|body|html|head)\b[^>]*>/gi;
  if (dangerousSingleRegex.test(text)) {
    strippedPatterns.push("dangerous_tag");
    text = text.replace(dangerousSingleRegex, "");
  }

  // 3. Convert benign pasted HTML formatting from Google Docs / ChatGPT into safe Markdown
  // Links: <a href="https://...">label</a> -> [label](https://...) (only if URL is safe)
  text = text.replace(
    /<\s*a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\s*\/\s*a\s*>/gi,
    (_m, h1, h2, h3, inner) => {
      const href = String(h1 || h2 || h3 || "").trim();
      const label = String(inner || "").replace(/<[^>]+>/g, "").trim();
      if (isSafeMarketplaceHref(href)) {
        return `[${label || href}](${href})`;
      }
      strippedPatterns.push("unsafe_link_href");
      return label;
    }
  );
  text = text.replace(/<\s*h1\b[^>]*>([\s\S]*?)<\s*\/\s*h1\s*>/gi, "\n# $1\n");
  text = text.replace(/<\s*h2\b[^>]*>([\s\S]*?)<\s*\/\s*h2\s*>/gi, "\n## $1\n");
  text = text.replace(/<\s*h[3-6]\b[^>]*>([\s\S]*?)<\s*\/\s*h[3-6]\s*>/gi, "\n### $1\n");
  text = text.replace(/<\s*(strong|b)\b[^>]*>([\s\S]*?)<\s*\/\s*\1\s*>/gi, "**$2**");
  text = text.replace(/<\s*(em|i)\b[^>]*>([\s\S]*?)<\s*\/\s*\1\s*>/gi, "*$2*");
  text = text.replace(/<\s*li\b[^>]*>([\s\S]*?)<\s*\/\s*li\s*>/gi, "\n- $1");
  text = text.replace(/<\s*br\s*\/?\s*>/gi, "\n");
  text = text.replace(/<\s*\/?\s*(p|div|ul|ol|blockquote|section|article|span)\b[^>]*>/gi, "\n");

  // 4. Strip any remaining raw HTML tags (e.g. <div onmouseover=...>) while preserving math like "x < 5" or "a < b > c"
  const remainingHtmlTagRegex = /<\/?[a-zA-Z][a-zA-Z0-9-]*(\s+[^<>]*)?\/?>/g;
  if (remainingHtmlTagRegex.test(text)) {
    strippedPatterns.push("raw_html_tag");
    text = text.replace(remainingHtmlTagRegex, "");
  }

  // 5. Neutralize dangerous Markdown link protocols: [text](javascript:...) or data:/vbscript:
  const unsafeMdLinkRegex = /\[([^\]]+)\]\(\s*(?:javascript|vbscript|data|file)\s*:[^)]*\)/gi;
  if (unsafeMdLinkRegex.test(text)) {
    strippedPatterns.push("unsafe_markdown_link");
    text = text.replace(unsafeMdLinkRegex, "$1");
  }

  // 6. Neutralize bare javascript:/vbscript:/data:text/html schemes and inline event-handler payloads
  const unsafeSchemeRegex = /\b(?:javascript|vbscript)\s*:/gi;
  if (unsafeSchemeRegex.test(text)) {
    strippedPatterns.push("unsafe_uri_scheme");
    text = text.replace(unsafeSchemeRegex, "");
  }
  const dataHtmlRegex = /\bdata\s*:\s*text\/html/gi;
  if (dataHtmlRegex.test(text)) {
    strippedPatterns.push("unsafe_data_uri");
    text = text.replace(dataHtmlRegex, "");
  }

  // Collapse excessive blank lines (keep intentional paragraph spacing)
  text = text.replace(/\n{4,}/g, "\n\n\n").trim();

  return {
    text,
    hadDangerousHtml: strippedPatterns.length > 0,
    strippedPatterns
  };
}

export type RichTextInlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "link"; label: string; href: string };

export type RichTextBlock =
  | { type: "heading"; level: 1 | 2 | 3; tokens: RichTextInlineToken[] }
  | { type: "paragraph"; lines: RichTextInlineToken[][] }
  | { type: "ul"; items: RichTextInlineToken[][] }
  | { type: "ol"; items: RichTextInlineToken[][] };

/**
 * Parses a single line into safe inline tokens: bold (**text**), italic (*text* or _text_),
 * safe Markdown links [label](https://...), and safe bare https:// URLs.
 */
export function parseRichTextInline(line: string): RichTextInlineToken[] {
  const tokens: RichTextInlineToken[] = [];
  if (!line) return tokens;

  const pattern =
    /\[([^\]]{1,200})\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]{1,500})\*\*|(?<!\*)\*([^*\n]{1,500})\*(?!\*)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", value: line.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      const href = match[2].trim();
      if (isSafeMarketplaceHref(href)) {
        tokens.push({ type: "link", label: match[1], href });
      } else {
        tokens.push({ type: "text", value: match[1] });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: "bold", value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "italic", value: match[4] });
    } else if (match[5] !== undefined) {
      const href = match[5].trim();
      if (isSafeMarketplaceHref(href)) {
        tokens.push({ type: "link", label: href, href });
      } else {
        tokens.push({ type: "text", value: href });
      }
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: "text", value: line.slice(lastIndex) });
  }
  return tokens;
}

/**
 * Parses sanitized rich text into structured blocks (headings, paragraphs with
 * preserved line breaks, bullet lists, numbered lists) for XSS-free React rendering.
 */
export function parseRichTextBlocks(input: string): RichTextBlock[] {
  const sanitized = sanitizeMarketplaceRichText(input).text;
  if (!sanitized) return [];

  const lines = sanitized.split("\n");
  const blocks: RichTextBlock[] = [];
  let i = 0;

  const isBullet = (s: string) => /^\s*(?:[-*•▪◦●])\s+(.+)$/.exec(s);
  const isNumbered = (s: string) => /^\s*\d+[.)]\s+(.+)$/.exec(s);
  const isHeading = (s: string) => /^\s*(#{1,3})\s+(.+)$/.exec(s);

  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) {
      i += 1;
      continue;
    }

    const headingMatch = isHeading(raw);
    if (headingMatch) {
      const level = Math.min(3, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3;
      blocks.push({
        type: "heading",
        level,
        tokens: parseRichTextInline(headingMatch[2].trim())
      });
      i += 1;
      continue;
    }

    if (isBullet(raw)) {
      const items: RichTextInlineToken[][] = [];
      while (i < lines.length) {
        const m = isBullet(lines[i]);
        if (!m) break;
        items.push(parseRichTextInline(m[1].trim()));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (isNumbered(raw)) {
      const items: RichTextInlineToken[][] = [];
      while (i < lines.length) {
        const m = isNumbered(lines[i]);
        if (!m) break;
        items.push(parseRichTextInline(m[1].trim()));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const paraLines: RichTextInlineToken[][] = [];
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim() || isHeading(line) || isBullet(line) || isNumbered(line)) {
        break;
      }
      paraLines.push(parseRichTextInline(line));
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paraLines });
    }
  }

  return blocks;
}

/**
 * Strips Markdown formatting tokens to produce clean plain text while preserving
 * all Unicode characters, emojis, symbols, and international text.
 */
export function extractPlainTextFromRichText(input: unknown): string {
  const sanitized = sanitizeMarketplaceRichText(input).text;
  if (!sanitized) return "";
  return sanitized
    .replace(/^\s*#{1,3}\s+/gm, "")
    .replace(/^\s*(?:[-*•▪◦●]|\d+[.)])\s+/gm, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
    .replace(/\n+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Extracts concise key benefit bullets (up to maxItems) from a rich-text description
 * for ThreadsWorks promotional handoff.
 */
export function extractBenefitsFromDescription(input: unknown, maxItems = 4): string[] {
  const sanitized = sanitizeMarketplaceRichText(input).text;
  if (!sanitized) return [];
  const bullets: string[] = [];
  for (const line of sanitized.split("\n")) {
    const m = /^\s*(?:[-*•▪◦●]|\d+[.)])\s+(.+)$/.exec(line);
    if (m) {
      const cleaned = extractPlainTextFromRichText(m[1]);
      if (cleaned && cleaned.length >= 6) {
        bullets.push(sliceUnicodeCharacters(cleaned, 140));
        if (bullets.length >= maxItems) break;
      }
    }
  }
  return bullets;
}

/**
 * Deterministic, mobile-readable short description generator (<= 240 grapheme chars).
 * Used as an immediate default and reliable fallback whenever AI generation is unavailable.
 */
export function buildDeterministicShortDescription(
  fullDescription: unknown,
  title?: string,
  category?: string,
  maxChars = MAX_SHORT_DESCRIPTION_CHARS
): string {
  const plain = extractPlainTextFromRichText(fullDescription);
  if (!plain) {
    const safeTitle = normalizeMarketplaceText(title || "").trim();
    const safeCat = normalizeMarketplaceText(category || "resource").trim().toLowerCase();
    return safeTitle
      ? sliceUnicodeCharacters(`Free ${safeCat}: ${safeTitle}`, maxChars)
      : "";
  }

  if (countUnicodeCharacters(plain) <= maxChars) {
    return plain;
  }

  // Prefer ending cleanly at a sentence boundary within maxChars
  const clipped = sliceUnicodeCharacters(plain, maxChars - 1);
  const sentenceBreak = Math.max(
    clipped.lastIndexOf(". "),
    clipped.lastIndexOf("! "),
    clipped.lastIndexOf("? "),
    clipped.lastIndexOf("。"),
    clipped.lastIndexOf("！")
  );
  if (sentenceBreak >= Math.floor(clipped.length * 0.45)) {
    return clipped.slice(0, sentenceBreak + 1).trim();
  }

  // Otherwise break on the last whitespace to avoid cutting words mid-token
  const wordBreak = clipped.lastIndexOf(" ");
  if (wordBreak >= Math.floor(clipped.length * 0.6)) {
    return `${clipped.slice(0, wordBreak).trim()}…`;
  }
  return `${clipped.trim()}…`;
}

export type MarketplaceFieldErrorKey =
  | "title"
  | "description"
  | "shortDescription"
  | "category"
  | "productType"
  | "targetAudience"
  | "file"
  | "cover"
  | "profile"
  | "publicationConfirmed";

export type MarketplaceFieldErrors = Partial<Record<MarketplaceFieldErrorKey, string>>;

export interface ListingFieldValidationInput {
  title?: unknown;
  description?: unknown;
  shortDescription?: unknown;
  category?: unknown;
  productType?: unknown;
  targetAudience?: unknown;
  allowedCategories: readonly string[];
  allowedProductTypes?: readonly string[];
  requireTitle?: boolean;
  requireCategory?: boolean;
}

export interface ListingFieldValidationResult {
  valid: boolean;
  fieldErrors: MarketplaceFieldErrors;
  errorSummary: string;
  normalized: {
    title: string;
    description: string;
    shortDescription: string;
    targetAudience: string;
    hadDangerousHtml: boolean;
  };
}

/**
 * Shared field-by-field validator executed identically on frontend and backend.
 * Eliminates opaque generic errors like "Check the title, category, description, and file."
 */
export function validateMarketplaceListingFields(
  input: ListingFieldValidationInput
): ListingFieldValidationResult {
  const fieldErrors: MarketplaceFieldErrors = {};

  const titleRaw = normalizeMarketplaceText(input.title).trim();
  const titleCount = countUnicodeCharacters(titleRaw);
  if (input.requireTitle !== false && !titleRaw) {
    fieldErrors.title = "Enter a product title.";
  } else if (titleCount > MAX_TITLE_CHARS) {
    fieldErrors.title = `Product title is ${titleCount.toLocaleString()} characters (maximum ${MAX_TITLE_CHARS.toLocaleString()}).`;
  }

  const descSanitized = sanitizeMarketplaceRichText(input.description ?? "");
  const descCount = countUnicodeCharacters(descSanitized.text);
  if (descCount > MAX_FULL_DESCRIPTION_CHARS) {
    fieldErrors.description = `Full description is ${descCount.toLocaleString()} characters (maximum ${MAX_FULL_DESCRIPTION_CHARS.toLocaleString()}).`;
  }

  const shortRaw = extractPlainTextFromRichText(input.shortDescription ?? "");
  const shortCount = countUnicodeCharacters(shortRaw);
  if (shortCount > MAX_SHORT_DESCRIPTION_CHARS) {
    fieldErrors.shortDescription = `Short description is ${shortCount.toLocaleString()} characters (maximum ${MAX_SHORT_DESCRIPTION_CHARS.toLocaleString()}).`;
  }

  if (input.requireCategory !== false) {
    if (typeof input.category !== "string" || !input.allowedCategories.includes(input.category)) {
      fieldErrors.category = "Choose a valid product category.";
    }
  } else if (
    input.category !== undefined &&
    (typeof input.category !== "string" || !input.allowedCategories.includes(input.category))
  ) {
    fieldErrors.category = "Choose a valid product category.";
  }

  if (
    input.productType !== undefined &&
    input.allowedProductTypes &&
    (typeof input.productType !== "string" || !input.allowedProductTypes.includes(input.productType))
  ) {
    fieldErrors.productType = "Choose a valid product type.";
  }

  const audienceRaw = normalizeMarketplaceText(input.targetAudience ?? "").trim();
  const audienceCount = countUnicodeCharacters(audienceRaw);
  if (audienceCount > MAX_TARGET_AUDIENCE_CHARS) {
    fieldErrors.targetAudience = `Target audience is ${audienceCount.toLocaleString()} characters (maximum ${MAX_TARGET_AUDIENCE_CHARS.toLocaleString()}).`;
  }

  const orderedErrors = Object.values(fieldErrors).filter(Boolean) as string[];
  return {
    valid: orderedErrors.length === 0,
    fieldErrors,
    errorSummary: orderedErrors[0] || "",
    normalized: {
      title: titleRaw,
      description: descSanitized.text,
      shortDescription: shortRaw,
      targetAudience: audienceRaw,
      hadDangerousHtml: descSanitized.hadDangerousHtml
    }
  };
}
