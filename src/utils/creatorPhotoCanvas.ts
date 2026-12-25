import {
  PHOTO_PLATFORM_FORMATS,
  type PhotoDesignSettings,
} from "../types/creatorPhotoStudio";

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${cur} ${words[i]}`;
    if (ctx.measureText(next).width <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines;
}

/**
 * Renders the user's original photo with strict identity preservation (crop/zoom/rotate only,
 * never altering facial features) plus deterministic editable typography & brand framing.
 * Re-encoding through Canvas also strips EXIF metadata automatically on export.
 */
export function renderCreatorPhotoCanvas(
  canvas: HTMLCanvasElement,
  photoImg: HTMLImageElement | null,
  design: PhotoDesignSettings
): void {
  const fmt = PHOTO_PLATFORM_FORMATS[design.format] || PHOTO_PLATFORM_FORMATS.threads_post;
  canvas.width = fmt.width;
  canvas.height = fmt.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.fillStyle = design.scrimColor || "#0F172A";
  ctx.fillRect(0, 0, fmt.width, fmt.height);

  if (photoImg && photoImg.naturalWidth > 0) {
    ctx.save();
    ctx.translate(fmt.width / 2, fmt.height / 2);
    ctx.rotate((design.rotationDeg * Math.PI) / 180);
    const swap = design.rotationDeg === 90 || design.rotationDeg === 270;
    const targetW = swap ? fmt.height : fmt.width;
    const targetH = swap ? fmt.width : fmt.height;
    const imgRatio = photoImg.naturalWidth / photoImg.naturalHeight;
    const boxRatio = targetW / targetH;
    let drawW = targetW;
    let drawH = targetH;
    if (imgRatio > boxRatio) {
      drawH = targetH;
      drawW = targetH * imgRatio;
    } else {
      drawW = targetW;
      drawH = targetW / imgRatio;
    }
    const z = Math.max(1, Math.min(2.2, design.zoom || 1));
    ctx.drawImage(photoImg, (-drawW * z) / 2, (-drawH * z) / 2, drawW * z, drawH * z);
    ctx.restore();
  }

  // Optional clean editorial border frame
  if (design.frameBorder) {
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = Math.max(4, Math.round(fmt.width * 0.008));
    const inset = Math.round(fmt.width * 0.03);
    ctx.strokeRect(inset, inset, fmt.width - inset * 2, fmt.height - inset * 2);
  }

  // Deterministic typography block inside safe-area margins
  const marginX = Math.round((fmt.width * Math.max(5, Math.min(18, design.safeMarginPct || 8))) / 100);
  const marginY = Math.round((fmt.height * Math.max(5, Math.min(18, design.safeMarginPct || 8))) / 100);
  const maxTextW = fmt.width - marginX * 2 - 48;

  const headPx = Math.round((design.fontSize || 52) * (fmt.width / 1080));
  const subPx = Math.round(headPx * 0.52);
  const badgePx = Math.round(headPx * 0.36);

  ctx.font = `800 ${headPx}px Inter, system-ui, sans-serif`;
  const headLines = design.headline.trim() ? wrapLines(ctx, design.headline, maxTextW) : [];
  ctx.font = `500 ${subPx}px Inter, system-ui, sans-serif`;
  const subLines = design.subheadline.trim() ? wrapLines(ctx, design.subheadline, maxTextW) : [];

  const hasText = Boolean(design.badgeText.trim() || headLines.length || subLines.length || design.ctaText.trim() || design.brandName.trim());
  if (hasText) {
    let blockH = 56;
    if (design.badgeText.trim()) blockH += badgePx + 18;
    if (headLines.length) blockH += headLines.length * Math.round(headPx * 1.2) + 12;
    if (subLines.length) blockH += subLines.length * Math.round(subPx * 1.35) + 12;
    if (design.ctaText.trim() || design.brandName.trim()) blockH += badgePx + 24;

    let boxY = fmt.height - marginY - blockH;
    if (design.position === "top") boxY = marginY;
    else if (design.position === "center") boxY = Math.round((fmt.height - blockH) / 2);

    ctx.save();
    ctx.globalAlpha = Math.max(0.15, Math.min(0.95, design.scrimOpacity ?? 0.72));
    ctx.fillStyle = design.scrimColor || "#0F172A";
    ctx.fillRect(marginX, boxY, fmt.width - marginX * 2, blockH);
    ctx.restore();

    ctx.textAlign = design.alignment;
    ctx.textBaseline = "top";
    ctx.fillStyle = design.textColor || "#FFFFFF";
    const anchorX =
      design.alignment === "left"
        ? marginX + 24
        : design.alignment === "right"
          ? fmt.width - marginX - 24
          : fmt.width / 2;

    let y = boxY + 24;
    if (design.badgeText.trim()) {
      ctx.font = `700 ${badgePx}px Inter, system-ui, sans-serif`;
      ctx.fillText(design.badgeText.trim().toUpperCase(), anchorX, y);
      y += badgePx + 18;
    }
    if (headLines.length) {
      ctx.font = `800 ${headPx}px Inter, system-ui, sans-serif`;
      for (const l of headLines) {
        ctx.fillText(l, anchorX, y);
        y += Math.round(headPx * 1.2);
      }
      y += 12;
    }
    if (subLines.length) {
      ctx.font = `500 ${subPx}px Inter, system-ui, sans-serif`;
      for (const l of subLines) {
        ctx.fillText(l, anchorX, y);
        y += Math.round(subPx * 1.35);
      }
      y += 12;
    }
    if (design.ctaText.trim() || design.brandName.trim()) {
      ctx.font = `700 ${badgePx}px Inter, system-ui, sans-serif`;
      ctx.fillText(
        [design.ctaText.trim(), design.brandName.trim()].filter(Boolean).join(" · "),
        anchorX,
        y
      );
    }
  }

  ctx.restore();
}
