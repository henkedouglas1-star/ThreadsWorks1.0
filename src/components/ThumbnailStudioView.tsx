import React, { useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  SUBJECT_FIDELITY_OPTIONS,
  THUMBNAIL_STYLE_PRESETS,
  THUMBNAIL_TRANSFORM_MODES,
  type SubjectFidelityLevel,
  type ThumbnailConcept,
  type ThumbnailProject,
  type ThumbnailStylePreset,
  type ThumbnailTransformMode,
} from "../types/thumbnailStudio";
import { renderYouTubeThumbnailCanvas } from "../utils/thumbnailCanvas";

interface ThumbnailStudioViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

async function thumbFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Thumbnail Studio.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/thumbnail-studio${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Thumbnail Studio request failed.");
  return data;
}

export default function ThumbnailStudioView({ profile, onNavigateToTab }: ThumbnailStudioViewProps) {
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [videoTitle, setVideoTitle] = useState("");
  const [videoTopic, setVideoTopic] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  const [exactText, setExactText] = useState("");
  const [transformMode, setTransformMode] = useState<ThumbnailTransformMode>("thumbnailize");
  const [fidelity, setFidelity] = useState<SubjectFidelityLevel>("preserve_identity");

  const [projects, setProjects] = useState<ThumbnailProject[]>([]);
  const [project, setProject] = useState<ThumbnailProject | null>(null);
  const [previewMode, setPreviewMode] = useState<"full" | "mobile" | "home_feed" | "suggested" | "compare">("full");
  const [previewBg, setPreviewBg] = useState<"dark" | "light">("dark");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    thumbFetch("")
      .then(d => {
        if (Array.isArray(d.projects)) setProjects(d.projects);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!photoDataUrl) {
      setPhotoImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => setPhotoImg(img);
    img.src = photoDataUrl;
  }, [photoDataUrl]);

  useEffect(() => {
    if (!mainCanvasRef.current || !project) return;
    renderYouTubeThumbnailCanvas(mainCanvasRef.current, photoImg, project.editor, { width: 1280, height: 720 });
  }, [photoImg, project, previewMode]);

  const handlePhotoUpload = (file: File | null) => {
    setError("");
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Upload a JPG, PNG, or WebP photo under 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleGenerateConcepts = async () => {
    if (!videoTitle.trim() && !videoTopic.trim()) {
      setError("Enter your YouTube video title or topic first so the thumbnail accurately represents your video.");
      return;
    }
    if (loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await thumbFetch("/concepts", {
        method: "POST",
        body: JSON.stringify({
          videoTitle: videoTitle.trim(),
          videoTopic: videoTopic.trim(),
          videoDescription: videoDescription.trim(),
          targetAudience: profile?.audience || "",
          mainPromise: profile?.desiredResult || "",
          transformMode,
          fidelity,
          exactText: exactText.trim() || undefined,
        }),
      });
      const created = data.project as ThumbnailProject;
      setProject(created);
      setProjects(prev => [created, ...prev.filter(p => p.id !== created.id)]);
      setNotice("Generated 4 distinct truthful YouTube thumbnail concepts! Compare them or customize text & lighting below.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate thumbnail concepts.");
    } finally {
      setLoading(false);
    }
  };

  const selectConcept = (c: ThumbnailConcept) => {
    if (!project) return;
    const preset = THUMBNAIL_STYLE_PRESETS.find(p => p.id === c.stylePreset) || THUMBNAIL_STYLE_PRESETS[0];
    setProject({
      ...project,
      selectedConceptId: c.id,
      editor: {
        ...project.editor,
        transformMode: c.transformMode,
        stylePreset: c.stylePreset,
        headlineText: c.headlineText,
        badgeText: c.badgeText,
        textPlacement: c.textPlacement,
        textColor: preset.textColor,
        highlightColor: preset.highlightColor,
        contrast: preset.contrast,
        saturation: preset.saturation,
      },
    });
  };

  const handleSaveProject = async () => {
    if (!project) return;
    try {
      const data = await thumbFetch(`/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          videoTitle: project.videoTitle,
          selectedConceptId: project.selectedConceptId,
          editor: project.editor,
        }),
      });
      setProject(data.project);
      setProjects(prev => prev.map(p => (p.id === data.project.id ? data.project : p)));
      setNotice("Saved thumbnail project and re-checked title-thumbnail alignment.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save project.");
    }
  };

  const handleExport = (mime: "image/jpeg" | "image/png") => {
    if (!mainCanvasRef.current || !project) return;
    const ext = mime === "image/jpeg" ? "jpg" : "png";
    const url = mainCanvasRef.current.toDataURL(mime, 0.92);
    const a = document.createElement("a");
    a.href = url;
    const safeSlug = project.videoTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || project.id;
    a.download = `${safeSlug}-1280x720.${ext}`;
    a.click();
    setNotice(`Exported YouTube-compatible 16:9 (1280×720) ${ext.toUpperCase()}.`);
  };

  const previewWidthClass = useMemo(() => {
    if (previewMode === "mobile") return "max-w-[240px]";
    if (previewMode === "suggested") return "max-w-[200px]";
    if (previewMode === "home_feed") return "max-w-[360px]";
    return "max-w-full";
  }, [previewMode]);

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="YouTube Thumbnail Studio">
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">
              Image-First YouTube Thumbnail Studio
            </span>
            <h1 className="text-2xl font-bold text-text-primary mt-1">
              Turn any photo and video title into high-curiosity, truthful 16:9 thumbnails
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">
            1280×720 16:9 · Deterministic Text · Honest Browser Fallback
          </span>
        </div>
        <p className="text-xs text-text-secondary">
          Uses your uploaded photo as the creative source across Enhance, Transform, Thumbnailize, Inspire, and Creative Remix modes—while checking title-thumbnail alignment and preventing misleading clickbait.
        </p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}

      {/* Inputs: Photo + Video Title/Topic + Mode + Subject Fidelity */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="font-semibold text-text-primary block">1. Source Photo (JPG, PNG, WebP ≤ 5MB)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => handlePhotoUpload(e.target.files?.[0] || null)} />
            {photoDataUrl && (
              <div className="flex items-center gap-3 pt-1">
                <img src={photoDataUrl} alt="Original thumbnail source" className="h-14 w-24 object-cover rounded-lg border border-border-primary" />
                <button type="button" onClick={() => setPhotoDataUrl("")} className="px-2 py-1 rounded border border-red-500/30 text-red-600">
                  Remove
                </button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <label className="font-semibold text-text-primary block">2. YouTube Video Title (Required for Truthful Concepts)</label>
            <input
              value={videoTitle}
              onChange={e => setVideoTitle(e.target.value)}
              placeholder="e.g., How I Built a Weekly Content System in 2 Hours"
              className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-sm"
            />
            <input
              value={exactText}
              onChange={e => setExactText(e.target.value)}
              placeholder="Optional exact thumbnail text (2–5 words)"
              className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-1.5"
            />
          </div>
        </div>

        <textarea
          rows={2}
          value={videoDescription}
          onChange={e => setVideoDescription(e.target.value)}
          placeholder="Short video description, topic, or script summary so concepts stay accurate to what you deliver…"
          className="w-full rounded-xl border border-border-primary bg-bg-primary p-2.5"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block">
            <span className="font-semibold text-text-primary">Image Transformation Mode</span>
            <select
              value={transformMode}
              onChange={e => setTransformMode(e.target.value as ThumbnailTransformMode)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            >
              {THUMBNAIL_TRANSFORM_MODES.map(m => (
                <option key={m.id} value={m.id}>{m.label} — {m.description}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold text-text-primary">Subject Fidelity Control</span>
            <select
              value={fidelity}
              onChange={e => setFidelity(e.target.value as SubjectFidelityLevel)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            >
              {SUBJECT_FIDELITY_OPTIONS.map(f => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGenerateConcepts}
          className="rounded-xl bg-brand-primary text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Generating 4 Truthful Concepts…" : "Generate 4 Thumbnail Concepts"}
        </button>
      </div>

      {/* Concepts, Warnings, Previews & Deterministic Editor */}
      {project && (
        <div className="space-y-6 text-xs">
          {project.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800 space-y-1">
              <div className="font-bold">Title-Thumbnail Alignment & Readability Warnings</div>
              {project.warnings.map((w, i) => (
                <div key={i}>• {w.message}</div>
              ))}
            </div>
          )}

          {/* 4 Distinct Concepts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {project.concepts.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => selectConcept(c)}
                className={`text-left rounded-2xl border p-3.5 space-y-1.5 transition ${
                  project.selectedConceptId === c.id
                    ? "border-brand-primary bg-brand-primary/10"
                    : "border-border-primary bg-bg-secondary"
                }`}
              >
                <div className="font-bold text-text-primary">{c.conceptName}</div>
                <div className="text-[11px] font-semibold text-brand-primary">{c.treatmentLabel}</div>
                <div className="font-extrabold text-sm text-text-primary">“{c.headlineText}”</div>
                <div className="text-text-secondary">{c.whyViewerClicks}</div>
                <div className="text-[11px] text-emerald-700 pt-1 border-t border-border-primary">
                  ✓ {c.truthfulnessCheck}
                </div>
              </button>
            ))}
          </div>

          {/* Preview Modes + Side-by-Side Comparison + Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["full", "Full 16:9"],
                      ["mobile", "Mobile Size"],
                      ["home_feed", "YouTube Home"],
                      ["suggested", "Suggested Card"],
                      ["compare", "Original vs Edited"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreviewMode(id)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        previewMode === id ? "border-brand-primary bg-brand-primary text-white font-semibold" : "border-border-primary"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewBg(b => (b === "dark" ? "light" : "dark"))}
                  className="px-2.5 py-1 rounded-lg border border-border-primary"
                >
                  {previewBg === "dark" ? "Dark Feed" : "Light Feed"}
                </button>
              </div>

              <div className={`rounded-xl p-4 flex flex-col items-center justify-center ${previewBg === "dark" ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-900"}`}>
                {previewMode === "compare" && photoDataUrl ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold opacity-75">Original Uploaded Photo</div>
                      <img src={photoDataUrl} alt="Original upload" className="w-full aspect-video object-cover rounded-lg" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold opacity-75">Browser-Composed Thumbnail (Non-Destructive)</div>
                      <canvas ref={mainCanvasRef} className="w-full h-auto rounded-lg" />
                    </div>
                  </div>
                ) : (
                  <div className={`w-full ${previewWidthClass} space-y-2`}>
                    <canvas ref={mainCanvasRef} className="w-full h-auto rounded-lg shadow-lg" />
                    {(previewMode === "home_feed" || previewMode === "suggested" || previewMode === "mobile") && (
                      <div className="text-left">
                        <div className="font-semibold text-xs line-clamp-2">{project.videoTitle}</div>
                        <div className="text-[10px] opacity-65">Your Channel · 16:9 YouTube Preview</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="text-[11px] text-text-secondary">
                <strong>Honest Treatment Notice:</strong> Live preview applies deterministic browser focal crop, contrast/lighting grading, backdrop blur, and exact typography without overwriting your original photo.
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => handleExport("image/jpeg")} className="rounded-lg bg-brand-primary text-white px-3.5 py-1.5 font-semibold">
                  Export YouTube JPG (1280×720)
                </button>
                <button type="button" onClick={() => handleExport("image/png")} className="rounded-lg border border-border-primary px-3.5 py-1.5 font-semibold">
                  Export PNG (1280×720)
                </button>
                <button type="button" onClick={handleSaveProject} className="rounded-lg border border-border-primary px-3.5 py-1.5 font-semibold">
                  Save & Re-Check Alignment
                </button>
                <button type="button" onClick={() => onNavigateToTab("social-video-maker")} className="rounded-lg border border-border-primary px-3 py-1.5">
                  Send to Video Maker
                </button>
              </div>
            </div>

            {/* Deterministic Text & Photo Treatment Controls */}
            <div className="lg:col-span-5 rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <h2 className="text-sm font-bold text-text-primary">Editable Text & Image-First Controls</h2>
              <div className="flex flex-wrap gap-1.5">
                {THUMBNAIL_STYLE_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setProject({
                        ...project,
                        editor: {
                          ...project.editor,
                          stylePreset: p.id as ThumbnailStylePreset,
                          textColor: p.textColor,
                          highlightColor: p.highlightColor,
                          contrast: p.contrast,
                          saturation: p.saturation,
                        },
                      })
                    }
                    className={`px-2 py-1 rounded-lg border ${
                      project.editor.stylePreset === p.id ? "border-brand-primary font-semibold" : "border-border-primary"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <input
                value={project.editor.headlineText}
                onChange={e => setProject({ ...project, editor: { ...project.editor, headlineText: e.target.value } })}
                placeholder="Thumbnail headline (2–5 words)"
                className="w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2 font-semibold"
              />
              <input
                value={project.editor.badgeText}
                onChange={e => setProject({ ...project, editor: { ...project.editor, badgeText: e.target.value } })}
                placeholder="Supporting badge label"
                className="w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
              />

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span>Placement</span>
                  <select
                    value={project.editor.textPlacement}
                    onChange={e =>
                      setProject({
                        ...project,
                        editor: { ...project.editor, textPlacement: e.target.value as "left" | "right" | "bottom" },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                  >
                    <option value="left">Left (Safe from timestamp)</option>
                    <option value="right">Right</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </label>
                <label className="block">
                  <span>Font Size ({project.editor.fontSize}px)</span>
                  <input
                    type="range"
                    min={52}
                    max={124}
                    value={project.editor.fontSize}
                    onChange={e => setProject({ ...project, editor: { ...project.editor, fontSize: Number(e.target.value) } })}
                    className="mt-2 w-full"
                  />
                </label>
                <label className="block">
                  <span>Focal Zoom ({project.editor.zoom.toFixed(2)}x)</span>
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.05}
                    value={project.editor.zoom}
                    onChange={e => setProject({ ...project, editor: { ...project.editor, zoom: Number(e.target.value) } })}
                    className="mt-2 w-full"
                  />
                </label>
                <label className="block">
                  <span>Contrast ({project.editor.contrast.toFixed(2)})</span>
                  <input
                    type="range"
                    min={0.9}
                    max={1.5}
                    step={0.05}
                    value={project.editor.contrast}
                    onChange={e => setProject({ ...project, editor: { ...project.editor, contrast: Number(e.target.value) } })}
                    className="mt-2 w-full"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={project.editor.showHighlightBox}
                    onChange={e => setProject({ ...project, editor: { ...project.editor, showHighlightBox: e.target.checked } })}
                  />
                  Highlight Box
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={project.editor.showArrowEmphasis}
                    onChange={e => setProject({ ...project, editor: { ...project.editor, showArrowEmphasis: e.target.checked } })}
                  />
                  Visual Emphasis Arrow
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {projects.length > 0 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-text-primary">Saved Thumbnail Projects ({projects.length})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {projects.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProject(p)}
                className="text-left rounded-xl border border-border-primary bg-bg-primary p-3 hover:border-brand-primary"
              >
                <div className="font-bold text-text-primary truncate">{p.videoTitle}</div>
                <div className="text-text-secondary mt-0.5">{p.concepts.length} concepts · {p.transformMode}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
