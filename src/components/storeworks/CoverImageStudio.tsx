import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Trash2
} from "lucide-react";
import {
  MARKETPLACE_COVER_HEIGHT,
  MARKETPLACE_COVER_WIDTH,
  formatBytesCompact,
  maxCoverImageBytes,
  type MarketplaceCoverFitMode
} from "../../types/freeMarketplace";
import { MK_BTN_SECONDARY, MK_FILE_INPUT, MK_LABEL } from "./marketplaceStyles";

interface CoverImageStudioProps {
  existingCoverUrl?: string | null;
  fitMode: MarketplaceCoverFitMode;
  focalX: number;
  focalY: number;
  removeExistingCover: boolean;
  uploadProgress?: number | null;
  stagedCoverInfo?: {
    filename: string;
    bytes: number;
    width?: number | null;
    height?: number | null;
  } | null;
  error?: string;
  onChangeFitMode: (mode: MarketplaceCoverFitMode) => void;
  onChangeFocal: (x: number, y: number) => void;
  onChangeRemoveExisting: (remove: boolean) => void;
  onProcessedCoverReady: (file: File | null, previewDataUrl: string | null) => void;
}

/**
 * Renders an uploaded image onto a standardized 1600x1000 (16:10) landscape canvas
 * in either "fit" mode (preserves entire artwork with safe padding so text is never cropped)
 * or "fill" mode (edge-to-edge cover positioned by focalX/focalY).
 * Never embeds marketplace badges onto the exported artwork.
 */
