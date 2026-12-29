import React, { useEffect, useRef, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  CREATOR_PHOTO_MODES,
  PHOTO_DESIGN_PRESETS,
  PHOTO_PLATFORM_FORMATS,
  type CreatorPhotoMode,
  type CreatorPhotoProject,
  type PhotoCreativeConcept,
  type PhotoDesignPreset,
  type PhotoPlatformFormat,
} from "../types/creatorPhotoStudio";
import { renderCreatorPhotoCanvas } from "../utils/creatorPhotoCanvas";

const ONE_WORD_SEEDS = ["Confidence", "Sales", "Growth", "Discipline", "Creativity", "Business", "Freedom", "Consistency"];

interface CreatorPhotoStudioViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

async function photoFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Creator Photo Studio.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/creator-photo-studio${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Creator Photo Studio request failed.");
  return data;
}

export default function CreatorPhotoStudioView({ profile, onNavigateToTab }: CreatorPhotoStudioViewProps) {
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [mode, setMode] = useState<CreatorPhotoMode>("auto");
  const [meaningInput, setMeaningInput] = useState("");
  const [audience, setAudience] = useState(profile?.audience || "");
  const [offer, setOffer] = useState(profile?.offer || "");
  const [tone, setTone] = useState(profile?.writingStyle || "conversational, grounded");

  const [projects, setProjects] = useState<CreatorPhotoProject[]>([]);
  const [project, setProject] = useState<CreatorPhotoProject | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    photoFetch("")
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
    if (!canvasRef.current || !project) return;
    renderCreatorPhotoCanvas(canvasRef.current, photoImg, project.design);
  }, [photoImg, project]);

  const handlePhotoUpload = (file: File | null) => {
    setError("");
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Upload a JPG, PNG, or WebP photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Photo must be under 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const handleGenerateConcepts = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await photoFetch("/concepts", {
        method: "POST",
        body: JSON.stringify({
          mode,
          meaningInput,
          audience,
          offer,
          tone,
          brandName: profile?.offer ? profile.offer.slice(0, 28) : "",
          hasPhoto: Boolean(photoDataUrl),
        }),
      });
      const created = data.project as CreatorPhotoProject;
      setProject(created);
      setProjects(prev => [created, ...prev.filter(p => p.id !== created.id)]);
      setNotice(
        data.needsOptionalMeaningPrompt
          ? "Visual styling ready! Add an optional meaning or one-word idea whenever you want personalized captions (we never guess personal stories from your photo alone)."
          : "Generated 3 distinct concepts! Select one below, edit exact text, and export any platform format."
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate concepts.");
    } finally {
      setLoading(false);
    }
  };

  const selectConcept = (c: PhotoCreativeConcept) => {
    if (!project) return;
    setProject({
      ...project,
      selectedConceptId: c.id,
      design: {
        ...project.design,
        headline: c.mainStatement,
        subheadline: c.supportingLine,
      },
      threadsPost: c.threadsPost,
      instagramCaption: c.instagramCaption,
      storyText: c.storyText,
      conversationQuestion: c.conversationQuestion,
      altText: c.altText,
    });
  };

  const applyPreset = (presetId: PhotoDesignPreset) => {
    if (!project) return;
    const p = PHOTO_DESIGN_PRESETS.find(x => x.id === presetId);
    if (!p) return;
    setProject({
      ...project,
      design: {
        ...project.design,
        preset: presetId,
        textColor: p.textColor,
        scrimColor: p.scrimColor,
        frameBorder: p.frameBorder,
      },
    });
  };

  const handleSaveProjectWithVersion = async (label = "Saved checkpoint") => {
    if (!project) return;
    const snapshot = {
      versionId: `v-${Date.now()}`,
      savedAt: new Date().toISOString(),
      label,
      design: project.design,
      threadsPost: project.threadsPost,
      instagramCaption: project.instagramCaption,
    };
    const updated: CreatorPhotoProject = {
      ...project,
      status: "saved",
      versions: [snapshot, ...project.versions].slice(0, 15),
    };
    try {
      const data = await photoFetch(`/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify(updated),
      });
      setProject(data.project);
      setProjects(prev => prev.map(p => (p.id === data.project.id ? data.project : p)));
      setNotice(`Saved project & version snapshot ("${label}").`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save project.");
    }
  };

  const handleExportImage = (mime: "image/png" | "image/jpeg") => {
    if (!canvasRef.current || !project) return;
    const ext = mime === "image/jpeg" ? "jpg" : "png";
    const url = canvasRef.current.toDataURL(mime, 0.94);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.id}-${project.design.format}.${ext}`;
    a.click();
    setNotice(`Exported EXIF-stripped ${ext.toUpperCase()} (${project.design.format}) free in browser.`);
  };

  const handleHandoff = (targetTab: string, label: string) => {
    if (!project) return;
    try {
      window.localStorage.setItem(
        "tw_creator_photo_handoff_v1",
        JSON.stringify({
          projectId: project.id,
          headline: project.design.headline,
          threadsPost: project.threadsPost,
          instagramCaption: project.instagramCaption,
          altText: project.altText,
          createdAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore
    }
    setNotice(`Handed off context to ${label}.`);
    onNavigateToTab(targetTab);
  };

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="Creator Photo Studio">
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">Creator Photo Studio</span>
            <h1 className="text-2xl font-bold text-text-primary mt-1">
              Upload one photo. Turn it into something worth posting.
            </h1>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">
            Identity-Preserving · 100% Free Core Workflow
          </span>
        </div>
        <p className="text-xs text-text-secondary">
          Keeps your real face and identity recognizable while pairing your photo with deterministic editable typography, 15 creation modes, and platform-specific captions.
        </p>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}

      {/* Step 1: Photo Upload + Meaning + Mode */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="font-semibold text-text-primary block">1. Upload Selfie or Creator Photo (JPG, PNG, WebP ≤ 5MB)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="user"
              onChange={e => handlePhotoUpload(e.target.files?.[0] || null)}
              className="block w-full"
            />
            {photoDataUrl && (
              <div className="flex items-center gap-3 pt-1">
                <img src={photoDataUrl} alt="Uploaded creator photo preview" className="h-16 w-16 object-cover rounded-xl border border-border-primary" />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl("")}
                  className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-600"
                >
                  Remove Photo
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="font-semibold text-text-primary block">2. Creation Mode (15 Modes incl. Auto)</label>
            <select
              value={mode}
              onChange={e => setMode(e.target.value as CreatorPhotoMode)}
              className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
            >
              {CREATOR_PHOTO_MODES.map(m => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="font-semibold text-text-primary block">
            3. What do you want to say? (Short message, lesson, offer, or one-word seed)
          </label>
          <textarea
            rows={2}
            value={meaningInput}
            onChange={e => setMeaningInput(e.target.value)}
            placeholder="What happened, what are you learning, or what do you want people to think about?"
            className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
          />
          <div className="flex flex-wrap gap-1.5">
            {ONE_WORD_SEEDS.map(w => (
              <button
                key={w}
                type="button"
                onClick={() => setMeaningInput(w)}
                className="px-2.5 py-1 rounded-full border border-border-primary bg-bg-primary hover:border-brand-primary"
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Audience (Creator Context)" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
          <input value={offer} onChange={e => setOffer(e.target.value)} placeholder="Offer / Product (optional)" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
          <input value={tone} onChange={e => setTone(e.target.value)} placeholder="Voice & tone" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGenerateConcepts}
          className="rounded-xl bg-brand-primary text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Generating 3 Creative Concepts…" : "Generate 3 Creative Concepts"}
        </button>
      </div>

      {/* Step 2: Concepts + Deterministic Visual Editor + Platform Captions */}
      {project && (
        <div className="space-y-6 text-xs">
          {/* 3 Creative Concepts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {project.concepts.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => selectConcept(c)}
                className={`text-left rounded-2xl border p-4 space-y-1.5 transition ${
                  project.selectedConceptId === c.id
                    ? "border-brand-primary bg-brand-primary/10"
                    : "border-border-primary bg-bg-secondary"
                }`}
              >
                <div className="font-bold text-text-primary">{c.conceptName}</div>
                <div className="text-[11px] text-brand-primary font-semibold">{c.recommendedMode.replace(/_/g, " ")}</div>
                <div className="text-text-primary font-medium">“{c.mainStatement}”</div>
                <div className="text-text-secondary">{c.whyRecommended}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Canvas Preview & Export */}
            <div className="lg:col-span-6 rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-text-primary">Deterministic Visual Preview</h2>
                <select
                  value={project.design.format}
                  onChange={e =>
                    setProject({
                      ...project,
                      design: { ...project.design, format: e.target.value as PhotoPlatformFormat },
                    })
                  }
                  className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1"
                >
                  {Object.entries(PHOTO_PLATFORM_FORMATS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-center bg-black/10 rounded-xl p-2">
                <canvas ref={canvasRef} className="max-h-96 w-auto rounded-lg border border-border-primary" />
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleExportImage("image/png")} className="rounded-lg bg-brand-primary text-white px-3 py-1.5 font-semibold">
                  Download PNG
                </button>
                <button type="button" onClick={() => handleExportImage("image/jpeg")} className="rounded-lg border border-border-primary px-3 py-1.5 font-semibold">
                  Download JPG
                </button>
                <button type="button" onClick={() => handleSaveProjectWithVersion("Manual save")} className="rounded-lg border border-border-primary px-3 py-1.5 font-semibold">
                  Save Project & Version
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border-primary">
                <button type="button" onClick={() => handleHandoff("engine", "Post Generator")} className="px-2.5 py-1 rounded-lg border border-border-primary">
                  Send to Post Generator
                </button>
                <button type="button" onClick={() => handleHandoff("article-generator", "Article Generator")} className="px-2.5 py-1 rounded-lg border border-border-primary">
                  Send to Article Generator
                </button>
                <button type="button" onClick={() => handleHandoff("social-video-maker", "Social Video Maker")} className="px-2.5 py-1 rounded-lg border border-border-primary">
                  Turn Into Video
                </button>
                <button type="button" onClick={() => handleHandoff("calendar", "Content Calendar")} className="px-2.5 py-1 rounded-lg border border-border-primary">
                  Add to Calendar
                </button>
              </div>
            </div>

            {/* Editable Text, Design Presets, Photo Crop/Rotate & Platform Captions */}
            <div className="lg:col-span-6 space-y-4">
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
                <h3 className="text-sm font-bold text-text-primary">Editable Text & Design Presets</h3>
                <div className="flex flex-wrap gap-1.5">
                  {PHOTO_DESIGN_PRESETS.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id)}
                      className={`px-2 py-1 rounded-lg border ${
                        project.design.preset === p.id ? "border-brand-primary font-semibold" : "border-border-primary"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <input
                  value={project.design.headline}
                  onChange={e => setProject({ ...project, design: { ...project.design, headline: e.target.value } })}
                  placeholder="Exact Headline"
                  className="w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
                <input
                  value={project.design.subheadline}
                  onChange={e => setProject({ ...project, design: { ...project.design, subheadline: e.target.value } })}
                  placeholder="Supporting Line"
                  className="w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProject({
                        ...project,
                        design: {
                          ...project.design,
                          rotationDeg: ((project.design.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270,
                        },
                      })
                    }
                    className="rounded-lg border border-border-primary px-2 py-1.5"
                  >
                    Rotate 90° ({project.design.rotationDeg}°)
                  </button>
                  <label className="flex items-center gap-1">
                    Zoom
                    <input
                      type="range"
                      min={1}
                      max={2}
                      step={0.1}
                      value={project.design.zoom}
                      onChange={e => setProject({ ...project, design: { ...project.design, zoom: Number(e.target.value) } })}
                      className="w-full"
                    />
                  </label>
                  <select
                    value={project.design.position}
                    onChange={e =>
                      setProject({ ...project, design: { ...project.design, position: e.target.value as "top" | "center" | "bottom" } })
                    }
                    className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1"
                  >
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Bottom</option>
                  </select>
                  <input
                    type="color"
                    value={project.design.textColor}
                    onChange={e => setProject({ ...project, design: { ...project.design, textColor: e.target.value } })}
                    aria-label="Text color"
                    className="h-8 w-full rounded border border-border-primary"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-text-primary">Platform-Specific Captions</h3>
                <label className="block">
                  <span className="font-semibold">Threads Post</span>
                  <textarea
                    rows={3}
                    value={project.threadsPost}
                    onChange={e => setProject({ ...project, threadsPost: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Instagram Caption (Distinct)</span>
                  <textarea
                    rows={3}
                    value={project.instagramCaption}
                    onChange={e => setProject({ ...project, instagramCaption: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Alt Text</span>
                  <input
                    value={project.altText}
                    onChange={e => setProject({ ...project, altText: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                  />
                </label>
              </div>

              {project.versions.length > 0 && (
                <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
                  <h3 className="text-sm font-bold text-text-primary">Version History ({project.versions.length})</h3>
                  {project.versions.slice(0, 5).map(v => (
                    <div key={v.versionId} className="flex items-center justify-between gap-2">
                      <span>{v.label} · {v.savedAt.slice(0, 16)}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setProject({
                            ...project,
                            design: v.design,
                            threadsPost: v.threadsPost,
                            instagramCaption: v.instagramCaption,
                          })
                        }
                        className="underline text-brand-primary font-semibold"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {projects.length > 0 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2 text-xs">
          <h3 className="text-sm font-bold text-text-primary">Saved Photo Studio Projects ({projects.length})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {projects.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setProject(p)}
                className="text-left rounded-xl border border-border-primary bg-bg-primary p-3 hover:border-brand-primary"
              >
                <div className="font-bold text-text-primary truncate">{p.title}</div>
                <div className="text-text-secondary mt-0.5">{p.mode.replace(/_/g, " ")} · {p.status}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
