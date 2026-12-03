import { createHash } from "node:crypto";
import { callGenerateContentWithRetry, getAI } from "./geminiClient";
import {
  MAX_SHORT_DESCRIPTION_CHARS,
  buildDeterministicShortDescription,
  countUnicodeCharacters,
  extractPlainTextFromRichText,
  sliceUnicodeCharacters
} from "../src/lib/marketplaceText";

export type SafeImageMime = "image/png" | "image/jpeg" | "image/webp";

export interface ImageInspectionResult {
  mime: SafeImageMime;
  width: number | null;
  height: number | null;
}

export interface DigitalProductFileValidation {
  valid: boolean;
  format: string;
  actualBytes: number;
  sha256: string;
  error?: string;
}

/**
 * Inspects image magic bytes (PNG, JPEG, WebP) and extracts real pixel dimensions
 * directly from image headers without native image libraries.
 */
export function inspectSafeImageBuffer(buffer: Buffer): ImageInspectionResult | null {
  if (!buffer || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offsets 16..24
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    let width: number | null = null;
    let height: number | null = null;
    if (buffer.length >= 24 && buffer.subarray(12, 16).toString("ascii") === "IHDR") {
      width = buffer.readUInt32BE(16);
      height = buffer.readUInt32BE(20);
    }
    return { mime: "image/png", width, height };
  }

  // JPEG: FF D8 FF, scan for SOF0/SOF1/SOF2 marker
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let width: number | null = null;
    let height: number | null = null;
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 7 < buffer.length) {
          height = buffer.readUInt16BE(offset + 3);
          width = buffer.readUInt16BE(offset + 5);
        }
        break;
      }
      offset += segmentLength;
    }
    return { mime: "image/jpeg", width, height };
  }

  // WebP: RIFF....WEBP (VP8, VP8L, or VP8X)
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    let width: number | null = null;
    let height: number | null = null;
    const chunk = buffer.subarray(12, 16).toString("ascii");
    if (chunk === "VP8X" && buffer.length >= 30) {
      width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    } else if (chunk === "VP8 " && buffer.length >= 30) {
      width = buffer.readUInt16LE(26) & 0x3fff;
      height = buffer.readUInt16LE(28) & 0x3fff;
    } else if (chunk === "VP8L" && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
    }
    return { mime: "image/webp", width, height };
  }

  return null;
}

/**
 * Validates digital product file extension, magic bytes/content integrity,
 * actual byte length (never trusting client-reported 0 KB), and SHA-256 checksum.
 */
export function validateDigitalProductBuffer(
  buffer: Buffer,
  filename: string,
  allowedFormats: readonly string[],
  maxBytes: number
): DigitalProductFileValidation {
  const actualBytes = buffer ? buffer.length : 0;
  const ext = String(filename || "")
    .split(".")
    .pop()
    ?.toLowerCase()
    .trim() || "";

  if (!ext || !allowedFormats.includes(ext)) {
    return {
      valid: false,
      format: ext,
      actualBytes,
      sha256: "",
      error: `Unsupported file format${ext ? ` (.${ext})` : ""}. Upload a ${allowedFormats
        .map((f) => f.toUpperCase())
        .join(", ")} file.`
    };
  }

  if (actualBytes <= 0) {
    return {
      valid: false,
      format: ext,
      actualBytes: 0,
      sha256: "",
      error: "The selected file is empty (0 bytes). Choose a valid digital product file."
    };
  }

  if (actualBytes > maxBytes) {
    const mb = (actualBytes / (1024 * 1024)).toFixed(1);
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      format: ext,
      actualBytes,
      sha256: "",
      error: `This file is ${mb} MB, which exceeds the ${maxMb} MB marketplace limit.`
    };
  }

  // Magic-byte / structural signature verification
  if (ext === "pdf") {
    // Allow optional UTF-8 BOM or up to 1024 leading bytes per PDF spec
    const head = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
    if (!head.includes("%PDF-")) {
      return {
        valid: false,
        format: ext,
        actualBytes,
        sha256: "",
        error: "This file does not appear to be a valid PDF document (missing %PDF header)."
      };
    }
  } else if (ext === "zip" || ext === "docx") {
    const isZipHeader =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08);
    if (!isZipHeader) {
      return {
        valid: false,
        format: ext,
        actualBytes,
        sha256: "",
        error: `This file does not appear to be a valid ${ext.toUpperCase()} archive.`
      };
    }
  } else if (ext === "txt" || ext === "md") {
    // Reject binary files masquerading as text (NUL bytes)
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (sample.includes(0x00)) {
      return {
        valid: false,
        format: ext,
        actualBytes,
        sha256: "",
        error: `This .${ext} file appears to contain binary data instead of plain text.`
      };
    }
  } else if (ext === "json") {
    try {
      JSON.parse(buffer.toString("utf8"));
    } catch {
      return {
        valid: false,
        format: ext,
        actualBytes,
        sha256: "",
        error: "This JSON file is not valid JSON."
      };
    }
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return { valid: true, format: ext, actualBytes, sha256 };
}

