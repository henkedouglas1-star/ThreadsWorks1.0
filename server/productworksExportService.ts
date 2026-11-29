import { createHash } from "node:crypto";
import {
  getFormatDefinition,
  sanitizeProductFilename,
  type BrandTheme,
  type ContentBlock,
  type ExportFormat,
  type ProductDocument,
  type ProductVersionSnapshot
} from "../src/types/productworks";

/**
 * ProductWorks Verified Export Engine (Production Hardened)
 *
 * Produces real, standards-compliant downloadable files pinned to immutable product versions:
 * - PDF 1.4: Multi-page vector typography, Latin diacritic transliteration, non-overlapping cover page,
 *   accurate two-pass Table of Contents with real page numbers, BrandTheme colors, tables, callouts,
 *   worksheets, running headers, and page numbers.
 * - DOCX: Valid OOXML ZIP archive with docProps/core.xml metadata, styled headings, hanging list
 *   indentation, explicit table grids & column widths (<w:tblGrid>/<w:tcW>), shaded callouts,
 *   page breaks, and footer page numbering.
 * - Markdown (.md)
 * - Structured JSON (.json)
 *
 * Every generated file is verified (magic bytes, structure, non-zero byte size, SHA-256) before returning.
 */

export interface VerifiedExportArtifact {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  verified: boolean;
  pageCount?: number;
  warnings: string[];
}

export function computeProductContentHash(snapshot: ProductVersionSnapshot): string {
  const canonical = JSON.stringify({
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    theme: snapshot.theme,
    sections: snapshot.sections.map((s) => ({
      id: s.id,
      index: s.index,
      title: s.title,
      summary: s.summary,
      objective: s.objective,
      status: s.status,
      blocks: s.blocks.map((b) => ({
        id: b.id,
        type: b.type,
        label: b.label || "",
        text: b.text || "",
        items: b.items || [],
        headers: b.headers || [],
        rows: b.rows || [],
        locked: Boolean(b.locked)
      }))
    }))
  });
  return createHash("sha256").update(canonical).digest("hex");
}

// ============================================================================
// Shared Encoding & ZIP Helpers (CRC32 + Stored ZIP for valid OOXML .docx)
// ============================================================================

const textEncoder = new TextEncoder();

function u16(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff];
}

function u32(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries: Array<{ name: string; data: Uint8Array }>): Buffer {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const crc = crc32(entry.data);
    const len = entry.data.length;
    const common = [
      ...u16(20),
      ...u16(0),
      ...u16(0), // stored (0) — universally readable in Word, Google Docs, Pages, LibreOffice
      ...u16(0),
      ...u16(0),
      ...u32(crc),
      ...u32(len),
      ...u32(len),
      ...u16(nameBytes.length),
      ...u16(0)
    ];
    const localHeader = new Uint8Array([...u32(0x04034b50), ...common]);
    localParts.push(localHeader, nameBytes, entry.data);

    const centralHeader = new Uint8Array([
      ...u32(0x02014b50),
      ...u16(20),
      ...common,
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(offset)
    ]);
    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + len;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralDir.length),
    ...u32(offset),
    ...u16(0)
  ]);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function hexToPdfRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return fallback;
  const int = parseInt(m[1], 16);
  return [
    Number((((int >> 16) & 255) / 255).toFixed(3)),
    Number((((int >> 8) & 255) / 255).toFixed(3)),
    Number(((int & 255) / 255).toFixed(3))
  ];
}

function hexClean(hex: string, fallback: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  return m ? m[1].toUpperCase() : fallback;
}

/**
 * Transliterates Unicode punctuation and Latin diacritics cleanly into readable ASCII
 * so built-in PDF Type1 fonts render words like "résumé", "café", "€50", and "—" crisply.
 */
export function toPdfSafeText(raw: string): string {
  return String(raw || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, " - ")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "*")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/\u20AC/g, "EUR ")
    .replace(/\u00A3/g, "GBP ")
    .replace(/\u00A9/g, "(c)")
    .replace(/\u00AE/g, "(R)")
    .replace(/\u2122/g, "(TM)")
    .replace(/\u00D7/g, "x")
    .replace(/\u00F7/g, "/")
    .replace(/\u00B0/g, " deg")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\n]/g, "")
    .replace(/[ \t]+/g, " ");
}

