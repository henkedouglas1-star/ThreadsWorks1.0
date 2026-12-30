import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FileText,
  Sparkles,
  Plus,
  Search,
  Save,
  Eye,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Calendar,
  Copy,
  Check,
  RefreshCw,
  Archive,
  Globe,
  RotateCcw,
  Trash2,
  Send,
  History,
  Clock,
  ShieldCheck,
  ArrowUp,
  ArrowDown,
  Headphones
} from "lucide-react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import { useContentPersistence } from "../context/ContentPersistenceContext";
import PublicBlogArticlePage from "./PublicBlogArticlePage";
import {
  ARTICLE_TO_AUDIO_HANDOFF_KEY,
  type ArticleToAudioHandoffPayload,
  type AudioEpisodeProject
} from "../types/articleToAudio";
import type {
  ArticleContentBlock,
  ArticleQualityWarning,
  ArticleRepurposeOutput,
  ArticleSearchIntent,
  ArticleStatus,
  ArticleType,
  SeoArticle
} from "../types/articleStudio";

export interface ArticleGeneratorViewProps {
  profile: UserProfile | null;
  onNavigateToTab?: (tab: string) => void;
}

type StudioStage = "brief" | "edit" | "review" | "preview" | "publish" | "repurpose";

const ARTICLE_TYPE_OPTIONS: Array<{ value: ArticleType; label: string }> = [
  { value: "evergreen_guide", label: "Evergreen Guide" },
  { value: "how_to", label: "How-To Article" },
  { value: "product_solution", label: "Product / Solution Page" },
  { value: "feature_education", label: "Feature Education" },
  { value: "threads_growth_guide", label: "Threads Growth Guide" },
  { value: "threads_content_ideas", label: "Threads Content Ideas" },
  { value: "use_case", label: "Use-Case Article" }
];

const SEARCH_INTENT_OPTIONS: Array<{ value: ArticleSearchIntent; label: string }> = [
  { value: "informational", label: "Informational (Learn / How-To)" },
  { value: "commercial", label: "Commercial (Compare / Evaluate)" },
  { value: "transactional", label: "Transactional (Try Tool / Buy)" },
  { value: "navigational", label: "Navigational (Brand / Feature)" }
];

const STATUS_BADGE: Record<ArticleStatus, string> = {
  draft: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  review: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  scheduled: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  published: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  unpublished: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  archived: "bg-red-500/15 text-red-300 border-red-500/30"
};

