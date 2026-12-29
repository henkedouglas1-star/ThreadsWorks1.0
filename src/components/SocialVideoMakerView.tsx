import React, { useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  FREE_MOTION_EFFECTS,
  SOCIAL_VIDEO_TYPES,
  VIDEO_FORMAT_PRESETS,
  type FreeMotionEffect,
  type SocialVideoProject,
  type SocialVideoType,
  type VideoFormatPreset,
  type VideoScene,
} from "../types/socialVideo";
import {
  computeTotalDurationSec,
  detectBrowserVideoCapabilities,
  renderProjectToVideoBlob,
  renderVideoSceneFrame,
} from "../utils/socialVideoComposer";

interface SocialVideoMakerViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

async function videoFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Social Video Maker.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/social-video${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Social Video request failed.");
  return data;
}

export default function SocialVideoMakerView({ profile, onNavigateToTab }: SocialVideoMakerViewProps) {
  const [sourceIdea, setSourceIdea] = useState("");
  const [videoType, setVideoType] = useState<SocialVideoType>("educational");
  const [format, setFormat] = useState<VideoFormatPreset>("vertical_9_16");
  const [targetDurationSec, setTargetDurationSec] = useState<15 | 30 | 60>(30);

  const [projects, setProjects] = useState<SocialVideoProject[]>([]);
  const [project, setProject] = useState<SocialVideoProject | null>(null);
  const [selectedSceneIdx, setSelectedSceneIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [downloadExt, setDownloadExt] = useState<"mp4" | "webm">("webm");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const browserCaps = useMemo(() => detectBrowserVideoCapabilities(), []);

  useEffect(() => {
    videoFetch("")
      .then(data => {
        if (Array.isArray(data.projects)) setProjects(data.projects);
      })
      .catch(() => {});
  }, []);

  // Render live static frame preview of the active scene
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !project || !project.scenes[selectedSceneIdx]) return;
    const preset = VIDEO_FORMAT_PRESETS[project.format] || VIDEO_FORMAT_PRESETS.vertical_9_16;
    canvas.width = Math.round(preset.width / 2);
    canvas.height = Math.round(preset.height / 2);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scene = project.scenes[selectedSceneIdx];
    if (scene.imageDataUrl) {
      const img = new Image();
      img.onload = () =>
        renderVideoSceneFrame(ctx, canvas.width, canvas.height, scene, 0.45, preset.safeMarginPct, img);
      img.onerror = () =>
        renderVideoSceneFrame(ctx, canvas.width, canvas.height, scene, 0.45, preset.safeMarginPct, null);
      img.src = scene.imageDataUrl;
    } else {
      renderVideoSceneFrame(ctx, canvas.width, canvas.height, scene, 0.45, preset.safeMarginPct, null);
    }
  }, [project, selectedSceneIdx]);

  const handleGenerateStoryboard = async () => {
    if (!sourceIdea.trim() || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await videoFetch("/storyboard", {
        method: "POST",
        body: JSON.stringify({
          sourceIdea: sourceIdea.trim(),
          videoType,
          format,
          targetDurationSec,
          audience: profile?.audience || "",
          offer: profile?.offer || "",
          tone: profile?.writingStyle || "",
          cta: profile?.ctaPreferences || "",
        }),
      });
      const created = data.project as SocialVideoProject;
      setProject(created);
      setSelectedSceneIdx(0);
      setProjects(prev => [created, ...prev.filter(p => p.id !== created.id)]);
      setNotice("Storyboard ready! Edit any scene, upload images, preview, and render free in your browser.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate storyboard.");
    } finally {
      setLoading(false);
    }
  };

  const persistProject = async (updated: SocialVideoProject, msg?: string) => {
    setProject(updated);
    setProjects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
    try {
      await videoFetch(`/${updated.id}`, {
        method: "PATCH",
        body: JSON.stringify(updated),
      });
      if (msg) setNotice(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save video draft.");
    }
  };

  const updateScene = (idx: number, patch: Partial<VideoScene>) => {
    if (!project) return;
    const nextScenes = project.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    setProject({ ...project, scenes: nextScenes });
  };

  const handleSceneImageUpload = (idx: number, file: File | null) => {
    if (!file || !project) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Upload a PNG, JPEG, or WebP image under 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateScene(idx, { imageDataUrl: String(reader.result || "") });
    reader.readAsDataURL(file);
  };

  const handleDuplicateScene = (idx: number) => {
    if (!project) return;
    const target = project.scenes[idx];
    const copy: VideoScene = { ...target, id: `scene-copy-${Date.now()}` };
    const next = [...project.scenes];
    next.splice(idx + 1, 0, copy);
    persistProject({ ...project, scenes: next }, "Duplicated scene.");
  };

  const handleDeleteScene = (idx: number) => {
    if (!project || project.scenes.length <= 1) return;
    const next = project.scenes.filter((_, i) => i !== idx);
    setSelectedSceneIdx(Math.max(0, idx - 1));
    persistProject({ ...project, scenes: next }, "Deleted scene.");
  };

  const handleMoveScene = (idx: number, delta: -1 | 1) => {
    if (!project) return;
    const dest = idx + delta;
    if (dest < 0 || dest >= project.scenes.length) return;
    const next = [...project.scenes];
    [next[idx], next[dest]] = [next[dest], next[idx]];
    setSelectedSceneIdx(dest);
    persistProject({ ...project, scenes: next }, "Reordered scenes.");
  };

  const handleRenderVideo = async () => {
    if (!project || rendering) return;
    setRendering(true);
    setRenderPct(0);
    setError("");
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl("");
    }
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await renderProjectToVideoBlob(project, {
        onProgress: pct => setRenderPct(pct),
        signal: controller.signal,
      });
      const url = URL.createObjectURL(result.blob);
      setDownloadUrl(url);
      setDownloadExt(result.extension);
      persistProject({ ...project, status: "rendered" }, `Rendered ${result.extension.toUpperCase()} video free in browser!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Browser video render failed.");
    } finally {
      setRendering(false);
      abortRef.current = null;
    }
  };

  const handleDownloadProjectJson = () => {
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.id}.social-video.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeScene = project?.scenes[selectedSceneIdx] || null;
  const totalSec = project ? computeTotalDurationSec(project.scenes) : 0;

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="Social Video Maker">
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">
              Free Browser-Based Social Video Maker
            </span>
            <h1 className="text-2xl font-bold text-text-primary mt-1">
              Turn one idea into a short social video—zero paid video credits
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">
            100% Free Browser Composition (No Runway / HeyGen / Paid APIs)
          </span>
        </div>
        <p className="text-xs text-text-secondary">
          Generates your script & scene storyboard with existing ThreadsWorks text AI, then composes motion, captions, safe areas, and uploaded/Album visuals directly in your browser.
        </p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}

      {/* Idea -> Storyboard Form */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-4 text-xs">
        <textarea
          rows={3}
          value={sourceIdea}
          onChange={e => setSourceIdea(e.target.value)}
          placeholder="Paste a content request, idea, Threads post, article excerpt, or script…"
          className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="font-semibold">Video Type</span>
            <select
              value={videoType}
              onChange={e => setVideoType(e.target.value as SocialVideoType)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            >
              {SOCIAL_VIDEO_TYPES.map(t => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold">Format Preset</span>
            <select
              value={format}
              onChange={e => setFormat(e.target.value as VideoFormatPreset)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            >
              {Object.entries(VIDEO_FORMAT_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold">Target Duration</span>
            <select
              value={targetDurationSec}
              onChange={e => setTargetDurationSec(Number(e.target.value) as 15 | 30 | 60)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            >
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds (Recommended)</option>
              <option value={60}>60 seconds</option>
            </select>
          </label>
        </div>
        <button
          type="button"
          disabled={!sourceIdea.trim() || loading}
          onClick={handleGenerateStoryboard}
          className="rounded-xl bg-brand-primary text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Generating Script & Storyboard…" : "Generate Video Storyboard"}
        </button>
      </div>

      {/* Scene Timeline + Live Canvas Preview */}
      {project && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Scene Timeline & Editor */}
          <div className="lg:col-span-7 space-y-4 text-xs">
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-text-primary">
                  Scene Timeline ({project.scenes.length} scenes · {totalSec}s total)
                </h2>
                <button
                  type="button"
                  onClick={() => persistProject(project, "Saved video draft.")}
                  className="rounded-lg border border-border-primary px-3 py-1.5 font-semibold"
                >
                  Save Draft
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {project.scenes.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSceneIdx(idx)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold ${
                      selectedSceneIdx === idx
                        ? "border-brand-primary bg-brand-primary text-white"
                        : "border-border-primary bg-bg-primary text-text-secondary"
                    }`}
                  >
                    Scene {idx + 1} ({s.durationSec}s)
                  </button>
                ))}
              </div>

              {activeScene && (
                <div className="space-y-3 pt-2 border-t border-border-primary">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      value={activeScene.heading}
                      onChange={e => updateScene(selectedSceneIdx, { heading: e.target.value })}
                      placeholder="Scene heading"
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      value={activeScene.subheading}
                      onChange={e => updateScene(selectedSceneIdx, { subheading: e.target.value })}
                      placeholder="Subheading"
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={activeScene.captionText}
                    onChange={e => updateScene(selectedSceneIdx, { captionText: e.target.value })}
                    placeholder="On-screen caption text"
                    className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
                  />
                  <textarea
                    rows={2}
                    value={activeScene.voiceoverSegment}
                    onChange={e => updateScene(selectedSceneIdx, { voiceoverSegment: e.target.value })}
                    placeholder="Voiceover segment"
                    className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="block">
                      <span>Duration (s)</span>
                      <input
                        type="number"
                        min={2}
                        max={15}
                        value={activeScene.durationSec}
                        onChange={e => updateScene(selectedSceneIdx, { durationSec: Math.max(2, Number(e.target.value) || 3) })}
                        className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                      />
                    </label>
                    <label className="block">
                      <span>Motion Effect</span>
                      <select
                        value={activeScene.motionEffect}
                        onChange={e => updateScene(selectedSceneIdx, { motionEffect: e.target.value as FreeMotionEffect })}
                        className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                      >
                        {FREE_MOTION_EFFECTS.map(m => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span>BG Color</span>
                      <input
                        type="color"
                        value={activeScene.backgroundColor}
                        onChange={e => updateScene(selectedSceneIdx, { backgroundColor: e.target.value })}
                        className="mt-1 w-full h-8 rounded border border-border-primary"
                      />
                    </label>
                    <label className="block">
                      <span>Accent</span>
                      <input
                        type="color"
                        value={activeScene.accentColor}
                        onChange={e => updateScene(selectedSceneIdx, { accentColor: e.target.value })}
                        className="mt-1 w-full h-8 rounded border border-border-primary"
                      />
                    </label>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold block">Scene Background Image (Optional, PNG/JPG/WebP ≤ 5MB)</label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={e => handleSceneImageUpload(selectedSceneIdx, e.target.files?.[0] || null)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border-primary">
                    <button type="button" onClick={() => handleDuplicateScene(selectedSceneIdx)} className="px-2.5 py-1 rounded-lg border border-border-primary">
                      Duplicate Scene
                    </button>
                    <button type="button" disabled={selectedSceneIdx === 0} onClick={() => handleMoveScene(selectedSceneIdx, -1)} className="px-2.5 py-1 rounded-lg border border-border-primary disabled:opacity-40">
                      Move Earlier
                    </button>
                    <button type="button" disabled={selectedSceneIdx === project.scenes.length - 1} onClick={() => handleMoveScene(selectedSceneIdx, 1)} className="px-2.5 py-1 rounded-lg border border-border-primary disabled:opacity-40">
                      Move Later
                    </button>
                    <button type="button" disabled={project.scenes.length <= 1} onClick={() => handleDeleteScene(selectedSceneIdx)} className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-600 disabled:opacity-40">
                      Delete Scene
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Preview & Browser Export */}
          <div className="lg:col-span-5 space-y-4 text-xs">
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <h3 className="text-sm font-bold text-text-primary">Safe-Area Preview & Free Export</h3>
              <div className="flex justify-center bg-black/10 rounded-xl p-2">
                <canvas ref={previewCanvasRef} className="max-h-80 w-auto rounded-lg border border-border-primary" />
              </div>

              {rendering ? (
                <div className="space-y-2">
                  <div className="w-full bg-bg-primary rounded-full h-2.5 overflow-hidden border border-border-primary">
                    <div className="bg-brand-primary h-full transition-all" style={{ width: `${renderPct}%` }} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Rendering in browser… {renderPct}%</span>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="text-red-600 underline font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!browserCaps.supportsMediaRecorder}
                    onClick={handleRenderVideo}
                    className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold disabled:opacity-50"
                  >
                    Render Free Video ({browserCaps.fileExtension.toUpperCase()})
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadProjectJson}
                    className="rounded-xl border border-border-primary px-3 py-2 font-semibold"
                  >
                    Download Project JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateToTab("calendar")}
                    className="rounded-xl border border-border-primary px-3 py-2 font-semibold"
                  >
                    Open Calendar
                  </button>
                </div>
              )}

              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={`${project.id}.${downloadExt}`}
                  className="inline-block rounded-xl bg-emerald-600 text-white px-4 py-2 font-semibold"
                >
                  Download Rendered Video (.{downloadExt})
                </a>
              )}
            </div>

            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
              <div className="font-bold text-text-primary">Social Caption & Accessibility</div>
              <textarea
                rows={3}
                value={project.suggestedSocialCaption}
                onChange={e => setProject({ ...project, suggestedSocialCaption: e.target.value })}
                className="w-full rounded-lg border border-border-primary bg-bg-primary p-2"
              />
              <div className="text-text-secondary">
                <strong>Accessibility:</strong> {project.accessibilityDescription}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saved Drafts */}
      {projects.length > 0 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-text-primary">Saved Video Drafts ({projects.length})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {projects.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProject(p);
                  setSelectedSceneIdx(0);
                }}
                className="text-left rounded-xl border border-border-primary bg-bg-primary p-3 hover:border-brand-primary"
              >
                <div className="font-bold text-text-primary truncate">{p.title}</div>
                <div className="text-text-secondary mt-0.5">
                  {p.scenes.length} scenes · {p.status}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