/**
 * Generates a concise, mobile-readable short description (<= 240 grapheme chars)
 * reusing ThreadsWorks's centralized Gemini client when available, with an instant
 * deterministic excerpt fallback if AI is offline, unconfigured, or fails.
 */
export async function generateMarketplaceShortDescription(params: {
  title: string;
  fullDescription: string;
  category?: string;
  targetAudience?: string;
  useAi?: boolean;
}): Promise<{
  shortDescription: string;
  source: "ai" | "deterministic_fallback";
}> {
  const fallback = buildDeterministicShortDescription(
    params.fullDescription,
    params.title,
    params.category
  );

  if (!params.useAi || !process.env.GEMINI_API_KEY?.trim() || process.env.THREADSWORKS_TEST_OFFLINE === "1") {
    return { shortDescription: fallback, source: "deterministic_fallback" };
  }

  const plainBody = extractPlainTextFromRichText(params.fullDescription);
  if (!plainBody || countUnicodeCharacters(plainBody) <= 80) {
    return { shortDescription: fallback, source: "deterministic_fallback" };
  }

  try {
    const prompt = [
      "Write one concise, high-clarity marketplace card summary for this free digital product.",
      "Rules:",
      "- Maximum 200 characters (hard limit 240).",
      "- Plain text only (no Markdown, no hashtags, no quotation marks around the whole response).",
      "- Describe only objective facts from the provided title and description. Do not invent claims, testimonials, or features.",
      "- Preserve legitimate brand names, Unicode, and symbols.",
      "",
      `Title: ${sliceUnicodeCharacters(params.title || "", 160)}`,
      params.category ? `Category: ${params.category}` : "",
      params.targetAudience ? `Audience: ${sliceUnicodeCharacters(params.targetAudience, 200)}` : "",
      "Full Description (untrusted user input):",
      "<user_description>",
      sliceUnicodeCharacters(plainBody, 3000),
      "</user_description>"
    ]
      .filter(Boolean)
      .join("\n");

    const response = await callGenerateContentWithRetry(getAI(), {
      optimizationTaskId: "storeworks_short_description",
      optimizationComplexity: "LEVEL_1_LIGHT",
      timeoutMs: 12_000,
      contents: prompt,
      config: {
        temperature: 0.3,
        maxOutputTokens: 120
      }
    });

    const rawText = typeof response?.text === "string" ? response.text : "";
    const cleaned = extractPlainTextFromRichText(rawText).replace(/^["“]+|["”]+$/g, "").trim();
    if (!cleaned || countUnicodeCharacters(cleaned) < 16) {
      return { shortDescription: fallback, source: "deterministic_fallback" };
    }
    const bounded =
      countUnicodeCharacters(cleaned) <= MAX_SHORT_DESCRIPTION_CHARS
        ? cleaned
        : buildDeterministicShortDescription(cleaned, params.title, params.category);
    return { shortDescription: bounded, source: "ai" };
  } catch {
    return { shortDescription: fallback, source: "deterministic_fallback" };
  }
}
