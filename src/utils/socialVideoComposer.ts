import {
  VIDEO_FORMAT_PRESETS,
  type SocialVideoProject,
  type VideoScene,
} from "../types/socialVideo";

/**
 * Detects real browser video recording capability without paid external APIs.
 */
export function detectBrowserVideoCapabilities(): {
  supportsCanvas: boolean;
  supportsMediaRecorder: boolean;
  preferredMimeType: string | null;
  fileExtension: "mp4" | "webm";
} {
  const supportsCanvas = typeof document !== "undefined" && typeof HTMLCanvasElement !== "undefined";
  const supportsMediaRecorder = typeof MediaRecorder !== "undefined";
  if (!supportsMediaRecorder) {
    return { supportsCanvas, supportsMediaRecorder: false, preferredMimeType: null, fileExtension: "webm" };
  }
  const candidates = [
    { mime: "video/mp4;codecs=avc1", ext: "mp4" as const },
    { mime: "video/mp4", ext: "mp4" as const },
    { mime: "video/webm;codecs=vp9", ext: "webm" as const },
    { mime: "video/webm;codecs=vp8", ext: "webm" as const },
    { mime: "video/webm", ext: "webm" as const },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(c.mime)) {
      return { supportsCanvas, supportsMediaRecorder: true, preferredMimeType: c.mime, fileExtension: c.ext };
    }
  }
  return { supportsCanvas, supportsMediaRecorder: true, preferredMimeType: "video/webm", fileExtension: "webm" };
}

