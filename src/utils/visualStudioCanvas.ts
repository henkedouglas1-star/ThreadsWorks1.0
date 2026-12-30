import type { OverlayValidationIssue, TextOverlayLayer } from "../types/visualStudio";

const COMMON_TYPO_MAP: Record<string, string> = {
  teh: "the",
  recieve: "receive",
  seperate: "separate",
  definately: "definitely",
  occured: "occurred",
  untill: "until",
  acheive: "achieve",
  busines: "business",
  markting: "marketing",
  creater: "creator",
  availabe: "available",
  guarentee: "guarantee",
};

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/** Computes WCAG 2.1 contrast ratio between two hex colors (1.0 to 21.0). */
export function computeContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const fg = hexToRgb(foregroundHex);
  const bg = hexToRgb(backgroundHex);
  if (!fg || !bg) return 1;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Deterministic pre-export spelling, safe-area, and legibility validation
 * for text overlays. Never mutates user text silently.
 */
export function validateTextOverlay(overlay: TextOverlayLayer): OverlayValidationIssue[] {
  if (!overlay.enabled) return [];
  const issues: OverlayValidationIssue[] = [];
  const combined = [overlay.badgeText, overlay.headline, overlay.subheadline, overlay.ctaText]
    .map(v => v.trim())
    .filter(Boolean);

  if (combined.length === 0) {
    issues.push({
      severity: "warning",
      code: "EMPTY_OVERLAY_TEXT",
      message: "Text overlay is enabled, but no headline, badge, subheadline, or CTA text is entered.",
    });
    return issues;
  }

  // Spelling & duplicate-word checks
  for (const block of combined) {
    if (/\b(\w+)\s+\1\b/i.test(block)) {
      issues.push({
        severity: "warning",
        code: "DUPLICATE_WORD",
        message: `Possible repeated word detected in "${block.slice(0, 60)}".`,
      });
    }
    const words = block.toLowerCase().match(/[a-z]+/g) || [];
    for (const w of words) {
      if (COMMON_TYPO_MAP[w]) {
        issues.push({
          severity: "warning",
          code: "POSSIBLE_TYPO",
          message: `Possible spelling typo "${w}" (did you mean "${COMMON_TYPO_MAP[w]}"?).`,
        });
      }
    }
  }

  // Safe area & legibility checks
  if (overlay.safeAreaMarginPct < 5) {
    issues.push({
      severity: "warning",
      code: "LOW_SAFE_MARGIN",
      message: "Safe-area margin is below 5%. Social feeds may crop edge text on mobile.",
    });
  }

  if (overlay.fontSize < 20) {
    issues.push({
      severity: "warning",
      code: "SMALL_FONT_SIZE",
      message: "Font size below 20px may be difficult to read on mobile feeds.",
    });
  }

  if (overlay.headline.trim().length > 90) {
    issues.push({
      severity: "warning",
      code: "LONG_HEADLINE",
      message: "Headline exceeds 90 characters and may crowd the visual. Consider tightening it.",
    });
  }

  if (overlay.backgroundStyle !== "none") {
    const contrast = computeContrastRatio(overlay.textColor, overlay.backgroundColor);
    if (contrast < 4.5) {
      issues.push({
        severity: "error",
        code: "LOW_CONTRAST",
        message: `Text contrast ratio is ${contrast}:1 against the overlay background (recommended >= 4.5:1 for legibility).`,
      });
    }
    if (overlay.backgroundOpacity < 0.45) {
      issues.push({
        severity: "warning",
        code: "LOW_BACKDROP_OPACITY",
        message: "Backdrop opacity below 45% may reduce text legibility over busy images.",
      });
    }
  } else {
    issues.push({
      severity: "warning",
      code: "NO_TEXT_BACKDROP",
      message: "No backdrop scrim is enabled. Verify text remains legible against the image area.",
    });
  }

  return issues;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(15, 23, 42, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(1, Math.max(0, alpha))})`;
}

/**
 * Deterministically draws the exact user-authored text overlay onto a Canvas2D context.
 * The underlying image is never modified destructively, and exact text is preserved verbatim.
 */
export function drawDeterministicTextOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlay: TextOverlayLayer
): void {
  if (!overlay.enabled) return;

  const scale = Math.max(0.5, width / 1024);
  const marginX = Math.round((width * Math.max(4, Math.min(20, overlay.safeAreaMarginPct))) / 100);
  const marginY = Math.round((height * Math.max(4, Math.min(20, overlay.safeAreaMarginPct))) / 100);
  const maxTextWidth = Math.max(120, width - marginX * 2 - Math.round(48 * scale));

  const headlineFontPx = Math.round(overlay.fontSize * scale);
  const subFontPx = Math.round(Math.max(16, overlay.fontSize * 0.52) * scale);
  const badgeFontPx = Math.round(Math.max(14, overlay.fontSize * 0.36) * scale);
  const ctaFontPx = Math.round(Math.max(16, overlay.fontSize * 0.44) * scale);

  ctx.save();
  ctx.textBaseline = "top";
  ctx.textAlign = overlay.alignment;

  const badge = overlay.badgeText.trim();
  const headline = overlay.headline.trim();
  const subheadline = overlay.subheadline.trim();
  const cta = overlay.ctaText.trim();

  ctx.font = `${overlay.fontWeight} ${headlineFontPx}px ${overlay.fontFamily}`;
  const headlineLines = headline ? wrapLines(ctx, headline, maxTextWidth) : [];

  ctx.font = `500 ${subFontPx}px ${overlay.fontFamily}`;
  const subLines = subheadline ? wrapLines(ctx, subheadline, maxTextWidth) : [];

  const headlineLineHeight = Math.round(headlineFontPx * overlay.lineSpacing);
  const subLineHeight = Math.round(subFontPx * Math.max(1.2, overlay.lineSpacing));
  const blockPadding = Math.round(24 * scale);

  let totalBlockHeight = blockPadding * 2;
  if (badge) totalBlockHeight += badgeFontPx + Math.round(18 * scale);
  if (headlineLines.length) totalBlockHeight += headlineLines.length * headlineLineHeight + Math.round(10 * scale);
  if (subLines.length) totalBlockHeight += subLines.length * subLineHeight + Math.round(12 * scale);
  if (cta) totalBlockHeight += ctaFontPx + Math.round(26 * scale);

  let boxY = height - marginY - totalBlockHeight;
  if (overlay.position === "top") {
    boxY = marginY;
  } else if (overlay.position === "center") {
    boxY = Math.round((height - totalBlockHeight) / 2);
  }
  boxY = Math.max(marginY, Math.min(height - marginY - totalBlockHeight, boxY));

  const boxX = marginX;
  const boxW = width - marginX * 2;

  if (overlay.backgroundStyle === "scrim" || overlay.backgroundStyle === "card" || overlay.backgroundStyle === "pill") {
    ctx.fillStyle = hexToRgba(overlay.backgroundColor, overlay.backgroundOpacity);
    const radius = overlay.backgroundStyle === "pill" ? Math.round(28 * scale) : Math.round(16 * scale);
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(boxX, boxY, boxW, totalBlockHeight, radius);
    } else {
      ctx.rect(boxX, boxY, boxW, totalBlockHeight);
    }
    ctx.fill();
  }

  const textAnchorX =
    overlay.alignment === "left"
      ? boxX + blockPadding
      : overlay.alignment === "right"
        ? boxX + boxW - blockPadding
        : boxX + boxW / 2;

  let cursorY = boxY + blockPadding;

  if (badge) {
    ctx.font = `700 ${badgeFontPx}px ${overlay.fontFamily}`;
    ctx.fillStyle = overlay.textColor;
    ctx.fillText(badge.toUpperCase(), textAnchorX, cursorY);
    cursorY += badgeFontPx + Math.round(18 * scale);
  }

  if (headlineLines.length) {
    ctx.font = `${overlay.fontWeight} ${headlineFontPx}px ${overlay.fontFamily}`;
    ctx.fillStyle = overlay.textColor;
    for (const line of headlineLines) {
      ctx.fillText(line, textAnchorX, cursorY);
      cursorY += headlineLineHeight;
    }
    cursorY += Math.round(10 * scale);
  }

  if (subLines.length) {
    ctx.font = `500 ${subFontPx}px ${overlay.fontFamily}`;
    ctx.fillStyle = overlay.textColor;
    for (const line of subLines) {
      ctx.fillText(line, textAnchorX, cursorY);
      cursorY += subLineHeight;
    }
    cursorY += Math.round(12 * scale);
  }

  if (cta) {
    ctx.font = `700 ${ctaFontPx}px ${overlay.fontFamily}`;
    ctx.fillStyle = overlay.textColor;
    ctx.fillText(cta, textAnchorX, cursorY);
  }

  ctx.restore();
}

/**
 * Renders a loaded image plus optional deterministic text overlay to a downloadable PNG data URL.
 */
export async function composeImageWithOverlay(
  imageSrc: string,
  overlay: TextOverlayLayer
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const width = img.naturalWidth || 1024;
      const height = img.naturalHeight || 1024;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas 2D context is unavailable in this browser."));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      if (overlay.enabled) {
        drawDeterministicTextOverlay(ctx, width, height, overlay);
      }
      resolve({
        dataUrl: canvas.toDataURL("image/png"),
        width,
        height,
      });
    };
    img.onerror = () => reject(new Error("Unable to load base artwork for text overlay export."));
    img.src = imageSrc;
  });
}