async function renderStandardizedCoverFile(
  sourceFile: File,
  fitMode: MarketplaceCoverFitMode,
  focalX: number,
  focalY: number
): Promise<{ file: File; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(sourceFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not decode the selected cover image."));
      image.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = MARKETPLACE_COVER_WIDTH;
    canvas.height = MARKETPLACE_COVER_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file: sourceFile, previewUrl: objectUrl };
    }

    // Subtle neutral backdrop for Fit mode so portrait/square book covers look intentional
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW > 0 && srcH > 0) {
      if (fitMode === "fit") {
        // Safe 4% margin preserves titles & borders around the full cover artwork
        const padX = Math.round(canvas.width * 0.04);
        const padY = Math.round(canvas.height * 0.04);
        const availW = canvas.width - padX * 2;
        const availH = canvas.height - padY * 2;
        const scale = Math.min(availW / srcW, availH / srcH);
        const drawW = Math.round(srcW * scale);
        const drawH = Math.round(srcH * scale);
        const offsetX = padX + Math.round(((availW - drawW) * focalX) / 100);
        const offsetY = padY + Math.round(((availH - drawH) * focalY) / 100);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      } else {
        const scale = Math.max(canvas.width / srcW, canvas.height / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const overflowX = drawW - canvas.width;
        const overflowY = drawH - canvas.height;
        const offsetX = -Math.round((overflowX * focalX) / 100);
        const offsetY = -Math.round((overflowY * focalY) / 100);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      }
    }

    const toBlob = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await toBlob("image/webp", 0.9);
    let outMime = "image/webp";
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob("image/jpeg", 0.9);
      outMime = "image/jpeg";
      ext = "jpg";
    }
    if (!blob) {
      return { file: sourceFile, previewUrl: objectUrl };
    }

    const baseName = sourceFile.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "_") || "cover";
    const processedFile = new File([blob], `${baseName}_1600x1000.${ext}`, { type: outMime });
    const previewUrl = canvas.toDataURL(outMime, 0.85);
    return { file: processedFile, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function CoverImageStudio({
  existingCoverUrl,
  fitMode,
  focalX,
  focalY,
  removeExistingCover,
  uploadProgress,
  stagedCoverInfo,
  error,
  onChangeFitMode,
  onChangeFocal,
  onChangeRemoveExisting,
  onProcessedCoverReady
}: CoverImageStudioProps) {
  const [rawSourceFile, setRawSourceFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [processedBytes, setProcessedBytes] = useState<number>(0);
  const [showSafeGuide, setShowSafeGuide] = useState(true);

  useEffect(() => {
    if (!rawSourceFile) return;
    let active = true;
    setProcessing(true);
    setLocalError("");
    renderStandardizedCoverFile(rawSourceFile, fitMode, focalX, focalY)
      .then(({ file, previewUrl }) => {
        if (!active) return;
        setProcessedPreviewUrl(previewUrl);
        setProcessedBytes(file.size);
        onProcessedCoverReady(file, previewUrl);
      })
      .catch((err) => {
        if (!active) return;
        setLocalError(err instanceof Error ? err.message : "Could not process cover image.");
      })
      .finally(() => {
        if (active) setProcessing(false);
      });
    return () => {
      active = false;
    };
  }, [rawSourceFile, fitMode, focalX, focalY]);

  const handleSelectFile = (file: File | null) => {
    setLocalError("");
    if (!file) {
      setRawSourceFile(null);
      setProcessedPreviewUrl(null);
      setProcessedBytes(0);
      onProcessedCoverReady(null, null);
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setLocalError("Choose a PNG, JPEG, or WebP cover image.");
      return;
    }
    if (file.size > maxCoverImageBytes) {
      setLocalError(
        `Selected cover is ${formatBytesCompact(file.size)}, which exceeds the 5 MB limit.`
      );
      return;
    }
    onChangeRemoveExisting(false);
    setRawSourceFile(file);
  };

  const activePreview =
    processedPreviewUrl || (!removeExistingCover ? existingCoverUrl || null : null);

  return (
    <div id="mk-field-cover" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="mk-cover" className={`${MK_LABEL} mb-0`}>
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>Product cover image (1600 × 1000 px · 16:10 · PNG, JPEG, or WebP up to 5 MB)</span>
          </span>
        </label>
        <button
          type="button"
          onClick={() => setShowSafeGuide((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300 hover:underline cursor-pointer"
        >
          <Eye className="h-3 w-3" aria-hidden="true" />
          <span>{showSafeGuide ? "Hide safe area guide" : "Show safe area guide"}</span>
        </button>
      </div>

      <input
        id="mk-cover"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
        className={MK_FILE_INPUT}
      />

      {(localError || error) && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
          {localError || error}
        </p>
      )}

      {typeof uploadProgress === "number" && uploadProgress > 0 && uploadProgress < 100 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-violet-700 dark:text-violet-300">
            <span>Uploading cover image…</span>
            <span className="tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-violet-600 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Fit / Fill Mode & Position Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeFitMode("fit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                fitMode === "fit"
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-violet-400"
              }`}
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Fit (Preserve full artwork)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeFitMode("fill")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                fitMode === "fill"
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-zinc-700 hover:border-violet-400"
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Fill (Edge-to-edge)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChangeFocal(50, 50)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Center</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-zinc-400">
          Use <strong>Fit</strong> for book covers or text-heavy graphics so titles are never cropped. Use <strong>Fill</strong> for edge-to-edge photos or banners. Marketplace badges are never burned into your artwork.
        </p>

        {/* Live 16:10 Standardized Preview */}
        {activePreview && (
          <div className="space-y-3">
            <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-700 bg-slate-900">
              {processing && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/40 backdrop-blur-[1px]">
                  <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden="true" />
                </div>
              )}
              <img
                src={activePreview}
                alt="16:10 standardized cover preview"
                className={`h-full w-full ${
                  rawSourceFile ? "object-cover" : fitMode === "fit" ? "object-contain p-2" : "object-cover"
                }`}
                style={
                  rawSourceFile
                    ? undefined
                    : { objectPosition: `${focalX}% ${focalY}%` }
                }
              />
              {showSafeGuide && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[6%] rounded-lg border border-dashed border-white/60 shadow-[inset_0_0_0_1px_rgba(15,23,42,0.35)]"
                >
                  <span className="absolute top-1.5 left-2 rounded bg-slate-950/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Title Safe Area (1600 × 1000)
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                  <span>Horizontal position</span>
                  <span className="tabular-nums">{focalX}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={focalX}
                  onChange={(e) => onChangeFocal(Number(e.target.value), focalY)}
                  className="w-full accent-violet-600 cursor-pointer"
                />
              </label>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                  <span>Vertical position</span>
                  <span className="tabular-nums">{focalY}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={focalY}
                  onChange={(e) => onChangeFocal(focalX, Number(e.target.value))}
                  className="w-full accent-violet-600 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {stagedCoverInfo
                  ? `Uploaded cover ready (${stagedCoverInfo.width || MARKETPLACE_COVER_WIDTH}×${stagedCoverInfo.height || MARKETPLACE_COVER_HEIGHT} · ${formatBytesCompact(stagedCoverInfo.bytes)})`
                  : rawSourceFile
                  ? `Standardized to ${MARKETPLACE_COVER_WIDTH}×${MARKETPLACE_COVER_HEIGHT} (${formatBytesCompact(processedBytes)})`
                  : "Using saved cover image"}
              </span>

              <div className="flex items-center gap-2">
                {rawSourceFile && (
                  <button
                    type="button"
                    onClick={() => handleSelectFile(null)}
                    className={`${MK_BTN_SECONDARY} min-h-[30px] px-2.5 py-1 text-[11px]`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Clear new cover</span>
                  </button>
                )}
                {existingCoverUrl && !rawSourceFile && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs text-slate-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={removeExistingCover}
                      onChange={(e) => onChangeRemoveExisting(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600"
                    />
                    <span>Remove current cover</span>
                  </label>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
