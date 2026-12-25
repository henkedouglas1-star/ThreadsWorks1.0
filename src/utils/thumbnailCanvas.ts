import {
  THUMBNAIL_STYLE_PRESETS,
  type ThumbnailEditorSettings,
} from "../types/thumbnailStudio";

function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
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
 * Renders a YouTube-standard 16:9 (1280x720) thumbnail in the browser using deterministic
 * typography and honest image-first visual treatments (focal zoom, lighting/contrast/saturation
 * grading, vignette, optional backdrop blur, safe-area placement avoiding YouTube's bottom-right timestamp).
 */
export function renderYouTubeThumbnailCanvas(
  canvas: HTMLCanvasElement,
  photoImg: HTMLImageElement | null,
  settings: ThumbnailEditorSettings,
  dimensions: { width: number; height: number } = { width: 1280, height: 720 }
): void {
  const { width, height } = dimensions;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const preset = THUMBNAIL_STYLE_PRESETS.find(p => p.id === settings.stylePreset) || THUMBNAIL_STYLE_PRESETS[0];
  ctx.save();
  ctx.fillStyle = preset.tintColor;
  ctx.fillRect(0, 0, width, height);

  if (photoImg && photoImg.naturalWidth > 0) {
    const imgRatio = photoImg.naturalWidth / photoImg.naturalHeight;
    const canvasRatio = width / height;
    let drawW = width;
    let drawH = height;
    if (imgRatio > canvasRatio) {
      drawH = height;
      drawW = height * imgRatio;
    } else {
      drawW = width;
      drawH = width / imgRatio;
    }

    const zoom = Math.max(1, Math.min(2.4, settings.zoom || 1.08));
    const filterStr = [
      `contrast(${settings.contrast || preset.contrast})`,
      `saturate(${settings.saturation || preset.saturation})`,
      `brightness(${settings.brightness || 1.04})`,
      settings.backgroundBlurPx > 0 ? `blur(${settings.backgroundBlurPx}px)` : "",
    ]
      .filter(Boolean)
      .join(" ");

    ctx.save();
    ctx.filter = filterStr;
    const shiftX = settings.textPlacement === "left" ? width * 0.1 : settings.textPlacement === "right" ? -width * 0.1 : 0;
    ctx.drawImage(
      photoImg,
      (width - drawW * zoom) / 2 + shiftX,
      (height - drawH * zoom) / 2,
      drawW * zoom,
      drawH * zoom
    );
    ctx.restore();
  }

  // Directional contrast gradient for readable text & subject separation
  const grad =
    settings.textPlacement === "left"
      ? ctx.createLinearGradient(0, 0, width * 0.72, 0)
      : settings.textPlacement === "right"
        ? ctx.createLinearGradient(width, 0, width * 0.28, 0)
        : ctx.createLinearGradient(0, height, 0, height * 0.35);
  grad.addColorStop(0, "rgba(2, 6, 23, 0.88)");
  grad.addColorStop(0.65, "rgba(2, 6, 23, 0.45)");
  grad.addColorStop(1, "rgba(2, 6, 23, 0.05)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Safe area margins (keep bottom-right clear for YouTube duration timestamp)
  const scale = width / 1280;
  const marginX = Math.round(64 * scale);
  const marginY = Math.round(56 * scale);
  const maxTextW = settings.textPlacement === "bottom" ? Math.round(width * 0.76) : Math.round(width * 0.46);
  const headPx = Math.round((settings.fontSize || 92) * scale);
  const badgePx = Math.round(30 * scale);

  const anchorX =
    settings.textPlacement === "right"
      ? width - marginX - maxTextW
      : marginX;
  let cursorY = settings.textPlacement === "bottom" ? height - marginY - Math.round(headPx * 2.4) : Math.round(height * 0.2);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  if (settings.badgeText.trim()) {
    const badge = settings.badgeText.trim().toUpperCase();
    ctx.font = `800 ${badgePx}px Inter, system-ui, sans-serif`;
    const bw = ctx.measureText(badge).width + Math.round(28 * scale);
    const bh = badgePx + Math.round(16 * scale);
    ctx.fillStyle = settings.highlightColor || preset.highlightColor;
    ctx.fillRect(anchorX, cursorY, bw, bh);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(badge, anchorX + Math.round(14 * scale), cursorY + Math.round(8 * scale));
    cursorY += bh + Math.round(18 * scale);
  }

  if (settings.headlineText.trim()) {
    ctx.font = `900 ${headPx}px Inter, system-ui, sans-serif`;
    const lines = wrapWords(ctx, settings.headlineText.trim(), maxTextW).slice(0, 3);
    for (const line of lines) {
      if (settings.showHighlightBox) {
        const lw = ctx.measureText(line).width + Math.round(24 * scale);
        ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
        ctx.fillRect(anchorX - Math.round(10 * scale), cursorY - Math.round(4 * scale), lw, Math.round(headPx * 1.1));
      }
      ctx.lineWidth = Math.max(4, Math.round(10 * scale));
      ctx.strokeStyle = settings.outlineColor || "#000000";
      ctx.lineJoin = "round";
      ctx.strokeText(line, anchorX, cursorY);
      ctx.fillStyle = settings.textColor || preset.textColor;
      ctx.fillText(line, anchorX, cursorY);
      cursorY += Math.round(headPx * 1.12);
    }
  }

  if (settings.showArrowEmphasis) {
    ctx.save();
    ctx.strokeStyle = settings.highlightColor || "#EF4444";
    ctx.lineWidth = Math.max(5, Math.round(9 * scale));
    ctx.beginPath();
    const startX = settings.textPlacement === "right" ? anchorX - 30 * scale : anchorX + maxTextW * 0.7;
    const startY = Math.min(height - marginY - 40 * scale, cursorY + 12 * scale);
    const endX = settings.textPlacement === "right" ? startX - 90 * scale : startX + 90 * scale;
    const endY = startY - 45 * scale;
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
