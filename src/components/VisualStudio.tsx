import React, { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  DEFAULT_3D_CONFIG,
  DEFAULT_ACTOR_CONFIG,
  DEFAULT_PLACE_CONFIG,
  DEFAULT_QUALITY_CHECKLIST,
  DEFAULT_TEXT_OVERLAY,
  VISUAL_IMAGE_MODES,
  type LiveActionActorConfig,
  type PlaceEnvironmentConfig,
  type ReferenceImageInput,
  type TextOverlayLayer,
  type ThreeDOutputConfig,
  type VisualAspectRatio,
  type VisualAssetDescription,
  type VisualAssetRecord,
  type VisualImageMode,
  type VisualSceneBrief,
  type VisualStudioCapabilities,
} from "../types/visualStudio";
import { composeImageWithOverlay, validateTextOverlay } from "../utils/visualStudioCanvas";

const PRESET_STORAGE_KEY = "tw_visual_studio_presets_v1";
const HISTORY_STORAGE_KEY = "tw_visual_studio_history_v1";
const MATERIAL_OPTIONS = ["glass", "metal", "fabric", "wood", "plastic", "reflective"];

interface SavedPreset {
  id: string;
  name: string;
  mode: VisualImageMode;
  aspectRatio: VisualAspectRatio;
  useBrand: boolean;
  overlay: TextOverlayLayer;
}

interface PromptHistoryItem {
  id: string;
  prompt: string;
  mode: VisualImageMode;
  createdAt: string;
}

interface VisualStudioProps {
  profile?: UserProfile | null;
  onNavigateToTab?: (tab: string) => void;
  initialPrompt?: string;
}

const ERROR_MESSAGES: Record<string, string> = {
  LIMIT: "Your AI image allowance for this period has been used. You can still edit text overlays, descriptions, and export existing Album artwork.",
  BUSY: "An image is already generating. Wait a moment or refresh your Album.",
  UNAVAILABLE: "Image generation is not configured in this environment yet.",
  UNAUTHORIZED: "Your session expired. Sign in again to use AI Visual Studio.",
  INVALID: "Please check your prompt or reference image and try again.",
  SAFETY_BLOCKED: "This request was blocked by safety guardrails (no public-figure impersonations or fake endorsements).",
  ART_GENERATION_FAILED: "Could not generate or save artwork. Your prompt was preserved — check your Album or retry.",
};

async function studioFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use AI Visual Studio.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/post-art${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.message || ERROR_MESSAGES[body?.error] || ERROR_MESSAGES.ART_GENERATION_FAILED);
  }
  return response;
}

