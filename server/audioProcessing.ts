import zlib from "node:zlib";
import type { PauseDurationPreset } from "../src/types/articleToAudio";

export const STANDARD_SAMPLE_RATE = 24000;
export const STANDARD_CHANNELS = 1;
export const STANDARD_BIT_DEPTH = 16;

export interface ParsedPcmAudio {
  samples: Int16Array;
  sampleRate: number;
  channels: number;
  durationSeconds: number;
}

export interface AudioId3Metadata {
  title?: string;
  showName?: string;
  creatorName?: string;
  episodeNumber?: number | null;
  description?: string;
}

export interface ExtractedDocumentResult {
  text: string;
  detectedType: "txt" | "docx" | "pdf";
  warnings: string[];
}

const MAX_UPLOAD_BYTES_DEFAULT = 5 * 1024 * 1024; // 5 MB

const PAUSE_MS_MAP: Record<PauseDurationPreset, number> = {
  short: 240,
  natural: 450,
  thoughtful: 700,
  dramatic: 950
};

/**
 * Extracts 16-bit mono PCM samples from either:
 * - A complete RIFF/WAVE buffer (returned by Gemini 3.8 TTS unary requests)
 * - Raw 16-bit little-endian PCM (returned by Gemini 2.5 TTS / audio/L16)
 */
