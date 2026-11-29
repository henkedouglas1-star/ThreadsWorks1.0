import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { recoverDiscoveryJob, isRunningDiscoveryJob } from "../../services/discoveryRequestRecovery";
import {
  AlertCircle,
  ArrowRight,
  AtSign,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import {
  SUPPORTED_SOCIAL_PLATFORMS,
  detectSocialPlatformFromUrl,
  normalizeSocialProfileUrl,
  normalizeWebsiteUrl,
  type BusinessDiscoveryState,
  type ConfidenceClassification,
  type DiscoveredProductItem,
  type DiscoveryJobRecord,
  type PendingSuggestedUpdate,
  type SocialPlatform
} from "../../types/businessDiscovery";
import { isSafeHttpUrl, type BusinessProfileRecord } from "../../types/businessProfile";
import {
  cancelDiscoveryJobApi,
  fetchBusinessDiscoveryState,
  logDiscoveryEventApi,
  pollDiscoveryJobApi,
  skipDiscoveryOnboardingApi,
  startDiscoveryJobApi,
  submitDiscoveryReviewApi,
  type BusinessDiscoveryStateResponse
} from "../../services/businessDiscoveryClient";

export interface BusinessDiscoveryModalProps {
  isOpen: boolean;
  initialMode?: "input" | "progress" | "review";
  discoveryData: BusinessDiscoveryStateResponse | null;
  onClose: () => void;
  onStateUpdated: (nextState: BusinessDiscoveryState, nextProfile?: BusinessProfileRecord) => void;
  isFirstTimeOnboarding?: boolean;
}

type ModalMode = "input" | "progress" | "review";
type ReviewSectionKey =
  | "about"
  | "audience"
  | "products"
  | "brand_identity"
  | "voice_tone"
  | "goals_mission"
  | "social_profiles"
  | "content_intelligence";

const REVIEW_SECTIONS: Array<{ id: ReviewSectionKey; label: string }> = [
  { id: "about", label: "About & Founder" },
  { id: "audience", label: "Audience" },
  { id: "products", label: "Products & Offers" },
  { id: "brand_identity", label: "Brand Identity" },
  { id: "voice_tone", label: "Voice & Tone" },
  { id: "goals_mission", label: "Goals & Mission" },
  { id: "social_profiles", label: "Social Profiles" },
  { id: "content_intelligence", label: "Content Intelligence" }
];

const PIPELINE_STEPS = [
  { key: "discovering_pages", label: "Discovering pages & profile" },
  { key: "extracting_information", label: "Extracting business information" },
  { key: "analyzing_business", label: "Analyzing your business & voice" },
  { key: "saving_intelligence", label: "Saving intelligence" }
];

function ConfidenceBadge({ confidence }: { confidence?: ConfidenceClassification }) {
  if (!confidence || confidence === "unknown") return null;
  if (confidence === "verified_from_source") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
        <ShieldCheck className="w-3 h-3" /> Verified
      </span>
    );
  }
  if (confidence === "strongly_supported") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
        Strongly Supported
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
      AI Inferred
    </span>
  );
}

function SourceBadge({ source }: { source?: "website" | "social" | "both" }) {
  if (!source) return null;
  const label = source === "both" ? "Website + Social" : source === "social" ? "Social" : "Website";
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700">
      {label}
    </span>
  );
}

function fieldStr(field?: { value?: string | string[] } | null): string {
  if (!field || field.value === undefined || field.value === null) return "";
  if (Array.isArray(field.value)) return field.value.filter(Boolean).join("; ");
  return String(field.value);
}

