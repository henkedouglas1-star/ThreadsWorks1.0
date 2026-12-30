import React, { useEffect, useMemo, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  CONTENT_REQUEST_GOALS,
  REFINEMENT_ACTIONS,
  REQUEST_DESTINATION_OPTIONS,
  type ContentRequestDestination,
  type ContentRequestGoal,
  type ContentRequestHandoffPayload,
  type ContentRequestRecord,
  type ContentRequestRefinement,
  type DailyContentRequest,
  type ThirtyDayCampaignPlan,
} from "../types/contentRequest";

const SEED_EXAMPLES = [
  "Sales",
  "Confidence",
  "Fitness",
  "Coffee",
  "Personal branding",
  "Digital products",
  "Creator growth",
  "Productivity",
];

const HANDOFF_STORAGE_KEY = "tw_content_request_handoff_v1";

interface ContentRequestGeneratorViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
  onSendToPostGenerator?: (promptText: string, title?: string) => void;
}

async function crFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Content Request Generator.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/content-requests${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Request failed. Please try again.");
  return data;
}

export default function ContentRequestGeneratorView({
  profile,
  onNavigateToTab,
  onSendToPostGenerator,
}: ContentRequestGeneratorViewProps) {
  const [activeMode, setActiveMode] = useState<"thirty-day" | "single" | "library">("thirty-day");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Hero: One Word -> 30 Days state
  const [seedWord, setSeedWord] = useState("");
  const [campaignObjective, setCampaignObjective] = useState<ContentRequestGoal>("start_conversations");
  const [campaignTone, setCampaignTone] = useState(profile?.writingStyle || "conversational, helpful, grounded");
  const [missingAudience, setMissingAudience] = useState(profile?.audience || "");
  const [missingOffer, setMissingOffer] = useState(profile?.offer || "");
  const [activeCampaign, setActiveCampaign] = useState<ThirtyDayCampaignPlan | null>(null);
  const [campaigns, setCampaigns] = useState<ThirtyDayCampaignPlan[]>([]);
  const [editingDayId, setEditingDayId] = useState<string | null>(null);
  const [customDayIdea, setCustomDayIdea] = useState("");

  // Single Request state
  const [roughIdea, setRoughIdea] = useState("");
  const [contentGoal, setContentGoal] = useState<ContentRequestGoal>("start_conversations");
  const [destination, setDestination] = useState<ContentRequestDestination>("auto");
  const [audience, setAudience] = useState(profile?.audience || "");
  const [offer, setOffer] = useState(profile?.offer || "");
  const [desiredTransformation, setDesiredTransformation] = useState(profile?.desiredResult || "");
  const [mainProblem, setMainProblem] = useState("");
  const [tone, setTone] = useState(profile?.writingStyle || "");
  const [cta, setCta] = useState(profile?.ctaPreferences || "");
  const [sourceMaterial, setSourceMaterial] = useState("");
  const [thingsToInclude, setThingsToInclude] = useState("");
  const [thingsToAvoid, setThingsToAvoid] = useState("");
  const [activeRequest, setActiveRequest] = useState<ContentRequestRecord | null>(null);
  const [requests, setRequests] = useState<ContentRequestRecord[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<"all" | "draft" | "saved" | "used" | "archived">("all");

  useEffect(() => {
    if (profile) {
      if (!audience && profile.audience) setAudience(profile.audience);
      if (!missingAudience && profile.audience) setMissingAudience(profile.audience);
      if (!offer && profile.offer) setOffer(profile.offer);
      if (!missingOffer && profile.offer) setMissingOffer(profile.offer);
      if (!desiredTransformation && profile.desiredResult) setDesiredTransformation(profile.desiredResult);
      if (!tone && profile.writingStyle) setTone(profile.writingStyle);
    }
  }, [profile]);

  const loadLibrary = async () => {
    try {
      const data = await crFetch("");
      const reqs = Array.isArray(data.requests) ? (data.requests as ContentRequestRecord[]) : [];
      const camps = Array.isArray(data.campaigns) ? (data.campaigns as ThirtyDayCampaignPlan[]) : [];
      setRequests(reqs);
      setCampaigns(camps);
      if (!activeCampaign && camps.length > 0) setActiveCampaign(camps[0]);
    } catch {
      // Initial load is best-effort
    }
  };

  useEffect(() => {
    loadLibrary();
  }, []);

  const dispatchToGenerator = (payload: ContentRequestHandoffPayload) => {
    try {
      window.localStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
    if (payload.destination === "post_generator" && onSendToPostGenerator) {
      onSendToPostGenerator(payload.finalRequest, payload.title);
      return;
    }
    const targetOption = REQUEST_DESTINATION_OPTIONS.find(o => o.id === payload.destination);
    onNavigateToTab(targetOption?.targetTab || "engine");
  };

  const handleGenerateThirtyDay = async () => {
    if (!seedWord.trim() || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await crFetch("/campaigns/thirty-day", {
        method: "POST",
        body: JSON.stringify({
          seedWord: seedWord.trim(),
          audience: missingAudience.trim() || profile?.audience || "",
          offer: missingOffer.trim() || profile?.offer || "",
          desiredTransformation: profile?.desiredResult || "",
          objective: campaignObjective,
          tone: campaignTone.trim() || profile?.writingStyle || "conversational, helpful, grounded",
          cta: profile?.ctaPreferences || "",
        }),
      });
      const camp = data.campaign as ThirtyDayCampaignPlan;
      setActiveCampaign(camp);
      setCampaigns(prev => [camp, ...prev.filter(c => c.id !== camp.id)]);
      setNotice(`Generated "${camp.campaignTitle}" with 30 unique daily content requests.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate 30-day campaign.");
    } finally {
      setLoading(false);
    }
  };

  const persistCampaign = async (updated: ThirtyDayCampaignPlan, successMsg?: string) => {
    setActiveCampaign(updated);
    setCampaigns(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    try {
      await crFetch(`/campaigns/${updated.id}`, {
        method: "PATCH",
        body: JSON.stringify(updated),
      });
      if (successMsg) setNotice(successMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save campaign changes.");
    }
  };

  const handleToggleDayApproval = (day: DailyContentRequest) => {
    if (!activeCampaign) return;
    const nextDays = activeCampaign.days.map(d =>
      d.id === day.id ? { ...d, approved: !d.approved, status: (!d.approved ? "approved" : "draft") as DailyContentRequest["status"] } : d
    );
    persistCampaign({ ...activeCampaign, days: nextDays });
  };

  const handleMoveDay = (index: number, delta: -1 | 1) => {
    if (!activeCampaign) return;
    const target = index + delta;
    if (target < 0 || target >= activeCampaign.days.length) return;
    const copy = [...activeCampaign.days];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    const renumbered = copy.map((d, i) => ({ ...d, dayNumber: i + 1 }));
    persistCampaign({ ...activeCampaign, days: renumbered }, "Reordered campaign days.");
  };

  const handleDeleteDay = (dayId: string) => {
    if (!activeCampaign) return;
    const renumbered = activeCampaign.days.filter(d => d.id !== dayId).map((d, i) => ({ ...d, dayNumber: i + 1 }));
    persistCampaign({ ...activeCampaign, days: renumbered }, "Removed day from campaign.");
  };

  const handleAddCustomDay = () => {
    if (!activeCampaign || !customDayIdea.trim()) return;
    const nextNum = activeCampaign.days.length + 1;
    const newDay: DailyContentRequest = {
      id: `day-custom-${Date.now()}`,
      dayNumber: nextNum,
      category: "Education",
      contentObjective: "Custom creator angle",
      uniqueAngle: customDayIdea.trim(),
      contentMode: "Custom request",
      hookDirection: `Open with a concrete observation on "${customDayIdea.trim()}"`,
      coreLesson: customDayIdea.trim(),
      conversationGoal: "Invite specific reader replies",
      ctaDirection: activeCampaign.recommendedCtaDirection,
      recommendedGenerator: "post_generator",
      finalRequest: `Create specific, conversational content for ${activeCampaign.targetAudience} about "${customDayIdea.trim()}" connected to ${activeCampaign.seedWord}.`,
      approved: false,
      status: "draft",
    };
    setCustomDayIdea("");
    persistCampaign({ ...activeCampaign, days: [...activeCampaign.days, newDay] }, `Added Day ${nextNum}.`);
  };

  const handleRegenerateDay = async (dayNumber: number) => {
    if (!activeCampaign || loading) return;
    setLoading(true);
    try {
      const data = await crFetch(`/campaigns/${activeCampaign.id}/regenerate-day`, {
        method: "POST",
        body: JSON.stringify({ dayNumber }),
      });
      setActiveCampaign(data.campaign);
      setCampaigns(prev => prev.map(c => (c.id === data.campaign.id ? data.campaign : c)));
      setNotice(`Regenerated Day ${dayNumber} with a fresh angle.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to regenerate day.");
    } finally {
      setLoading(false);
    }
  };

  const handleAdjustCampaignTone = (direction: string) => {
    if (!activeCampaign) return;
    persistCampaign(
      {
        ...activeCampaign,
        tone: `${activeCampaign.tone}; ${direction}`,
        days: activeCampaign.days.map(d => ({
          ...d,
          finalRequest: `${d.finalRequest} Tone shift: ${direction}.`,
        })),
      },
      `Updated campaign tone to be ${direction}.`
    );
  };

  const handleGenerateSingle = async () => {
    if (!roughIdea.trim() || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = await crFetch("/generate", {
        method: "POST",
        body: JSON.stringify({
          roughIdea: roughIdea.trim(),
          audience,
          offer,
          desiredTransformation,
          mainProblem,
          contentGoal,
          destination,
          sourceMaterial,
          tone,
          cta,
          thingsToInclude,
          thingsToAvoid,
        }),
      });
      const rec = data.request as ContentRequestRecord;
      setActiveRequest(rec);
      setRequests(prev => [rec, ...prev.filter(r => r.id !== rec.id)]);
      setNotice("Structured Content Request ready. Review, refine, or send directly to a generator.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate content request.");
    } finally {
      setLoading(false);
    }
  };

  const handleRefineSingle = async (refinement: ContentRequestRefinement) => {
    if (!activeRequest || loading) return;
    setLoading(true);
    setError("");
    try {
      const data = await crFetch("/refine", {
        method: "POST",
        body: JSON.stringify({ request: activeRequest, refinement }),
      });
      const rec = data.request as ContentRequestRecord;
      setActiveRequest(rec);
      setRequests(prev => prev.map(r => (r.id === rec.id ? rec : r)));
      setNotice(`Refined request to be ${refinement.replace(/_/g, " ")}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refinement failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateRequestStatus = async (rec: ContentRequestRecord, updates: Partial<ContentRequestRecord>) => {
    try {
      const data = await crFetch(`/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      const updated = data.request as ContentRequestRecord;
      setRequests(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      if (activeRequest?.id === updated.id) setActiveRequest(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update request.");
    }
  };

  const filteredRequests = useMemo(
    () => (libraryFilter === "all" ? requests : requests.filter(r => r.status === libraryFilter)),
    [requests, libraryFilter]
  );

  const approvedCount = activeCampaign ? activeCampaign.days.filter(d => d.approved).length : 0;

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="Content Request Generator">
      {/* Hero Header */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-brand-primary">
              Content Request Generator
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-text-primary mt-1">
              Start with one word. Create 30 days of content.
            </h1>
            <p className="text-sm text-text-secondary mt-1">
              Turn one word or rough idea into structured, ready-to-run content requests connected directly to your Creator Context and every ThreadsWorks generator.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-border-primary bg-bg-primary p-1 self-start">
            <button
              type="button"
              onClick={() => setActiveMode("thirty-day")}
              aria-pressed={activeMode === "thirty-day"}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${activeMode === "thirty-day" ? "bg-brand-primary text-white" : "text-text-secondary"}`}
            >
              One Word → 30 Days
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("single")}
              aria-pressed={activeMode === "single"}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${activeMode === "single" ? "bg-brand-primary text-white" : "text-text-secondary"}`}
            >
              Single Request
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("library")}
              aria-pressed={activeMode === "library"}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${activeMode === "library" ? "bg-brand-primary text-white" : "text-text-secondary"}`}
            >
              Library ({requests.length + campaigns.length})
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* MODE 1: ONE WORD TO 30 DAYS HERO WORKFLOW */}
      {activeMode === "thirty-day" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={seedWord}
                onChange={e => setSeedWord(e.target.value)}
                placeholder="Enter one word or short phrase (e.g., Sales, Confidence, Digital products)…"
                aria-label="Campaign seed word"
                className="flex-1 rounded-xl border border-border-primary bg-bg-primary px-4 py-3 text-sm text-text-primary"
              />
              <button
                type="button"
                disabled={!seedWord.trim() || loading}
                onClick={handleGenerateThirtyDay}
                className="rounded-xl bg-brand-primary text-white px-5 py-3 text-sm font-semibold disabled:opacity-50"
              >
                {loading ? "Building 30-day plan…" : "Create 30-Day Campaign"}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SEED_EXAMPLES.map(ex => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setSeedWord(ex)}
                  className="px-2.5 py-1 rounded-full border border-border-primary bg-bg-primary text-xs text-text-secondary hover:border-brand-primary"
                >
                  {ex}
                </button>
              ))}
            </div>

            {/* Minimal missing Creator Context fields only */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-border-primary">
              <label className="block">
                <span className="font-semibold text-text-primary">Campaign Objective</span>
                <select
                  value={campaignObjective}
                  onChange={e => setCampaignObjective(e.target.value as ContentRequestGoal)}
                  className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                >
                  {CONTENT_REQUEST_GOALS.map(g => (
                    <option key={g.id} value={g.id}>{g.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-text-primary">Target Audience (Creator Context)</span>
                <input
                  value={missingAudience}
                  onChange={e => setMissingAudience(e.target.value)}
                  placeholder="Who is this campaign for?"
                  className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-text-primary">Offer / Product (Optional)</span>
                <input
                  value={missingOffer}
                  onChange={e => setMissingOffer(e.target.value)}
                  placeholder="Connected product or service"
                  className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
              </label>
            </div>
          </div>

          {activeCampaign && (
            <div className="space-y-4">
              {/* Campaign Brief Summary */}
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-text-primary">{activeCampaign.campaignTitle}</h2>
                    <p className="text-xs text-text-secondary mt-0.5">{activeCampaign.centralCampaignIdea}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-bg-primary border border-border-primary font-semibold">
                      Approved: {approvedCount}/{activeCampaign.days.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        persistCampaign(
                          { ...activeCampaign, status: activeCampaign.status === "paused" ? "active" : "paused" },
                          activeCampaign.status === "paused" ? "Campaign resumed." : "Campaign paused."
                        )
                      }
                      className="px-3 py-1 rounded-lg border border-border-primary font-semibold"
                    >
                      {activeCampaign.status === "paused" ? "Resume Campaign" : "Pause Campaign"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-bg-primary border border-border-primary p-3">
                    <div className="font-semibold text-text-primary">Audience Problem</div>
                    <p className="mt-1 text-text-secondary">{activeCampaign.audienceProblem}</p>
                  </div>
                  <div className="rounded-xl bg-bg-primary border border-border-primary p-3">
                    <div className="font-semibold text-text-primary">Desired Transformation</div>
                    <p className="mt-1 text-text-secondary">{activeCampaign.desiredTransformation}</p>
                  </div>
                  <div className="rounded-xl bg-bg-primary border border-border-primary p-3">
                    <div className="font-semibold text-text-primary">Content Pillars</div>
                    <ul className="mt-1 text-text-secondary list-disc list-inside space-y-0.5">
                      {activeCampaign.mainContentPillars.map((p, idx) => (
                        <li key={idx}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Campaign-level tone refinements */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border-primary text-xs">
                  <span className="text-text-secondary self-center mr-1">Shift entire campaign:</span>
                  {["more educational", "more conversational", "more inspiring", "more entertaining", "more sales-focused"].map(dir => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => handleAdjustCampaignTone(dir)}
                      className="px-2.5 py-1 rounded-lg border border-border-primary bg-bg-primary hover:border-brand-primary"
                    >
                      Make {dir}
                    </button>
                  ))}
                </div>
              </div>

              {/* 30-Day Calendar Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeCampaign.days.map((day, idx) => (
                  <div
                    key={day.id}
                    className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                      day.approved ? "border-emerald-500/50 bg-emerald-500/5" : "border-border-primary bg-bg-secondary"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-text-primary">
                        Day {day.dayNumber} · {day.category}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-bg-primary border border-border-primary text-[10px]">
                        {day.recommendedGenerator.replace(/_/g, " ")}
                      </span>
                    </div>

                    <div className="font-semibold text-text-primary">{day.uniqueAngle}</div>
                    {day.duplicateWarning && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-[11px] text-amber-700">
                        {day.duplicateWarning}
                      </div>
                    )}

                    {editingDayId === day.id ? (
                      <textarea
                        rows={4}
                        value={day.finalRequest}
                        onChange={e => {
                          const next = activeCampaign.days.map(d =>
                            d.id === day.id ? { ...d, finalRequest: e.target.value } : d
                          );
                          setActiveCampaign({ ...activeCampaign, days: next });
                        }}
                        className="w-full rounded-lg border border-border-primary bg-bg-primary p-2 text-xs"
                      />
                    ) : (
                      <p className="text-text-secondary leading-relaxed">{day.finalRequest}</p>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border-primary">
                      <button
                        type="button"
                        onClick={() => handleToggleDayApproval(day)}
                        className={`px-2 py-1 rounded-lg font-semibold ${
                          day.approved ? "bg-emerald-600 text-white" : "border border-border-primary"
                        }`}
                      >
                        {day.approved ? "✓ Approved" : "Approve"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          dispatchToGenerator({
                            source: "content-request-generator",
                            destination: day.recommendedGenerator,
                            title: `Day ${day.dayNumber}: ${day.uniqueAngle}`,
                            finalRequest: day.finalRequest,
                            audience: activeCampaign.targetAudience,
                            problem: activeCampaign.audienceProblem,
                            transformation: activeCampaign.desiredTransformation,
                            tone: activeCampaign.tone,
                            ctaDirection: day.ctaDirection,
                            campaignId: activeCampaign.id,
                            dayNumber: day.dayNumber,
                            createdAt: new Date().toISOString(),
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-brand-primary text-white font-semibold"
                      >
                        Send to Generator
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingDayId === day.id) {
                            persistCampaign(activeCampaign, `Saved Day ${day.dayNumber}.`);
                            setEditingDayId(null);
                          } else {
                            setEditingDayId(day.id);
                          }
                        }}
                        className="px-2 py-1 rounded-lg border border-border-primary"
                      >
                        {editingDayId === day.id ? "Save" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerateDay(day.dayNumber)}
                        className="px-2 py-1 rounded-lg border border-border-primary"
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveDay(idx, -1)}
                        className="px-1.5 py-1 rounded-lg border border-border-primary disabled:opacity-40"
                        aria-label={`Move Day ${day.dayNumber} earlier`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeCampaign.days.length - 1}
                        onClick={() => handleMoveDay(idx, 1)}
                        className="px-1.5 py-1 rounded-lg border border-border-primary disabled:opacity-40"
                        aria-label={`Move Day ${day.dayNumber} later`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDay(day.id)}
                        className="px-2 py-1 rounded-lg border border-red-500/30 text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add custom day */}
              <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 flex flex-col sm:flex-row gap-2">
                <input
                  value={customDayIdea}
                  onChange={e => setCustomDayIdea(e.target.value)}
                  placeholder="Add a custom day angle to this campaign…"
                  className="flex-1 rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={!customDayIdea.trim()}
                  onClick={handleAddCustomDay}
                  className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  + Add Custom Day
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: SINGLE STRUCTURED CONTENT REQUEST */}
      {activeMode === "single" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-3 text-xs">
            <h2 className="text-base font-bold text-text-primary">Turn a Rough Idea Into a Ready-to-Run Request</h2>
            <textarea
              rows={3}
              value={roughIdea}
              onChange={e => setRoughIdea(e.target.value)}
              placeholder="Describe your rough idea, topic, offer, problem, or desired outcome…"
              className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="font-semibold">Content Goal</span>
                <select
                  value={contentGoal}
                  onChange={e => setContentGoal(e.target.value as ContentRequestGoal)}
                  className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                >
                  {CONTENT_REQUEST_GOALS.map(g => (
                    <option key={g.id} value={g.id}>{g.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold">Destination Generator</span>
                <select
                  value={destination}
                  onChange={e => setDestination(e.target.value as ContentRequestDestination)}
                  className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                >
                  {REQUEST_DESTINATION_OPTIONS.map(o => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
              <input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Audience (auto-filled from Creator Context)" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={offer} onChange={e => setOffer(e.target.value)} placeholder="Product, offer, or service" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={mainProblem} onChange={e => setMainProblem(e.target.value)} placeholder="Main problem to address" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={desiredTransformation} onChange={e => setDesiredTransformation(e.target.value)} placeholder="Desired transformation" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={tone} onChange={e => setTone(e.target.value)} placeholder="Voice & tone" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={cta} onChange={e => setCta(e.target.value)} placeholder="CTA direction" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={thingsToInclude} onChange={e => setThingsToInclude(e.target.value)} placeholder="Things to include" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
              <input value={thingsToAvoid} onChange={e => setThingsToAvoid(e.target.value)} placeholder="Things to avoid" className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2" />
            </div>
            <textarea
              rows={2}
              value={sourceMaterial}
              onChange={e => setSourceMaterial(e.target.value)}
              placeholder="Optional source material, notes, or facts…"
              className="w-full rounded-xl border border-border-primary bg-bg-primary p-2.5"
            />
            <button
              type="button"
              disabled={!roughIdea.trim() || loading}
              onClick={handleGenerateSingle}
              className="w-full rounded-xl bg-brand-primary text-white py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {loading ? "Generating Request…" : "Generate Request"}
            </button>
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-4 text-xs">
            {activeRequest ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-text-primary">{activeRequest.requestTitle}</h3>
                    <div className="text-text-secondary">
                      Recommended destination: <strong>{activeRequest.resolvedDestination.replace(/_/g, " ")}</strong>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleUpdateRequestStatus(activeRequest, { favorite: !activeRequest.favorite })}
                      className="px-2 py-1 rounded-lg border border-border-primary"
                    >
                      {activeRequest.favorite ? "★" : "☆"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateRequestStatus(activeRequest, { status: "saved" })}
                      className="px-2 py-1 rounded-lg border border-border-primary"
                    >
                      Save
                    </button>
                  </div>
                </div>

                {activeRequest.duplicateWarnings && activeRequest.duplicateWarnings.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-700 space-y-1">
                    {activeRequest.duplicateWarnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <label className="block">
                  <span className="font-semibold text-text-primary">Final Ready-to-Run Content Request (Editable)</span>
                  <textarea
                    rows={5}
                    value={activeRequest.finalRequest}
                    onChange={e => setActiveRequest({ ...activeRequest, finalRequest: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
                  />
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {REFINEMENT_ACTIONS.map(ref => (
                    <button
                      key={ref.id}
                      type="button"
                      disabled={loading}
                      onClick={() => handleRefineSingle(ref.id)}
                      className="px-2.5 py-1 rounded-lg border border-border-primary bg-bg-primary hover:border-brand-primary"
                    >
                      {ref.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-border-primary">
                  {(
                    [
                      ["post_generator", "Run in Post Generator"],
                      ["article_generator", "Send to Article Generator"],
                      ["image_generator", "Send to Visual Studio"],
                      ["comment_responder", "Send to Comment Responder"],
                      ["dm_responder", "Send to DM Responder"],
                      ["campaign_generator", "Send to Campaign Generator"],
                    ] as const
                  ).map(([dest, label]) => (
                    <button
                      key={dest}
                      type="button"
                      onClick={() => {
                        handleUpdateRequestStatus(activeRequest, { status: "used" });
                        dispatchToGenerator({
                          source: "content-request-generator",
                          destination: dest,
                          title: activeRequest.requestTitle,
                          finalRequest: activeRequest.finalRequest,
                          audience: activeRequest.targetAudience,
                          problem: activeRequest.audienceProblem,
                          transformation: activeRequest.desiredTransformation,
                          tone: activeRequest.voiceAndTone,
                          ctaDirection: activeRequest.ctaDirection,
                          createdAt: new Date().toISOString(),
                        });
                      }}
                      className={`px-3 py-1.5 rounded-lg font-semibold ${
                        dest === activeRequest.resolvedDestination
                          ? "bg-brand-primary text-white"
                          : "border border-border-primary text-text-primary"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRequest.finalRequest).catch(() => {});
                      setNotice("Copied final content request to clipboard.");
                    }}
                    className="px-3 py-1.5 rounded-lg border border-border-primary"
                  >
                    Copy Request
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center py-12 text-text-secondary">
                Enter a rough idea on the left and click <strong>Generate Request</strong> to build a structured, ready-to-run instruction.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 3: SAVED LIBRARY */}
      {activeMode === "library" && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            {(["all", "draft", "saved", "used", "archived"] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setLibraryFilter(st)}
                className={`px-3 py-1.5 rounded-lg border capitalize ${
                  libraryFilter === st ? "border-brand-primary bg-brand-primary/10 font-semibold" : "border-border-primary"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRequests.map(rec => (
              <div key={rec.id} className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-primary">{rec.requestTitle}</span>
                  <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-bg-primary border border-border-primary">{rec.status}</span>
                </div>
                <p className="text-text-secondary line-clamp-3">{rec.finalRequest}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRequest(rec);
                      setActiveMode("single");
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border-primary font-semibold"
                  >
                    Open & Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateRequestStatus(rec, { status: "archived" })}
                    className="px-2.5 py-1 rounded-lg border border-border-primary text-text-secondary"
                  >
                    Archive
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