export function computeTotalDurationSec(scenes: VideoScene[]): number {
  return Number(scenes.reduce((sum, s) => sum + Math.max(1, Number(s.durationSec) || 3), 0).toFixed(1));
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Deterministically renders one frame of a scene (progress 0..1) using 100% free browser Canvas2D.
 * Enforces safe-area margins so headings, captions, logos, and CTAs are never cropped.
 */
export function renderVideoSceneFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: VideoScene,
  progress: number,
  safeMarginPct: number,
  loadedImage?: HTMLImageElement | null
): void {
  const t = Math.max(0, Math.min(1, progress));
  ctx.save();

  // Base background
  ctx.fillStyle = scene.backgroundColor || "#0F172A";
  ctx.fillRect(0, 0, width, height);

  // Draw optional uploaded / Album image with free browser motion effect
  if (loadedImage && loadedImage.naturalWidth > 0) {
    ctx.save();
    const imgRatio = loadedImage.naturalWidth / loadedImage.naturalHeight;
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

    let scale = 1.0;
    let offsetX = 0;
    let offsetY = 0;
    let alpha = 1.0;

    switch (scene.motionEffect) {
      case "ken_burns":
        scale = 1.04 + 0.1 * t;
        offsetX = (t - 0.5) * width * 0.04;
        offsetY = (0.5 - t) * height * 0.03;
        break;
      case "zoom":
        scale = 1.0 + 0.14 * t;
        break;
      case "pan":
        scale = 1.12;
        offsetX = (t - 0.5) * width * 0.1;
        break;
      case "slide":
        offsetX = (1 - Math.min(1, t * 4)) * width * 0.15;
        break;
      case "scale":
        scale = 0.94 + 0.1 * Math.min(1, t * 3);
        break;
      case "parallax":
        scale = 1.1;
        offsetY = (t - 0.5) * height * 0.08;
        break;
      case "fade":
        alpha = Math.min(1, t * 3.5);
        break;
      default:
        scale = 1.03 + 0.04 * t;
        break;
    }

    ctx.globalAlpha = alpha;
    const finalW = drawW * scale;
    const finalH = drawH * scale;
    ctx.drawImage(
      loadedImage,
      (width - finalW) / 2 + offsetX,
      (height - finalH) / 2 + offsetY,
      finalW,
      finalH
    );
    ctx.restore();
  }

  // Dark gradient scrim for guaranteed text legibility
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "rgba(15, 23, 42, 0.35)");
  grad.addColorStop(0.5, "rgba(15, 23, 42, 0.25)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0.78)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const marginX = Math.round((width * safeMarginPct) / 100);
  const marginY = Math.round((height * safeMarginPct) / 100);
  const maxTextW = width - marginX * 2;
  const headingPx = Math.round(Math.min(width, height) * 0.068);
  const subPx = Math.round(headingPx * 0.54);
  const captionPx = Math.round(headingPx * 0.48);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  // Heading & subheading in safe upper-middle area
  let cursorY = marginY + Math.round(height * 0.12);
  if (scene.heading.trim()) {
    ctx.font = `800 ${headingPx}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#FFFFFF";
    const lines = wrapCanvasText(ctx, scene.heading, maxTextW);
    for (const line of lines) {
      ctx.fillText(line, width / 2, cursorY);
      cursorY += Math.round(headingPx * 1.2);
    }
  }

  if (scene.subheading.trim()) {
    cursorY += Math.round(subPx * 0.4);
    ctx.font = `500 ${subPx}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    const subLines = wrapCanvasText(ctx, scene.subheading, maxTextW);
    for (const line of subLines) {
      ctx.fillText(line, width / 2, cursorY);
      cursorY += Math.round(subPx * 1.3);
    }
  }

  // Deterministic caption & CTA inside bottom safe area
  const bottomAnchor = height - marginY - Math.round(captionPx * 4.2);
  if (scene.captionText.trim()) {
    ctx.font = `600 ${captionPx}px Inter, system-ui, sans-serif`;
    const capLines = wrapCanvasText(ctx, scene.captionText, maxTextW - 32).slice(0, 3);
    const boxH = capLines.length * Math.round(captionPx * 1.35) + 24;
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(marginX, bottomAnchor, maxTextW, boxH);
    ctx.fillStyle = "#FFFFFF";
    let capY = bottomAnchor + 12;
    for (const line of capLines) {
      ctx.fillText(line, width / 2, capY);
      capY += Math.round(captionPx * 1.35);
    }
  }

  if (scene.ctaText?.trim()) {
    ctx.font = `700 ${Math.round(captionPx * 0.9)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = scene.accentColor || "#38BDF8";
    ctx.fillText(scene.ctaText.trim(), width / 2, height - marginY - Math.round(captionPx * 1.2));
  }

  ctx.restore();
}

/**
 * Exports a real downloadable video Blob in the browser using Canvas + MediaRecorder (100% free).
 * Supports progress reporting and cancellation.
 */
export async function renderProjectToVideoBlob(
  project: SocialVideoProject,
  options: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
    fps?: number;
  } = {}
): Promise<{ blob: Blob; mimeType: string; extension: "mp4" | "webm" }> {
  const caps = detectBrowserVideoCapabilities();
  if (!caps.supportsCanvas || !caps.supportsMediaRecorder || !caps.preferredMimeType) {
    throw new Error(
      "This browser does not support MediaRecorder video export. Download the Project JSON or try Chrome/Edge/Firefox."
    );
  }

  const preset = VIDEO_FORMAT_PRESETS[project.format] || VIDEO_FORMAT_PRESETS.vertical_9_16;
  const canvas = document.createElement("canvas");
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable.");

  // Preload scene images
  const loadedImages = new Map<string, HTMLImageElement>();
  for (const scene of project.scenes) {
    if (!scene.imageDataUrl) continue;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = scene.imageDataUrl!;
      });
      loadedImages.set(scene.id, img);
    } catch {
      // Fallback to solid background if an image fails to load
    }
  }

  const fps = options.fps || 24;
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: caps.preferredMimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: caps.preferredMimeType! }));
    recorder.onerror = () => reject(new Error("Browser MediaRecorder encountered an error during export."));
  });

  recorder.start(200);
  const totalSec = Math.max(1, computeTotalDurationSec(project.scenes));
  let elapsedSec = 0;

  try {
    for (const scene of project.scenes) {
      const dur = Math.max(1, Number(scene.durationSec) || 3);
      const frames = Math.max(1, Math.round(dur * fps));
      for (let f = 0; f < frames; f++) {
        if (options.signal?.aborted) {
          recorder.stop();
          throw new Error("Render cancelled.");
        }
        renderVideoSceneFrame(
          ctx,
          preset.width,
          preset.height,
          scene,
          f / frames,
          preset.safeMarginPct,
          loadedImages.get(scene.id) || null
        );
        elapsedSec += 1 / fps;
        options.onProgress?.(Math.min(99, Math.round((elapsedSec / totalSec) * 100)));
        await new Promise(r => setTimeout(r, Math.round(1000 / fps)));
      }
    }
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
  }

  const blob = await stopped;
  options.onProgress?.(100);
  return { blob, mimeType: caps.preferredMimeType, extension: caps.fileExtension };
}