function escapePdfLiteral(text: string): string {
  return toPdfSafeText(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function escapeXml(raw: string): string {
  return String(raw || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ============================================================================
// 1. Markdown Export (.md)
// ============================================================================

export function renderProductMarkdown(product: ProductDocument): string {
  const formatDef = getFormatDefinition(product.format);
  const lines: string[] = [];

  lines.push(`# ${product.title}`);
  if (product.subtitle) {
    lines.push(`> ${product.subtitle}`);
  }
  lines.push("");
  lines.push(`- **Format:** ${formatDef.label}`);
  if (product.theme.authorName) lines.push(`- **Author:** ${product.theme.authorName}`);
  if (product.targetAudience) lines.push(`- **Audience:** ${product.targetAudience}`);
  if (product.promisedOutcome) lines.push(`- **Outcome:** ${product.promisedOutcome}`);
  lines.push(`- **Version:** v${product.currentVersion}`);
  lines.push("");

  lines.push("## Table of Contents");
  lines.push("");
  product.sections.forEach((sec, idx) => {
    lines.push(`${idx + 1}. ${sec.title}`);
  });
  lines.push("");
  lines.push("---");
  lines.push("");

  for (const section of product.sections) {
    lines.push(`## ${section.index + 1}. ${section.title}`);
    if (section.summary) {
      lines.push(`*${section.summary}*`);
    }
    lines.push("");

    for (const block of section.blocks) {
      lines.push(renderBlockMarkdown(block));
      lines.push("");
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function renderBlockMarkdown(block: ContentBlock): string {
  switch (block.type) {
    case "heading":
      return `### ${block.text}`;
    case "paragraph":
      return block.text;
    case "list": {
      const heading = block.label ? `**${block.label}**\n` : "";
      const items = (block.items && block.items.length > 0 ? block.items : [block.text])
        .filter(Boolean)
        .map((i) => `- ${i}`)
        .join("\n");
      return `${heading}${items}`;
    }
    case "steps": {
      const heading = block.label ? `**${block.label}**\n` : "";
      const items = (block.items && block.items.length > 0 ? block.items : [block.text])
        .filter(Boolean)
        .map((i, idx) => `${idx + 1}. ${i}`)
        .join("\n");
      return `${heading}${items}`;
    }
    case "checklist": {
      const heading = block.label ? `**${block.label}**\n` : "**Checklist**\n";
      const items = (block.items && block.items.length > 0 ? block.items : [block.text])
        .filter(Boolean)
        .map((i) => `- [ ] ${i}`)
        .join("\n");
      return `${heading}${items}`;
    }
    case "table": {
      const headers = block.headers && block.headers.length > 0 ? block.headers : ["Item", "Details"];
      const rows =
        block.rows && block.rows.length > 0
          ? block.rows
          : [[block.label || "Note", block.text || ""]];
      const headerRow = `| ${headers.map((h) => h.replace(/\|/g, "\\|")).join(" | ")} |`;
      const sepRow = `| ${headers.map(() => "---").join(" | ")} |`;
      const bodyRows = rows.map(
        (r) => `| ${headers.map((_, i) => String(r[i] ?? "").replace(/\|/g, "\\|")).join(" | ")} |`
      );
      return [block.label ? `**${block.label}**` : "", headerRow, sepRow, ...bodyRows]
        .filter(Boolean)
        .join("\n");
    }
    case "example":
    case "case_study":
    case "warning":
    case "definition":
    case "exercise":
    case "worksheet":
    case "quote":
    case "citation": {
      const badge = block.label || block.type.replace("_", " ").toUpperCase();
      const bodyLines = [
        `> **${badge}**`,
        ...(block.text ? block.text.split("\n").map((l) => `> ${l}`) : []),
        ...(block.items ? block.items.map((i) => `> - ${i}`) : [])
      ];
      return bodyLines.join("\n");
    }
    case "prompt": {
      const badge = block.label || "Copy-Ready Prompt";
      return `**${badge}**\n\n\`\`\`text\n${block.text}\n\`\`\``;
    }
    case "page_break":
      return "---";
    default:
      return block.text || "";
  }
}

// ============================================================================
// 2. Structured JSON Export (.json)
// ============================================================================

export function renderProductJson(product: ProductDocument, exportedAtIso?: string): string {
  const payload = {
    schemaVersion: "productworks.v1",
    exportedAt: exportedAtIso || product.updatedAt,
    product: {
      id: product.id,
      projectId: product.projectId,
      title: product.title,
      subtitle: product.subtitle,
      format: product.format,
      targetAudience: product.targetAudience,
      promisedOutcome: product.promisedOutcome,
      tone: product.tone,
      version: product.currentVersion,
      totalWordCount: product.totalWordCount,
      theme: product.theme,
      blueprint: product.blueprint,
      knowledgeUnits: product.knowledgeUnits,
      sections: product.sections,
      validationReport: product.validationReport || null
    }
  };
  return JSON.stringify(payload, null, 2) + "\n";
}

// ============================================================================
// 3. Real Multi-Page Vector PDF 1.4 Export (.pdf) — Two-Pass Accurate TOC
// ============================================================================

interface PdfFontMap {
  regular: string;
  bold: string;
  italic: string;
  mono: string;
}

function wrapTextForPdf(
  text: string,
  fontSize: number,
  maxWidthPt: number,
  style: "regular" | "bold" | "mono" = "regular"
): string[] {
  const safe = toPdfSafeText(text);
  const widthFactor = style === "mono" ? 0.62 : style === "bold" ? 0.58 : 0.52;
  const avgCharWidth = fontSize * widthFactor;
  const maxChars = Math.max(16, Math.floor(maxWidthPt / avgCharWidth));
  const result: string[] = [];

  for (const rawPara of safe.split(/\n+/)) {
    const words = rawPara.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = "";
    for (const word of words) {
      if (word.length > maxChars) {
        if (current) {
          result.push(current);
          current = "";
        }
        for (let i = 0; i < word.length; i += maxChars) {
          result.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars && current) {
        result.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export function renderProductPdf(product: ProductDocument): { buffer: Buffer; pageCount: number } {
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 56;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const TOP_Y = PAGE_H - 68;
  const BOTTOM_Y = 66;

  const theme: BrandTheme = product.theme;
  const primaryRgb = hexToPdfRgb(theme.primaryColor, [0.06, 0.09, 0.16]);
  const accentRgb = hexToPdfRgb(theme.accentColor, [0.31, 0.27, 0.9]);
  const textRgb = hexToPdfRgb(theme.textColor, [0.12, 0.16, 0.23]);
  const mutedRgb: [number, number, number] = [0.38, 0.43, 0.5];
  const borderRgb: [number, number, number] = [0.85, 0.88, 0.92];
  const tintRgb: [number, number, number] = [0.96, 0.97, 0.99];
  const warnTintRgb: [number, number, number] = [0.99, 0.96, 0.92];

  const useSerifHeading = theme.headingFont === "serif";
  const fonts: PdfFontMap = {
    regular: theme.bodyFont === "serif" ? "F4" : "F1",
    bold: useSerifHeading ? "F5" : "F2",
    italic: "F3",
    mono: "F6"
  };

  const makeDrawHelpers = (opsTarget: string[]) => ({
    drawText: (
      text: string,
      x: number,
      y: number,
      fontKey: string,
      size: number,
      rgb: [number, number, number]
    ) => {
      opsTarget.push(
        `BT /${fontKey} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${escapePdfLiteral(text)}) Tj ET`
      );
    },
    drawRect: (
      x: number,
      y: number,
      w: number,
      h: number,
      fillRgb?: [number, number, number],
      strokeRgb?: [number, number, number]
    ) => {
      const ops: string[] = ["q"];
      if (fillRgb) ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
      if (strokeRgb) ops.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.8 w`);
      ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re`);
      if (fillRgb && strokeRgb) ops.push("B");
      else if (fillRgb) ops.push("f");
      else if (strokeRgb) ops.push("S");
      ops.push("Q");
      opsTarget.push(ops.join(" "));
    },
    drawLine: (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      rgb: [number, number, number],
      width = 0.75
    ) => {
      opsTarget.push(
        `q ${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${width} w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`
      );
    }
  });

  // --- PAGE 1: COVER PAGE (Overlap-Safe Dynamic Flow) ---
  const coverOps: string[] = [];
  const coverDraw = makeDrawHelpers(coverOps);
  const formatDef = getFormatDefinition(product.format);

  coverDraw.drawRect(0, PAGE_H - 18, PAGE_W, 18, primaryRgb);
  coverDraw.drawRect(MARGIN_X, PAGE_H - 94, 72, 6, accentRgb);
  coverDraw.drawText(formatDef.label.toUpperCase(), MARGIN_X, PAGE_H - 122, "F2", 10, accentRgb);

  let coverY = PAGE_H - 166;
  const titleLines = wrapTextForPdf(product.title, 26, CONTENT_W, "bold").slice(0, 4);
  for (const line of titleLines) {
    coverDraw.drawText(line, MARGIN_X, coverY, fonts.bold, 26, primaryRgb);
    coverY -= 34;
  }

  if (product.subtitle) {
    coverY -= 8;
    const subLines = wrapTextForPdf(product.subtitle, 13.5, CONTENT_W, "regular").slice(0, 4);
    for (const line of subLines) {
      coverDraw.drawText(line, MARGIN_X, coverY, fonts.regular, 13.5, mutedRgb);
      coverY -= 20;
    }
  }

  coverY -= 24;
  const metaItems: Array<{ label: string; value: string }> = [];
  if (product.targetAudience) metaItems.push({ label: "DESIGNED FOR", value: product.targetAudience });
  if (product.promisedOutcome) metaItems.push({ label: "KEY OUTCOME", value: product.promisedOutcome });
  if (product.theme.authorName) metaItems.push({ label: "CREATED BY", value: product.theme.authorName });

  if (metaItems.length > 0) {
    const wrappedMeta = metaItems.map((m) => ({
      label: m.label,
      lines: wrapTextForPdf(m.value, 10.8, CONTENT_W - 36, "regular").slice(0, 3)
    }));
    const rawBoxHeight =
      26 + wrappedMeta.reduce((sum, item) => sum + 16 + item.lines.length * 14.5 + 10, 0);
    const maxAllowedHeight = Math.max(80, coverY - 115);
    const boxHeight = Math.min(rawBoxHeight, maxAllowedHeight);
    const boxY = coverY - boxHeight;

    coverDraw.drawRect(MARGIN_X, boxY, CONTENT_W, boxHeight, tintRgb, borderRgb);
    coverDraw.drawRect(MARGIN_X, boxY, 4, boxHeight, accentRgb);

    let innerY = boxY + boxHeight - 22;
    for (const item of wrappedMeta) {
      if (innerY < boxY + 24) break;
      coverDraw.drawText(item.label, MARGIN_X + 18, innerY, "F2", 8.5, accentRgb);
      innerY -= 14.5;
      for (const l of item.lines) {
        if (innerY < boxY + 14) break;
        coverDraw.drawText(l, MARGIN_X + 18, innerY, fonts.regular, 10.8, textRgb);
        innerY -= 14.5;
      }
      innerY -= 8;
    }
  }

  coverDraw.drawLine(MARGIN_X, 94, PAGE_W - MARGIN_X, 94, borderRgb, 0.75);
  coverDraw.drawText(
    `Version ${product.currentVersion}  |  ${product.sections.length} Sections  |  ${product.totalWordCount} Words`,
    MARGIN_X,
    74,
    "F1",
    9.5,
    mutedRgb
  );

  // --- PASS 1: RENDER ALL CONTENT SECTIONS & RECORD EXACT SECTION START PAGES ---
  const sectionPages: string[][] = [];
  const sectionStartRelativePage: number[] = [];

  let currentOps: string[] = [];
  let cursorY = TOP_Y;

  const pushCurrentPage = () => {
    if (currentOps.length > 0) {
      sectionPages.push(currentOps);
    }
    currentOps = [];
    cursorY = TOP_Y;
  };

  const ensureSpace = (neededPt: number) => {
    if (cursorY - neededPt < BOTTOM_Y) {
      pushCurrentPage();
    }
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    fontKey: string,
    size: number,
    rgb: [number, number, number]
  ) => makeDrawHelpers(currentOps).drawText(text, x, y, fontKey, size, rgb);

  const drawRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    fillRgb?: [number, number, number],
    strokeRgb?: [number, number, number]
  ) => makeDrawHelpers(currentOps).drawRect(x, y, w, h, fillRgb, strokeRgb);

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    rgb: [number, number, number],
    width = 0.75
  ) => makeDrawHelpers(currentOps).drawLine(x1, y1, x2, y2, rgb, width);

  for (const section of product.sections) {
    if (currentOps.length > 0) pushCurrentPage();
    sectionStartRelativePage.push(sectionPages.length); // 0-indexed within sectionPages

    drawRect(MARGIN_X, cursorY - 6, 44, 3.5, accentRgb);
    cursorY -= 22;
    drawText(`SECTION ${section.index + 1}`, MARGIN_X, cursorY, "F2", 9, accentRgb);
    cursorY -= 24;

    const secTitleLines = wrapTextForPdf(section.title, 19, CONTENT_W, "bold");
    for (const l of secTitleLines) {
      ensureSpace(26);
      drawText(l, MARGIN_X, cursorY, fonts.bold, 19, primaryRgb);
      cursorY -= 24;
    }

    if (section.summary) {
      cursorY -= 2;
      const sumLines = wrapTextForPdf(section.summary, 10.8, CONTENT_W, "regular");
      for (const l of sumLines) {
        ensureSpace(16);
        drawText(l, MARGIN_X, cursorY, fonts.italic, 10.8, mutedRgb);
        cursorY -= 15.5;
      }
    }
    cursorY -= 6;
    drawLine(MARGIN_X, cursorY, PAGE_W - MARGIN_X, cursorY, borderRgb, 0.8);
    cursorY -= 20;

    for (const block of section.blocks) {
      if (block.type === "page_break") {
        pushCurrentPage();
        continue;
      }

      if (block.type === "heading") {
        ensureSpace(34);
        cursorY -= 6;
        const hLines = wrapTextForPdf(block.text, 13.5, CONTENT_W, "bold");
        for (const l of hLines) {
          ensureSpace(20);
          drawText(l, MARGIN_X, cursorY, fonts.bold, 13.5, primaryRgb);
          cursorY -= 18.5;
        }
        cursorY -= 4;
        continue;
      }

      if (block.type === "paragraph") {
        const pLines = wrapTextForPdf(block.text, 10.6, CONTENT_W, "regular");
        for (const l of pLines) {
          ensureSpace(16);
          drawText(l, MARGIN_X, cursorY, fonts.regular, 10.6, textRgb);
          cursorY -= 15.5;
        }
        cursorY -= 8;
        continue;
      }

      if (block.type === "list" || block.type === "steps" || block.type === "checklist") {
        if (block.label) {
          ensureSpace(22);
          drawText(block.label, MARGIN_X, cursorY, "F2", 10.8, primaryRgb);
          cursorY -= 17;
        }
        const items =
          block.items && block.items.length > 0
            ? block.items
            : block.text
            ? block.text.split("\n").filter(Boolean)
            : [];
        items.forEach((item, idx) => {
          const itemLines = wrapTextForPdf(item, 10.4, CONTENT_W - 26, "regular");
          ensureSpace(itemLines.length * 15 + 8);
          if (block.type === "checklist") {
            drawRect(MARGIN_X + 2, cursorY - 1, 9, 9, undefined, accentRgb);
          } else if (block.type === "steps") {
            drawText(`${idx + 1}.`, MARGIN_X + 2, cursorY, "F2", 10.4, accentRgb);
          } else {
            drawText("*", MARGIN_X + 4, cursorY, "F2", 11, accentRgb);
          }
          for (const il of itemLines) {
            drawText(il, MARGIN_X + 22, cursorY, fonts.regular, 10.4, textRgb);
            cursorY -= 15;
          }
          cursorY -= 4;
        });
        cursorY -= 6;
        continue;
      }

      if (block.type === "table") {
        const headers = block.headers && block.headers.length > 0 ? block.headers : ["Topic", "Details"];
        const rows =
          block.rows && block.rows.length > 0
            ? block.rows
            : [[block.label || "Item", block.text || ""]];
        const colCount = Math.max(1, Math.min(4, headers.length));
        const colW = CONTENT_W / colCount;
        if (block.label) {
          ensureSpace(22);
          drawText(block.label, MARGIN_X, cursorY, "F2", 10.8, primaryRgb);
          cursorY -= 16;
        }
        ensureSpace(28);
        drawRect(MARGIN_X, cursorY - 6, CONTENT_W, 20, primaryRgb);
        headers.slice(0, colCount).forEach((h, cIdx) => {
          const shortH = wrapTextForPdf(h, 9.2, colW - 12, "bold")[0] || "";
          drawText(shortH, MARGIN_X + cIdx * colW + 6, cursorY, "F2", 9.2, [1, 1, 1]);
        });
        cursorY -= 22;

        for (const row of rows) {
          const cellLines = headers.slice(0, colCount).map((_, cIdx) =>
            wrapTextForPdf(String(row[cIdx] ?? ""), 9.3, colW - 12, "regular").slice(0, 5)
          );
          const maxLines = Math.max(1, ...cellLines.map((c) => c.length));
          const rowH = maxLines * 13 + 10;
          ensureSpace(rowH + 4);
          drawRect(MARGIN_X, cursorY - rowH + 12, CONTENT_W, rowH, tintRgb, borderRgb);
          cellLines.forEach((linesForCell, cIdx) => {
            linesForCell.forEach((cl, lIdx) => {
              drawText(cl, MARGIN_X + cIdx * colW + 6, cursorY - lIdx * 13, fonts.regular, 9.3, textRgb);
            });
          });
          cursorY -= rowH + 2;
        }
        cursorY -= 8;
        continue;
      }

      const badgeTitle = block.label || block.type.replace("_", " ").toUpperCase();
      const bodyFont = block.type === "prompt" ? fonts.mono : block.type === "quote" ? fonts.italic : fonts.regular;
      const wrapStyle = block.type === "prompt" ? "mono" : "regular";
      const bodyLines = [
        ...(block.text ? wrapTextForPdf(block.text, 10.1, CONTENT_W - 28, wrapStyle) : []),
        ...(block.items
          ? block.items.flatMap((it) => wrapTextForPdf(`- ${it}`, 10.1, CONTENT_W - 28, wrapStyle))
          : [])
      ];
      const extraWorksheetLines = block.type === "worksheet" ? 3 : 0;
      const boxH = 26 + bodyLines.length * 14.5 + extraWorksheetLines * 22 + 10;

      if (boxH <= TOP_Y - BOTTOM_Y - 20) {
        ensureSpace(boxH + 10);
        const boxBottom = cursorY - boxH + 12;
        const fill = block.type === "warning" ? warnTintRgb : tintRgb;
        drawRect(MARGIN_X, boxBottom, CONTENT_W, boxH, fill, borderRgb);
        drawRect(MARGIN_X, boxBottom, 4, boxH, block.type === "warning" ? [0.85, 0.47, 0.02] : accentRgb);

        let innerY = cursorY - 6;
        const shortBadge = wrapTextForPdf(badgeTitle.toUpperCase(), 8.8, CONTENT_W - 28, "bold")[0] || "";
        drawText(shortBadge, MARGIN_X + 14, innerY, "F2", 8.8, block.type === "warning" ? [0.7, 0.33, 0.04] : accentRgb);
        innerY -= 16;
        for (const bl of bodyLines) {
          drawText(bl, MARGIN_X + 14, innerY, bodyFont, 10.1, textRgb);
          innerY -= 14.5;
        }
        for (let w = 0; w < extraWorksheetLines; w++) {
          innerY -= 14;
          drawLine(MARGIN_X + 14, innerY, MARGIN_X + CONTENT_W - 14, innerY, borderRgb, 0.7);
          innerY -= 8;
        }
        cursorY = boxBottom - 14;
      } else {
        ensureSpace(24);
        drawText(badgeTitle.toUpperCase().slice(0, 70), MARGIN_X, cursorY, "F2", 9.2, accentRgb);
        cursorY -= 16;
        for (const bl of bodyLines) {
          ensureSpace(16);
          drawText(bl, MARGIN_X + 10, cursorY, bodyFont, 10.1, textRgb);
          cursorY -= 14.5;
        }
        cursorY -= 10;
      }
    }
  }
  if (currentOps.length > 0) pushCurrentPage();

  // --- PASS 2: BUILD TABLE OF CONTENTS PAGES WITH EXACT REAL PAGE NUMBERS ---
  const tocPages: string[][] = [];
  const entriesPerTocPage = 9;
  const totalTocPages = Math.max(1, Math.ceil(product.sections.length / entriesPerTocPage));
  const firstSectionAbsPage = 1 + totalTocPages + 1; // Cover (1) + TOC pages + 1

  for (let p = 0; p < totalTocPages; p++) {
    const ops: string[] = [];
    const d = makeDrawHelpers(ops);
    let y = TOP_Y;
    d.drawText(p === 0 ? "TABLE OF CONTENTS" : "TABLE OF CONTENTS (CONTINUED)", MARGIN_X, y, "F2", 10, accentRgb);
    y -= 26;
    const tocHeading = wrapTextForPdf(product.title, 17, CONTENT_W, "bold")[0] || product.title;
    d.drawText(tocHeading, MARGIN_X, y, fonts.bold, 17, primaryRgb);
    y -= 16;
    d.drawLine(MARGIN_X, y, PAGE_W - MARGIN_X, y, accentRgb, 1.2);
    y -= 28;

    const slice = product.sections.slice(p * entriesPerTocPage, (p + 1) * entriesPerTocPage);
    for (const sec of slice) {
      const secAbsPage = firstSectionAbsPage + (sectionStartRelativePage[sec.index] ?? 0);
      const secTitleShort = wrapTextForPdf(`${String(sec.index + 1).padStart(2, "0")}.  ${sec.title}`, 12, CONTENT_W - 74, "bold")[0] || "";
      d.drawText(secTitleShort, MARGIN_X, y, fonts.bold, 12, primaryRgb);
      d.drawText(`Page ${secAbsPage}`, PAGE_W - MARGIN_X - 52, y, "F2", 10.5, accentRgb);
      y -= 16;
      if (sec.summary) {
        const sLines = wrapTextForPdf(sec.summary, 9.8, CONTENT_W - 80, "regular").slice(0, 2);
        for (const sl of sLines) {
          d.drawText(sl, MARGIN_X + 24, y, fonts.regular, 9.8, mutedRgb);
          y -= 13.5;
        }
      }
      d.drawLine(MARGIN_X, y + 2, PAGE_W - MARGIN_X, y + 2, borderRgb, 0.35);
      y -= 14;
    }
    tocPages.push(ops);
  }

  const allPages: string[][] = [coverOps, ...tocPages, ...sectionPages];
  const totalPages = allPages.length;

  // Add running headers & accurate page numbers to every page after Cover Page
  for (let i = 1; i < totalPages; i++) {
    const headerTitle = toPdfSafeText(product.title).slice(0, 62);
    allPages[i].push(
      `BT /F1 8.5 Tf ${mutedRgb[0]} ${mutedRgb[1]} ${mutedRgb[2]} rg 1 0 0 1 ${MARGIN_X} ${PAGE_H - 36} Tm (${escapePdfLiteral(headerTitle)}) Tj ET`
    );
    allPages[i].push(
      `q ${borderRgb[0]} ${borderRgb[1]} ${borderRgb[2]} RG 0.5 w ${MARGIN_X} 46 m ${PAGE_W - MARGIN_X} 46 l S Q`
    );
    allPages[i].push(
      `BT /F1 8.5 Tf ${mutedRgb[0]} ${mutedRgb[1]} ${mutedRgb[2]} rg 1 0 0 1 ${MARGIN_X} 32 Tm (${escapePdfLiteral(theme.authorName || "ProductWorks Edition")}) Tj ET`
    );
    allPages[i].push(
      `BT /F1 8.5 Tf ${mutedRgb[0]} ${mutedRgb[1]} ${mutedRgb[2]} rg 1 0 0 1 ${PAGE_W - MARGIN_X - 66} 32 Tm (Page ${i + 1} of ${totalPages}) Tj ET`
    );
  }

  // Assemble PDF 1.4 object table
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");

  const pageIds: number[] = [];
  for (const ops of allPages) {
    const stream = ops.join("\n");
    const streamBytesLen = Buffer.byteLength(stream, "utf8");
    const contentId = objects.length + 1;
    const pageId = contentId + 1;
    pageIds.push(pageId);

    objects.push(`<< /Length ${streamBytesLen} >>\nstream\n${stream}\nendstream`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R /F6 8 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  }

  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks: Buffer[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const buf = Buffer.from(s, "utf8");
    chunks.push(buf);
    bytePos += buf.length;
  };

  pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  objects.forEach((obj, idx) => {
    offsets.push(bytePos);
    pushStr(`${idx + 1} 0 obj\n${obj}\nendobj\n`);
  });

  const xrefOffset = bytePos;
  pushStr(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return {
    buffer: Buffer.concat(chunks),
    pageCount: totalPages
  };
}

// ============================================================================
// 4. Real OOXML Word Document Export (.docx) — Full Metadata, Grid Widths, Footer
// ============================================================================

function docxParagraph(
  text: string,
  opts?: {
    style?: string;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    sizeHalfPt?: number;
    shadeFill?: string;
    borderLeftColor?: string;
    spacingAfter?: number;
    spacingBefore?: number;
    indentLeft?: number;
    hanging?: number;
  }
): string {
  const pPr: string[] = [];
  if (opts?.style) pPr.push(`<w:pStyle w:val="${opts.style}"/>`);
  if (opts?.spacingBefore !== undefined || opts?.spacingAfter !== undefined) {
    pPr.push(
      `<w:spacing w:before="${opts.spacingBefore ?? 0}" w:after="${opts.spacingAfter ?? 140}" w:line="276" w:lineRule="auto"/>`
    );
  }
  if (opts?.shadeFill) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shadeFill}"/>`);
  }
  if (opts?.borderLeftColor) {
    pPr.push(
      `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="${opts.borderLeftColor}"/></w:pBdr>`
    );
    pPr.push(`<w:ind w:left="240" w:right="120"/>`);
  } else if (opts?.indentLeft !== undefined) {
    pPr.push(
      `<w:ind w:left="${opts.indentLeft}"${opts.hanging ? ` w:hanging="${opts.hanging}"` : ""}/>`
    );
  }

  const rPr: string[] = [];
  if (opts?.bold) rPr.push("<w:b/>");
  if (opts?.italic) rPr.push("<w:i/>");
  if (opts?.color) rPr.push(`<w:color w:val="${opts.color}"/>`);
  if (opts?.sizeHalfPt) {
    rPr.push(`<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`);
  }

  const lines = String(text || "").split("\n");
  const runs = lines
    .map(
      (line, idx) =>
        `<w:r>${rPr.length ? `<w:rPr>${rPr.join("")}</w:rPr>` : ""}${idx > 0 ? "<w:br/>" : ""}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`
    )
    .join("");

  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join("")}</w:pPr>` : ""}${runs}</w:p>`;
}

function docxPageBreak(): string {
  return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
}

function docxTable(headers: string[], rows: string[][], primaryHex: string): string {
  const colCount = Math.max(1, headers.length);
  const totalWidthDxa = 9360;
  const colWidthDxa = Math.floor(totalWidthDxa / colCount);
  const gridCols = headers.map(() => `<w:gridCol w:w="${colWidthDxa}"/>`).join("");

  const headerCells = headers
    .map(
      (h) =>
        `<w:tc><w:tcPr><w:tcW w:w="${colWidthDxa}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${primaryHex}"/></w:tcPr>${docxParagraph(h, {
          bold: true,
          color: "FFFFFF",
          sizeHalfPt: 20,
          spacingAfter: 60
        })}</w:tc>`
    )
    .join("");

  const bodyRows = rows
    .map((r) => {
      const cells = headers
        .map(
          (_, idx) =>
            `<w:tc><w:tcPr><w:tcW w:w="${colWidthDxa}" w:type="dxa"/></w:tcPr>${docxParagraph(
              String(r[idx] ?? ""),
              { sizeHalfPt: 20, spacingAfter: 60 }
            )}</w:tc>`
        )
        .join("");
      return `<w:tr>${cells}</w:tr>`;
    })
    .join("");

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalWidthDxa}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid><w:tr>${headerCells}</w:tr>${bodyRows}</w:tbl>`;
}

export function renderProductDocx(product: ProductDocument): Buffer {
  const primaryHex = hexClean(product.theme.primaryColor, "0F172A");
  const accentHex = hexClean(product.theme.accentColor, "4F46E5");
  const textHex = hexClean(product.theme.textColor, "1E293B");
  const headingFont = product.theme.headingFont === "serif" ? "Georgia" : "Calibri";
  const bodyFont = product.theme.bodyFont === "serif" ? "Georgia" : "Calibri";
  const formatDef = getFormatDefinition(product.format);

  const bodyParts: string[] = [];

  bodyParts.push(
    docxParagraph(formatDef.label.toUpperCase(), {
      bold: true,
      color: accentHex,
      sizeHalfPt: 20,
      spacingAfter: 120
    })
  );
  bodyParts.push(
    docxParagraph(product.title, {
      style: "Title",
      bold: true,
      color: primaryHex,
      sizeHalfPt: 52,
      spacingAfter: 180
    })
  );
  if (product.subtitle) {
    bodyParts.push(
      docxParagraph(product.subtitle, {
        color: "475569",
        sizeHalfPt: 26,
        spacingAfter: 280
      })
    );
  }
  if (product.targetAudience) {
    bodyParts.push(
      docxParagraph(`Designed for: ${product.targetAudience}`, {
        sizeHalfPt: 22,
        shadeFill: "F8FAFC",
        borderLeftColor: accentHex,
        spacingAfter: 120
      })
    );
  }
  if (product.promisedOutcome) {
    bodyParts.push(
      docxParagraph(`Key Outcome: ${product.promisedOutcome}`, {
        sizeHalfPt: 22,
        shadeFill: "F8FAFC",
        borderLeftColor: accentHex,
        spacingAfter: 120
      })
    );
  }
  if (product.theme.authorName) {
    bodyParts.push(
      docxParagraph(`Created by ${product.theme.authorName}`, {
        italic: true,
        color: "64748B",
        sizeHalfPt: 22,
        spacingBefore: 240,
        spacingAfter: 160
      })
    );
  }

  bodyParts.push(docxPageBreak());

  bodyParts.push(
    docxParagraph("Table of Contents", {
      style: "Heading1",
      bold: true,
      color: primaryHex,
      sizeHalfPt: 34,
      spacingAfter: 180
    })
  );
  for (const sec of product.sections) {
    bodyParts.push(
      docxParagraph(`${sec.index + 1}. ${sec.title}`, {
        bold: true,
        color: textHex,
        sizeHalfPt: 22,
        spacingAfter: 60
      })
    );
    if (sec.summary) {
      bodyParts.push(
        docxParagraph(sec.summary, {
          color: "64748B",
          sizeHalfPt: 20,
          indentLeft: 280,
          spacingAfter: 140
        })
      );
    }
  }

  for (const section of product.sections) {
    bodyParts.push(docxPageBreak());
    bodyParts.push(
      docxParagraph(`SECTION ${section.index + 1}`, {
        bold: true,
        color: accentHex,
        sizeHalfPt: 18,
        spacingAfter: 60
      })
    );
    bodyParts.push(
      docxParagraph(section.title, {
        style: "Heading1",
        bold: true,
        color: primaryHex,
        sizeHalfPt: 36,
        spacingAfter: 140
      })
    );
    if (section.summary) {
      bodyParts.push(
        docxParagraph(section.summary, {
          italic: true,
          color: "475569",
          sizeHalfPt: 22,
          spacingAfter: 200
        })
      );
    }

    for (const block of section.blocks) {
      switch (block.type) {
        case "page_break":
          bodyParts.push(docxPageBreak());
          break;
        case "heading":
          bodyParts.push(
            docxParagraph(block.text, {
              style: "Heading2",
              bold: true,
              color: primaryHex,
              sizeHalfPt: 28,
              spacingBefore: 180,
              spacingAfter: 120
            })
          );
          break;
        case "paragraph":
          bodyParts.push(
            docxParagraph(block.text, {
              color: textHex,
              sizeHalfPt: 22,
              spacingAfter: 160
            })
          );
          break;
        case "list":
        case "steps":
        case "checklist": {
          if (block.label) {
            bodyParts.push(
              docxParagraph(block.label, {
                bold: true,
                color: primaryHex,
                sizeHalfPt: 22,
                spacingBefore: 100,
                spacingAfter: 80
              })
            );
          }
          const items =
            block.items && block.items.length > 0
              ? block.items
              : block.text
              ? block.text.split("\n").filter(Boolean)
              : [];
          items.forEach((item, idx) => {
            const prefix =
              block.type === "checklist"
                ? "[ ] "
                : block.type === "steps"
                ? `${idx + 1}. `
                : "• ";
            bodyParts.push(
              docxParagraph(`${prefix}${item}`, {
                color: textHex,
                sizeHalfPt: 22,
                indentLeft: 360,
                hanging: 220,
                spacingAfter: 90
              })
            );
          });
          break;
        }
        case "table": {
          if (block.label) {
            bodyParts.push(
              docxParagraph(block.label, {
                bold: true,
                color: primaryHex,
                sizeHalfPt: 22,
                spacingBefore: 120,
                spacingAfter: 80
              })
            );
          }
          const headers = block.headers && block.headers.length > 0 ? block.headers : ["Topic", "Details"];
          const rows =
            block.rows && block.rows.length > 0
              ? block.rows
              : [[block.label || "Item", block.text || ""]];
          bodyParts.push(docxTable(headers, rows, primaryHex));
          bodyParts.push(docxParagraph("", { spacingAfter: 100 }));
          break;
        }
        default: {
          const badge = (block.label || block.type.replace("_", " ")).toUpperCase();
          const combined = [
            badge,
            block.text,
            ...(block.items ? block.items.map((it) => `• ${it}`) : []),
            ...(block.type === "worksheet"
              ? ["", "Your Notes: ___________________________________________________", "Action Step: __________________________________________________"]
              : [])
          ]
            .filter(Boolean)
            .join("\n");
          bodyParts.push(
            docxParagraph(combined, {
              color: textHex,
              sizeHalfPt: 21,
              shadeFill: block.type === "warning" ? "FFF7ED" : "F8FAFC",
              borderLeftColor: block.type === "warning" ? "D97706" : accentHex,
              italic: block.type === "quote",
              spacingBefore: 120,
              spacingAfter: 160
            })
          );
          break;
        }
      }
    }
  }

  const timestampIso = product.updatedAt || product.createdAt || "2026-01-01T00:00:00.000Z";

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  const corePropsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${escapeXml(product.title)}</dc:title>
  <dc:creator>${escapeXml(product.theme.authorName || "ProductWorks")}</dc:creator>
  <dc:description>${escapeXml(product.subtitle || product.promisedOutcome || "")}</dc:description>
  <dcterms:created xsi:type="dcterms:W3CDTF">${escapeXml(product.createdAt || timestampIso)}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${escapeXml(timestampIso)}</dcterms:modified>
</cp:coreProperties>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="right"/></w:pPr>
    <w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${escapeXml(product.title)}  |  Page </w:t></w:r>
    <w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${escapeXml(bodyFont)}" w:hAnsi="${escapeXml(bodyFont)}"/>
        <w:color w:val="${textHex}"/>
        <w:sz w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:rPr><w:rFonts w:ascii="${escapeXml(headingFont)}" w:hAnsi="${escapeXml(headingFont)}"/><w:b/><w:color w:val="${primaryHex}"/><w:sz w:val="52"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:rFonts w:ascii="${escapeXml(headingFont)}" w:hAnsi="${escapeXml(headingFont)}"/><w:b/><w:color w:val="${primaryHex}"/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:rPr><w:rFonts w:ascii="${escapeXml(headingFont)}" w:hAnsi="${escapeXml(headingFont)}"/><w:b/><w:color w:val="${primaryHex}"/><w:sz w:val="28"/></w:rPr>
  </w:style>
</w:styles>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParts.join("\n    ")}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId2"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:footer="720"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZipBuffer([
    { name: "[Content_Types].xml", data: textEncoder.encode(contentTypesXml) },
    { name: "_rels/.rels", data: textEncoder.encode(relsXml) },
    { name: "docProps/core.xml", data: textEncoder.encode(corePropsXml) },
    { name: "word/_rels/document.xml.rels", data: textEncoder.encode(docRelsXml) },
    { name: "word/styles.xml", data: textEncoder.encode(stylesXml) },
    { name: "word/footer1.xml", data: textEncoder.encode(footerXml) },
    { name: "word/document.xml", data: textEncoder.encode(documentXml) }
  ]);
}

// ============================================================================
// 5. Verified Export Orchestrator (Deterministic for Immutable Version Pinning)
// ============================================================================

export function generateVerifiedProductExport(
  product: ProductDocument,
  format: ExportFormat,
  options?: { deterministicTimestampIso?: string }
): VerifiedExportArtifact {
  const warnings: string[] = [];
  if (!product || !Array.isArray(product.sections) || product.sections.length === 0) {
    throw new Error("Cannot export a product with no sections.");
  }

  const incompleteCount = product.sections.filter((s) => s.status !== "completed" || s.blocks.length === 0).length;
  if (incompleteCount > 0) {
    warnings.push(`${incompleteCount} section(s) are incomplete or empty in this export.`);
  }
  if (product.validationReport?.status === "revision_required") {
    warnings.push("Quality validation flagged blocking issues that should be reviewed before publishing.");
  }

  let buffer: Buffer;
  let mimeType: string;
  let extension: string;
  let pageCount: number | undefined;

  if (format === "pdf") {
    const rendered = renderProductPdf(product);
    buffer = rendered.buffer;
    pageCount = rendered.pageCount;
    mimeType = "application/pdf";
    extension = "pdf";

    const head = buffer.subarray(0, 8).toString("utf8");
    const tail = buffer.subarray(Math.max(0, buffer.length - 32)).toString("utf8");
    if (!head.startsWith("%PDF-1.4") || !tail.includes("%%EOF") || buffer.length < 400 || pageCount < 2) {
      throw new Error("Generated PDF failed structural verification.");
    }
  } else if (format === "docx") {
    buffer = renderProductDocx(product);
    mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    extension = "docx";

    const hasPkSig =
      buffer.length > 200 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    const rawStr = buffer.toString("utf8");
    if (
      !hasPkSig ||
      !rawStr.includes("[Content_Types].xml") ||
      !rawStr.includes("word/document.xml") ||
      !rawStr.includes("docProps/core.xml")
    ) {
      throw new Error("Generated DOCX failed OOXML archive verification.");
    }
  } else if (format === "markdown") {
    const md = renderProductMarkdown(product);
    buffer = Buffer.from(md, "utf8");
    mimeType = "text/markdown; charset=utf-8";
    extension = "md";
    if (buffer.length < 40 || !md.includes(`# ${product.title}`)) {
      throw new Error("Generated Markdown failed structural verification.");
    }
  } else if (format === "json") {
    const json = renderProductJson(product, options?.deterministicTimestampIso || product.updatedAt);
    const parsed = JSON.parse(json);
    if (!parsed?.product?.sections?.length) {
      throw new Error("Generated JSON failed schema verification.");
    }
    buffer = Buffer.from(json, "utf8");
    mimeType = "application/json; charset=utf-8";
    extension = "json";
  } else {
    throw new Error(`Unsupported export format: ${String(format)}`);
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const filename = sanitizeProductFilename(product.title, extension);

  return {
    buffer,
    filename,
    mimeType,
    sizeBytes: buffer.length,
    sha256,
    verified: true,
    pageCount,
    warnings
  };
}
