import GrowthIntelligencePanel from "./GrowthIntelligencePanel";
import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Flame,
  Lightbulb,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  X
} from "lucide-react";
import { collection, addDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import { UserProfile } from "../types";
import { useContentPersistence } from "../context/ContentPersistenceContext";
import type {
  DiscoveryCapabilities,
  FollowUpStage,
  GrowthDesiredOutcome,
  GrowthFollowUp,
  GrowthOperatorBootstrapResponse,
  GrowthOpportunity,
  GrowthOutcomeRecord,
  GrowthProfile,
  GrowthResultsSummary,
  TodayGrowthMission
} from "../types/growthOperator";

interface GrowthOperatorViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

type GrowthSubTab = "mission" | "opportunities" | "followups" | "results" | "setup";

const DESIRED_OUTCOME_OPTIONS: Array<{ value: GrowthDesiredOutcome; label: string }> = [
  { value: "grow_followers", label: "Grow followers" },
  { value: "start_conversations", label: "Start more conversations" },
  { value: "generate_leads", label: "Generate leads" },
  { value: "make_sales", label: "Make sales" }
];

const FOLLOWUP_STAGE_OPTIONS: Array<{ value: FollowUpStage; label: string }> = [
  { value: "new", label: "New" },
  { value: "active_conversation", label: "Active conversation" },
  { value: "follow_up_due", label: "Follow-up due" },
  { value: "interested", label: "Interested" },
  { value: "lead", label: "Lead" },
  { value: "customer", label: "Customer" },
  { value: "not_relevant", label: "Not relevant" }
];

const SOURCE_LABELS: Record<string, string> = {
  threads_reply: "Threads Reply",
  threads_mention: "Threads Mention",
  threads_quote: "Threads Quote",
  analytics_post: "Your High-Reply Post",
  manual_url: "Captured Threads URL",
  monitored_topic: "Monitored Topic"
};

const INTENT_LABELS: Record<string, string> = {
  buying_intent: "Buying Intent",
  active_question: "Active Question",
  problem_shared: "Problem Shared",
  high_engagement: "Direct Engagement",
  topic_match: "Topic Match"
};

async function growthApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
  if (!token) {
    throw new Error("Please sign in to access Growth Operator.");
  }
  const res = await fetch(`/api/growth-operator${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export default function GrowthOperatorView({ profile, onNavigateToTab }: GrowthOperatorViewProps) {
  const { setActiveIdea, setStrategicCreatorRequest } = useContentPersistence();

  const [subTab, setSubTab] = useState<GrowthSubTab>("mission");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [growthProfile, setGrowthProfile] = useState<GrowthProfile | null>(null);
  const [mission, setMission] = useState<TodayGrowthMission | null>(null);
  const [opportunities, setOpportunities] = useState<GrowthOpportunity[]>([]);
  const [followUps, setFollowUps] = useState<GrowthFollowUp[]>([]);
  const [outcomes, setOutcomes] = useState<GrowthOutcomeRecord[]>([]);
  const [results, setResults] = useState<GrowthResultsSummary | null>(null);
  const [capabilities, setCapabilities] = useState<DiscoveryCapabilities | null>(null);

  // Setup Form State (pre-filled from existing Creator Context if first use)
  const [formCreatorName, setFormCreatorName] = useState("");
  const [formNiche, setFormNiche] = useState("");
  const [formAudience, setFormAudience] = useState("");
  const [formOffer, setFormOffer] = useState("");
  const [formOutcome, setFormOutcome] = useState<GrowthDesiredOutcome>("start_conversations");
  const [formCta, setFormCta] = useState("");
  const [formVoice, setFormVoice] = useState("");
  const [formAccounts, setFormAccounts] = useState("");
  const [formTopics, setFormTopics] = useState("");
  const [formKeywords, setFormKeywords] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Opportunities Actions State
  const [syncingOpps, setSyncingOpps] = useState(false);
  const [showManualCapture, setShowManualCapture] = useState(false);
  const [manualUrl, setManualUrl] = useState("");
  const [manualAuthor, setManualAuthor] = useState("");
  const [manualText, setManualText] = useState("");
  const [manualTopic, setManualTopic] = useState("");
  const [savingManual, setSavingManual] = useState(false);
  const [oppFilter, setOppFilter] = useState<"active" | "saved" | "completed">("active");

  const [busyOppIds, setBusyOppIds] = useState<Record<string, string | null>>({});
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [copiedOppId, setCopiedOppId] = useState<string | null>(null);
  const [publishConfirmOppId, setPublishConfirmOppId] = useState<string | null>(null);

  // Follow-ups State
  const [followUpStageFilter, setFollowUpStageFilter] = useState<string>("all");
  const [showNewFollowUp, setShowNewFollowUp] = useState(false);
  const [newFuHandle, setNewFuHandle] = useState("");
  const [newFuNotes, setNewFuNotes] = useState("");
  const [newFuDate, setNewFuDate] = useState("");
  const [newFuStage, setNewFuStage] = useState<FollowUpStage>("active_conversation");
  const [busyFuIds, setBusyFuIds] = useState<Record<string, boolean>>({});

  // Manual Outcome Recording State
  const [outcomeType, setOutcomeType] = useState<"lead" | "sale">("lead");
  const [outcomeLabel, setOutcomeLabel] = useState("");
  const [outcomeValue, setOutcomeValue] = useState("");
  const [savingOutcome, setSavingOutcome] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const hydrateSetupForm = useCallback(
    (gp: GrowthProfile | null) => {
      if (gp) {
        setFormCreatorName(gp.creatorName || "");
        setFormNiche(gp.niche || "");
        setFormAudience(gp.idealAudience || "");
        setFormOffer(gp.mainOffer || "");
        setFormOutcome(gp.desiredOutcome || "start_conversations");
        setFormCta(gp.mainCta || "");
        setFormVoice(gp.preferredVoice || "");
        setFormAccounts((gp.monitoredAccounts || []).join(", "));
        setFormTopics((gp.monitoredTopics || []).join(", "));
        setFormKeywords((gp.monitoredKeywords || []).join(", "));
      } else {
        const p = profile as Record<string, any> | undefined;
        setFormCreatorName(String(p?.displayName || p?.brandName || p?.creatorIdentity?.name || ""));
        setFormNiche(String(p?.niche || p?.topic || p?.creatorIdentity?.expertise || ""));
        setFormAudience(String(profile?.audience || ""));
        setFormOffer(profile?.offer && profile.offer !== "a high-value product or service" ? profile.offer : "");
        setFormOutcome("start_conversations");
        setFormCta(String(p?.activeCta || p?.cta || ""));
        setFormVoice(String(profile?.writingStyle || ""));
      }
    },
    [profile]
  );

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await growthApiFetch<GrowthOperatorBootstrapResponse>("/bootstrap");
      setGrowthProfile(data.profile);
      setMission(data.mission);
      setOpportunities(data.opportunities || []);
      setFollowUps(data.followUps || []);
      setOutcomes(data.outcomes || []);
      setResults(data.results);
      setCapabilities(data.discoveryCapabilities);
      hydrateSetupForm(data.profile);
      const initialDrafts: Record<string, string> = {};
      for (const opp of data.opportunities || []) {
        if (opp.aiReplyDraft) initialDrafts[opp.id] = opp.aiReplyDraft;
      }
      setDraftEdits(initialDrafts);
      if (!data.profile?.setupCompleted) {
        setSubTab("setup");
      }
    } catch (err: any) {
      setError(err?.message || "Could not load Growth Operator.");
    } finally {
      setLoading(false);
    }
  }, [hydrateSetupForm]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      await growthApiFetch("/profile", {
        method: "PUT",
        body: JSON.stringify({
          creatorName: formCreatorName,
          niche: formNiche,
          idealAudience: formAudience,
          mainOffer: formOffer,
          desiredOutcome: formOutcome,
          mainCta: formCta,
          preferredVoice: formVoice,
          monitoredAccounts: formAccounts,
          monitoredTopics: formTopics,
          monitoredKeywords: formKeywords
        })
      });
      showNotice("Growth Profile saved.");
      await loadBootstrap();
      setSubTab("mission");
    } catch (err: any) {
      setError(err?.message || "Could not save Growth Profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSyncOpportunities = async () => {
    setSyncingOpps(true);
    setError(null);
    try {
      const data = await growthApiFetch<{ addedCount: number }>("/opportunities/sync", {
        method: "POST",
        body: JSON.stringify({})
      });
      showNotice(
        data.addedCount > 0
          ? `Found ${data.addedCount} new conversation ${data.addedCount === 1 ? "opportunity" : "opportunities"}.`
          : "Synced! No new opportunities yet — you can also capture any Threads URL manually."
      );
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not sync opportunities.");
    } finally {
      setSyncingOpps(false);
    }
  };

  const handleManualCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    setError(null);
    try {
      const data = await growthApiFetch<{ opportunity: GrowthOpportunity; duplicate: boolean }>("/opportunities/manual", {
        method: "POST",
        body: JSON.stringify({
          permalink: manualUrl.trim(),
          authorHandle: manualAuthor.trim(),
          postText: manualText.trim(),
          topic: manualTopic.trim()
        })
      });
      showNotice(data.duplicate ? "That conversation is already in your Opportunities." : "Conversation captured & scored.");
      setManualUrl("");
      setManualAuthor("");
      setManualText("");
      setManualTopic("");
      setShowManualCapture(false);
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not capture conversation.");
    } finally {
      setSavingManual(false);
    }
  };

  const handleGenerateReply = async (opp: GrowthOpportunity, regenerate = false) => {
    setBusyOppIds((prev) => ({ ...prev, [opp.id]: "reply" }));
    setError(null);
    try {
      const data = await growthApiFetch<{ opportunity: GrowthOpportunity; replyDraft: string }>(
        `/opportunities/${opp.id}/reply-draft`,
        {
          method: "POST",
          body: JSON.stringify({ regenerate })
        }
      );
      setDraftEdits((prev) => ({ ...prev, [opp.id]: data.replyDraft }));
      setOpportunities((prev) => prev.map((o) => (o.id === opp.id ? data.opportunity : o)));
      showNotice(regenerate ? "Fresh reply draft generated." : "Reply draft ready — edit or approve below.");
    } catch (err: any) {
      setError(err?.message || "Could not generate reply draft.");
    } finally {
      setBusyOppIds((prev) => ({ ...prev, [opp.id]: null }));
    }
  };

  const handleUpdateOpp = async (oppId: string, patch: Partial<GrowthOpportunity>, notice?: string) => {
    setBusyOppIds((prev) => ({ ...prev, [oppId]: "update" }));
    setError(null);
    try {
      await growthApiFetch(`/opportunities/${oppId}`, {
        method: "PATCH",
        body: JSON.stringify(patch)
      });
      if (notice) showNotice(notice);
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not update opportunity.");
    } finally {
      setBusyOppIds((prev) => ({ ...prev, [oppId]: null }));
    }
  };

  const handleCopyReply = async (opp: GrowthOpportunity) => {
    const text = (draftEdits[opp.id] ?? opp.aiReplyDraft ?? "").trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOppId(opp.id);
      setTimeout(() => setCopiedOppId((prev) => (prev === opp.id ? null : prev)), 2000);
      await handleUpdateOpp(opp.id, { aiReplyDraft: text, replyStatus: "copied" }, "Reply copied to clipboard.");
    } catch {
      showNotice("Copied reply text.");
    }
  };

  const handleApproveAndPublishReply = async (opp: GrowthOpportunity) => {
    const text = (draftEdits[opp.id] ?? opp.aiReplyDraft ?? "").trim();
    if (!text) return;
    setBusyOppIds((prev) => ({ ...prev, [opp.id]: "publish" }));
    setError(null);
    try {
      await growthApiFetch(`/opportunities/${opp.id}/publish-reply`, {
        method: "POST",
        body: JSON.stringify({ approved: true, replyText: text })
      });
      setPublishConfirmOppId(null);
      showNotice("Reply published to Threads and marked completed!");
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not publish reply directly. Use Copy Reply to post manually on Threads.");
      setPublishConfirmOppId(null);
    } finally {
      setBusyOppIds((prev) => ({ ...prev, [opp.id]: null }));
    }
  };

  const handleAddToFollowUp = async (opp: GrowthOpportunity) => {
    setBusyOppIds((prev) => ({ ...prev, [opp.id]: "followup" }));
    setError(null);
    try {
      await growthApiFetch("/followups", {
        method: "POST",
        body: JSON.stringify({
          opportunityId: opp.id,
          personHandle: opp.authorHandle,
          personName: opp.authorName,
          stage: opp.intentSignal === "buying_intent" ? "interested" : "active_conversation",
          notes: `From ${SOURCE_LABELS[opp.source] || opp.source}: ${opp.topic}`,
          originalConversationText: opp.postText,
          originalPermalink: opp.permalink
        })
      });
      showNotice(`Added @${opp.authorHandle} to Follow-ups.`);
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not add to Follow-ups.");
    } finally {
      setBusyOppIds((prev) => ({ ...prev, [opp.id]: null }));
    }
  };

  const handleCreatePostFromOpportunity = async (opp: GrowthOpportunity, navigateTarget: "create" | "calendar" | "responder" = "create") => {
    const promptText = `Write a sharp, helpful Threads post inspired by this real audience question (do not name the author): "${opp.postText.slice(0, 220)}". Solve the core bottleneck clearly and end with a specific reply-worthy question.`;
    setActiveIdea({
      id: `growth_opp_${opp.id}`,
      title: `Reply-inspired post: ${opp.topic}`,
      originalIdea: promptText,
      sourceOpportunityId: opp.id
    } as any);
    setStrategicCreatorRequest(promptText);
    await handleUpdateOpp(opp.id, { linkedPostId: `draft_from_${opp.id}`, linkedPostTitle: opp.topic });
    onNavigateToTab(navigateTarget);
  };

  const handleSaveAsIdea = async (opp: GrowthOpportunity) => {
    const uid = auth.currentUser?.uid || profile?.uid;
    if (!uid) return;
    setBusyOppIds((prev) => ({ ...prev, [opp.id]: "idea" }));
    try {
      const ref = await addDoc(collection(db, "content_ideas"), {
        userId: uid,
        title: `Conversation Idea: ${opp.topic}`,
        originalIdea: opp.postText.slice(0, 400),
        source: "growth_operator",
        sourceOpportunityId: opp.id,
        createdAt: new Date().toISOString()
      });
      await handleUpdateOpp(
        opp.id,
        { linkedPostId: ref.id, linkedPostTitle: `Idea: ${opp.topic}` },
        "Saved to Content Ideas."
      );
    } catch (err: any) {
      setError(err?.message || "Could not save idea.");
    } finally {
      setBusyOppIds((prev) => ({ ...prev, [opp.id]: null }));
    }
  };

  const handleCreateManualFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await growthApiFetch("/followups", {
        method: "POST",
        body: JSON.stringify({
          personHandle: newFuHandle,
          notes: newFuNotes,
          followUpDate: newFuDate || undefined,
          stage: newFuStage
        })
      });
      setNewFuHandle("");
      setNewFuNotes("");
      setNewFuDate("");
      setShowNewFollowUp(false);
      showNotice("Follow-up added.");
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not add follow-up.");
    }
  };

  const handleUpdateFollowUp = async (id: string, patch: Partial<GrowthFollowUp>) => {
    setBusyFuIds((prev) => ({ ...prev, [id]: true }));
    try {
      await growthApiFetch(`/followups/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch)
      });
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not update follow-up.");
    } finally {
      setBusyFuIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleGenerateFollowUpNextReply = async (id: string) => {
    setBusyFuIds((prev) => ({ ...prev, [id]: true }));
    setError(null);
    try {
      await growthApiFetch(`/followups/${id}/next-reply`, { method: "POST", body: JSON.stringify({}) });
      showNotice("Next follow-up reply generated.");
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not generate next reply.");
    } finally {
      setBusyFuIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleRecordOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOutcome(true);
    setError(null);
    try {
      await growthApiFetch("/outcomes", {
        method: "POST",
        body: JSON.stringify({
          type: outcomeType,
          label: outcomeLabel.trim(),
          valueAmount: outcomeType === "sale" && outcomeValue ? Number(outcomeValue) : undefined
        })
      });
      setOutcomeLabel("");
      setOutcomeValue("");
      showNotice(`Manually recorded ${outcomeType}.`);
      await loadBootstrap();
    } catch (err: any) {
      setError(err?.message || "Could not record outcome.");
    } finally {
      setSavingOutcome(false);
    }
  };

  const filteredOpportunities = opportunities.filter((o) => {
    if (oppFilter === "saved") return o.status === "saved";
    if (oppFilter === "completed") return o.status === "completed";
    return o.status === "new" || o.status === "saved";
  });

  const filteredFollowUps = followUps.filter((f) =>
    followUpStageFilter === "all" ? true : f.stage === followUpStageFilter
  );

  const renderOpportunityCard = (opp: GrowthOpportunity) => {
    const draftText = draftEdits[opp.id] ?? opp.aiReplyDraft ?? "";
    const busy = busyOppIds[opp.id];
    const canPublishDirectly = Boolean(
      capabilities?.threadsConnected &&
        capabilities?.hasRepliesPermission &&
        opp.externalPostId &&
        /^\d+$/.test(opp.externalPostId)
    );

    return (
      <div
        key={opp.id}
        className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-5 space-y-3.5 shadow-sm"
      >
        {/* Top Metadata Row */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-text-primary">@{opp.authorHandle}</span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-bg-app border border-border-primary text-text-secondary">
                {SOURCE_LABELS[opp.source] || opp.source}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-600/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                {INTENT_LABELS[opp.intentSignal] || opp.intentSignal}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-bg-app text-text-muted border border-border-primary">
                {opp.topic}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                opp.relevanceScore >= 75
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-brand-surface border-brand-border text-brand-text-strong"
              }`}
            >
              Score {opp.relevanceScore}
            </span>
            {opp.permalink && (
              <a
                href={opp.permalink}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-lg border border-border-primary bg-bg-app text-text-secondary hover:text-text-primary transition"
                title="Open original thread"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Original Conversation */}
        <div className="rounded-xl border border-border-primary bg-bg-app p-3.5 text-sm text-text-primary leading-relaxed whitespace-pre-wrap break-words">
          {opp.postText}
        </div>

        {/* Transparent Relevance Reason & Recommended Action */}
        <div className="space-y-1 text-xs">
          <p className="text-text-secondary leading-snug">
            <strong className="text-text-primary">Why it&apos;s relevant:</strong> {opp.relevanceReason}
          </p>
          <p className="text-text-secondary leading-snug">
            <strong className="text-text-primary">Recommended action:</strong> {opp.recommendedAction}
          </p>
        </div>

        {/* AI Reply Assistant Box */}
        <div className="rounded-xl border border-brand-border/60 bg-brand-surface/20 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-text-strong font-mono flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              AI Reply Assistant
              {opp.replyStatus === "published" && (
                <span className="text-emerald-600 dark:text-emerald-400 normal-case font-sans">(Published)</span>
              )}
            </span>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleGenerateReply(opp, Boolean(draftText))}
              className="inline-flex items-center gap-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {busy === "reply" ? (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin" /> Drafting...
                </>
              ) : draftText ? (
                <>
                  <RefreshCw className="h-3 w-3" /> Regenerate Reply
                </>
              ) : (
                <>
                  <Sparkles className="h-3 w-3" /> Generate Reply
                </>
              )}
            </button>
          </div>

          {draftText && (
            <div className="space-y-2">
              <textarea
                rows={3}
                value={draftText}
                onChange={(e) => setDraftEdits((prev) => ({ ...prev, [opp.id]: e.target.value }))}
                className="w-full rounded-lg border border-border-primary bg-bg-input px-3 py-2 text-xs sm:text-sm text-text-primary outline-none focus:border-purple-500 leading-relaxed"
                placeholder="Edit your reply before copying or publishing..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-text-muted">{draftText.length} / 500 ch</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyReply(opp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-primary text-xs font-bold px-2.5 py-1.5 transition cursor-pointer"
                  >
                    {copiedOppId === opp.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedOppId === opp.id ? "Copied" : "Copy Reply"}</span>
                  </button>

                  {publishConfirmOppId === opp.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy === "publish"}
                        onClick={() => handleApproveAndPublishReply(opp)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-2.5 py-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        <span>{busy === "publish" ? "Publishing..." : "Confirm Publish"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPublishConfirmOppId(null)}
                        className="text-xs text-text-muted hover:text-text-primary px-1.5 py-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canPublishDirectly || Boolean(busy)}
                      onClick={() => setPublishConfirmOppId(opp.id)}
                      title={
                        canPublishDirectly
                          ? "Approve and publish reply directly to Threads"
                          : "Direct publishing requires a synced Threads reply ID + live reply permission. Use Copy Reply to post manually."
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold px-2.5 py-1.5 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Send className="h-3 w-3" />
                      <span>Publish Reply</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Action & Content Integration Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-primary">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCreatePostFromOpportunity(opp, "create")}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/30 bg-purple-600/10 hover:bg-purple-600/20 text-purple-700 dark:text-purple-300 text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <Sparkles className="h-3 w-3" /> Create Post
            </button>
            <button
              type="button"
              disabled={busy === "idea"}
              onClick={() => handleSaveAsIdea(opp)}
              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-secondary hover:text-text-primary text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <Lightbulb className="h-3 w-3" /> Save Idea
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab("responder")}
              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-secondary hover:text-text-primary text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <MessageSquare className="h-3 w-3" /> Post Responder
            </button>
            <button
              type="button"
              onClick={() => handleCreatePostFromOpportunity(opp, "calendar")}
              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-secondary hover:text-text-primary text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <Calendar className="h-3 w-3" /> Schedule
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleAddToFollowUp(opp)}
              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-primary text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <UserPlus className="h-3 w-3" /> Follow-up
            </button>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleUpdateOpp(opp.id, { status: opp.status === "saved" ? "new" : "saved" }, "Updated saved status.")}
              className={`inline-flex items-center gap-1 rounded-lg border text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer ${
                opp.status === "saved"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-border-primary bg-bg-card text-text-secondary hover:text-text-primary"
              }`}
            >
              <Bookmark className="h-3 w-3" /> {opp.status === "saved" ? "Saved" : "Save"}
            </button>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleUpdateOpp(opp.id, { status: "completed" }, "Marked opportunity completed!")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold px-2.5 py-1.5 transition cursor-pointer"
            >
              <CheckCircle2 className="h-3 w-3" /> Complete
            </button>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => handleUpdateOpp(opp.id, { status: "dismissed" }, "Opportunity dismissed.")}
              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-muted hover:text-status-danger-text text-[11px] font-bold px-2 py-1.5 transition cursor-pointer"
              title="Dismiss opportunity"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-full overflow-x-hidden pb-16 md:pb-8" id="growth-operator-workspace">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border-primary">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-text-primary font-sans">
            Growth Operator
          </h1>
          <p className="text-xs md:text-sm text-text-secondary mt-1">
            Know exactly what to publish, which conversations to join, who to follow up with, and what produces results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncOpportunities}
            disabled={syncingOpps}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-3.5 py-2 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingOpps ? "animate-spin" : ""}`} />
            <span>{syncingOpps ? "Syncing..." : "Sync Signals"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("opportunities");
              setShowManualCapture(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover text-text-primary text-xs font-bold px-3 py-2 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Capture URL</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Pills */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-bg-card border border-border-primary">
        {([
          { id: "mission", label: "Today's Mission", icon: Compass },
          { id: "opportunities", label: `Opportunities (${opportunities.filter((o) => o.status !== "dismissed" && o.status !== "completed").length})`, icon: Flame },
          { id: "followups", label: `Follow-ups (${followUps.filter((f) => f.stage !== "not_relevant" && f.stage !== "customer").length})`, icon: Users },
          { id: "results", label: "Results", icon: BarChart3 },
          { id: "setup", label: "Growth Profile", icon: Settings }
        ] as const).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-purple-600 text-white shadow-sm shadow-purple-600/20"
                  : "text-text-secondary hover:text-text-primary hover:bg-bg-app"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Toast & Error Feedback */}
      {toast && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-xs text-status-danger-text flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadBootstrap()}
            className="shrink-0 font-bold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border-primary bg-bg-card p-10 text-center space-y-2">
          <RefreshCw className="h-6 w-6 animate-spin text-purple-500 mx-auto" />
          <p className="text-xs text-text-secondary">Loading Today&apos;s Growth Mission...</p>
        </div>
      ) : (
        <>
          {/* 1. TODAY'S GROWTH MISSION */}
          {subTab === "mission" && mission && (
            <div className="space-y-6">
              {/* Mission Progress Card */}
              <div className="rounded-2xl border border-brand-border bg-brand-surface/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-text-strong">
                      Today&apos;s Growth Mission · {mission.dateKey}
                    </span>
                    <h2 className="text-lg font-extrabold text-text-primary mt-0.5">
                      {mission.progress.completedCount} of {mission.progress.totalCount} daily growth actions completed
                    </h2>
                  </div>
                  <span className="text-lg font-black text-purple-600 dark:text-purple-400 font-mono">
                    {mission.progress.percent}%
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-bg-card border border-border-primary overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-purple-600 to-indigo-600 transition-all duration-300"
                    style={{ width: `${mission.progress.percent}%` }}
                  />
                </div>
              </div>

              {/* 1 Recommended Content Action */}
              <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                  <Target className="h-4 w-4" />
                  <span>1. Recommended Content Action</span>
                </div>
                <h3 className="text-base font-bold text-text-primary">{mission.recommendedContentAction.title}</h3>
                <p className="text-xs text-text-secondary leading-relaxed">{mission.recommendedContentAction.reason}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStrategicCreatorRequest(mission.recommendedContentAction.suggestedTopic);
                      onNavigateToTab("create");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-2 transition cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Create This Post</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateToTab("calendar")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app hover:bg-bg-card-hover text-text-primary text-xs font-bold px-3.5 py-2 transition cursor-pointer"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Open Scheduler</span>
                  </button>
                </div>
              </div>

              {/* 2. Top 5 Conversation Opportunities */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider font-mono flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-purple-500" />
                    2. Conversation Opportunities ({mission.topOpportunities.length}/5)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSubTab("opportunities")}
                    className="text-xs font-bold text-brand-text-strong hover:underline cursor-pointer"
                  >
                    View all →
                  </button>
                </div>

                {mission.topOpportunities.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border-primary bg-bg-card p-6 text-center space-y-3">
                    <p className="text-sm font-bold text-text-primary">No active conversation opportunities yet</p>
                    <p className="text-xs text-text-secondary max-w-xl mx-auto leading-relaxed">
                      {capabilities?.limitationsNotice ||
                        "Sync your connected Threads signals or capture any Threads post URL to start joining high-value conversations."}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={handleSyncOpportunities}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-2 transition cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Sync Connected Signals
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubTab("opportunities");
                          setShowManualCapture(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app text-text-primary text-xs font-bold px-4 py-2 transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Capture Threads URL
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {mission.topOpportunities.map((opp) => renderOpportunityCard(opp))}
                  </div>
                )}
              </div>

              {/* 3. Top 3 Follow-up Actions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider font-mono flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-purple-500" />
                    3. Follow-up Actions ({mission.topFollowUps.length}/3)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSubTab("followups")}
                    className="text-xs font-bold text-brand-text-strong hover:underline cursor-pointer"
                  >
                    Manage all →
                  </button>
                </div>

                {mission.topFollowUps.length === 0 ? (
                  <div className="rounded-2xl border border-border-primary bg-bg-card p-5 text-xs text-text-secondary">
                    No follow-ups due yet. Tap <strong>Follow-up</strong> on any conversation opportunity to track warm relationships here.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {mission.topFollowUps.map((fu) => (
                      <div key={fu.id} className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-text-primary">@{fu.personHandle}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-600/10 text-purple-700 dark:text-purple-300">
                            {FOLLOWUP_STAGE_OPTIONS.find((s) => s.value === fu.stage)?.label || fu.stage}
                          </span>
                        </div>
                        {fu.notes && <p className="text-xs text-text-secondary line-clamp-2">{fu.notes}</p>}
                        {fu.followUpDate && (
                          <p className="text-[11px] font-mono text-text-muted">Due: {fu.followUpDate}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => setSubTab("followups")}
                          className="text-xs font-bold text-brand-text-strong hover:underline cursor-pointer"
                        >
                          Open follow-up →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Recent Results Snapshot */}
              {results && (
                <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-text-primary uppercase tracking-wider font-mono flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4 text-emerald-500" />
                      Recent Results
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSubTab("results")}
                      className="text-xs font-bold text-brand-text-strong hover:underline cursor-pointer"
                    >
                      Full Results →
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-border-primary bg-bg-app p-3">
                      <span className="text-[10px] font-mono uppercase text-text-muted block">Completed Opps</span>
                      <span className="text-xl font-black text-text-primary">{results.opportunitiesCompleted}</span>
                    </div>
                    <div className="rounded-xl border border-border-primary bg-bg-app p-3">
                      <span className="text-[10px] font-mono uppercase text-text-muted block">Replies Published</span>
                      <span className="text-xl font-black text-text-primary">{results.repliesPublished}</span>
                    </div>
                    <div className="rounded-xl border border-border-primary bg-bg-app p-3">
                      <span className="text-[10px] font-mono uppercase text-text-muted block">Leads (Manual)</span>
                      <span className="text-xl font-black text-text-primary">{results.leadsRecordedManually}</span>
                    </div>
                    <div className="rounded-xl border border-border-primary bg-bg-app p-3">
                      <span className="text-[10px] font-mono uppercase text-text-muted block">Sales (Manual)</span>
                      <span className="text-xl font-black text-text-primary">{results.salesRecordedManually}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. OPPORTUNITIES WORKSPACE */}
          {subTab === "opportunities" && (
            <div className="space-y-5">
              {/* Honest Data Availability Notice */}
              {capabilities && (
                <div className="rounded-xl border border-border-primary bg-bg-card p-4 text-xs text-text-secondary space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-text-primary">Available Discovery Sources:</span>
                    {capabilities.availableSources.map((src) => (
                      <span key={src} className="px-2 py-0.5 rounded-full bg-bg-app border border-border-primary text-[11px] font-semibold text-text-primary">
                        {src}
                      </span>
                    ))}
                  </div>
                  <p className="leading-relaxed">{capabilities.limitationsNotice}</p>
                </div>
              )}

              {/* Filter & Capture Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(["active", "saved", "completed"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setOppFilter(f)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize border transition cursor-pointer ${
                        oppFilter === f
                          ? "bg-purple-600 text-white border-purple-600"
                          : "bg-bg-card text-text-secondary border-border-primary hover:text-text-primary"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowManualCapture((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/10 hover:bg-purple-600/20 text-purple-700 dark:text-purple-300 text-xs font-bold px-3 py-1.5 transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showManualCapture ? "Close Capture Form" : "Capture Threads Conversation"}</span>
                </button>
              </div>

              {/* Manual Threads URL Capture Form */}
              {showManualCapture && (
                <form
                  onSubmit={handleManualCapture}
                  className="rounded-2xl border border-purple-500/30 bg-bg-card p-5 space-y-3.5 animate-fade-in"
                >
                  <h3 className="text-sm font-bold text-text-primary">Capture a Real Threads Conversation</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={manualAuthor}
                      onChange={(e) => setManualAuthor(e.target.value)}
                      placeholder="Author @handle"
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                    <input
                      type="url"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      placeholder="https://www.threads.net/@user/post/..."
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                    <input
                      type="text"
                      value={manualTopic}
                      onChange={(e) => setManualTopic(e.target.value)}
                      placeholder="Topic (optional)"
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Paste the Threads post or question you want to reply to..."
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs sm:text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowManualCapture(false)}
                      className="text-xs font-semibold text-text-muted hover:text-text-primary px-3 py-1.5 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingManual}
                      className="rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-2 transition cursor-pointer disabled:opacity-50"
                    >
                      {savingManual ? "Scoring..." : "Save & Score Opportunity"}
                    </button>
                  </div>
                </form>
              )}

              {filteredOpportunities.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-primary bg-bg-card p-8 text-center text-xs text-text-secondary space-y-2">
                  <p className="font-bold text-text-primary text-sm">No {oppFilter} opportunities yet</p>
                  <p>Click <strong>Sync Signals</strong> to pull real Threads replies &amp; high-reply posts, or <strong>Capture Threads Conversation</strong> to paste any Threads post.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOpportunities.map((opp) => renderOpportunityCard(opp))}
                </div>
              )}
            </div>
          )}

          {/* 3. FOLLOW-UPS WORKSPACE */}
          {subTab === "followups" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFollowUpStageFilter("all")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                      followUpStageFilter === "all"
                        ? "bg-purple-600 text-white border-purple-600"
                        : "bg-bg-card text-text-secondary border-border-primary"
                    }`}
                  >
                    All ({followUps.length})
                  </button>
                  {FOLLOWUP_STAGE_OPTIONS.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => setFollowUpStageFilter(st.value)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                        followUpStageFilter === st.value
                          ? "bg-purple-600 text-white border-purple-600"
                          : "bg-bg-card text-text-secondary border-border-primary"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowNewFollowUp((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-3.5 py-1.5 transition cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add Follow-up
                </button>
              </div>

              {showNewFollowUp && (
                <form
                  onSubmit={handleCreateManualFollowUp}
                  className="rounded-2xl border border-purple-500/30 bg-bg-card p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-text-primary">Add Person to Follow-ups</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={newFuHandle}
                      onChange={(e) => setNewFuHandle(e.target.value)}
                      placeholder="@handle"
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                    <select
                      value={newFuStage}
                      onChange={(e) => setNewFuStage(e.target.value as FollowUpStage)}
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    >
                      {FOLLOWUP_STAGE_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>{st.label}</option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={newFuDate}
                      onChange={(e) => setNewFuDate(e.target.value)}
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newFuNotes}
                    onChange={(e) => setNewFuNotes(e.target.value)}
                    placeholder="Context or next step notes..."
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowNewFollowUp(false)} className="text-xs text-text-muted px-3 py-1.5 cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" className="rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-1.5 cursor-pointer">
                      Save Follow-up
                    </button>
                  </div>
                </form>
              )}

              {filteredFollowUps.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-primary bg-bg-card p-8 text-center text-xs text-text-secondary">
                  No follow-ups in this view yet. Add someone from an Opportunity card or click <strong>Add Follow-up</strong>.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {filteredFollowUps.map((fu) => (
                    <div key={fu.id} className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-5 space-y-3 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-text-primary">@{fu.personHandle}</span>
                          {fu.originalPermalink && (
                            <a
                              href={fu.originalPermalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-brand-text-strong hover:underline inline-flex items-center gap-1"
                            >
                              Original thread <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={fu.stage}
                            disabled={busyFuIds[fu.id]}
                            onChange={(e) => handleUpdateFollowUp(fu.id, { stage: e.target.value as FollowUpStage })}
                            className="rounded-lg border border-border-primary bg-bg-input px-2.5 py-1 text-xs font-semibold text-text-primary"
                          >
                            {FOLLOWUP_STAGE_OPTIONS.map((st) => (
                              <option key={st.value} value={st.value}>{st.label}</option>
                            ))}
                          </select>
                          <input
                            type="date"
                            value={fu.followUpDate || ""}
                            disabled={busyFuIds[fu.id]}
                            onChange={(e) => handleUpdateFollowUp(fu.id, { followUpDate: e.target.value })}
                            className="rounded-lg border border-border-primary bg-bg-input px-2 py-1 text-xs text-text-primary"
                          />
                        </div>
                      </div>

                      {fu.originalConversationText && (
                        <div className="rounded-xl border border-border-primary bg-bg-app p-3 text-xs text-text-secondary whitespace-pre-wrap">
                          {fu.originalConversationText}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-mono font-bold uppercase text-text-muted block mb-1">Notes</label>
                          <input
                            type="text"
                            defaultValue={fu.notes}
                            onBlur={(e) => {
                              if (e.target.value !== fu.notes) {
                                void handleUpdateFollowUp(fu.id, { notes: e.target.value });
                              }
                            }}
                            placeholder="Add relationship notes..."
                            className="w-full rounded-lg border border-border-primary bg-bg-input px-3 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono font-bold uppercase text-text-muted block mb-1">Outcome</label>
                          <input
                            type="text"
                            defaultValue={fu.outcome || ""}
                            onBlur={(e) => {
                              if (e.target.value !== (fu.outcome || "")) {
                                void handleUpdateFollowUp(fu.id, { outcome: e.target.value });
                              }
                            }}
                            placeholder="e.g. Replied, booked call, bought offer..."
                            className="w-full rounded-lg border border-border-primary bg-bg-input px-3 py-1.5 text-xs text-text-primary"
                          />
                        </div>
                      </div>

                      {fu.suggestedNextReply && (
                        <div className="rounded-xl border border-brand-border bg-brand-surface/20 p-3 space-y-1.5">
                          <span className="text-[10px] font-mono font-bold uppercase text-brand-text-strong block">
                            Suggested Next Reply
                          </span>
                          <p className="text-xs text-text-primary leading-relaxed">{fu.suggestedNextReply}</p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyFuIds[fu.id]}
                          onClick={() => handleGenerateFollowUpNextReply(fu.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>{busyFuIds[fu.id] ? "Generating..." : "Generate Next Reply"}</span>
                        </button>
                        {fu.suggestedNextReply && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(fu.suggestedNextReply || "");
                              showNotice("Suggested follow-up reply copied.");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app text-text-primary text-xs font-bold px-2.5 py-1.5 cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. RESULTS & ATTRIBUTION */}
          {subTab === "results" && <GrowthIntelligencePanel />}
          {subTab === "results" && results && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-border-primary bg-bg-card p-4">
                  <span className="text-[10px] font-mono uppercase text-text-muted block">Opportunities Completed</span>
                  <span className="text-2xl font-black text-text-primary">{results.opportunitiesCompleted}</span>
                </div>
                <div className="rounded-2xl border border-border-primary bg-bg-card p-4">
                  <span className="text-[10px] font-mono uppercase text-text-muted block">Replies Published</span>
                  <span className="text-2xl font-black text-text-primary">{results.repliesPublished}</span>
                  <span className="text-[11px] text-text-secondary block">+{results.repliesCopied} copied</span>
                </div>
                <div className="rounded-2xl border border-border-primary bg-bg-card p-4">
                  <span className="text-[10px] font-mono uppercase text-text-muted block">Synced Replies / Followers</span>
                  <span className="text-2xl font-black text-text-primary">
                    {results.repliesReceived !== null ? results.repliesReceived : "—"}
                  </span>
                  <span className="text-[11px] text-text-secondary block">
                    Followers: {results.followerCount !== null ? results.followerCount : "Sync Analytics"}
                  </span>
                </div>
                <div className="rounded-2xl border border-border-primary bg-bg-card p-4">
                  <span className="text-[10px] font-mono uppercase text-text-muted block">Profile Visits / Clicks</span>
                  <span className="text-2xl font-black text-text-primary">
                    {results.profileVisits !== null ? results.profileVisits : "—"}
                  </span>
                  <span className="text-[11px] text-text-secondary block">
                    Clicks: {results.linkClicks !== null ? results.linkClicks : "Not available"}
                  </span>
                </div>
              </div>

              {/* Manual Conversion Recording */}
              <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary">Record a Lead or Sale</h3>
                    <p className="text-xs text-text-secondary">
                      All entries below are explicitly labeled as <strong>Manually recorded</strong> — ThreadsWorks never fabricates sales or attribution.
                    </p>
                  </div>
                  <div className="text-xs font-mono font-bold text-text-primary">
                    {results.leadsRecordedManually} leads · {results.salesRecordedManually} sales
                    {results.salesRevenueRecordedManually > 0 ? ` ($${results.salesRevenueRecordedManually})` : ""}
                  </div>
                </div>

                <form onSubmit={handleRecordOutcome} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <select
                    value={outcomeType}
                    onChange={(e) => setOutcomeType(e.target.value as "lead" | "sale")}
                    className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs font-semibold text-text-primary"
                  >
                    <option value="lead">Lead (Manually recorded)</option>
                    <option value="sale">Sale (Manually recorded)</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={outcomeLabel}
                    onChange={(e) => setOutcomeLabel(e.target.value)}
                    placeholder="Who or what converted?"
                    className="sm:col-span-2 rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary"
                  />
                  {outcomeType === "sale" ? (
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={outcomeValue}
                      onChange={(e) => setOutcomeValue(e.target.value)}
                      placeholder="Amount ($ optional)"
                      className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary"
                    />
                  ) : (
                    <button
                      type="submit"
                      disabled={savingOutcome}
                      className="rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-2 cursor-pointer disabled:opacity-50"
                    >
                      {savingOutcome ? "Saving..." : "Record Lead"}
                    </button>
                  )}
                  {outcomeType === "sale" && (
                    <button
                      type="submit"
                      disabled={savingOutcome}
                      className="sm:col-span-4 sm:w-44 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-4 py-2 cursor-pointer disabled:opacity-50"
                    >
                      {savingOutcome ? "Saving..." : "Record Sale"}
                    </button>
                  )}
                </form>

                {outcomes.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border-primary">
                    {outcomes.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-xl bg-bg-app border border-border-primary px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold uppercase text-[10px] px-2 py-0.5 rounded-full bg-purple-600/10 text-purple-700 dark:text-purple-300">
                            {item.type}
                          </span>
                          <span className="font-semibold text-text-primary">{item.label}</span>
                          {typeof item.valueAmount === "number" && (
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              ${item.valueAmount}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-text-muted">
                          Manually recorded · {item.recordedAt.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Best Sources & Linked Content */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-2.5">
                  <h3 className="text-xs font-mono font-bold uppercase text-text-primary">Best-Performing Sources</h3>
                  {results.bestSources.length === 0 ? (
                    <p className="text-xs text-text-secondary">Complete opportunities to see which sources perform best.</p>
                  ) : (
                    results.bestSources.map((s) => (
                      <div key={s.source} className="flex items-center justify-between text-xs py-1 border-b border-border-primary/50 last:border-0">
                        <span className="font-semibold text-text-primary">{SOURCE_LABELS[s.source] || s.source}</span>
                        <span className="font-mono text-text-secondary">
                          {s.completedCount}/{s.totalCount} completed
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-2.5">
                  <h3 className="text-xs font-mono font-bold uppercase text-text-primary">Content Created From Opportunities</h3>
                  {results.linkedContent.length === 0 ? (
                    <p className="text-xs text-text-secondary">Use <strong>Create Post</strong> or <strong>Save Idea</strong> on any opportunity to track resulting content here.</p>
                  ) : (
                    results.linkedContent.map((lc) => (
                      <div key={lc.opportunityId} className="flex items-center justify-between text-xs py-1 border-b border-border-primary/50 last:border-0">
                        <span className="font-semibold text-text-primary truncate">{lc.linkedPostTitle || lc.topic}</span>
                        <span className="text-[10px] font-mono text-text-muted shrink-0">Linked</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 5. GROWTH PROFILE SETUP */}
          {subTab === "setup" && (
            <form onSubmit={handleSaveProfile} className="rounded-2xl border border-border-primary bg-bg-card p-5 sm:p-6 space-y-4 shadow-sm">
              <div>
                <h2 className="text-lg font-extrabold text-text-primary">Growth Profile Setup</h2>
                <p className="text-xs text-text-secondary mt-0.5">
                  Tell Growth Operator who you help and what you offer so every opportunity score, reply draft, and daily mission fits your business.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Creator or Business Name *</label>
                  <input
                    type="text"
                    required
                    value={formCreatorName}
                    onChange={(e) => setFormCreatorName(e.target.value)}
                    placeholder="e.g. ThreadsWorks / Douglas Henke"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Niche or Area of Expertise *</label>
                  <input
                    type="text"
                    required
                    value={formNiche}
                    onChange={(e) => setFormNiche(e.target.value)}
                    placeholder="e.g. Meta Threads growth & digital products for solo creators"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Ideal Audience</label>
                  <input
                    type="text"
                    value={formAudience}
                    onChange={(e) => setFormAudience(e.target.value)}
                    placeholder="e.g. Solo creators & coaches trying to get their first sales"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Main Offer or Product</label>
                  <input
                    type="text"
                    value={formOffer}
                    onChange={(e) => setFormOffer(e.target.value)}
                    placeholder="e.g. ThreadsWorks Pro"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Primary Desired Outcome</label>
                  <select
                    value={formOutcome}
                    onChange={(e) => setFormOutcome(e.target.value as GrowthDesiredOutcome)}
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  >
                    {DESIRED_OUTCOME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Main Call to Action</label>
                  <input
                    type="text"
                    value={formCta}
                    onChange={(e) => setFormCta(e.target.value)}
                    placeholder="e.g. Try it free at threadsworks.com"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-text-primary block mb-1">Preferred Voice &amp; Tone</label>
                <input
                  type="text"
                  value={formVoice}
                  onChange={(e) => setFormVoice(e.target.value)}
                  placeholder="e.g. Direct, warm, witty, peer-to-peer — zero corporate jargon"
                  className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border-primary">
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Monitored Accounts (optional)</label>
                  <input
                    type="text"
                    value={formAccounts}
                    onChange={(e) => setFormAccounts(e.target.value)}
                    placeholder="@account1, @account2"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Monitored Topics (optional)</label>
                  <input
                    type="text"
                    value={formTopics}
                    onChange={(e) => setFormTopics(e.target.value)}
                    placeholder="digital products, creator growth"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-primary block mb-1">Monitored Keywords (optional)</label>
                  <input
                    type="text"
                    value={formKeywords}
                    onChange={(e) => setFormKeywords(e.target.value)}
                    placeholder="first sale, threads hooks"
                    className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-xs text-text-primary outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                {growthProfile?.setupCompleted && (
                  <button
                    type="button"
                    onClick={() => setSubTab("mission")}
                    className="text-xs font-semibold text-text-muted hover:text-text-primary px-3 py-2 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-5 py-2.5 transition cursor-pointer disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  <span>{savingProfile ? "Saving..." : "Save Growth Profile"}</span>
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