async function articleApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Article Generator.");
  const token = await user.getIdToken();
  const res = await fetch(`/api/article-studio${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export default function ArticleGeneratorView({
  profile: _profile,
  onNavigateToTab
}: ArticleGeneratorViewProps) {
  const { setActiveIdea, setStrategicCreatorRequest } = useContentPersistence();

  const [articles, setArticles] = useState<SeoArticle[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeArticle, setActiveArticle] = useState<SeoArticle | null>(null);
  const [warnings, setWarnings] = useState<ArticleQualityWarning[]>([]);
  const [stage, setStage] = useState<StudioStage>("brief");

  // Library filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"updatedAt" | "createdAt" | "publishedAt">("updatedAt");

  // UI states
  const [loadingList, setLoadingList] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busyBlockIdx, setBusyBlockIdx] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [repurposing, setRepurposing] = useState(false);
  const [repurposed, setRepurposed] = useState<ArticleRepurposeOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [readyAudioEpisodes, setReadyAudioEpisodes] = useState<AudioEpisodeProject[]>([]);
  const [selectedAudioEpisodeId, setSelectedAudioEpisodeId] = useState<string>("");
  const [audioAttachBusy, setAudioAttachBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Brief inputs (when starting a new article or editing brief)
  const [briefKeyword, setBriefKeyword] = useState("");
  const [briefTitle, setBriefTitle] = useState("");
  const [briefIntent, setBriefIntent] = useState<ArticleSearchIntent>("informational");
  const [briefType, setBriefType] = useState<ArticleType>("evergreen_guide");
  const [briefAudience, setBriefAudience] = useState("Meta Threads creators and solo founders");
  const [briefProblem, setBriefProblem] = useState("");
  const [briefCta, setBriefCta] = useState("Generate My Posts Free on ThreadsWorks");
  const [briefFeature, setBriefFeature] = useState("/create");
  const [briefRelatedPages, setBriefRelatedPages] = useState("/create, /tools, /threads-scheduler");
  const [briefNotes, setBriefNotes] = useState("");
  const [briefTone, setBriefTone] = useState("Clear, practical, conversational, zero fluff");

  // Publishing controls
  const [scheduleInput, setScheduleInput] = useState("");
  const [confirmAction, setConfirmAction] = useState<null | "publish" | "unpublish" | "archive">(null);

  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ status: statusFilter, q: search, sort: sortBy }).toString();
      const data = await articleApiFetch<{ articles: SeoArticle[]; canPublish: boolean }>(`/articles?${qs}`);
      setArticles(data.articles || []);
      setCanPublish(Boolean(data.canPublish));
    } catch (err: any) {
      setError(err?.message || "Could not load article library.");
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter, search, sortBy]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const hydrateBriefFromArticle = (art: SeoArticle) => {
    setBriefKeyword(art.primaryKeyword || "");
    setBriefTitle(art.title || "");
    setBriefIntent(art.searchIntent || "informational");
    setBriefType(art.articleType || "evergreen_guide");
    setBriefAudience(art.targetAudience || "");
    setBriefProblem(art.mainProblem || "");
    setBriefCta(art.cta?.buttonLabel || "");
    setBriefFeature(art.relevantFeature || "/create");
    setBriefRelatedPages((art.internalLinks || []).map((l) => l.url).join(", "));
    setBriefNotes(art.sourceNotes || "");
    setBriefTone(art.tone || "");
    setScheduleInput(art.scheduledAt ? art.scheduledAt.slice(0, 16) : "");
  };

  const openArticle = async (id: string, nextStage?: StudioStage) => {
    setError(null);
    setNotice(null);
    try {
      const data = await articleApiFetch<{
        article: SeoArticle;
        warnings: ArticleQualityWarning[];
        canPublish: boolean;
      }>(`/articles/${encodeURIComponent(id)}`);
      setSelectedId(data.article.id);
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setCanPublish(Boolean(data.canPublish));
      setDirty(false);
      setRepurposed(null);
      hydrateBriefFromArticle(data.article);
      if (nextStage) setStage(nextStage);
    } catch (err: any) {
      setError(err?.message || "Could not open article.");
    }
  };

  const startNewArticle = () => {
    setSelectedId(null);
    setActiveArticle(null);
    setWarnings([]);
    setDirty(false);
    setRepurposed(null);
    setBriefKeyword("");
    setBriefTitle("");
    setBriefProblem("");
    setBriefNotes("");
    setStage("brief");
    setError(null);
    setNotice(null);
  };

  const saveArticleChanges = useCallback(
    async (articleToSave: SeoArticle, createSnapshot = true) => {
      setSaving(true);
      setError(null);
      try {
        const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
          `/articles/${encodeURIComponent(articleToSave.id)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              ...articleToSave,
              createVersionSnapshot: createSnapshot
            })
          }
        );
        setActiveArticle(data.article);
        setWarnings(data.warnings || []);
        setDirty(false);
        setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
        if (createSnapshot) setNotice("Draft saved.");
      } catch (err: any) {
        setError(err?.message || "Could not save draft.");
      } finally {
        setSaving(false);
      }
    },
    []
  );

  // Debounced autosave (3 seconds after editing)
  useEffect(() => {
    if (!dirty || !activeArticle) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      void saveArticleChanges(activeArticle, false);
    }, 3000);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [dirty, activeArticle, saveArticleChanges]);

  const updateField = <K extends keyof SeoArticle>(key: K, value: SeoArticle[K]) => {
    if (!activeArticle) return;
    setActiveArticle({ ...activeArticle, [key]: value });
    setDirty(true);
  };

  const handleGenerateDraft = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!briefKeyword.trim() || briefKeyword.trim().length < 3) {
      setError("Enter a target keyword or topic (at least 3 characters).");
      return;
    }
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>("/generate", {
        method: "POST",
        body: JSON.stringify({
          articleId: activeArticle?.id,
          primaryKeyword: briefKeyword.trim(),
          workingTitle: briefTitle.trim(),
          searchIntent: briefIntent,
          articleType: briefType,
          targetAudience: briefAudience.trim(),
          mainProblem: briefProblem.trim(),
          desiredCta: briefCta.trim(),
          relevantFeature: briefFeature.trim(),
          relatedInternalPages: briefRelatedPages
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          sourceNotes: briefNotes.trim(),
          tone: briefTone.trim()
        })
      });
      setSelectedId(data.article.id);
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setDirty(false);
      hydrateBriefFromArticle(data.article);
      setStage("edit");
      setNotice("AI draft generated and saved. Review and edit before publishing.");
      void loadLibrary();
    } catch (err: any) {
      setError(err?.message || "AI generation failed. Your existing draft has been preserved.");
    } finally {
      setGenerating(false);
    }
  };

  const handleImproveBlock = async (
    blockIndex: number,
    action: "regenerate" | "shorten" | "expand" | "clarify" | "tone" | "examples"
  ) => {
    if (!activeArticle) return;
    setBusyBlockIdx(blockIndex);
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/improve-section`,
        {
          method: "POST",
          body: JSON.stringify({ blockIndex, action })
        }
      );
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setDirty(false);
      setNotice(`Section updated (${action}).`);
    } catch (err: any) {
      setError(err?.message || "Could not improve section.");
    } finally {
      setBusyBlockIdx(null);
    }
  };

  const handleRegenerateMetadata = async () => {
    if (!activeArticle) return;
    setSaving(true);
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/regenerate-metadata`,
        { method: "POST" }
      );
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setDirty(false);
      setNotice("SEO title, meta description, excerpt, and slug refreshed.");
    } catch (err: any) {
      setError(err?.message || "Could not regenerate metadata.");
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
        `/articles/${encodeURIComponent(id)}/duplicate`,
        { method: "POST" }
      );
      setSelectedId(data.article.id);
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      hydrateBriefFromArticle(data.article);
      setStage("edit");
      setNotice("Article duplicated as a new draft.");
      void loadLibrary();
    } catch (err: any) {
      setError(err?.message || "Could not duplicate article.");
    }
  };

  const handleConfirmedLifecycleAction = async (action: "publish" | "unpublish" | "archive") => {
    if (!activeArticle) return;
    setPublishing(true);
    setError(null);
    setConfirmAction(null);
    try {
      if (dirty) {
        await saveArticleChanges(activeArticle, true);
      }
      const data = await articleApiFetch<{
        article: SeoArticle;
        publicUrl?: string;
        warnings?: ArticleQualityWarning[];
      }>(`/articles/${encodeURIComponent(activeArticle.id)}/${action}`, {
        method: "POST",
        body: JSON.stringify({ confirmed: true })
      });
      setActiveArticle(data.article);
      if (data.warnings) setWarnings(data.warnings);
      setDirty(false);
      setNotice(
        action === "publish"
          ? `Published live at ${data.publicUrl || `/blog/${data.article.slug}`} and added to sitemap.xml!`
          : action === "unpublish"
          ? "Article unpublished and removed from public blog & sitemap."
          : "Article archived."
      );
      void loadLibrary();
    } catch (err: any) {
      setError(err?.message || `Could not ${action} article.`);
    } finally {
      setPublishing(false);
    }
  };

  const handleSchedule = async () => {
    if (!activeArticle || !scheduleInput) {
      setError("Pick a publication date and time first.");
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      const iso = new Date(scheduleInput).toISOString();
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/schedule`,
        {
          method: "POST",
          body: JSON.stringify({ scheduledAt: iso })
        }
      );
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setNotice(`Scheduled to publish automatically on ${new Date(iso).toLocaleString()}.`);
      void loadLibrary();
    } catch (err: any) {
      setError(err?.message || "Could not schedule article.");
    } finally {
      setPublishing(false);
    }
  };

  const handleRestoreVersion = async (version: number) => {
    if (!activeArticle) return;
    setSaving(true);
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle; warnings: ArticleQualityWarning[] }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/restore-version`,
        {
          method: "POST",
          body: JSON.stringify({ version })
        }
      );
      setActiveArticle(data.article);
      setWarnings(data.warnings || []);
      setNotice(`Restored version v${version}.`);
    } catch (err: any) {
      setError(err?.message || "Could not restore version.");
    } finally {
      setSaving(false);
    }
  };

  const handleRepurpose = async () => {
    if (!activeArticle) return;
    setRepurposing(true);
    setError(null);
    try {
      const data = await articleApiFetch<{ repurposed: ArticleRepurposeOutput }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/repurpose`,
        { method: "POST" }
      );
      setRepurposed(data.repurposed);
      setStage("repurpose");
    } catch (err: any) {
      setError(err?.message || "Could not repurpose article to Threads.");
    } finally {
      setRepurposing(false);
    }
  };

  const copySnippet = (key: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const sendToContentEngine = (topicPrompt: string) => {
    setActiveIdea({
      id: `article_repurpose_${activeArticle?.id || Date.now()}`,
      title: activeArticle?.title || "Repurposed Article Post",
      originalIdea: topicPrompt
    } as any);
    setStrategicCreatorRequest(topicPrompt);
    if (onNavigateToTab) onNavigateToTab("engine");
  };

  const handleConvertToAudio = () => {
    if (!activeArticle) return;
    const contentLines: string[] = [];
    for (const blk of activeArticle.blocks || []) {
      if (blk.text) contentLines.push(blk.text);
      if (Array.isArray(blk.items) && blk.items.length > 0) {
        contentLines.push(blk.items.join("\n"));
      }
    }
    const payload: ArticleToAudioHandoffPayload = {
      articleId: activeArticle.id,
      slug: activeArticle.slug,
      title: activeArticle.title,
      content: contentLines.join("\n\n").trim() || activeArticle.excerpt || "",
      excerpt: activeArticle.excerpt,
      author: activeArticle.author,
      coverImageUrl: activeArticle.featuredImage,
      category: activeArticle.category,
      transferredAt: new Date().toISOString()
    };
    try {
      sessionStorage.setItem(ARTICLE_TO_AUDIO_HANDOFF_KEY, JSON.stringify(payload));
    } catch {
      // Non-fatal
    }
    if (onNavigateToTab) onNavigateToTab("article-to-audio");
  };

  useEffect(() => {
    if (stage !== "publish" || !activeArticle) return;
    let active = true;
    (async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const res = await fetch("/api/article-to-audio/episodes", {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (active && res.ok && Array.isArray(data.episodes)) {
          const ready = (data.episodes as AudioEpisodeProject[]).filter((e) => e.status === "ready");
          setReadyAudioEpisodes(ready);
          if (activeArticle.attachedAudio?.episodeId) {
            setSelectedAudioEpisodeId(activeArticle.attachedAudio.episodeId);
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      active = false;
    };
  }, [stage, activeArticle?.id]);

  const handleAttachAudio = async () => {
    if (!activeArticle || !selectedAudioEpisodeId) return;
    setAudioAttachBusy(true);
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/attach-audio`,
        {
          method: "POST",
          body: JSON.stringify({ episodeId: selectedAudioEpisodeId })
        }
      );
      setActiveArticle(data.article);
      setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
      setNotice('Audio attached! Readers will see "Listen to This Article" on the published page.');
    } catch (err: any) {
      setError(err?.message || "Could not attach audio recording.");
    } finally {
      setAudioAttachBusy(false);
    }
  };

  const handleDetachAudio = async () => {
    if (!activeArticle) return;
    setAudioAttachBusy(true);
    setError(null);
    try {
      const data = await articleApiFetch<{ article: SeoArticle }>(
        `/articles/${encodeURIComponent(activeArticle.id)}/attach-audio`,
        { method: "DELETE" }
      );
      setActiveArticle(data.article);
      setSelectedAudioEpisodeId("");
      setArticles((prev) => prev.map((a) => (a.id === data.article.id ? data.article : a)));
      setNotice("Detached audio recording from this article.");
    } catch (err: any) {
      setError(err?.message || "Could not detach audio recording.");
    } finally {
      setAudioAttachBusy(false);
    }
  };

  const addBlock = (type: ArticleContentBlock["type"]) => {
    if (!activeArticle) return;
    const newBlock: ArticleContentBlock =
      type === "heading"
        ? { id: `blk_${Date.now()}`, type: "heading", level: 2, text: "New Section Heading" }
        : type === "list"
        ? { id: `blk_${Date.now()}`, type: "list", ordered: false, items: ["First practical step", "Second practical step"] }
        : type === "quote"
        ? { id: `blk_${Date.now()}`, type: "quote", text: "Key takeaway quote..." }
        : type === "cta"
        ? { id: `blk_${Date.now()}`, type: "cta", heading: "Try ThreadsWorks Free", text: "Create and schedule Meta Threads posts in minutes.", buttonLabel: "Generate My Posts Free", buttonUrl: "/create" }
        : { id: `blk_${Date.now()}`, type: "paragraph", text: "" };
    updateField("blocks", [...activeArticle.blocks, newBlock]);
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    if (!activeArticle) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= activeArticle.blocks.length) return;
    const next = [...activeArticle.blocks];
    [next[idx], next[nextIdx]] = [next[nextIdx], next[idx]];
    updateField("blocks", next);
  };

  const errorCount = warnings.filter((w) => w.severity === "error").length;
  const warningCount = warnings.filter((w) => w.severity === "warning").length;

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-20 animate-fade-in">
      {/* Header */}
      <div className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white shadow-md">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-text-primary tracking-tight">
              Article Generator &amp; SEO Content Studio
            </h1>
            <p className="text-xs text-text-secondary mt-0.5">
              Generate, edit, validate, preview, publish, schedule, and repurpose SEO articles directly to threadsworks.com/blog — zero code changes required.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-primary bg-bg-app px-3 py-1 text-[11px] font-semibold text-text-secondary">
            <ShieldCheck className="h-3.5 w-3.5 text-purple-500" />
            {canPublish ? "Owner / Admin Publishing Enabled" : "Draft Mode (Owner Publishes Live)"}
          </span>
          <button
            type="button"
            onClick={startNewArticle}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Article</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Sidebar: Persistent Article Library */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="rounded-2xl border border-border-primary bg-bg-card p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-text-primary">
                Article Library ({articles.length})
              </h2>
              <select
                aria-label="Sort articles"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="rounded-lg border border-border-primary bg-bg-app px-2 py-1 text-[11px] text-text-primary"
              >
                <option value="updatedAt">Updated</option>
                <option value="createdAt">Created</option>
                <option value="publishedAt">Published</option>
              </select>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-text-secondary absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, keyword, slug..."
                className="w-full rounded-xl border border-border-primary bg-bg-app pl-8 pr-3 py-2 text-xs text-text-primary"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {["all", "draft", "review", "scheduled", "published", "unpublished", "archived"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold capitalize transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-purple-600 text-white"
                      : "bg-bg-app text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {loadingList && <p className="text-xs text-text-secondary py-4 text-center">Loading articles...</p>}
              {!loadingList && articles.length === 0 && (
                <p className="text-xs text-text-secondary py-6 text-center">
                  No articles yet. Enter a keyword in the Brief tab to generate your first SEO article.
                </p>
              )}
              {articles.map((art) => (
                <div
                  key={art.id}
                  onClick={() => void openArticle(art.id, "edit")}
                  className={`rounded-xl border p-3 cursor-pointer transition ${
                    selectedId === art.id
                      ? "border-purple-500 bg-purple-500/10"
                      : "border-border-primary bg-bg-app hover:border-purple-400/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[art.status]}`}>
                      {art.status}
                    </span>
                    <button
                      type="button"
                      title="Duplicate article"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDuplicate(art.id);
                      }}
                      className="text-[10px] font-semibold text-text-secondary hover:text-purple-400"
                    >
                      Duplicate
                    </button>
                  </div>
                  <div className="mt-1.5 text-xs font-bold text-text-primary line-clamp-2">{art.title}</div>
                  <div className="mt-1 text-[10px] text-text-secondary truncate">/blog/{art.slug}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Main Studio Workspace */}
        <section className="lg:col-span-8 space-y-4">
          {/* Stage Stepper */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border-primary bg-bg-card p-2">
            {(
              [
                ["brief", "1. Brief & Generate"],
                ["edit", "2. Edit Article"],
                ["review", `3. SEO Review${warnings.length ? ` (${warnings.length})` : ""}`],
                ["preview", "4. Preview"],
                ["publish", "5. Publish / Schedule"],
                ["repurpose", "6. Repurpose to Threads"]
              ] as Array<[StudioStage, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                disabled={key !== "brief" && !activeArticle}
                onClick={() => setStage(key)}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-40 ${
                  stage === key
                    ? "bg-purple-600 text-white shadow-sm"
                    : "text-text-secondary hover:text-text-primary hover:bg-bg-app"
                }`}
              >
                {label}
              </button>
            ))}

            {activeArticle && (
              <div className="ml-auto flex items-center gap-2 pr-1">
                {dirty && <span className="text-[10px] font-bold text-amber-500">Unsaved</span>}
                <button
                  type="button"
                  onClick={handleConvertToAudio}
                  className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-600/15 px-3 py-1.5 text-xs font-bold text-indigo-300 hover:bg-indigo-600/25 cursor-pointer"
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span>Convert to Audio</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveArticleChanges(activeArticle, true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-bold text-text-primary hover:bg-bg-card-hover cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? "Saving..." : "Save Draft"}</span>
                </button>
              </div>
            )}
          </div>

          {/* STAGE 1: BRIEF & AI GENERATION */}
          {stage === "brief" && (
            <form onSubmit={handleGenerateDraft} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4 shadow-sm">
              <h2 className="text-sm font-extrabold text-text-primary">Article Brief &amp; AI Draft Generation</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Target Keyword / Idea *</label>
                  <input
                    type="text"
                    required
                    value={briefKeyword}
                    onChange={(e) => setBriefKeyword(e.target.value)}
                    placeholder="e.g. how to grow a coaching business on threads"
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Working Title (optional)</label>
                  <input
                    type="text"
                    value={briefTitle}
                    onChange={(e) => setBriefTitle(e.target.value)}
                    placeholder="e.g. How to Get Coaching Clients From Meta Threads"
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Article Type</label>
                  <select
                    value={briefType}
                    onChange={(e) => setBriefType(e.target.value as ArticleType)}
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  >
                    {ARTICLE_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Search Intent</label>
                  <select
                    value={briefIntent}
                    onChange={(e) => setBriefIntent(e.target.value as ArticleSearchIntent)}
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  >
                    {SEARCH_INTENT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Target Audience</label>
                  <input
                    type="text"
                    value={briefAudience}
                    onChange={(e) => setBriefAudience(e.target.value)}
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Relevant ThreadsWorks Feature / Tool</label>
                  <input
                    type="text"
                    value={briefFeature}
                    onChange={(e) => setBriefFeature(e.target.value)}
                    placeholder="/create, /threads-scheduler, /tools"
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Desired CTA</label>
                  <input
                    type="text"
                    value={briefCta}
                    onChange={(e) => setBriefCta(e.target.value)}
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-text-secondary mb-1">Tone &amp; Writing Style</label>
                  <input
                    type="text"
                    value={briefTone}
                    onChange={(e) => setBriefTone(e.target.value)}
                    className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Main Problem Being Solved</label>
                <input
                  type="text"
                  value={briefProblem}
                  onChange={(e) => setBriefProblem(e.target.value)}
                  placeholder="What is the reader stuck on right now?"
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Related Internal Pages (comma-separated)</label>
                <input
                  type="text"
                  value={briefRelatedPages}
                  onChange={(e) => setBriefRelatedPages(e.target.value)}
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-1">Optional Notes or Source Material</label>
                <textarea
                  rows={3}
                  value={briefNotes}
                  onChange={(e) => setBriefNotes(e.target.value)}
                  placeholder="Paste any verified facts, notes, or outline bullets..."
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm text-text-primary"
                />
              </div>

              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 px-6 py-3 text-sm font-extrabold text-white shadow-md cursor-pointer disabled:opacity-50"
              >
                {generating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                <span>{generating ? "Generating Structured SEO Draft..." : activeArticle ? "Regenerate Full Draft" : "Generate SEO Article Draft"}</span>
              </button>
            </form>
          )}

          {/* STAGE 2: STRUCTURED BLOCK EDITOR */}
          {stage === "edit" && activeArticle && (
            <div className="space-y-4">
              {/* Metadata Card */}
              <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-text-primary">Title, Slug &amp; SEO Metadata</h2>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRegenerateMetadata()}
                    className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-bg-card-hover cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-purple-500" />
                    <span>Rewrite SEO Metadata</span>
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-text-secondary mb-1">Article Title (H1)</label>
                    <input
                      type="text"
                      value={activeArticle.title}
                      onChange={(e) => updateField("title", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-sm font-bold text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">URL Slug (/blog/...)</label>
                    <input
                      type="text"
                      value={activeArticle.slug}
                      onChange={(e) => updateField("slug", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs font-mono text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Primary Keyword</label>
                    <input
                      type="text"
                      value={activeArticle.primaryKeyword}
                      onChange={(e) => updateField("primaryKeyword", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">SEO Title ({activeArticle.seoTitle.length}/65)</label>
                    <input
                      type="text"
                      value={activeArticle.seoTitle}
                      onChange={(e) => updateField("seoTitle", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Author</label>
                    <input
                      type="text"
                      value={activeArticle.author}
                      onChange={(e) => updateField("author", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-text-secondary mb-1">Meta Description ({activeArticle.metaDescription.length}/160)</label>
                    <textarea
                      rows={2}
                      value={activeArticle.metaDescription}
                      onChange={(e) => updateField("metaDescription", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-text-secondary mb-1">Excerpt</label>
                    <textarea
                      rows={2}
                      value={activeArticle.excerpt}
                      onChange={(e) => updateField("excerpt", e.target.value)}
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Featured Image URL (optional)</label>
                    <input
                      type="text"
                      value={activeArticle.featuredImage || ""}
                      onChange={(e) => updateField("featuredImage", e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-text-secondary mb-1">Featured Image Alt Text</label>
                    <input
                      type="text"
                      value={activeArticle.imageAltText || ""}
                      onChange={(e) => updateField("imageAltText", e.target.value)}
                      placeholder="Describe the image clearly for accessibility"
                      className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary"
                    />
                  </div>
                </div>
              </div>

              {/* Structured Content Blocks */}
              <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-text-primary">Structured Article Body ({activeArticle.blocks.length} blocks)</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {(["heading", "paragraph", "list", "quote", "cta"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => addBlock(t)}
                        className="rounded-lg border border-border-primary bg-bg-app px-2.5 py-1 text-[11px] font-bold text-text-primary hover:bg-bg-card-hover cursor-pointer"
                      >
                        + {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {activeArticle.blocks.map((blk, idx) => (
                    <div key={blk.id} className="rounded-xl border border-border-primary bg-bg-app p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold uppercase text-purple-500">
                          {blk.type}{blk.type === "heading" ? ` H${blk.level || 2}` : ""}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {(["regenerate", "shorten", "expand", "clarify", "examples"] as const).map((act) => (
                            <button
                              key={act}
                              type="button"
                              disabled={busyBlockIdx === idx}
                              onClick={() => void handleImproveBlock(idx, act)}
                              className="rounded-md border border-border-primary bg-bg-card px-2 py-0.5 text-[10px] font-semibold text-text-secondary hover:text-purple-400 cursor-pointer disabled:opacity-40"
                            >
                              {busyBlockIdx === idx ? "..." : act}
                            </button>
                          ))}
                          <button type="button" onClick={() => moveBlock(idx, -1)} className="p-1 text-text-secondary hover:text-text-primary cursor-pointer" title="Move up">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => moveBlock(idx, 1)} className="p-1 text-text-secondary hover:text-text-primary cursor-pointer" title="Move down">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateField("blocks", activeArticle.blocks.filter((_, i) => i !== idx))}
                            className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                            title="Remove section"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {blk.type === "list" ? (
                        <textarea
                          rows={Math.max(3, (blk.items || []).length)}
                          value={(blk.items || []).join("\n")}
                          onChange={(e) => {
                            const next = [...activeArticle.blocks];
                            next[idx] = { ...blk, items: e.target.value.split("\n") };
                            updateField("blocks", next);
                          }}
                          placeholder="One list item per line"
                          className="w-full rounded-lg border border-border-primary bg-bg-card p-2.5 text-xs text-text-primary"
                        />
                      ) : (
                        <textarea
                          rows={blk.type === "heading" ? 1 : 3}
                          value={blk.text || ""}
                          onChange={(e) => {
                            const next = [...activeArticle.blocks];
                            next[idx] = { ...blk, text: e.target.value };
                            updateField("blocks", next);
                          }}
                          className="w-full rounded-lg border border-border-primary bg-bg-card p-2.5 text-xs text-text-primary"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Version History Restore */}
              {activeArticle.versions && activeArticle.versions.length > 0 && (
                <div className="rounded-2xl border border-border-primary bg-bg-card p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
                    <History className="h-4 w-4 text-purple-500" />
                    <span>Version History (Current: v{activeArticle.version})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeArticle.versions.slice(0, 5).map((v) => (
                      <button
                        key={v.version}
                        type="button"
                        onClick={() => void handleRestoreVersion(v.version)}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-app px-2.5 py-1 text-[11px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restore v{v.version}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STAGE 3: SEO & QUALITY REVIEW (NO ARBITRARY SCORE) */}
          {stage === "review" && activeArticle && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-text-primary">SEO &amp; Content Quality Review</h2>
                  <p className="text-xs text-text-secondary">
                    Practical pre-publication checks—no arbitrary numerical score.
                  </p>
                </div>
                <span className="text-xs font-bold text-text-secondary">
                  {errorCount} blocking issue{errorCount === 1 ? "" : "s"} · {warningCount} warning{warningCount === 1 ? "" : "s"}
                </span>
              </div>

              {warnings.length === 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>All SEO, metadata, link-integrity, and content-quality checks passed. Ready to preview and publish!</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {warnings.map((w, i) => (
                    <div
                      key={`${w.code}-${i}`}
                      className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
                        w.severity === "error"
                          ? "border-red-500/30 bg-red-500/10 text-red-500"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                      }`}
                    >
                      {w.severity === "error" ? (
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold">{w.code.replace(/_/g, " ")}</div>
                        <p className="mt-0.5">{w.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STAGE 4: LIVE PUBLIC PREVIEW */}
          {stage === "preview" && activeArticle && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-text-secondary px-1">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Eye className="h-4 w-4 text-purple-500" />
                  Live Public Preview ({activeArticle.canonicalUrl})
                </span>
                <span className="font-mono">{activeArticle.status.toUpperCase()}</span>
              </div>
              <PublicBlogArticlePage mode="article" article={activeArticle} embeddedPreview />
            </div>
          )}

          {/* STAGE 5: PUBLISH OR SCHEDULE */}
          {stage === "publish" && activeArticle && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-text-primary">Publishing &amp; Lifecycle Controls</h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Public URL: <span className="font-mono text-text-primary">https://threadsworks.com/blog/{activeArticle.slug}</span>
                  </p>
                </div>
                <span className={`rounded-md border px-2.5 py-1 text-xs font-bold uppercase ${STATUS_BADGE[activeArticle.status]}`}>
                  {activeArticle.status}
                </span>
              </div>

              {!canPublish && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-600 dark:text-amber-300">
                  Only the ThreadsWorks owner/admin can publish or schedule articles to the main domain. Your draft is saved and ready for owner review.
                </div>
              )}

              {/* Publish Now */}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!canPublish || publishing}
                  onClick={() => setConfirmAction("publish")}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-40"
                >
                  <Globe className="h-4 w-4" />
                  <span>{activeArticle.status === "published" ? "Update Live Article" : "Publish Now"}</span>
                </button>

                {activeArticle.status === "published" && (
                  <a
                    href={`/blog/${activeArticle.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app px-4 py-2.5 text-xs font-bold text-text-primary hover:bg-bg-card-hover"
                  >
                    <Eye className="h-4 w-4" />
                    <span>Open Live Page</span>
                  </a>
                )}

                {activeArticle.status === "published" && (
                  <button
                    type="button"
                    disabled={!canPublish || publishing}
                    onClick={() => setConfirmAction("unpublish")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-500 cursor-pointer disabled:opacity-40"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Unpublish</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canPublish || publishing}
                  onClick={() => setConfirmAction("archive")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-500 cursor-pointer disabled:opacity-40"
                >
                  <Archive className="h-4 w-4" />
                  <span>Archive</span>
                </button>
              </div>

              {/* Schedule Publication */}
              <div className="rounded-xl border border-border-primary bg-bg-app p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
                  <Clock className="h-4 w-4 text-purple-500" />
                  <span>Schedule Automatic Publication</span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="datetime-local"
                    value={scheduleInput}
                    disabled={!canPublish || publishing}
                    onChange={(e) => setScheduleInput(e.target.value)}
                    className="rounded-xl border border-border-primary bg-bg-card px-3 py-2 text-xs text-text-primary"
                  />
                  <button
                    type="button"
                    disabled={!canPublish || publishing || !scheduleInput}
                    onClick={() => void handleSchedule()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Schedule Publication</span>
                  </button>
                </div>
              </div>

              {/* Optional "Listen to This Article" Audio Attachment */}
              <div className="rounded-xl border border-border-primary bg-bg-app p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
                    <Headphones className="h-4 w-4 text-indigo-400" />
                    <span>Optional: &ldquo;Listen to This Article&rdquo; Audio Player</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleConvertToAudio}
                    className="text-xs font-semibold text-indigo-400 hover:underline cursor-pointer"
                  >
                    Create Audio in Studio →
                  </button>
                </div>
                <p className="text-[11px] text-text-secondary">
                  Recordings stay private by default. Explicitly attach a completed episode below to display an embedded audio player on the published article page.
                </p>
                {activeArticle.attachedAudio ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
                    <span className="text-emerald-300 font-semibold">
                      Attached: {activeArticle.attachedAudio.title} ({Math.round(activeArticle.attachedAudio.durationSeconds)}s)
                    </span>
                    <button
                      type="button"
                      disabled={audioAttachBusy}
                      onClick={() => void handleDetachAudio()}
                      className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Detach Audio
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedAudioEpisodeId}
                      onChange={(e) => setSelectedAudioEpisodeId(e.target.value)}
                      className="flex-1 min-w-[200px] rounded-xl border border-border-primary bg-bg-card px-3 py-2 text-xs text-text-primary"
                    >
                      <option value="">Select a completed audio recording...</option>
                      {readyAudioEpisodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.title} ({Math.round(ep.durationSeconds)}s)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedAudioEpisodeId || audioAttachBusy}
                      onClick={() => void handleAttachAudio()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                    >
                      Attach to Article
                    </button>
                  </div>
                )}
              </div>

              {/* Explicit Confirmation Box */}
              {confirmAction && (
                <div className="rounded-xl border border-purple-500/40 bg-purple-500/10 p-4 space-y-3">
                  <p className="text-xs font-bold text-text-primary">
                    Confirm: Are you sure you want to {confirmAction} &ldquo;{activeArticle.title}&rdquo;?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmedLifecycleAction(confirmAction)}
                      className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
                    >
                      Yes, {confirmAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="rounded-lg border border-border-primary bg-bg-card px-4 py-2 text-xs font-semibold text-text-secondary cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STAGE 6: REPURPOSE TO THREADS */}
          {stage === "repurpose" && activeArticle && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-text-primary">Repurpose Article to Meta Threads</h2>
                  <p className="text-xs text-text-secondary">
                    Convert this article into a Threads post series, short promo post, conversation starter, and weekly plan—then send directly into ThreadsWorks Content Engine or Calendar.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={repurposing}
                  onClick={() => void handleRepurpose()}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  {repurposing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span>{repurposing ? "Repurposing..." : "Repurpose to Threads"}</span>
                </button>
              </div>

              {repurposed && (
                <div className="space-y-4">
                  {/* Promo & Conversation Starter */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      { key: "promo", title: "Short Promotional Post", text: repurposed.promotionalPost },
                      { key: "convo", title: "Conversation Starter", text: repurposed.conversationStarter }
                    ].map((card) => (
                      <div key={card.key} className="rounded-xl border border-border-primary bg-bg-app p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-purple-500">{card.title}</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => copySnippet(card.key, card.text)}
                              className="inline-flex items-center gap-1 rounded-lg border border-border-primary bg-bg-card px-2 py-1 text-[11px] font-semibold text-text-primary cursor-pointer"
                            >
                              {copiedKey === card.key ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                              <span>{copiedKey === card.key ? "Copied" : "Copy"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => sendToContentEngine(card.text)}
                              className="rounded-lg bg-purple-600 px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                            >
                              Open in Writer
                            </button>
                          </div>
                        </div>
                        <p className="whitespace-pre-wrap text-xs text-text-primary leading-relaxed">{card.text}</p>
                      </div>
                    ))}
                  </div>

                  {/* Threads Series */}
                  <div className="rounded-xl border border-border-primary bg-bg-app p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-text-primary">Threads Post Series ({repurposed.threadSeries.length} parts)</span>
                      <button
                        type="button"
                        onClick={() => onNavigateToTab?.("calendar")}
                        className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Calendar className="h-3 w-3" />
                        <span>Open Calendar</span>
                      </button>
                    </div>
                    <div className="space-y-2">
                      {repurposed.threadSeries.map((post, idx) => (
                        <div key={idx} className="rounded-lg border border-border-primary bg-bg-card p-3 flex items-start justify-between gap-3">
                          <p className="whitespace-pre-wrap text-xs text-text-primary leading-relaxed">{post}</p>
                          <button
                            type="button"
                            onClick={() => copySnippet(`series-${idx}`, post)}
                            className="shrink-0 rounded-md border border-border-primary px-2 py-1 text-[10px] font-semibold text-text-secondary hover:text-text-primary cursor-pointer"
                          >
                            {copiedKey === `series-${idx}` ? "Copied" : "Copy"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Weekly Plan */}
                  {repurposed.weeklyPlan.length > 0 && (
                    <div className="rounded-xl border border-border-primary bg-bg-app p-4 space-y-2">
                      <span className="text-xs font-bold text-text-primary">Weekly Content Plan</span>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {repurposed.weeklyPlan.map((slot, idx) => (
                          <div key={idx} className="rounded-lg border border-border-primary bg-bg-card p-3 space-y-1">
                            <div className="text-[11px] font-bold text-purple-500">{slot.day} · {slot.angle}</div>
                            <p className="text-xs text-text-primary whitespace-pre-wrap">{slot.draft}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