export const BusinessDiscoveryModal: React.FC<BusinessDiscoveryModalProps> = ({
  isOpen,
  initialMode,
  discoveryData,
  onClose,
  onStateUpdated,
  isFirstTimeOnboarding = false
}) => {
  const [mode, setMode] = useState<ModalMode>(initialMode || "input");
  const [state, setState] = useState<BusinessDiscoveryState | null>(discoveryData?.state || null);
  const [activeJob, setActiveJob] = useState<DiscoveryJobRecord | null>(
    discoveryData?.activeJob || discoveryData?.latestJob || null
  );

  // Input form state
  const [websiteUrl, setWebsiteUrl] = useState<string>(discoveryData?.state?.websiteSource?.url || "");
  const [socialProfileUrl, setSocialProfileUrl] = useState<string>(discoveryData?.state?.socialSource?.url || "");
  const [socialPlatform, setSocialPlatform] = useState<SocialPlatform | "">(
    discoveryData?.state?.socialSource?.platform || ""
  );
  const [useConnectedThreads, setUseConnectedThreads] = useState<boolean>(
    Boolean(discoveryData?.threadsConnection?.connected && !discoveryData?.state?.socialSource?.url)
  );
  const [showManualSocialFallback, setShowManualSocialFallback] = useState<boolean>(false);
  const [manualSocialBio, setManualSocialBio] = useState<string>("");
  const [manualSocialPostsRaw, setManualSocialPostsRaw] = useState<string>("");

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [skipping, setSkipping] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Review state
  const [reviewTab, setReviewTab] = useState<ReviewSectionKey>("about");
  const [editableFields, setEditableFields] = useState<Record<string, string>>({});
  const [editedFieldPaths, setEditedFieldPaths] = useState<Set<string>>(new Set());
  const [pendingDecisions, setPendingDecisions] = useState<Record<string, "approved" | "rejected">>({});
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [approveVoiceAndContent, setApproveVoiceAndContent] = useState<boolean>(true);
  const [savingReview, setSavingReview] = useState<boolean>(false);

  const pollTimerRef = useRef<number | null>(null);
  const submissionRef = useRef<{ startedAt: number; previousJobId: string | null; knownJobId: string | null } | null>(null);
  const submittingRef = useRef(false);

  const threadsConn = discoveryData?.threadsConnection;
  const allowance = discoveryData?.allowance;

  // Hydrate modal mode & inputs whenever opened or discoveryData updates
  useEffect(() => {
    if (!isOpen || submittingRef.current) return;
    setError(null);
    if (discoveryData?.state) {
      setState(discoveryData.state);
      if (discoveryData.state.websiteSource.url) setWebsiteUrl(discoveryData.state.websiteSource.url);
      if (discoveryData.state.socialSource.url) setSocialProfileUrl(discoveryData.state.socialSource.url);
      if (discoveryData.state.socialSource.platform) setSocialPlatform(discoveryData.state.socialSource.platform);
    }
    const job = discoveryData?.activeJob || discoveryData?.latestJob || null;
    setActiveJob(job);

    if (
      job &&
      ["pending", "discovering_pages", "extracting_information", "analyzing_business", "saving_intelligence"].includes(
        job.status
      )
    ) {
      setMode("progress");
    } else if (discoveryData?.state?.latestExtraction && discoveryData.state.onboardingStatus === "ready_for_review") {
      setMode("review");
    } else {
      setMode(initialMode || "input");
    }

    if (isFirstTimeOnboarding) {
      void logDiscoveryEventApi("website_onboarding_displayed");
    }
  }, [isOpen, initialMode, discoveryData, isFirstTimeOnboarding]);

  // Populate editable review fields when entering review mode
  useEffect(() => {
    if (mode !== "review" || !state?.latestExtraction) return;
    const w = state.latestExtraction.website;
    const s = state.latestExtraction.social;

    const initial: Record<string, string> = {
      "businessProfile.businessName": fieldStr(w?.businessInformation.businessName || w?.businessInformation.brandName),
      "businessProfile.website": fieldStr(w?.businessInformation.websiteUrl),
      "businessProfile.industry": fieldStr(w?.businessInformation.industry || w?.businessInformation.businessCategory),
      "businessProfile.businessDescription": fieldStr(w?.businessInformation.businessDescription || s?.profileBiography),
      "businessProfile.businessModel": fieldStr(w?.businessInformation.businessModel),
      "businessProfile.positioning": fieldStr(
        w?.marketingIntelligence.competitivePositioning || s?.audiencePositioning
      ),
      "businessProfile.competitiveAdvantages": fieldStr(
        w?.marketingIntelligence.keyDifferentiators || w?.marketingIntelligence.uniqueSellingPropositions
      ),
      "businessProfile.mission": fieldStr(w?.businessInformation.missionStatement),
      "businessProfile.vision": fieldStr(w?.businessInformation.visionStatement),
      "creatorProfile.creatorName": fieldStr(w?.founderInformation.founderName || s?.publicProfileName),
      "creatorProfile.professionalBackground": fieldStr(
        w?.founderInformation.founderBiography || w?.founderInformation.founderStory || s?.profileBiography
      ),
      "creatorProfile.expertise": fieldStr(w?.founderInformation.areasOfExpertise || s?.areasOfExpertise),
      "creatorProfile.experience": fieldStr(
        s?.personalExperiences || w?.founderInformation.professionalExperience
      ),
      "creatorProfile.personality": fieldStr(s?.personality || w?.brandVoice.personality),
      "creatorProfile.writingVoice": fieldStr(s?.writingVoice || w?.brandVoice.writingTone),
      "creatorProfile.communicationPreferences": fieldStr(
        s?.communicationStyle || w?.brandVoice.communicationStyle
      ),
      "targetAudience.idealCustomers": fieldStr(
        w?.audienceIntelligence.targetAudience || s?.audiencePositioning
      ),
      "targetAudience.customerProblems": fieldStr(w?.audienceIntelligence.customerProblems),
      "targetAudience.desiredOutcomes": fieldStr(
        w?.audienceIntelligence.intendedTransformations || w?.audienceIntelligence.customerDesires
      ),
      "targetAudience.buyingMotivations": fieldStr(w?.audienceIntelligence.purchaseMotivations),
      "targetAudience.commonObjections": fieldStr(w?.audienceIntelligence.commonObjections)
    };

    setEditableFields(initial);
    setEditedFieldPaths(new Set());

    // Default pending decisions: approve non-conflict recommendations if user clicks save, keep conflicts opt-in
    const defaults: Record<string, "approved" | "rejected"> = {};
    for (const upd of state.pendingUpdates || []) {
      if (upd.reason !== "conflict_with_existing") {
        defaults[upd.id] = "approved";
      }
    }
    setPendingDecisions(defaults);

    const prodIds = new Set<string>(
      (w?.productsAndServices || []).map((p) => p.id)
    );
    setSelectedProductIds(prodIds);
    void logDiscoveryEventApi("intelligence_reviewed");
  }, [mode, state?.latestExtraction, state?.pendingUpdates]);

  // The start endpoint may remain open while the persisted job is already running.
  useEffect(() => {
    if (!isOpen || mode !== "progress" || !submitting || activeJob?.id) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const discover = async () => {
      try {
        const response = await fetchBusinessDiscoveryState(undefined, controller.signal);
        if (controller.signal.aborted) return;
        const attempt = submissionRef.current;
        const job = attempt && recoverDiscoveryJob(response, attempt.knownJobId, attempt.previousJobId, attempt.startedAt);
        if (job && attempt) {
          attempt.knownJobId = job.id;
          setActiveJob(job);
          setState(response.state);
          if (!isRunningDiscoveryJob(job)) {
            if (["ready_for_review", "partially_completed", "completed"].includes(job.status)) { onStateUpdated(response.state); setMode("review"); }
            else { setMode("input"); setError(job.errorMessage || "Analysis stopped. Please retry."); }
          }
          return;
        }
      } catch { /* The start request remains authoritative for submission errors. */ }
      if (!controller.signal.aborted) timer = window.setTimeout(discover, 2000);
    };
    timer = window.setTimeout(discover, 1000);
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isOpen, mode, submitting, activeJob?.id]);

  // Poll active job cleanly when in progress mode
  useEffect(() => {
    if (!isOpen || mode !== "progress" || !activeJob?.id) return;
    const isRunning = [
      "pending",
      "discovering_pages",
      "extracting_information",
      "analyzing_business",
      "saving_intelligence"
    ].includes(activeJob.status);
    if (!isRunning) return;

    const controller = new AbortController();
    let failures = 0;
    const poll = async () => {
      try {
        const res = await pollDiscoveryJobApi(activeJob.id, controller.signal);
        if (controller.signal.aborted) return;
        failures = 0;
        setError(null);
        setActiveJob(res.job);
        if (res.state) {
          setState(res.state);
          onStateUpdated(res.state);
        }
        if (res.job.status === "ready_for_review" || res.job.status === "partially_completed" || res.job.status === "completed") {
          setMode("review");
          return;
        }
        if (res.job.status === "failed") {
          setError(res.job.errorMessage || "Analysis could not complete. You can retry or enter details manually.");
          setMode("input");
          return;
        }
        if (res.job.status === "cancelled") {
          setMode("input");
          return;
        }
        pollTimerRef.current = window.setTimeout(poll, 1600);
      } catch {
        if (controller.signal.aborted) return;
        if (++failures >= 4) {
          setError("Connection interrupted. Close and reopen Business Discovery to check the saved job before retrying.");
          return;
        }
        setError("Unable to retrieve live analysis status. Retrying connection…");
        pollTimerRef.current = window.setTimeout(poll, 2600);
      }
    };

    pollTimerRef.current = window.setTimeout(poll, 1200);
    return () => {
      controller.abort();
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    };
  }, [isOpen, mode, activeJob?.id, activeJob?.status, onStateUpdated]);

  const websiteValidation = useMemo(() => {
    if (!websiteUrl.trim()) return null;
    return normalizeWebsiteUrl(websiteUrl);
  }, [websiteUrl]);

  const socialValidation = useMemo(() => {
    if (!socialProfileUrl.trim()) return null;
    return normalizeSocialProfileUrl(socialProfileUrl, socialPlatform);
  }, [socialProfileUrl, socialPlatform]);

  if (!isOpen) return null;

  const handleSocialUrlChange = (val: string) => {
    setSocialProfileUrl(val);
    if (val.trim()) {
      setUseConnectedThreads(false);
      const detected = detectSocialPlatformFromUrl(val);
      if (detected) setSocialPlatform(detected);
    }
  };

  const canStartDiscovery =
    Boolean(websiteUrl.trim() && websiteValidation?.valid) ||
    Boolean(socialProfileUrl.trim() && socialValidation?.valid) ||
    Boolean(useConnectedThreads && threadsConn?.connected) ||
    Boolean(socialPlatform && (manualSocialBio.trim() || manualSocialPostsRaw.trim()));

  const handleStartDiscovery = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (websiteUrl.trim() && !websiteValidation?.valid) {
      setError(websiteValidation?.error || "Enter a valid website URL.");
      return;
    }
    if (socialProfileUrl.trim() && !socialValidation?.valid) {
      setError(socialValidation?.error || "Enter a valid social profile URL.");
      return;
    }
    if (!canStartDiscovery) {
      setError("Enter a website URL, a social media profile URL, or enable your connected Threads account.");
      return;
    }

    submittingRef.current = true;
    const attempt = { startedAt: Date.now(), previousJobId: state?.lastJobId || activeJob?.id || discoveryData?.latestJob?.id || null, knownJobId: null as string | null };
    submissionRef.current = attempt;
    setSubmitting(true);
    setActiveJob(null);
    setMode("progress");
    try {
      const manualPosts = manualSocialPostsRaw
        .split(/\n{2,}|---+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10)
        .slice(0, 10);

      const res = await startDiscoveryJobApi({
        websiteUrl: websiteUrl.trim() || undefined,
        socialProfileUrl: !useConnectedThreads && socialProfileUrl.trim() ? socialProfileUrl.trim() : undefined,
        socialPlatform: useConnectedThreads ? "threads" : socialPlatform || undefined,
        useConnectedThreads,
        manualSocialBio: manualSocialBio.trim() || undefined,
        manualSocialPosts: manualPosts.length > 0 ? manualPosts : undefined,
        forceRescan: Boolean(state?.lastSuccessfulAnalysisAt)
      });

      attempt.knownJobId = res.job.id;
      setActiveJob(res.job);
      setState(res.state);
      onStateUpdated(res.state);
      if (["ready_for_review", "partially_completed", "completed"].includes(res.job.status)) {
        setMode("review");
      } else if (res.job.status === "failed") {
        setError(res.job.errorMessage || "Analysis could not complete. Please retry.");
        setMode("input");
      } else if (res.job.status === "cancelled") {
        setMode("input");
      } else {
        setMode("progress");
      }
    } catch (err: any) {
      // A transport failure does not prove the server-side analysis failed.
      try {
        const recovered = await fetchBusinessDiscoveryState();
        const job = recoverDiscoveryJob(recovered, attempt.knownJobId, attempt.previousJobId, attempt.startedAt);
        if (job) {
          setActiveJob(job);
          setState(recovered.state);
          onStateUpdated(recovered.state);
          if (isRunningDiscoveryJob(job)) setMode("progress");
          else if (["ready_for_review", "partially_completed", "completed"].includes(job.status)) { setError(null); setMode("review"); }
          else { setError(job.errorMessage || "Analysis stopped. Please retry."); setMode("input"); }
          return;
        }
      } catch { /* Keep the original request error visible. */ }
      setError(err?.message || "Could not start AI Business Discovery.");
      setMode("input");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob?.id) return;
    try {
      const res = await cancelDiscoveryJobApi(activeJob.id);
      setActiveJob(res.job);
      setMode("input");
    } catch {
      setMode("input");
    }
  };

  const handleSkipOnboarding = async () => {
    setSkipping(true);
    try {
      const res = await skipDiscoveryOnboardingApi();
      setState(res.state);
      onStateUpdated(res.state);
      onClose();
    } catch {
      onClose();
    } finally {
      setSkipping(false);
    }
  };

  const handleFieldEdit = (fieldPath: string, nextVal: string) => {
    setEditableFields((prev) => ({ ...prev, [fieldPath]: nextVal }));
    setEditedFieldPaths((prev) => {
      const next = new Set(prev);
      next.add(fieldPath);
      return next;
    });
  };

  const handleApproveReview = async () => {
    setSavingReview(true);
    setError(null);
    try {
      const nonEmptyUpdates: Record<string, string> = {};
      for (const [k, v] of Object.entries(editableFields)) {
        if (v.trim() || editedFieldPaths.has(k)) {
          // Only push voice fields if user enabled approveVoiceAndContent or explicitly edited them
          const isVoiceField =
            k === "creatorProfile.writingVoice" ||
            k === "creatorProfile.personality" ||
            k === "creatorProfile.communicationPreferences";
          if (isVoiceField && !approveVoiceAndContent && !editedFieldPaths.has(k)) {
            continue;
          }
          nonEmptyUpdates[k] = v;
        }
      }

      const approvedProducts: DiscoveredProductItem[] = (
        state?.latestExtraction?.website?.productsAndServices || []
      ).filter((p) => selectedProductIds.has(p.id));

      const res = await submitDiscoveryReviewApi({
        fieldUpdates: nonEmptyUpdates,
        pendingDecisions,
        editedFieldPaths: Array.from(editedFieldPaths),
        approvedProducts,
        approveVoiceAndContent
      });

      setState(res.state);
      onStateUpdated(res.state, res.profile);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Could not save reviewed intelligence.");
    } finally {
      setSavingReview(false);
    }
  };

  const extraction = state?.latestExtraction;
  const webIntel = extraction?.website;
  const socIntel = extraction?.social;
  const pendingUpdates: PendingSuggestedUpdate[] = state?.pendingUpdates || [];

  const currentStepIdx = PIPELINE_STEPS.findIndex((s) => s.key === activeJob?.status);

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="business-discovery-title"
    >
      <div className="relative w-full max-w-4xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Business Discovery</span>
            </div>
            <h2
              id="business-discovery-title"
              className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white"
            >
              {mode === "review"
                ? "Review Your Discovered Business Intelligence"
                : mode === "progress"
                  ? "Analyzing Your Business"
                  : "Let AI get to know your business."}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 max-w-2xl">
              {mode === "review"
                ? "Verify, edit, or approve what we discovered before saving it to your shared Intelligence Hub. Manually entered information is never silently overwritten."
                : mode === "progress"
                  ? "Analysis is running on the server. Progress is confirmed as the server reports it."
                  : "Enter your website once, share a social media profile, or both. Every ContentPaysUs application starts understanding your business and voice."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Business Discovery"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* ==================== MODE 1: INPUT / ONBOARDING ==================== */}
          {mode === "input" && (
            <form id="business-discovery-form" onSubmit={handleStartDiscovery} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Source 1: Website URL */}
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                        1. Business or Personal Website
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">
                      Optional
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Extracts your business overview, founder story, offers, pricing, target audience, verified CSS brand colors, fonts, and content angles.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="discovery-website-url"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300"
                    >
                      Website URL
                    </label>
                    <input
                      id="discovery-website-url"
                      type="text"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://yourbusiness.com"
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2.5 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-indigo-500"
                    />
                    {websiteUrl.trim() && websiteValidation && (
                      <p
                        className={`text-[11px] ${
                          websiteValidation.valid
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {websiteValidation.valid
                          ? `Ready to analyze: ${websiteValidation.normalizedUrl}`
                          : websiteValidation.error}
                      </p>
                    )}
                  </div>
                </div>

                {/* Source 2: Social Media Profile */}
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AtSign className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                        2. Social Media Profile
                      </h3>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-zinc-400">
                      Optional
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Captures your natural writing voice, personality, recurring content themes, storytelling patterns, and communication style.
                  </p>

                  {threadsConn?.connected && (
                    <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useConnectedThreads}
                        onChange={(e) => {
                          setUseConnectedThreads(e.target.checked);
                          if (e.target.checked) {
                            setSocialPlatform("threads");
                            setSocialProfileUrl(threadsConn.profileUrl);
                          }
                        }}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <span className="text-xs text-emerald-900 dark:text-emerald-200 leading-snug">
                        <strong>Use my connected Threads account</strong> (@{threadsConn.threadsUsername}) via the authorized Threads API for full bio &amp; recent post analysis.
                      </span>
                    </label>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label
                        htmlFor="discovery-social-platform"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                      >
                        Platform
                      </label>
                      <select
                        id="discovery-social-platform"
                        value={socialPlatform}
                        onChange={(e) => {
                          setSocialPlatform(e.target.value as SocialPlatform | "");
                          if (e.target.value !== "threads") setUseConnectedThreads(false);
                        }}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-2.5 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                      >
                        <option value="">Auto-detect</option>
                        {SUPPORTED_SOCIAL_PLATFORMS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="discovery-social-url"
                        className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                      >
                        Profile URL or @handle
                      </label>
                      <input
                        id="discovery-social-url"
                        type="text"
                        value={socialProfileUrl}
                        onChange={(e) => handleSocialUrlChange(e.target.value)}
                        placeholder={
                          SUPPORTED_SOCIAL_PLATFORMS.find((p) => p.id === socialPlatform)?.placeholder ||
                          "https://www.threads.com/@yourhandle"
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2.5 text-sm text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                  {socialProfileUrl.trim() && socialValidation && (
                    <p
                      className={`text-[11px] ${
                        socialValidation.valid
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {socialValidation.valid
                        ? `Detected ${socialValidation.platform?.toUpperCase()} profile${socialValidation.handle ? ` (@${socialValidation.handle})` : ""}`
                        : socialValidation.error}
                    </p>
                  )}

                  {/* Collapsible Manual Sample Fallback for Restricted Platforms */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowManualSocialFallback((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      {showManualSocialFallback ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>Paste bio or sample posts (recommended if platform restricts bots)</span>
                    </button>

                    {showManualSocialFallback && (
                      <div className="mt-2.5 space-y-2.5 pt-2.5 border-t border-slate-200 dark:border-zinc-800">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                            Social Bio (Optional)
                          </label>
                          <textarea
                            rows={2}
                            value={manualSocialBio}
                            onChange={(e) => setManualSocialBio(e.target.value)}
                            placeholder="Paste your social profile bio..."
                            className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400 mb-1">
                            2–5 Sample Posts (Separate posts with a blank line)
                          </label>
                          <textarea
                            rows={3}
                            value={manualSocialPostsRaw}
                            onChange={(e) => setManualSocialPostsRaw(e.target.value)}
                            placeholder="Paste 2 to 5 of your favorite posts so AI can accurately learn your writing voice..."
                            className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Trust & Privacy Reassurance Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-zinc-400">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    We only read public pages and authorized connections you choose. Manually entered information is never silently overwritten.
                  </span>
                </div>
                {allowance && !allowance.isInitialOnboarding && (
                  <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0">
                    Scans this month: {allowance.monthlyRescansUsed}/{allowance.monthlyRescanLimit}
                  </span>
                )}
              </div>
            </form>
          )}

          {/* ==================== MODE 2: LIVE STAGED PROGRESS ==================== */}
          {mode === "progress" && (
            <div className="py-4 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {PIPELINE_STEPS.map((step, idx) => {
                  const isDone =
                    currentStepIdx > idx ||
                    activeJob?.status === "ready_for_review" ||
                    activeJob?.status === "partially_completed" ||
                    activeJob?.status === "completed";
                  const isActive = currentStepIdx === idx;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl border p-3.5 transition ${
                        isDone
                          ? "border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30"
                          : isActive
                            ? "border-indigo-400 dark:border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30"
                            : "border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 opacity-70"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : isActive ? (
                          <Loader2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 animate-spin shrink-0" />
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-zinc-700 inline-block shrink-0" />
                        )}
                        <span className="text-[11px] font-mono font-bold uppercase text-slate-500 dark:text-zinc-400">
                          Step {idx + 1}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                        {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-5 text-xs">
                  {activeJob?.websiteUrl && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400 block text-[11px]">Website</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{activeJob.websiteUrl}</span>
                    </div>
                  )}
                  {activeJob?.socialProfileUrl && (
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400 block text-[11px]">Social</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {activeJob.socialPlatform ? `${activeJob.socialPlatform.toUpperCase()} • ` : ""}
                        {activeJob.socialProfileUrl}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400 block text-[11px]">Pages Analyzed</span>
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">
                      {activeJob?.pagesAnalyzed || 0}
                      {activeJob?.pagesDiscovered ? ` / ${activeJob.pagesDiscovered}` : ""}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCancelJob}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancel Analysis
                </button>
              </div>
            </div>
          )}

          {/* ==================== MODE 3: INTERACTIVE REVIEW & CONFIRMATION ==================== */}
          {mode === "review" && extraction && (
            <div className="space-y-5">
              {/* Summary Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Sources Analyzed</span>
                  <span className="text-sm font-bold text-slate-950 dark:text-white">
                    {webIntel && socIntel ? "Website + Social" : webIntel ? "Website" : "Social"}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Website Pages</span>
                  <span className="text-sm font-mono font-bold text-slate-950 dark:text-white">
                    {state?.websiteSource?.pagesAnalyzed || 0}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Social Posts Analyzed</span>
                  <span className="text-sm font-mono font-bold text-slate-950 dark:text-white">
                    {socIntel?.postsAnalyzedCount || 0}
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/50 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Signals Discovered</span>
                  <span className="text-sm font-mono font-bold text-indigo-700 dark:text-indigo-400">
                    {extraction.discoveredFieldCount || 0}
                  </span>
                </div>
              </div>

              {Boolean(activeJob?.warnings?.length) && (
                <div role="alert" className="rounded-xl border border-amber-300 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-bold">Analysis warnings</p>
                  {activeJob?.warnings.map((warning, i) => <p key={i}>{warning}</p>)}
                </div>
              )}
              {/* Honest Platform Limitation / Warning Notice */}
              {(socIntel?.accessLimitation || (state?.websiteSource?.warnings?.length ?? 0) > 0) && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>Source Coverage Note</span>
                  </div>
                  {socIntel?.accessLimitation && <p>{socIntel.accessLimitation}</p>}
                  {(state?.websiteSource?.warnings || []).slice(0, 2).map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}

              {/* Pending Conflicts / Suggested Updates Approval Box */}
              {pendingUpdates.length > 0 && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                        Suggested Updates Awaiting Your Approval ({pendingUpdates.length})
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                        Conflicts with existing profile data and AI voice recommendations require your explicit approval before updating your profile.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {pendingUpdates.map((upd) => {
                      const decision = pendingDecisions[upd.id];
                      return (
                        <div
                          key={upd.id}
                          className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-slate-950 dark:text-white">{upd.label}</span>
                              <ConfidenceBadge confidence={upd.confidence} />
                              <SourceBadge source={upd.sourceAttribution} />
                            </div>
                            {upd.existingValue && (
                              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                <strong>Current:</strong> {upd.existingValue.slice(0, 140)}
                              </p>
                            )}
                            <p className="text-xs text-slate-800 dark:text-zinc-200">
                              <strong>Suggested:</strong> {upd.suggestedValue.slice(0, 240)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPendingDecisions((p) => ({ ...p, [upd.id]: "approved" }))}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition ${
                                decision === "approved"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700"
                              }`}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDecisions((p) => ({ ...p, [upd.id]: "rejected" }))}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition ${
                                decision === "rejected"
                                  ? "bg-rose-600 text-white border-rose-600"
                                  : "bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700"
                              }`}
                            >
                              Skip
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section Tabs */}
              <div className="flex items-center gap-1.5 flex-wrap border-b border-slate-200 dark:border-zinc-800 pb-3">
                {REVIEW_SECTIONS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setReviewTab(sec.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      reviewTab === sec.id
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>

              {/* Section 1: About & Founder */}
              {reviewTab === "about" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    {
                      path: "businessProfile.businessName",
                      label: "Business Name",
                      field: webIntel?.businessInformation.businessName
                    },
                    {
                      path: "businessProfile.website",
                      label: "Website URL",
                      field: webIntel?.businessInformation.websiteUrl
                    },
                    {
                      path: "businessProfile.industry",
                      label: "Industry / Category",
                      field: webIntel?.businessInformation.industry || webIntel?.businessInformation.businessCategory
                    },
                    {
                      path: "businessProfile.businessModel",
                      label: "Business Model",
                      field: webIntel?.businessInformation.businessModel
                    },
                    {
                      path: "creatorProfile.creatorName",
                      label: "Creator / Founder Name",
                      field: webIntel?.founderInformation.founderName || socIntel?.publicProfileName
                    },
                    {
                      path: "creatorProfile.expertise",
                      label: "Areas of Expertise",
                      field: webIntel?.founderInformation.areasOfExpertise || socIntel?.areasOfExpertise
                    }
                  ].map((item) => (
                    <div key={item.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                          {item.label}
                        </label>
                        <div className="flex items-center gap-1">
                          <ConfidenceBadge confidence={item.field?.confidence} />
                          <SourceBadge source={item.field?.sourceAttribution} />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={editableFields[item.path] || ""}
                        onChange={(e) => handleFieldEdit(item.path, e.target.value)}
                        placeholder={`Enter ${item.label.toLowerCase()}...`}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}

                  <div className="md:col-span-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                        Business Description
                      </label>
                      <ConfidenceBadge confidence={webIntel?.businessInformation.businessDescription?.confidence} />
                    </div>
                    <textarea
                      rows={3}
                      value={editableFields["businessProfile.businessDescription"] || ""}
                      onChange={(e) => handleFieldEdit("businessProfile.businessDescription", e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                        Founder / Creator Story &amp; Background
                      </label>
                      <ConfidenceBadge
                        confidence={
                          webIntel?.founderInformation.founderBiography?.confidence ||
                          socIntel?.profileBiography?.confidence
                        }
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={editableFields["creatorProfile.professionalBackground"] || ""}
                      onChange={(e) => handleFieldEdit("creatorProfile.professionalBackground", e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              {/* Section 2: Target Audience */}
              {reviewTab === "audience" && (
                <div className="space-y-3.5">
                  {[
                    {
                      path: "targetAudience.idealCustomers",
                      label: "Target Audience & Ideal Customers",
                      field: webIntel?.audienceIntelligence.targetAudience || socIntel?.audiencePositioning
                    },
                    {
                      path: "targetAudience.customerProblems",
                      label: "Customer Problems & Frustrations",
                      field: webIntel?.audienceIntelligence.customerProblems
                    },
                    {
                      path: "targetAudience.desiredOutcomes",
                      label: "Desired Outcomes & Transformations",
                      field:
                        webIntel?.audienceIntelligence.intendedTransformations ||
                        webIntel?.audienceIntelligence.customerDesires
                    },
                    {
                      path: "targetAudience.buyingMotivations",
                      label: "Purchase Motivations",
                      field: webIntel?.audienceIntelligence.purchaseMotivations
                    },
                    {
                      path: "targetAudience.commonObjections",
                      label: "Common Objections",
                      field: webIntel?.audienceIntelligence.commonObjections
                    }
                  ].map((item) => (
                    <div key={item.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                          {item.label}
                        </label>
                        <ConfidenceBadge confidence={item.field?.confidence} />
                      </div>
                      <textarea
                        rows={2}
                        value={editableFields[item.path] || ""}
                        onChange={(e) => handleFieldEdit(item.path, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Section 3: Products & Offers */}
              {reviewTab === "products" && (
                <div className="space-y-3">
                  {(webIntel?.productsAndServices || []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 py-4 text-center">
                      No explicit products or services were detected from the analyzed pages. You can add offers anytime in Creator Context.
                    </p>
                  ) : (
                    (webIntel?.productsAndServices || []).map((prod) => {
                      const checked = selectedProductIds.has(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-3.5 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedProductIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(prod.id);
                                else next.delete(prod.id);
                                return next;
                              });
                            }}
                            className="mt-1 accent-indigo-600"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-950 dark:text-white">{prod.name}</span>
                              {prod.pricing && (
                                <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                  {prod.pricing}
                                </span>
                              )}
                              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                                {prod.category.replace("_", " ")}
                              </span>
                              <ConfidenceBadge confidence={prod.confidence} />
                            </div>
                            {prod.description && (
                              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                                {prod.description}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              )}

              {/* Section 4: Brand Identity */}
              {reviewTab === "brand_identity" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                        Verified CSS Brand Colors
                      </h4>
                    </div>
                    {(webIntel?.brandIdentity?.colors || []).length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        No explicit semantic CSS brand color variables were declared on the website.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2.5">
                        {(webIntel?.brandIdentity?.colors || []).map((c, idx) => (
                          <div
                            key={`${c.hex}_${idx}`}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
                          >
                            <span
                              className="w-5 h-5 rounded border border-slate-300 dark:border-zinc-700 shrink-0"
                              style={{ backgroundColor: c.hex }}
                            />
                            <div className="text-[11px]">
                              <div className="font-mono font-bold text-slate-900 dark:text-white">{c.hex}</div>
                              <div className="text-slate-500 dark:text-zinc-400 capitalize">{c.role}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                        Detected Typography
                      </h4>
                      {(webIntel?.brandIdentity?.primaryFonts || []).length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-zinc-400">No custom web fonts detected.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            ...(webIntel?.brandIdentity?.primaryFonts || []),
                            ...(webIntel?.brandIdentity?.secondaryFonts || [])
                          ].map((font) => (
                            <span
                              key={font}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200"
                            >
                              {font}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 p-4 space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-zinc-200">
                        Logo &amp; Favicon Assets
                      </h4>
                      <div className="flex items-center gap-3 flex-wrap">
                        {webIntel?.brandIdentity?.faviconUrl && isSafeHttpUrl(webIntel.brandIdentity.faviconUrl) && (
                          <img
                            src={webIntel.brandIdentity.faviconUrl}
                            alt="Site favicon"
                            className="w-8 h-8 rounded object-contain border border-slate-200 dark:border-zinc-700 bg-white p-1"
                          />
                        )}
                        {(webIntel?.brandIdentity?.logoUrls || [])
                          .filter((url) => isSafeHttpUrl(url))
                          .slice(0, 2)
                          .map((url) => (
                            <img
                              key={url}
                              src={url}
                              alt="Discovered brand logo"
                              className="h-9 max-w-[140px] rounded object-contain border border-slate-200 dark:border-zinc-700 bg-white p-1"
                            />
                          ))}
                        {(!webIntel?.brandIdentity?.faviconUrl || !isSafeHttpUrl(webIntel.brandIdentity.faviconUrl)) &&
                          (webIntel?.brandIdentity?.logoUrls || []).filter((url) => isSafeHttpUrl(url)).length === 0 && (
                            <p className="text-xs text-slate-500 dark:text-zinc-400">No public logo assets detected.</p>
                          )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Section 5: Voice & Tone (Recommendations requiring approval) */}
              {reviewTab === "voice_tone" && (
                <div className="space-y-4">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={approveVoiceAndContent}
                      onChange={(e) => setApproveVoiceAndContent(e.target.checked)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <span className="text-xs text-amber-950 dark:text-amber-200">
                      <strong>Approve AI Voice Recommendations:</strong> Voice characteristics below are inferred recommendations derived from your{" "}
                      {socIntel ? "social profile and website" : "website"}. Keep checked to apply them to your Creator Context, or uncheck to keep your voice unchanged.
                    </span>
                  </label>

                  {[
                    {
                      path: "creatorProfile.writingVoice",
                      label: "Recommended Writing Voice & Tone",
                      field: socIntel?.writingVoice || webIntel?.brandVoice.writingTone
                    },
                    {
                      path: "creatorProfile.personality",
                      label: "Creator Personality",
                      field: socIntel?.personality || webIntel?.brandVoice.personality
                    },
                    {
                      path: "creatorProfile.communicationPreferences",
                      label: "Communication Style",
                      field: socIntel?.communicationStyle || webIntel?.brandVoice.communicationStyle
                    }
                  ].map((item) => (
                    <div key={item.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                          {item.label}
                        </label>
                        <div className="flex items-center gap-1">
                          <ConfidenceBadge confidence={item.field?.confidence || "ai_inferred"} />
                          <SourceBadge source={item.field?.sourceAttribution} />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={editableFields[item.path] || ""}
                        onChange={(e) => handleFieldEdit(item.path, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Section 6: Goals & Mission */}
              {reviewTab === "goals_mission" && (
                <div className="space-y-4">
                  {[
                    {
                      path: "businessProfile.mission",
                      label: "Mission Statement",
                      field: webIntel?.businessInformation.missionStatement
                    },
                    {
                      path: "businessProfile.vision",
                      label: "Vision Statement",
                      field: webIntel?.businessInformation.visionStatement
                    },
                    {
                      path: "businessProfile.positioning",
                      label: "Competitive Positioning",
                      field: webIntel?.marketingIntelligence.competitivePositioning
                    },
                    {
                      path: "businessProfile.competitiveAdvantages",
                      label: "Key Differentiators & USPs",
                      field:
                        webIntel?.marketingIntelligence.keyDifferentiators ||
                        webIntel?.marketingIntelligence.uniqueSellingPropositions
                    }
                  ].map((item) => (
                    <div key={item.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                          {item.label}
                        </label>
                        <ConfidenceBadge confidence={item.field?.confidence} />
                      </div>
                      <textarea
                        rows={2}
                        value={editableFields[item.path] || ""}
                        onChange={(e) => handleFieldEdit(item.path, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-slate-950 dark:text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Section 7: Social Profiles */}
              {reviewTab === "social_profiles" && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Discovered social profile links are stored strictly as reference links and never automatically connect OAuth permissions.
                  </p>
                  {socIntel && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 text-xs space-y-1">
                      <div className="font-bold text-emerald-900 dark:text-emerald-200">
                        Analyzed Social Source: {socIntel.platform.toUpperCase()} {socIntel.handle ? `(@${socIntel.handle})` : ""}
                      </div>
                      <div className="text-slate-600 dark:text-zinc-400">
                        Retrieval mode: <span className="font-mono">{socIntel.retrievalMode}</span> • Posts analyzed:{" "}
                        <span className="font-mono">{socIntel.postsAnalyzedCount}</span>
                      </div>
                    </div>
                  )}
                  {(webIntel?.socialPresence || []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      No additional social profile links were discovered on the website.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(webIntel?.socialPresence || [])
                        .filter((link) => isSafeHttpUrl(link.url))
                        .map((link) => (
                          <a
                            key={link.url}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-3 py-2.5 text-xs hover:border-indigo-400 transition"
                          >
                            <div className="min-w-0">
                              <div className="font-bold uppercase text-slate-900 dark:text-white">
                                {link.platform}
                              </div>
                              <div className="text-slate-500 dark:text-zinc-400 truncate">
                                {link.handle ? `@${link.handle}` : link.url}
                              </div>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </a>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Section 8: Content Intelligence */}
              {reviewTab === "content_intelligence" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    {
                      title: "Content Pillars",
                      items: webIntel?.contentIntelligence.contentPillars?.value || []
                    },
                    {
                      title: "Social Content Themes & Topics",
                      items: socIntel?.contentTopics?.value || socIntel?.educationalThemes?.value || []
                    },
                    {
                      title: "Storytelling Patterns",
                      items:
                        socIntel?.storytellingPatterns?.value ||
                        webIntel?.contentIntelligence.storytellingOpportunities?.value ||
                        []
                    },
                    {
                      title: "Audience Questions & Conversation Starters",
                      items: [
                        ...(webIntel?.contentIntelligence.audienceQuestions?.value || []),
                        ...(webIntel?.contentIntelligence.conversationStarters?.value || [])
                      ].slice(0, 6)
                    }
                  ].map((block) => (
                    <div
                      key={block.title}
                      className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900/50 p-3.5 space-y-2"
                    >
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">{block.title}</h4>
                      {block.items.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">Not enough source data yet.</p>
                      ) : (
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-zinc-300 list-disc pl-4">
                          {block.items.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                  {socIntel?.authorizedPerformancePatterns?.value && (
                    <div className="sm:col-span-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5 space-y-1">
                      <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                        Authorized Threads Performance Insights
                      </h4>
                      <p className="text-xs text-slate-700 dark:text-zinc-300">
                        {socIntel.authorizedPerformancePatterns.value}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/70 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          {mode === "input" && (
            <>
              <button
                type="button"
                onClick={handleSkipOnboarding}
                disabled={skipping || submitting}
                className="w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                {skipping ? "Skipping..." : "Skip for now"}
              </button>
              <button
                type="button"
                onClick={handleStartDiscovery}
                disabled={submitting || !canStartDiscovery}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{submitting ? "Analyzing your business…" : "Analyze My Business"}</span>
                {!submitting && <ArrowRight className="w-3.5 h-3.5" />}
              </button>
            </>
          )}

          {mode === "progress" && (
            <>
              <span role="status" className="text-xs text-slate-500 dark:text-zinc-400">
                {submitting ? "Waiting for the server to confirm analysis. " : ""}Keep this connection open during analysis. If interrupted, reopen Business Discovery to check its saved status.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-950 cursor-pointer"
              >
                Continue in Workspace
              </button>
            </>
          )}

          {mode === "review" && (
            <>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setMode("input")}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-analyze</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Review Later
                </button>
              </div>
              <button
                type="button"
                onClick={handleApproveReview}
                disabled={savingReview}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {savingReview ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{savingReview ? "Saving to Intelligence Hub..." : "Approve & Save to Intelligence Hub"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
