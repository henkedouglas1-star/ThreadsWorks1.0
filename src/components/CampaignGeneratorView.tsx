import CreatorDesk from "./CreatorDesk";
import React, { useEffect, useMemo, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  CAMPAIGN_ASSET_TYPES,
  CAMPAIGN_OBJECTIVES,
  type CampaignAssetRecord,
  type CampaignAssetType,
  type CampaignObjective,
  type CampaignQualityWarning,
  type CampaignRecord,
  type CampaignSourceInput,
  type CampaignSourceType,
} from "../types/campaignGenerator";

interface CampaignGeneratorViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

async function campFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Campaign Generator.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/campaigns${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Campaign request failed.");
  return data;
}

export default function CampaignGeneratorView({ profile, onNavigateToTab }: CampaignGeneratorViewProps) {
  const [stage, setStage] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [source, setSource] = useState<CampaignSourceInput>({
    sourceType: "blank_idea",
    campaignName: "",
    mainIdea: "",
    audience: profile?.audience || "",
    desiredTransformation: profile?.desiredResult || "",
    offer: profile?.offer || "",
    objective: "engagement",
    tone: profile?.writingStyle || "conversational, grounded, helpful",
    cta: profile?.ctaPreferences || "",
    durationDays: 7,
    cadence: "1 post per day",
    sourceMaterial: "",
    restrictions: "",
  });

  const [selectedAssetTypes, setSelectedAssetTypes] = useState<CampaignAssetType[]>([
    "threads_post",
    "educational_post",
    "conversation_starter",
    "article_guide",
    "image_prompt",
    "dm_response",
  ]);

  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<CampaignRecord | null>(null);
  const [warnings, setWarnings] = useState<CampaignQualityWarning[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<"all" | "draft" | "active" | "completed" | "archived">("all");

  useEffect(() => {
    campFetch("")
      .then(data => {
        const list = Array.isArray(data.campaigns) ? (data.campaigns as CampaignRecord[]) : [];
        setCampaigns(list);
      })
      .catch(() => {});
  }, []);

  const persistCampaign = async (updated: CampaignRecord, message?: string) => {
    setActiveCampaign(updated);
    setCampaigns(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    try {
      const data = await campFetch(`/${updated.id}`, {
        method: "PATCH",
        body: JSON.stringify(updated),
      });
      if (Array.isArray(data.warnings)) setWarnings(data.warnings);
      if (message) setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save campaign.");
    }
  };

  const handleBuildBrief = async () => {
    if (!source.mainIdea.trim() || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await campFetch("/brief", {
        method: "POST",
        body: JSON.stringify({ source, campaignId: activeCampaign?.id }),
      });
      const camp = data.campaign as CampaignRecord;
      setActiveCampaign(camp);
      setCampaigns(prev => [camp, ...prev.filter(c => c.id !== camp.id)]);
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setStage(2);
      setNotice("Campaign Brief generated. Review or edit any field before generating assets.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate campaign brief.");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateAssets = async (
    types: CampaignAssetType[],
    options?: { replaceAssetId?: string; toneOverride?: string }
  ) => {
    if (!activeCampaign || types.length === 0 || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await campFetch(`/${activeCampaign.id}/generate-assets`, {
        method: "POST",
        body: JSON.stringify({
          assetTypes: types,
          replaceAssetId: options?.replaceAssetId,
          toneOverride: options?.toneOverride,
        }),
      });
      const camp = data.campaign as CampaignRecord;
      setActiveCampaign(camp);
      setCampaigns(prev => prev.map(c => (c.id === camp.id ? camp : c)));
      setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
      setStage(3);
      setNotice(
        options?.replaceAssetId
          ? "Regenerated single asset without overwriting the rest of your campaign."
          : `Generated ${types.length} coordinated campaign asset(s).`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Asset generation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAssetApproval = (asset: CampaignAssetRecord) => {
    if (!activeCampaign) return;
    const nextAssets = activeCampaign.assets.map(a =>
      a.id === asset.id
        ? { ...a, approvalStatus: (a.approvalStatus === "approved" ? "draft" : "approved") as CampaignAssetRecord["approvalStatus"] }
        : a
    );
    persistCampaign({ ...activeCampaign, assets: nextAssets });
  };

  const handleDuplicateAsset = (asset: CampaignAssetRecord) => {
    if (!activeCampaign) return;
    const copy: CampaignAssetRecord = {
      ...asset,
      id: `asset-copy-${Date.now()}`,
      title: `${asset.title} (Copy)`,
      approvalStatus: "draft",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    persistCampaign({ ...activeCampaign, assets: [...activeCampaign.assets, copy] }, "Duplicated asset.");
  };

  const handleDeleteAsset = (assetId: string) => {
    if (!activeCampaign) return;
    persistCampaign(
      { ...activeCampaign, assets: activeCampaign.assets.filter(a => a.id !== assetId) },
      "Removed asset from campaign."
    );
  };

  const handleScheduleApproved = async () => {
    if (!activeCampaign) return;
    const baseDate = new Date();
    let offset = 1;
    const nextAssets = activeCampaign.assets.map(a => {
      if (a.approvalStatus !== "approved") return a;
      const d = new Date(baseDate.getTime() + offset * 24 * 60 * 60 * 1000);
      offset += 1;
      return {
        ...a,
        status: "scheduled" as const,
        scheduledDate: a.scheduledDate || d.toISOString().slice(0, 10),
      };
    });
    await persistCampaign(
      { ...activeCampaign, status: "active", assets: nextAssets },
      "Approved campaign assets scheduled. Open Calendar to review and publish."
    );
  };

  const filteredCampaigns = useMemo(
    () => (libraryFilter === "all" ? campaigns : campaigns.filter(c => c.status === libraryFilter)),
    [campaigns, libraryFilter]
  );

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="Campaign Generator">
      <CreatorDesk />
      {/* Header & 4-Stage Stepper */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">Campaign Generator</span>
          <h1 className="text-2xl font-bold text-text-primary mt-1">
            Turn one idea into a complete coordinated campaign
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Orchestrate Threads posts, SEO articles, visual prompts, comment replies, DM drafts, and your publishing schedule from one shared Campaign Brief.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              [1, "1. Source"],
              [2, "2. Strategy Brief"],
              [3, "3. Generate Assets"],
              [4, "4. Schedule"],
            ] as const
          ).map(([num, label]) => (
            <button
              key={num}
              type="button"
              onClick={() => setStage(num)}
              aria-current={stage === num ? "step" : undefined}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left ${
                stage === num
                  ? "border-brand-primary bg-brand-primary text-white"
                  : "border-border-primary bg-bg-primary text-text-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}

      {/* Practical Warning-Based Quality Controls (Zero Numeric Score) */}
      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 space-y-1">
          <div className="font-bold">Campaign Quality Review</div>
          {warnings.map((w, i) => (
            <div key={i}>• {w.message}</div>
          ))}
        </div>
      )}

      {/* STAGE 1: SOURCE */}
      {stage === 1 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
          <h2 className="text-base font-bold text-text-primary">Stage 1: Campaign Source & Objective</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="font-semibold">Start From</span>
              <select
                value={source.sourceType}
                onChange={e => setSource({ ...source, sourceType: e.target.value as CampaignSourceType })}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
              >
                <option value="blank_idea">Blank idea</option>
                <option value="topic_keyword">Topic or keyword</option>
                <option value="pasted_text">Pasted block of text</option>
                <option value="existing_post">Existing ThreadsWorks post</option>
                <option value="existing_article">Existing article</option>
                <option value="product_offer">Product or offer</option>
                <option value="saved_asset">Saved content asset</option>
              </select>
            </label>
            <label className="block">
              <span className="font-semibold">Primary Objective</span>
              <select
                value={source.objective}
                onChange={e => setSource({ ...source, objective: e.target.value as CampaignObjective })}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
              >
                {CAMPAIGN_OBJECTIVES.map(o => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </label>
            <input
              placeholder="Campaign name"
              value={source.campaignName}
              onChange={e => setSource({ ...source, campaignName: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
            <input
              placeholder="Target audience"
              value={source.audience}
              onChange={e => setSource({ ...source, audience: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
            <input
              placeholder="Business or offer"
              value={source.offer}
              onChange={e => setSource({ ...source, offer: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
            <input
              placeholder="Desired transformation"
              value={source.desiredTransformation}
              onChange={e => setSource({ ...source, desiredTransformation: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
            <input
              placeholder="Tone & voice"
              value={source.tone}
              onChange={e => setSource({ ...source, tone: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
            <input
              placeholder="Call to action (CTA)"
              value={source.cta}
              onChange={e => setSource({ ...source, cta: e.target.value })}
              className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
            />
          </div>

          <textarea
            rows={3}
            placeholder="Main campaign idea, topic, or pasted source content…"
            value={source.mainIdea}
            onChange={e => setSource({ ...source, mainIdea: e.target.value })}
            className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
          />

          <textarea
            rows={2}
            placeholder="Optional restrictions or verified facts the AI must follow…"
            value={source.restrictions || ""}
            onChange={e => setSource({ ...source, restrictions: e.target.value })}
            className="w-full rounded-xl border border-border-primary bg-bg-primary p-2.5"
          />

          <button
            type="button"
            disabled={!source.mainIdea.trim() || loading}
            onClick={handleBuildBrief}
            className="rounded-xl bg-brand-primary text-white px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {loading ? "Creating Strategy Brief…" : "Build Strategy Brief →"}
          </button>
        </div>
      )}

      {/* STAGE 2: STRATEGY BRIEF */}
      {stage === 2 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
          <h2 className="text-base font-bold text-text-primary">Stage 2: Review & Edit Campaign Brief</h2>
          {activeCampaign?.brief ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold">Core Message</span>
                  <textarea
                    rows={2}
                    value={activeCampaign.brief.coreMessage}
                    onChange={e =>
                      setActiveCampaign({
                        ...activeCampaign,
                        brief: { ...activeCampaign.brief!, coreMessage: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Audience Problem</span>
                  <textarea
                    rows={2}
                    value={activeCampaign.brief.audienceProblem}
                    onChange={e =>
                      setActiveCampaign({
                        ...activeCampaign,
                        brief: { ...activeCampaign.brief!, audienceProblem: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Offer Positioning</span>
                  <textarea
                    rows={2}
                    value={activeCampaign.brief.offerPositioning}
                    onChange={e =>
                      setActiveCampaign({
                        ...activeCampaign,
                        brief: { ...activeCampaign.brief!, offerPositioning: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Conversation & CTA Strategy</span>
                  <textarea
                    rows={2}
                    value={activeCampaign.brief.ctaStrategy}
                    onChange={e =>
                      setActiveCampaign({
                        ...activeCampaign,
                        brief: { ...activeCampaign.brief!, ctaStrategy: e.target.value },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => persistCampaign(activeCampaign, "Saved updated Campaign Brief.")}
                  className="rounded-xl border border-border-primary px-4 py-2 font-semibold"
                >
                  Save Brief
                </button>
                <button
                  type="button"
                  onClick={() => setStage(3)}
                  className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold"
                >
                  Proceed to Asset Generation →
                </button>
              </div>
            </>
          ) : (
            <p className="text-text-secondary">Complete Stage 1 first to generate your Campaign Brief.</p>
          )}
        </div>
      )}

      {/* STAGE 3: STAGED ASSET GENERATION */}
      {stage === 3 && (
        <div className="space-y-4 text-xs">
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3">
            <h2 className="text-base font-bold text-text-primary">Stage 3: Select & Generate Campaign Assets</h2>
            <div className="flex flex-wrap gap-2">
              {CAMPAIGN_ASSET_TYPES.map(t => {
                const selected = selectedAssetTypes.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedAssetTypes(prev =>
                        selected ? prev.filter(x => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border ${
                      selected ? "border-brand-primary bg-brand-primary/10 font-semibold" : "border-border-primary"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!activeCampaign?.brief || selectedAssetTypes.length === 0 || loading}
                onClick={() => handleGenerateAssets(selectedAssetTypes)}
                className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold disabled:opacity-50"
              >
                {loading ? "Generating Assets…" : `Generate ${selectedAssetTypes.length} Selected Asset(s)`}
              </button>
              <button
                type="button"
                onClick={() => setStage(4)}
                className="rounded-xl border border-border-primary px-4 py-2 font-semibold"
              >
                Review Schedule →
              </button>
            </div>
          </div>

          {activeCampaign && activeCampaign.assets.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeCampaign.assets.map(asset => (
                <div
                  key={asset.id}
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    asset.status === "failed"
                      ? "border-red-500/40 bg-red-500/5"
                      : asset.approvalStatus === "approved"
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : "border-border-primary bg-bg-secondary"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-text-primary">{asset.title}</span>
                    <span className="px-2 py-0.5 rounded bg-bg-primary border border-border-primary text-[10px]">
                      {asset.assetType.replace(/_/g, " ")} · {asset.platform}
                    </span>
                  </div>
                  {asset.status === "failed" ? (
                    <p className="text-red-600">{asset.errorMessage || "Asset generation failed."}</p>
                  ) : (
                    <textarea
                      rows={5}
                      value={asset.body}
                      onChange={e => {
                        const next = activeCampaign.assets.map(a =>
                          a.id === asset.id ? { ...a, body: e.target.value } : a
                        );
                        setActiveCampaign({ ...activeCampaign, assets: next });
                      }}
                      className="w-full rounded-xl border border-border-primary bg-bg-primary p-2.5 text-xs"
                    />
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border-primary">
                    <button
                      type="button"
                      onClick={() => handleToggleAssetApproval(asset)}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${
                        asset.approvalStatus === "approved" ? "bg-emerald-600 text-white" : "border border-border-primary"
                      }`}
                    >
                      {asset.approvalStatus === "approved" ? "✓ Approved" : "Approve"}
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleGenerateAssets([asset.assetType], { replaceAssetId: asset.id })}
                      className="px-2.5 py-1 rounded-lg border border-border-primary"
                    >
                      {asset.status === "failed" ? "Retry Failed Asset" : "Regenerate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateAsset(asset)}
                      className="px-2.5 py-1 rounded-lg border border-border-primary"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(asset.id)}
                      className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STAGE 4: SCHEDULE & CAMPAIGN LIBRARY */}
      {stage === 4 && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-text-primary">Stage 4: Campaign Schedule & Calendar Handoff</h2>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!activeCampaign}
                onClick={handleScheduleApproved}
                className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold disabled:opacity-50"
              >
                Schedule Approved Assets
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTab("calendar")}
                className="rounded-xl border border-border-primary px-4 py-2 font-semibold"
              >
                Open Content Calendar
              </button>
            </div>
          </div>

          {activeCampaign ? (
            <div className="space-y-2">
              {activeCampaign.assets.map(a => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-primary bg-bg-primary p-3">
                  <div>
                    <div className="font-semibold text-text-primary">{a.title}</div>
                    <div className="text-text-secondary">
                      {a.assetType.replace(/_/g, " ")} · Status: {a.status} · Approval: {a.approvalStatus}
                    </div>
                  </div>
                  <input
                    type="date"
                    value={a.scheduledDate || ""}
                    onChange={e => {
                      const next = activeCampaign.assets.map(item =>
                        item.id === a.id ? { ...item, scheduledDate: e.target.value } : item
                      );
                      persistCampaign({ ...activeCampaign, assets: next });
                    }}
                    className="rounded-lg border border-border-primary bg-bg-secondary px-2 py-1"
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-text-secondary">Select or create a campaign to schedule its approved assets.</p>
          )}
        </div>
      )}

      {/* Campaign Library */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-text-primary">Campaign Library ({filteredCampaigns.length})</h3>
          <div className="flex gap-1.5">
            {(["all", "draft", "active", "completed", "archived"] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setLibraryFilter(st)}
                className={`px-2.5 py-1 rounded-lg border capitalize ${
                  libraryFilter === st ? "border-brand-primary font-semibold" : "border-border-primary"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredCampaigns.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setActiveCampaign(c);
                setSource(c.source);
                setStage(c.assets.length ? 3 : c.brief ? 2 : 1);
              }}
              className="text-left rounded-xl border border-border-primary bg-bg-primary p-3 space-y-1 hover:border-brand-primary"
            >
              <div className="font-bold text-text-primary truncate">{c.source.campaignName}</div>
              <div className="text-text-secondary">
                {c.assets.length} asset(s) · {c.status}
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