function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveLocalJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export default function VisualStudio({ profile, onNavigateToTab, initialPrompt = "" }: VisualStudioProps) {
  const [uid, setUid] = useState(auth.currentUser?.uid || "");
  useEffect(() => onAuthStateChanged(auth, u => setUid(u?.uid || "")), []);

  const [studioMode, setStudioMode] = useState<"simple" | "advanced">("simple");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [imageMode, setImageMode] = useState<VisualImageMode>("photorealistic_live_action");
  const [aspectRatio, setAspectRatio] = useState<VisualAspectRatio>("4:5");
  const [useBrand, setUseBrand] = useState(true);
  const [actor, setActor] = useState<LiveActionActorConfig>(DEFAULT_ACTOR_CONFIG);
  const [threeD, setThreeD] = useState<ThreeDOutputConfig>(DEFAULT_3D_CONFIG);
  const [place, setPlace] = useState<PlaceEnvironmentConfig>(DEFAULT_PLACE_CONFIG);
  const [referenceImages, setReferenceImages] = useState<ReferenceImageInput[]>([]);
  const [refError, setRefError] = useState("");

  const [capabilities, setCapabilities] = useState<VisualStudioCapabilities | null>(null);
  const [brief, setBrief] = useState<VisualSceneBrief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const [assets, setAssets] = useState<VisualAssetRecord[]>([]);
  const [albumFilter, setAlbumFilter] = useState<"all" | "favorites">("all");
  const [selectedAsset, setSelectedAsset] = useState<VisualAssetRecord | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState("");
  const [overlay, setOverlay] = useState<TextOverlayLayer>(DEFAULT_TEXT_OVERLAY);
  const [description, setDescription] = useState<VisualAssetDescription | null>(null);
  const [descLoading, setDescLoading] = useState(false);
  const [checkedQuality, setCheckedQuality] = useState<Record<number, boolean>>({});
  const [presets, setPresets] = useState<SavedPreset[]>(() => loadLocalJson(PRESET_STORAGE_KEY, []));
  const [history, setHistory] = useState<PromptHistoryItem[]>(() => loadLocalJson(HISTORY_STORAGE_KEY, []));
  const [presetName, setPresetName] = useState("");
  const mountedRef = useRef(true);

  const overlayIssues = useMemo(() => validateTextOverlay(overlay), [overlay]);

  const brandPayload = useMemo(
    () => ({
      useBrand,
      brandName: profile?.offer || "",
      niche: profile?.desiredResult || "",
      audience: profile?.audience || "",
      offer: profile?.offer || "",
      tone: profile?.writingStyle || "",
    }),
    [profile, useBrand]
  );

  const loadCapabilitiesAndAlbum = async () => {
    if (!uid) return;
    try {
      const [capRes, listRes] = await Promise.all([studioFetch("/capabilities"), studioFetch("")]);
      const capData = (await capRes.json()) as VisualStudioCapabilities;
      const listData = (await listRes.json()) as { images?: VisualAssetRecord[] };
      if (!mountedRef.current) return;
      setCapabilities(capData);
      const list = Array.isArray(listData.images) ? listData.images : [];
      list.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      setAssets(list);
      if (list.length > 0 && !selectedAsset) {
        setSelectedAsset(list[0]);
        setDescription(list[0].description || null);
      }
    } catch {
      // Non-fatal initial load error
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    loadCapabilitiesAndAlbum();
    return () => {
      mountedRef.current = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !selectedAsset) {
      setSelectedImageUrl("");
      return;
    }
    let active = true;
    let objectUrl = "";
    studioFetch(`/${selectedAsset.id}/image`)
      .then(r => r.blob())
      .then(blob => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSelectedImageUrl(objectUrl);
      })
      .catch(() => {
        if (active) setSelectedImageUrl("");
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uid, selectedAsset?.id]);

  const handleModeChange = (mode: VisualImageMode) => {
    setImageMode(mode);
    const meta = VISUAL_IMAGE_MODES.find(m => m.id === mode);
    if (meta) setAspectRatio(meta.defaultAspectRatio);
  };

  const handleReferenceUpload = async (files: FileList | null) => {
    setRefError("");
    if (!files || files.length === 0) return;
    const maxBytes = capabilities?.maxReferenceImageBytes || 5 * 1024 * 1024;
    const allowed = capabilities?.allowedReferenceMimeTypes || ["image/png", "image/jpeg", "image/webp"];
    const next: ReferenceImageInput[] = [...referenceImages];

    for (const file of Array.from(files)) {
      if (next.length >= (capabilities?.maxReferenceImages || 2)) {
        setRefError("Maximum 2 reference images per generation.");
        break;
      }
      if (!allowed.includes(file.type)) {
        setRefError(`Unsupported file type "${file.type || file.name}". Upload PNG, JPEG, or WebP.`);
        continue;
      }
      if (file.size > maxBytes) {
        setRefError(`"${file.name}" exceeds the 5MB limit.`);
        continue;
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      next.push({
        name: file.name,
        mimeType: file.type,
        dataBase64: base64.replace(/^data:[^;]+;base64,/, ""),
      });
    }
    setReferenceImages(next);
  };

  const handleImprovePrompt = async () => {
    if (!prompt.trim() || briefLoading) return;
    setBriefLoading(true);
    setError("");
    setStatusMessage("");
    try {
      const res = await studioFetch("/scene-brief", {
        method: "POST",
        body: JSON.stringify({
          prompt: prompt.trim(),
          mode: imageMode,
          aspectRatio,
          actor: studioMode === "advanced" ? actor : { enabled: actor.enabled },
          threeD: studioMode === "advanced" ? threeD : undefined,
          place: studioMode === "advanced" ? place : undefined,
          brand: brandPayload,
          hasDeterministicOverlay: overlay.enabled,
        }),
      });
      const data = (await res.json()) as { brief: VisualSceneBrief };
      setBrief(data.brief);
      setStatusMessage("Visual scene brief ready. Review or edit any field before generating.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not build visual scene brief.");
    } finally {
      setBriefLoading(false);
    }
  };

  const handleGenerate = async (variationConfig?: { parentAssetId: string; variationType: string; instruction: string }) => {
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setError("");
    setStatusMessage("Generating artwork through ThreadsWorks Image Pipeline…");
    try {
      let activeBrief = brief;
      if (!activeBrief) {
        const briefRes = await studioFetch("/scene-brief", {
          method: "POST",
          body: JSON.stringify({
            prompt: prompt.trim(),
            mode: imageMode,
            aspectRatio,
            actor,
            threeD,
            place,
            brand: brandPayload,
            hasDeterministicOverlay: overlay.enabled,
          }),
        });
        const briefData = (await briefRes.json()) as { brief: VisualSceneBrief };
        activeBrief = briefData.brief;
        setBrief(activeBrief);
      }

      const descRes = await studioFetch("/describe-asset", {
        method: "POST",
        body: JSON.stringify({ prompt: prompt.trim(), brief: activeBrief, mode: imageMode }),
      }).catch(() => null);
      const descData = descRes ? ((await descRes.json()) as { description?: VisualAssetDescription }) : {};

      const studioPostId = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await studioFetch("", {
        method: "POST",
        body: JSON.stringify({
          postId: studioPostId,
          text: activeBrief?.improvedPrompt || prompt.trim(),
          studioConfig: {
            mode: imageMode,
            aspectRatio,
            sceneBrief: activeBrief,
            referenceImages,
            description: descData.description,
            ...(variationConfig
              ? {
                  parentAssetId: variationConfig.parentAssetId,
                  variationType: variationConfig.variationType,
                  variationInstruction: variationConfig.instruction,
                }
              : {}),
          },
        }),
      });
      const created = (await res.json()) as VisualAssetRecord;
      const newAsset: VisualAssetRecord = {
        ...created,
        createdAt: new Date().toISOString(),
        description: descData.description,
      };
      setAssets(prev => [newAsset, ...prev.filter(a => a.id !== newAsset.id)]);
      setSelectedAsset(newAsset);
      setDescription(descData.description || null);
      setCheckedQuality({});

      const nextHistory: PromptHistoryItem[] = [
        { id: newAsset.id, prompt: prompt.trim(), mode: imageMode, createdAt: new Date().toISOString() },
        ...history.filter(h => h.prompt !== prompt.trim()),
      ].slice(0, 12);
      setHistory(nextHistory);
      saveLocalJson(HISTORY_STORAGE_KEY, nextHistory);
      setStatusMessage("Image generated and saved to your Album.");
      loadCapabilitiesAndAlbum();
    } catch (e) {
      setError(e instanceof Error ? e.message : ERROR_MESSAGES.ART_GENERATION_FAILED);
      setStatusMessage("");
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateDescription = async () => {
    if (!selectedAsset || descLoading) return;
    setDescLoading(true);
    try {
      const res = await studioFetch("/describe-asset", {
        method: "POST",
        body: JSON.stringify({ prompt: prompt.trim() || selectedAsset.postId, brief, mode: selectedAsset.mode || imageMode }),
      });
      const data = (await res.json()) as { description: VisualAssetDescription };
      setDescription(data.description);
      await studioFetch(`/${selectedAsset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ description: data.description }),
      });
      setStatusMessage("Accessibility description and alt text updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate image description.");
    } finally {
      setDescLoading(false);
    }
  };

  const handleSaveDescription = async () => {
    if (!selectedAsset || !description) return;
    try {
      await studioFetch(`/${selectedAsset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ description }),
      });
      setAssets(prev => prev.map(a => (a.id === selectedAsset.id ? { ...a, description } : a)));
      setStatusMessage("Saved accessibility metadata & alt text.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save description.");
    }
  };

  const handleToggleFavorite = async (asset: VisualAssetRecord) => {
    const nextFav = !asset.favorite;
    try {
      await studioFetch(`/${asset.id}`, {
        method: "PATCH",
        body: JSON.stringify({ favorite: nextFav }),
      });
      setAssets(prev => prev.map(a => (a.id === asset.id ? { ...a, favorite: nextFav } : a)));
      if (selectedAsset?.id === asset.id) setSelectedAsset({ ...asset, favorite: nextFav });
    } catch {
      // Ignore transient error
    }
  };

  const handleDeleteAsset = async (asset: VisualAssetRecord) => {
    try {
      await studioFetch(`/${asset.id}`, { method: "DELETE" });
      const remaining = assets.filter(a => a.id !== asset.id);
      setAssets(remaining);
      if (selectedAsset?.id === asset.id) {
        setSelectedAsset(remaining[0] || null);
        setDescription(remaining[0]?.description || null);
      }
      setStatusMessage("Removed artwork from Album.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete artwork.");
    }
  };

  const handleDownloadWithOverlay = async () => {
    if (!selectedImageUrl || !selectedAsset) return;
    try {
      const filename = description?.suggestedFilename || `${selectedAsset.id.slice(0, 12)}.png`;
      if (!overlay.enabled) {
        const a = document.createElement("a");
        a.href = selectedImageUrl;
        a.download = filename;
        a.click();
        return;
      }
      const composed = await composeImageWithOverlay(selectedImageUrl, overlay);
      const a = document.createElement("a");
      a.href = composed.dataUrl;
      a.download = filename.replace(/\.png$/i, "-overlay.png");
      a.click();
      setStatusMessage(`Exported deterministic PNG (${composed.width}x${composed.height}) with exact text overlay.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  };

  const handleAttachToContent = async (targetType: "post" | "article") => {
    if (!selectedAsset) return;
    try {
      await studioFetch(`/${selectedAsset.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          attachedTo: {
            type: targetType,
            label: targetType === "post" ? "Threads Draft Workspace" : "Article Featured Image",
          },
        }),
      });
      saveLocalJson("tw_visual_studio_pending_attachment", {
        assetId: selectedAsset.id,
        altText: description?.altText || "",
        caption: description?.shortSocialCaption || "",
        targetType,
        attachedAt: new Date().toISOString(),
      });
      setStatusMessage(
        targetType === "post"
          ? "Attached to Threads Content Engine context."
          : "Saved as Article Featured Image handoff."
      );
      if (onNavigateToTab) {
        onNavigateToTab(targetType === "post" ? "engine" : "library");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not attach artwork.");
    }
  };

  const handleSavePreset = () => {
    const clean = presetName.trim();
    if (!clean) return;
    const next: SavedPreset[] = [
      { id: `preset-${Date.now()}`, name: clean, mode: imageMode, aspectRatio, useBrand, overlay },
      ...presets.filter(p => p.name !== clean),
    ].slice(0, 10);
    setPresets(next);
    saveLocalJson(PRESET_STORAGE_KEY, next);
    setPresetName("");
    setStatusMessage(`Saved preset "${clean}".`);
  };

  const visibleAssets = useMemo(
    () => (albumFilter === "favorites" ? assets.filter(a => a.favorite) : assets),
    [assets, albumFilter]
  );

  if (!uid) {
    return (
      <section className="p-6 rounded-2xl border border-border-primary bg-bg-secondary text-text-primary">
        <h2 className="text-xl font-bold">AI Visual Studio</h2>
        <p className="mt-2 text-sm text-text-secondary">Sign in to generate, style, and manage visual assets in your Album.</p>
      </section>
    );
  }

  return (
    <section className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto" aria-label="AI Visual Studio">
      {/* Header & Mode Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border-primary pb-4">
        <div>
          <h2 className="text-2xl font-bold text-text-primary">AI Visual Studio</h2>
          <p className="text-sm text-text-secondary mt-1">
            Turn any idea into a structured visual brief, high-craft artwork, deterministic text overlay, and accessible content asset.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-border-primary bg-bg-secondary p-1 self-start">
          <button
            type="button"
            onClick={() => setStudioMode("simple")}
            aria-pressed={studioMode === "simple"}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg ${studioMode === "simple" ? "bg-brand-primary text-white" : "text-text-secondary"}`}
          >
            Simple Mode
          </button>
          <button
            type="button"
            onClick={() => setStudioMode("advanced")}
            aria-pressed={studioMode === "advanced"}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg ${studioMode === "advanced" ? "bg-brand-primary text-white" : "text-text-secondary"}`}
          >
            Advanced Mode
          </button>
        </div>
      </div>

      {/* Honest Provider Capabilities & Allowance Banner */}
      {capabilities && (
        <div className="rounded-xl border border-border-primary bg-bg-secondary p-3 text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-text-primary">Provider:</span> {capabilities.provider} ({capabilities.model}) ·{" "}
            {capabilities.allowance?.estimatedCostNote || capabilities.honestResolutionNote}
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-medium">
              Deterministic Text Overlay: Ready
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-500/10 text-text-secondary">
              Inpainting / Upscaling: Provider Fallback Only
            </span>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">
          {error}
        </div>
      )}
      {statusMessage && (
        <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Prompt, Modes, Controls, Scene Brief */}
        <div className="lg:col-span-7 space-y-5">
          {/* Prompt & Image Mode */}
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-4">
            <div>
              <label htmlFor="vs-prompt" className="block text-sm font-semibold text-text-primary mb-1">
                1. Describe your visual idea
              </label>
              <textarea
                id="vs-prompt"
                rows={3}
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                placeholder="Example: A creator teaching an online business course from a modern beach house"
                className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm text-text-primary"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-text-primary mb-2">
                2. Choose image mode (11 styles)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {VISUAL_IMAGE_MODES.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    aria-pressed={imageMode === m.id}
                    className={`text-left p-2.5 rounded-xl border text-xs transition ${
                      imageMode === m.id
                        ? "border-brand-primary bg-brand-primary/10 text-text-primary"
                        : "border-border-primary bg-bg-primary text-text-secondary"
                    }`}
                  >
                    <div className="font-semibold text-text-primary">{m.label}</div>
                    <div className="mt-0.5 line-clamp-2">{m.shortDescription}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-primary">
              <div className="flex items-center gap-2">
                <label htmlFor="vs-aspect" className="text-xs font-semibold text-text-primary">
                  Aspect Ratio
                </label>
                <select
                  id="vs-aspect"
                  value={aspectRatio}
                  onChange={e => setAspectRatio(e.target.value as VisualAspectRatio)}
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5 text-xs text-text-primary"
                >
                  {(capabilities?.supportedAspectRatios || ["1:1", "4:5", "9:16", "16:9", "3:2", "2:3"]).map(r => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={useBrand}
                  onChange={e => setUseBrand(e.target.checked)}
                />
                Use my brand ({profile?.offer ? profile.offer.slice(0, 32) : "Creator Context"})
              </label>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={!prompt.trim() || briefLoading}
                onClick={handleImprovePrompt}
                className="rounded-xl border border-brand-border px-4 py-2 text-sm font-semibold text-text-primary disabled:opacity-50"
              >
                {briefLoading ? "Improving prompt…" : "Improve Prompt & Build Brief"}
              </button>
              <button
                type="button"
                disabled={!prompt.trim() || generating}
                onClick={() => handleGenerate()}
                className="rounded-xl bg-brand-primary text-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {generating ? "Generating image…" : error ? "Retry Generation" : "Generate Image"}
              </button>
            </div>
          </div>

          {/* Advanced Controls */}
          {studioMode === "advanced" && (
            <div className="space-y-4">
              {/* Live-Action Actors */}
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-text-primary">Live-Action Actors & Subject Direction</h3>
                  <label className="inline-flex items-center gap-2 text-xs text-text-primary">
                    <input
                      type="checkbox"
                      checked={actor.enabled}
                      onChange={e => setActor({ ...actor, enabled: e.target.checked })}
                    />
                    Include human subject
                  </label>
                </div>
                {actor.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <input
                      placeholder="Number of people (e.g., 1, 2)"
                      value={actor.peopleCount}
                      onChange={e => setActor({ ...actor, peopleCount: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Approximate age (e.g., early 30s)"
                      value={actor.approximateAge}
                      onChange={e => setActor({ ...actor, approximateAge: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Appearance"
                      value={actor.appearance}
                      onChange={e => setActor({ ...actor, appearance: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Clothing & wardrobe"
                      value={actor.clothing}
                      onChange={e => setActor({ ...actor, clothing: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Pose & posture"
                      value={actor.pose}
                      onChange={e => setActor({ ...actor, pose: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Facial expression"
                      value={actor.facialExpression}
                      onChange={e => setActor({ ...actor, facialExpression: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Action (what they are doing)"
                      value={actor.action}
                      onChange={e => setActor({ ...actor, action: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <input
                      placeholder="Camera relationship"
                      value={actor.cameraRelationship}
                      onChange={e => setActor({ ...actor, cameraRelationship: e.target.value })}
                      className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                    />
                    <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-text-primary">
                      <input
                        type="checkbox"
                        checked={actor.preserveConsistency}
                        onChange={e => setActor({ ...actor, preserveConsistency: e.target.checked })}
                      />
                      Preserve subject consistency across variations (no public-figure impersonation)
                    </label>
                  </div>
                )}

                <div className="pt-2 border-t border-border-primary space-y-2">
                  <label className="block text-xs font-semibold text-text-primary">
                    Optional Reference Images (PNG, JPEG, WebP · max 5MB · up to 2)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={e => handleReferenceUpload(e.target.files)}
                    className="block w-full text-xs text-text-secondary"
                  />
                  {refError && <p role="alert" className="text-xs text-red-600">{refError}</p>}
                  {referenceImages.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {referenceImages.map((img, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1.5 rounded-lg bg-bg-primary border border-border-primary px-2 py-1 text-xs">
                          {img.name}
                          <button
                            type="button"
                            onClick={() => setReferenceImages(prev => prev.filter((_, i) => i !== idx))}
                            className="text-red-500 font-bold"
                            aria-label={`Remove ${img.name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 3D & High-Definition Controls */}
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
                <h3 className="text-sm font-bold text-text-primary">3D Materials, Lighting & Camera Controls</h3>
                <div className="flex flex-wrap gap-2">
                  {MATERIAL_OPTIONS.map(mat => {
                    const active = threeD.materials.includes(mat);
                    return (
                      <button
                        key={mat}
                        type="button"
                        onClick={() =>
                          setThreeD({
                            ...threeD,
                            materials: active
                              ? threeD.materials.filter(m => m !== mat)
                              : [...threeD.materials, mat],
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs border ${
                          active ? "border-brand-primary bg-brand-primary/10 text-text-primary" : "border-border-primary text-text-secondary"
                        }`}
                      >
                        {mat}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input
                    placeholder="Lighting style (studio / environmental)"
                    value={threeD.lightingStyle}
                    onChange={e => setThreeD({ ...threeD, lightingStyle: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Shadows & reflections"
                    value={threeD.shadowsAndReflections}
                    onChange={e => setThreeD({ ...threeD, shadowsAndReflections: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Camera angle"
                    value={threeD.cameraAngle}
                    onChange={e => setThreeD({ ...threeD, cameraAngle: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Depth of field"
                    value={threeD.depthOfField}
                    onChange={e => setThreeD({ ...threeD, depthOfField: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                </div>
              </div>

              {/* Places & Environments */}
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
                <h3 className="text-sm font-bold text-text-primary">Places & Environments</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input
                    placeholder="Place name (e.g., Malibu beach house, Tokyo street)"
                    value={place.placeName}
                    onChange={e => setPlace({ ...place, placeName: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <select
                    value={place.setting}
                    onChange={e => setPlace({ ...place, setting: e.target.value as PlaceEnvironmentConfig["setting"] })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  >
                    <option value="indoor">Indoor</option>
                    <option value="outdoor">Outdoor</option>
                    <option value="mixed">Indoor / Outdoor Mixed</option>
                  </select>
                  <input
                    placeholder="Architecture & background details"
                    value={place.architecture}
                    onChange={e => setPlace({ ...place, architecture: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Time of day / season / weather"
                    value={place.timeOfDay}
                    onChange={e => setPlace({ ...place, timeOfDay: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Editable Structured Scene Brief */}
          {brief && (
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
              <h3 className="text-sm font-bold text-text-primary">Structured Scene Brief (Editable Before Generation)</h3>
              <textarea
                rows={3}
                value={brief.improvedPrompt}
                onChange={e => setBrief({ ...brief, improvedPrompt: e.target.value })}
                aria-label="Improved prompt"
                className="w-full rounded-xl border border-border-primary bg-bg-primary p-2.5 text-xs text-text-primary"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <input
                  value={brief.subject}
                  onChange={e => setBrief({ ...brief, subject: e.target.value })}
                  placeholder="Subject"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                />
                <input
                  value={brief.environment}
                  onChange={e => setBrief({ ...brief, environment: e.target.value })}
                  placeholder="Environment"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                />
                <input
                  value={brief.lighting}
                  onChange={e => setBrief({ ...brief, lighting: e.target.value })}
                  placeholder="Lighting"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                />
                <input
                  value={brief.colorPalette}
                  onChange={e => setBrief({ ...brief, colorPalette: e.target.value })}
                  placeholder="Color palette"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                />
              </div>
            </div>
          )}

          {/* Deterministic Text & Typography Overlay Controls */}
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-text-primary">Deterministic Text & Typography Overlay</h3>
                <p className="text-xs text-text-secondary">
                  Exact text is rendered locally via Canvas so spelling is never altered by the image model.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-text-primary">
                <input
                  type="checkbox"
                  checked={overlay.enabled}
                  onChange={e => setOverlay({ ...overlay, enabled: e.target.checked })}
                />
                Enable overlay
              </label>
            </div>

            {overlay.enabled && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    placeholder="Exact Headline"
                    value={overlay.headline}
                    onChange={e => setOverlay({ ...overlay, headline: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Subheadline / Caption"
                    value={overlay.subheadline}
                    onChange={e => setOverlay({ ...overlay, subheadline: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Badge or Price Label"
                    value={overlay.badgeText}
                    onChange={e => setOverlay({ ...overlay, badgeText: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                  <input
                    placeholder="Call to Action"
                    value={overlay.ctaText}
                    onChange={e => setOverlay({ ...overlay, ctaText: e.target.value })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={overlay.position}
                    onChange={e => setOverlay({ ...overlay, position: e.target.value as TextOverlayLayer["position"] })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                  >
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Bottom</option>
                  </select>
                  <select
                    value={overlay.alignment}
                    onChange={e => setOverlay({ ...overlay, alignment: e.target.value as TextOverlayLayer["alignment"] })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                  <select
                    value={overlay.backgroundStyle}
                    onChange={e => setOverlay({ ...overlay, backgroundStyle: e.target.value as TextOverlayLayer["backgroundStyle"] })}
                    className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                  >
                    <option value="scrim">Scrim Backdrop</option>
                    <option value="card">Card Box</option>
                    <option value="pill">Pill</option>
                    <option value="none">No Backdrop</option>
                  </select>
                  <input
                    type="number"
                    min={16}
                    max={96}
                    value={overlay.fontSize}
                    onChange={e => setOverlay({ ...overlay, fontSize: Number(e.target.value) || 48 })}
                    aria-label="Font size"
                    className="rounded-lg border border-border-primary bg-bg-primary px-2 py-1.5"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5">
                    Text Color
                    <input type="color" value={overlay.textColor} onChange={e => setOverlay({ ...overlay, textColor: e.target.value })} />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    Backdrop
                    <input type="color" value={overlay.backgroundColor} onChange={e => setOverlay({ ...overlay, backgroundColor: e.target.value })} />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    Safe Margin (%)
                    <input
                      type="number"
                      min={4}
                      max={20}
                      value={overlay.safeAreaMarginPct}
                      onChange={e => setOverlay({ ...overlay, safeAreaMarginPct: Number(e.target.value) || 8 })}
                      className="w-16 rounded border border-border-primary bg-bg-primary px-1.5 py-1"
                    />
                  </label>
                </div>

                {overlayIssues.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1">
                    <div className="font-semibold text-amber-700">Pre-Export Spelling & Legibility Check</div>
                    {overlayIssues.map((issue, idx) => (
                      <div key={idx} className="text-amber-700">
                        • {issue.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Preview, Quality Checks, Descriptions, Actions */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-text-primary">Selected Asset Preview</h3>
              {selectedAsset?.resolutionLabel && (
                <span className="text-xs px-2 py-0.5 rounded bg-bg-primary border border-border-primary text-text-secondary">
                  {selectedAsset.resolutionLabel}
                </span>
              )}
            </div>

            {selectedAsset && selectedImageUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-border-primary bg-black/5">
                <img
                  src={selectedImageUrl}
                  alt={description?.altText || "Generated Visual Studio artwork"}
                  className="w-full h-auto block"
                />
                {overlay.enabled && (overlay.headline || overlay.subheadline || overlay.badgeText || overlay.ctaText) && (
                  <div
                    className={`absolute inset-x-0 px-4 pointer-events-none flex flex-col ${
                      overlay.position === "top"
                        ? "top-4"
                        : overlay.position === "center"
                          ? "top-1/2 -translate-y-1/2"
                          : "bottom-4"
                    }`}
                    style={{ textAlign: overlay.alignment }}
                  >
                    <div
                      className="p-3 rounded-xl"
                      style={{
                        color: overlay.textColor,
                        fontFamily: overlay.fontFamily,
                        backgroundColor:
                          overlay.backgroundStyle === "none"
                            ? "transparent"
                            : `${overlay.backgroundColor}${Math.round(overlay.backgroundOpacity * 255)
                                .toString(16)
                                .padStart(2, "0")}`,
                      }}
                    >
                      {overlay.badgeText && <div className="text-[10px] font-bold uppercase tracking-wider">{overlay.badgeText}</div>}
                      {overlay.headline && <div className="text-base font-bold leading-snug">{overlay.headline}</div>}
                      {overlay.subheadline && <div className="text-xs mt-1 opacity-90">{overlay.subheadline}</div>}
                      {overlay.ctaText && <div className="text-xs font-semibold mt-1.5 underline">{overlay.ctaText}</div>}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border-primary p-8 text-center text-xs text-text-secondary">
                Generate a new visual or pick one from your Album below to preview, add deterministic text overlays, or attach to content.
              </div>
            )}

            {selectedAsset && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadWithOverlay}
                  className="rounded-lg bg-brand-primary text-white px-3 py-1.5 text-xs font-semibold"
                >
                  {overlay.enabled ? "Export PNG with Text Overlay" : "Download PNG"}
                </button>
                <button
                  type="button"
                  disabled={generating || !prompt.trim()}
                  onClick={() =>
                    handleGenerate({
                      parentAssetId: selectedAsset.id,
                      variationType: "visual_variation",
                      instruction: "Create a fresh non-destructive variation preserving the core subject and brand aesthetic.",
                    })
                  }
                  className="rounded-lg border border-border-primary px-3 py-1.5 text-xs font-semibold text-text-primary disabled:opacity-50"
                >
                  Create Variation
                </button>
                <button
                  type="button"
                  onClick={() => handleAttachToContent("post")}
                  className="rounded-lg border border-border-primary px-3 py-1.5 text-xs font-semibold text-text-primary"
                >
                  Attach to Threads Post
                </button>
                <button
                  type="button"
                  onClick={() => handleAttachToContent("article")}
                  className="rounded-lg border border-border-primary px-3 py-1.5 text-xs font-semibold text-text-primary"
                >
                  Use for Article
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(selectedAsset)}
                  className="rounded-lg border border-border-primary px-3 py-1.5 text-xs font-semibold text-text-primary"
                >
                  {selectedAsset.favorite ? "★ Favorited" : "☆ Favorite"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteAsset(selectedAsset)}
                  className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-600"
                >
                  Delete
                </button>
              </div>
            )}

            {/* Honest Feature-Detected Provider Limitations */}
            <div className="pt-2 border-t border-border-primary text-[11px] text-text-secondary space-y-1">
              <div className="font-semibold text-text-primary">Editing Capabilities (Provider-Verified)</div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" disabled title="Not supported by active Gemini image model" className="px-2 py-1 rounded border border-border-primary opacity-45 cursor-not-allowed">
                  Inpaint (Unavailable)
                </button>
                <button type="button" disabled title="Not supported by active Gemini image model" className="px-2 py-1 rounded border border-border-primary opacity-45 cursor-not-allowed">
                  Remove Background (Unavailable)
                </button>
                <button type="button" disabled title="Not supported by active Gemini image model" className="px-2 py-1 rounded border border-border-primary opacity-45 cursor-not-allowed">
                  4K Upscale (Unavailable)
                </button>
              </div>
            </div>
          </div>

          {/* Quality Check Checklist */}
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
            <h3 className="text-sm font-bold text-text-primary">Visual Quality Checklist</h3>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {(brief?.qualityChecks || DEFAULT_QUALITY_CHECKLIST).map((item, idx) => (
                <label key={idx} className="flex items-start gap-2 text-xs text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(checkedQuality[idx])}
                    onChange={e => setCheckedQuality({ ...checkedQuality, [idx]: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Automatic Image Descriptions & Accessibility */}
          {selectedAsset && (
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-text-primary">Accessibility, Alt Text & SEO</h3>
                <button
                  type="button"
                  disabled={descLoading}
                  onClick={handleGenerateDescription}
                  className="underline font-semibold text-brand-primary"
                >
                  {descLoading ? "Generating…" : "Auto-Generate"}
                </button>
              </div>
              {description ? (
                <div className="space-y-2">
                  <label className="block">
                    <span className="font-semibold text-text-primary">Alt Text</span>
                    <input
                      value={description.altText}
                      onChange={e => setDescription({ ...description, altText: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-text-primary">Plain-Language Description</span>
                    <textarea
                      rows={2}
                      value={description.plainLanguageDescription}
                      onChange={e => setDescription({ ...description, plainLanguageDescription: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-text-primary">Short Social Caption</span>
                    <input
                      value={description.shortSocialCaption}
                      onChange={e => setDescription({ ...description, shortSocialCaption: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-text-primary">Suggested Filename</span>
                    <input
                      value={description.suggestedFilename}
                      onChange={e => setDescription({ ...description, suggestedFilename: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveDescription}
                    className="rounded-lg border border-brand-border px-3 py-1.5 font-semibold text-text-primary"
                  >
                    Save Metadata
                  </button>
                </div>
              ) : (
                <p className="text-text-secondary">Click Auto-Generate to create editable alt text, social caption, and SEO metadata.</p>
              )}
            </div>
          )}

          {/* Presets & Prompt History */}
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-text-primary">Presets & Prompt History</h3>
            <div className="flex gap-2">
              <input
                placeholder="Save current style as preset…"
                value={presetName}
                onChange={e => setPresetName(e.target.value)}
                className="flex-1 rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
              />
              <button type="button" onClick={handleSavePreset} className="rounded-lg border border-border-primary px-3 py-1.5 font-semibold">
                Save
              </button>
            </div>
            {presets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {presets.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setImageMode(p.mode);
                      setAspectRatio(p.aspectRatio);
                      setUseBrand(p.useBrand);
                      setOverlay(p.overlay);
                    }}
                    className="px-2 py-1 rounded-lg border border-border-primary bg-bg-primary hover:border-brand-primary"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            {history.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-text-secondary">Recent Prompts</div>
                {history.slice(0, 4).map(h => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setPrompt(h.prompt);
                      setImageMode(h.mode);
                    }}
                    className="block w-full text-left truncate text-text-secondary hover:text-text-primary"
                  >
                    • {h.prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Album Library */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-text-primary">Visual Album ({visibleAssets.length})</h3>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setAlbumFilter("all")}
              className={`px-2.5 py-1 rounded-lg border ${albumFilter === "all" ? "border-brand-primary font-semibold" : "border-border-primary"}`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setAlbumFilter("favorites")}
              className={`px-2.5 py-1 rounded-lg border ${albumFilter === "favorites" ? "border-brand-primary font-semibold" : "border-border-primary"}`}
            >
              Favorites
            </button>
            <button type="button" onClick={loadCapabilitiesAndAlbum} className="underline">
              Refresh
            </button>
          </div>
        </div>
        {visibleAssets.length === 0 ? (
          <p className="text-xs text-text-secondary">No saved artwork yet. Generate an image above or from any post in Content Engine.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {visibleAssets.map(a => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setSelectedAsset(a);
                  setDescription(a.description || null);
                }}
                className={`text-left p-3 rounded-xl border transition ${
                  selectedAsset?.id === a.id
                    ? "border-brand-primary bg-brand-primary/10"
                    : "border-border-primary bg-bg-primary"
                }`}
              >
                <div className="text-xs font-semibold text-text-primary truncate">
                  {a.description?.suggestedFilename || a.postId}
                </div>
                <div className="text-[11px] text-text-secondary mt-1">
                  {a.resolutionLabel || "Saved PNG"} {a.favorite ? "· ★" : ""}
                </div>
                {a.parentAssetId && (
                  <div className="text-[10px] text-brand-primary mt-0.5">Variation</div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