export function extractPcmFromProviderAudio(
  buffer: Buffer,
  mimeType?: string
): ParsedPcmAudio {
  if (!Buffer.isBuffer(buffer) || buffer.length < 2) {
    throw new Error("Audio provider returned an empty audio buffer.");
  }

  // Check for RIFF....WAVE container
  if (
    buffer.length >= 44 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    let sampleRate = STANDARD_SAMPLE_RATE;
    let channels = STANDARD_CHANNELS;
    let bitsPerSample = STANDARD_BIT_DEPTH;
    let dataOffset = -1;
    let dataSize = 0;

    let offset = 12;
    while (offset + 8 <= buffer.length) {
      const chunkId = buffer.subarray(offset, offset + 4).toString("ascii");
      const chunkSize = buffer.readUInt32LE(offset + 4);
      const bodyStart = offset + 8;

      if (chunkId === "fmt " && bodyStart + 16 <= buffer.length) {
        channels = Math.max(1, buffer.readUInt16LE(bodyStart + 2));
        sampleRate = Math.max(8000, buffer.readUInt32LE(bodyStart + 4));
        bitsPerSample = buffer.readUInt16LE(bodyStart + 14) || 16;
      } else if (chunkId === "data") {
        dataOffset = bodyStart;
        dataSize = Math.min(chunkSize, buffer.length - bodyStart);
        break;
      }

      const padded = chunkSize + (chunkSize % 2);
      if (padded <= 0) break;
      offset = bodyStart + padded;
    }

    if (dataOffset >= 0 && dataSize >= 2) {
      if (bitsPerSample !== 16) {
        throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}-bit.`);
      }
      const frameCount = Math.floor(dataSize / (2 * channels));
      const mono = new Int16Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          sum += buffer.readInt16LE(dataOffset + (i * channels + c) * 2);
        }
        mono[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
      }
      const resampled =
        sampleRate === STANDARD_SAMPLE_RATE
          ? mono
          : resampleMonoPcm(mono, sampleRate, STANDARD_SAMPLE_RATE);
      return {
        samples: resampled,
        sampleRate: STANDARD_SAMPLE_RATE,
        channels: 1,
        durationSeconds: resampled.length / STANDARD_SAMPLE_RATE
      };
    }
  }

  // Raw 16-bit LE PCM fallback (audio/L16;rate=24000 or audio/pcm)
  let rawSampleRate = STANDARD_SAMPLE_RATE;
  const rateMatch = String(mimeType || "").match(/rate=(\d{4,6})/i);
  if (rateMatch) {
    const parsedRate = Number(rateMatch[1]);
    if (Number.isFinite(parsedRate) && parsedRate >= 8000 && parsedRate <= 96000) {
      rawSampleRate = parsedRate;
    }
  }

  const sampleCount = Math.floor(buffer.length / 2);
  const raw = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    raw[i] = buffer.readInt16LE(i * 2);
  }
  const resampled =
    rawSampleRate === STANDARD_SAMPLE_RATE
      ? raw
      : resampleMonoPcm(raw, rawSampleRate, STANDARD_SAMPLE_RATE);

  return {
    samples: resampled,
    sampleRate: STANDARD_SAMPLE_RATE,
    channels: 1,
    durationSeconds: resampled.length / STANDARD_SAMPLE_RATE
  };
}

/**
 * Linear resampler to unify all segments to 24kHz mono PCM.
 */
export function resampleMonoPcm(
  input: Int16Array,
  fromRate: number,
  toRate: number
): Int16Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(input.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    const val = input[idx0] * (1 - frac) + input[idx1] * frac;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(val)));
  }
  return out;
}

/**
 * Trims excessive leading/trailing silence, clamps overly long internal silence (>1.4s),
 * normalizes loudness with a soft limiter to prevent clipping, and applies gentle 10ms fades.
 */
export function normalizeAndTrimPcm(
  samples: Int16Array,
  sampleRate: number = STANDARD_SAMPLE_RATE
): Int16Array {
  if (samples.length === 0) return samples;

  const silenceThreshold = 260; // ~ -42 dBFS
  const maxEdgeSilenceSamples = Math.round(sampleRate * 0.12); // keep 120ms natural room tail
  const maxInternalSilenceSamples = Math.round(sampleRate * 1.25); // clamp >1.25s silence

  // 1. Trim leading/trailing silence
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < silenceThreshold) {
    start++;
  }
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < silenceThreshold) {
    end--;
  }

  if (start >= end) {
    return samples;
  }

  const trimmedStart = Math.max(0, start - maxEdgeSilenceSamples);
  const trimmedEnd = Math.min(samples.length, end + 1 + maxEdgeSilenceSamples);

  // 2. Clamp overly long internal silence runs
  const clamped: number[] = [];
  let silentRun = 0;
  for (let i = trimmedStart; i < trimmedEnd; i++) {
    const s = samples[i];
    if (Math.abs(s) < silenceThreshold) {
      silentRun++;
      if (silentRun <= maxInternalSilenceSamples) {
        clamped.push(s);
      }
    } else {
      silentRun = 0;
      clamped.push(s);
    }
  }

  // 3. Measure RMS & Peak for broadcast-safe normalization
  let sumSq = 0;
  let peak = 0;
  let activeCount = 0;
  for (let i = 0; i < clamped.length; i++) {
    const abs = Math.abs(clamped[i]);
    if (abs > peak) peak = abs;
    if (abs >= silenceThreshold) {
      sumSq += clamped[i] * clamped[i];
      activeCount++;
    }
  }

  const rms = activeCount > 0 ? Math.sqrt(sumSq / activeCount) : 0;
  const targetRms = 5200; // ~ -16 dBFS spoken voice target
  const peakCeiling = 28500; // ~ -1.2 dBFS ceiling

  let gain = 1.0;
  if (rms > 150) {
    gain = targetRms / rms;
  }
  if (peak > 0 && peak * gain > peakCeiling) {
    gain = peakCeiling / peak;
  }
  // Keep gain bounded so quiet noise floors don't get boosted absurdly
  gain = Math.max(0.4, Math.min(3.5, gain));

  const out = new Int16Array(clamped.length);
  for (let i = 0; i < clamped.length; i++) {
    const scaled = clamped[i] * gain;
    // Soft tanh limiter above 29000 to prevent harsh digital clipping
    let limited = scaled;
    if (Math.abs(scaled) > 29000) {
      const sign = scaled < 0 ? -1 : 1;
      const excess = (Math.abs(scaled) - 29000) / 3767;
      limited = sign * (29000 + 3400 * Math.tanh(excess));
    }
    out[i] = Math.max(-32767, Math.min(32767, Math.round(limited)));
  }

  // 4. Apply 10ms fade-in / fade-out to prevent click artifacts at segment boundaries
  const fadeSamples = Math.min(Math.round(sampleRate * 0.01), Math.floor(out.length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const factor = i / Math.max(1, fadeSamples);
    out[i] = Math.round(out[i] * factor);
    const tailIdx = out.length - 1 - i;
    out[tailIdx] = Math.round(out[tailIdx] * factor);
  }

  return out;
}

/**
 * Concatenates multiple normalized PCM segments in order with natural pause silence between them.
 */
export function concatenatePcmSegments(
  segments: Int16Array[],
  pausePreset: PauseDurationPreset = "natural",
  sampleRate: number = STANDARD_SAMPLE_RATE
): Int16Array {
  if (segments.length === 0) return new Int16Array(0);
  if (segments.length === 1) return segments[0];

  const pauseMs = PAUSE_MS_MAP[pausePreset] ?? PAUSE_MS_MAP.natural;
  const pauseSamples = Math.round((sampleRate * pauseMs) / 1000);

  let totalLength = 0;
  for (let i = 0; i < segments.length; i++) {
    totalLength += segments[i].length;
    if (i < segments.length - 1) totalLength += pauseSamples;
  }

  const combined = new Int16Array(totalLength);
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    combined.set(segments[i], cursor);
    cursor += segments[i].length;
    if (i < segments.length - 1) {
      cursor += pauseSamples; // Int16Array is zero-initialized (clean digital silence)
    }
  }
  return combined;
}

/**
 * Computes real normalized amplitude peaks (0..1) from PCM samples for the player waveform UI.
 */
export function computeWaveformPeaks(samples: Int16Array, barCount: number = 96): number[] {
  const safeBars = Math.max(16, Math.min(200, Math.floor(barCount)));
  if (samples.length === 0) {
    return Array.from({ length: safeBars }, () => 0.08);
  }

  const blockSize = Math.max(1, Math.floor(samples.length / safeBars));
  const rawPeaks: number[] = [];
  let maxPeak = 1;

  for (let b = 0; b < safeBars; b++) {
    const start = b * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let count = 0;
    // Stride through samples for fast O(N) waveform extraction on long episodes
    const step = Math.max(1, Math.floor((end - start) / 256));
    for (let i = start; i < end; i += step) {
      sumSq += samples[i] * samples[i];
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms > maxPeak) maxPeak = rms;
    rawPeaks.push(rms);
  }

  return rawPeaks.map((v) => {
    const normalized = Math.max(0.06, Math.min(1, v / maxPeak));
    return Number(normalized.toFixed(3));
  });
}

/**
 * Encodes 16-bit mono PCM into a standard RIFF WAV buffer.
 */
export function encodePcmToWav(
  samples: Int16Array,
  sampleRate: number = STANDARD_SAMPLE_RATE
): Buffer {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8, "ascii");

  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample

  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    buffer.writeInt16LE(samples[i], 44 + i * 2);
  }

  return buffer;
}

/**
 * Builds an ID3v2.3 metadata header for MP3 files (TIT2, TALB, TPE1, TRCK, COMM).
 */
export function buildId3v2Tag(meta?: AudioId3Metadata): Buffer {
  if (!meta) return Buffer.alloc(0);

  const frames: Buffer[] = [];
  const pushTextFrame = (frameId: string, rawValue?: string | number | null) => {
    if (rawValue === undefined || rawValue === null) return;
    const value = String(rawValue).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 240);
    if (!value) return;
    // UTF-16 with BOM (encoding byte 0x01) for full ID3v2.3 player compatibility (iOS, Safari, Apple Podcasts)
    const textBytes = Buffer.from(`\ufeff${value}`, "utf16le");
    const payload = Buffer.concat([Buffer.from([0x01]), textBytes]);
    const header = Buffer.alloc(10);
    header.write(frameId, 0, 4, "ascii");
    header.writeUInt32BE(payload.length, 4);
    header.writeUInt16BE(0, 8);
    frames.push(header, payload);
  };

  pushTextFrame("TIT2", meta.title);
  pushTextFrame("TALB", meta.showName);
  pushTextFrame("TPE1", meta.creatorName);
  if (typeof meta.episodeNumber === "number" && Number.isFinite(meta.episodeNumber) && meta.episodeNumber > 0) {
    pushTextFrame("TRCK", String(Math.floor(meta.episodeNumber)));
  }

  if (meta.description && meta.description.trim()) {
    const desc = meta.description.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 500);
    // COMM frame: encoding (0x01) + language ("eng") + empty short desc (0xFF 0xFE 0x00 0x00) + UTF-16 text
    const commBody = Buffer.concat([
      Buffer.from([0x01]),
      Buffer.from("eng", "ascii"),
      Buffer.from([0xff, 0xfe, 0x00, 0x00]),
      Buffer.from(`\ufeff${desc}`, "utf16le")
    ]);
    const header = Buffer.alloc(10);
    header.write("COMM", 0, 4, "ascii");
    header.writeUInt32BE(commBody.length, 4);
    header.writeUInt16BE(0, 8);
    frames.push(header, commBody);
  }

  if (frames.length === 0) return Buffer.alloc(0);

  const body = Buffer.concat(frames);
  const tagSize = body.length;
  // Synchsafe 28-bit integer for ID3v2 header size
  const header = Buffer.alloc(10);
  header.write("ID3", 0, 3, "ascii");
  header[3] = 3; // ID3v2.3
  header[4] = 0;
  header[5] = 0;
  header[6] = (tagSize >> 21) & 0x7f;
  header[7] = (tagSize >> 14) & 0x7f;
  header[8] = (tagSize >> 7) & 0x7f;
  header[9] = tagSize & 0x7f;

  return Buffer.concat([header, body]);
}

// Guaranteed native ESM dynamic import (safe even after esbuild --format=cjs bundling)
const nativeDynamicImport = new Function(
  "specifier",
  "return import(specifier)"
) as (specifier: string) => Promise<any>;

let cachedMp3EncoderCtor: any = null;

async function getMp3EncoderCtor(): Promise<any> {
  if (!cachedMp3EncoderCtor) {
    const mod = await nativeDynamicImport("@breezystack/lamejs");
    const ctor = mod?.Mp3Encoder || mod?.default?.Mp3Encoder;
    if (typeof ctor !== "function") {
      throw new Error("Pure-JS MP3 encoder (@breezystack/lamejs) failed to initialize.");
    }
    cachedMp3EncoderCtor = ctor;
  }
  return cachedMp3EncoderCtor;
}

/**
 * Encodes 16-bit mono PCM into a real playable MP3 buffer with ID3v2.3 metadata.
 */
export async function encodePcmToMp3(
  samples: Int16Array,
  options?: {
    sampleRate?: number;
    bitrateKbps?: 96 | 128 | 192;
    metadata?: AudioId3Metadata;
  }
): Promise<Buffer> {
  const sampleRate = options?.sampleRate ?? STANDARD_SAMPLE_RATE;
  const bitrateKbps = options?.bitrateKbps ?? 128;
  const Mp3Encoder = await getMp3EncoderCtor();
  const encoder = new Mp3Encoder(1, sampleRate, bitrateKbps);

  const chunks: Buffer[] = [];
  const id3 = buildId3v2Tag(options?.metadata);
  if (id3.length > 0) chunks.push(id3);

  const blockSize = 1152;
  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, Math.min(samples.length, i + blockSize));
    const encoded: Uint8Array = encoder.encodeBuffer(slice);
    if (encoded && encoded.length > 0) {
      chunks.push(Buffer.from(encoded));
    }
  }

  const flushed: Uint8Array = encoder.flush();
  if (flushed && flushed.length > 0) {
    chunks.push(Buffer.from(flushed));
  }

  return Buffer.concat(chunks);
}

/**
 * Builds a clean, safe download filename such as:
 * Mr-DotWorks-Episode-02-The-Power-of-Empathy.mp3
 */
export function buildCleanAudioFilename(input: {
  title?: string;
  showName?: string;
  episodeNumber?: number | null;
  format: "mp3" | "wav";
}): string {
  const slugifyPart = (raw: string, maxLen: number): string => {
    const cleaned = String(raw || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9\s-]/g, " ")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned.slice(0, maxLen).replace(/-$/g, "");
  };

  const parts: string[] = [];
  const showPart = slugifyPart(input.showName || "", 40);
  if (showPart) parts.push(showPart);

  if (typeof input.episodeNumber === "number" && Number.isFinite(input.episodeNumber) && input.episodeNumber > 0) {
    const padded = String(Math.floor(input.episodeNumber)).padStart(2, "0");
    parts.push(`Episode-${padded}`);
  }

  const titlePart = slugifyPart(input.title || "", 60);
  if (titlePart) parts.push(titlePart);

  const base = parts.length > 0 ? parts.join("-") : "ThreadsWorks-Audio-Episode";
  const ext = input.format === "wav" ? "wav" : "mp3";
  return `${base}.${ext}`;
}

/**
 * Extracts text from uploaded TXT/MD, DOCX (ZIP + word/document.xml), or text-based PDF files.
 * Enforces file size limits and validates container signatures safely without native binaries.
 */
export function extractTextFromUploadedFile(input: {
  buffer: Buffer;
  filename: string;
  mimeType?: string;
  maxBytes?: number;
}): ExtractedDocumentResult {
  const maxBytes = input.maxBytes ?? MAX_UPLOAD_BYTES_DEFAULT;
  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (input.buffer.length > maxBytes) {
    throw new Error(
      `File exceeds the maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`
    );
  }

  const lowerName = String(input.filename || "").toLowerCase().trim();
  const lowerMime = String(input.mimeType || "").toLowerCase().trim();

  const isDocx =
    lowerName.endsWith(".docx") ||
    lowerMime.includes("officedocument.wordprocessingml.document");
  const isPdf = lowerName.endsWith(".pdf") || lowerMime === "application/pdf";
  const isTxt =
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".markdown") ||
    lowerMime.startsWith("text/");

  if (isDocx) {
    return extractDocxText(input.buffer);
  }
  if (isPdf) {
    return extractPdfText(input.buffer);
  }
  if (isTxt) {
    const text = input.buffer.toString("utf8").replace(/\r\n/g, "\n").trim();
    if (!text) throw new Error("The uploaded text file contains no readable text.");
    return { text, detectedType: "txt", warnings: [] };
  }

  throw new Error("Unsupported file type. Please upload a .txt, .md, .docx, or text-based .pdf file.");
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Pure-Node DOCX reader: locates `word/document.xml` in the ZIP central directory / local headers
 * and extracts paragraph text cleanly using built-in `zlib.inflateRawSync`.
 */
function extractDocxText(buffer: Buffer): ExtractedDocumentResult {
  if (buffer.length < 30 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error("Invalid DOCX file signature.");
  }

  let documentXml: string | null = null;
  let offset = 0;
  let guard = 0;

  while (offset + 30 <= buffer.length && guard < 2000) {
    guard++;
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break; // End of local file headers

    const flags = buffer.readUInt16LE(offset + 6);
    const compressionMethod = buffer.readUInt16LE(offset + 8);
    let compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > buffer.length) break;

    const entryName = buffer.subarray(nameStart, nameEnd).toString("utf8");
    const dataStart = nameEnd + extraLen;

    // Handle data descriptor bit (bit 3) by locating next PK signature if size is 0
    if ((flags & 0x08) !== 0 && compressedSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= buffer.length) {
        const s = buffer.readUInt32LE(scan);
        if (s === 0x04034b50 || s === 0x02014b50 || s === 0x08074b50) {
          compressedSize = scan - dataStart;
          break;
        }
        scan++;
      }
    }

    const dataEnd = Math.min(buffer.length, dataStart + compressedSize);
    if (entryName === "word/document.xml") {
      const compressed = buffer.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) {
        documentXml = compressed.toString("utf8");
      } else if (compressionMethod === 8) {
        documentXml = zlib.inflateRawSync(compressed).toString("utf8");
      } else {
        throw new Error("Unsupported DOCX compression method.");
      }
      break;
    }

    offset = dataEnd;
    // Skip optional data descriptor (12 or 16 bytes)
    if ((flags & 0x08) !== 0 && offset + 4 <= buffer.length && buffer.readUInt32LE(offset) === 0x08074b50) {
      offset += 16;
    }
  }

  if (!documentXml) {
    throw new Error("Could not locate readable document content inside this DOCX file.");
  }

  const withBreaks = documentXml
    .replace(/<\/w:p>/g, "\n\n")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<w:tab[^>]*\/>/g, " ");
  const plain = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!plain) {
    throw new Error("This DOCX file did not contain any extractable text.");
  }

  return { text: plain, detectedType: "docx", warnings: [] };
}

/**
 * Pure-Node text-based PDF extractor: scans uncompressed and FlateDecode content streams
 * for PDF text operators (`Tj`, `TJ`, `'`). Rejects scanned/image-only PDFs with a clear message.
 */
function extractPdfText(buffer: Buffer): ExtractedDocumentResult {
  const header = buffer.subarray(0, 8).toString("ascii");
  if (!header.startsWith("%PDF-")) {
    throw new Error("Invalid PDF file signature.");
  }

  const rawLatin = buffer.toString("latin1");
  const textParts: string[] = [];

  const extractOperatorsFromStream = (content: string) => {
    // Match parenthesized PDF strings followed by Tj or inside TJ arrays
    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|')/g;
    let m: RegExpExecArray | null;
    while ((m = tjRegex.exec(content)) !== null) {
      const unescaped = unescapePdfLiteral(m[1]);
      if (unescaped.trim()) textParts.push(unescaped);
    }

    const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
    while ((m = tjArrayRegex.exec(content)) !== null) {
      const inner = m[1];
      const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let sm: RegExpExecArray | null;
      const linePieces: string[] = [];
      while ((sm = strRegex.exec(inner)) !== null) {
        linePieces.push(unescapePdfLiteral(sm[1]));
      }
      const joined = linePieces.join("");
      if (joined.trim()) textParts.push(joined);
    }
  };

  // Scan PDF stream blocks
  let searchPos = 0;
  let streamCount = 0;
  while (searchPos < rawLatin.length && streamCount < 400) {
    const streamIdx = rawLatin.indexOf("stream", searchPos);
    if (streamIdx === -1) break;
    streamCount++;

    let dataStart = streamIdx + 6;
    if (rawLatin[dataStart] === "\r" && rawLatin[dataStart + 1] === "\n") dataStart += 2;
    else if (rawLatin[dataStart] === "\n") dataStart += 1;

    const endIdx = rawLatin.indexOf("endstream", dataStart);
    if (endIdx === -1) break;

    const dictWindow = rawLatin.slice(Math.max(0, streamIdx - 300), streamIdx);
    const streamBuf = buffer.subarray(dataStart, endIdx);

    if (/\/FlateDecode\b/.test(dictWindow)) {
      try {
        const inflated = zlib.inflateSync(streamBuf).toString("latin1");
        extractOperatorsFromStream(inflated);
      } catch {
        // Ignore non-text or image streams that fail inflate
      }
    } else if (!/\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode/.test(dictWindow)) {
      extractOperatorsFromStream(streamBuf.toString("latin1"));
    }

    searchPos = endIdx + 9;
  }

  const combined = textParts
    .join(" ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .trim();

  if (!combined || combined.length < 10) {
    throw new Error(
      "No selectable text was found in this PDF. Scanned image-only PDFs are not supported—please upload a text-based PDF, DOCX, TXT, or paste your text directly."
    );
  }

  return {
    text: combined,
    detectedType: "pdf",
    warnings: [
      "PDF text was extracted automatically. Review paragraph breaks in the editor before generating audio."
    ]
  };
}

function unescapePdfLiteral(str: string): string {
  return str
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}
