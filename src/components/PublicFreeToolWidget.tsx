import React, { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Copy,
  Check,
  Calendar,
  ArrowRight,
  Loader2,
  AlertCircle,
  RefreshCw,
  Scissors,
  AlignLeft,
  Hash,
  ListChecks
} from "lucide-react";
import { trackEvent } from "../utils/analytics";
import {
  THREADS_MAX_CHARS,
  analyzeThreadsCharacters,
  buildThreadsContentPlan,
  formatThreadsPost,
  saveGuestPreservedDrafts,
  splitIntoThreadsParts
} from "../utils/threadsToolUtils";

export type PublicFreeToolId =
  | "post-generator"
  | "hook-generator"
  | "bio-generator"
  | "reply-generator"
  | "ideas-generator"
  | "character-counter"
  | "post-formatter"
  | "thread-splitter"
  | "content-planner";

interface PublicFreeToolWidgetProps {
  toolId: PublicFreeToolId;
  onOpenAuth?: (mode: "signin" | "signup") => void;
  onNavigate?: (path: string) => void;
}

const EXAMPLE_PROMPTS: Record<string, Array<{ label: string; topic: string; audience?: string }>> = {
  "post-generator": [
    {
      label: "First digital product",
      topic: "Why your first digital product should solve one annoying problem instead of teaching everything you know",
      audience: "solo creators and coaches"
    },
    {
      label: "Staying consistent",
      topic: "How to stay consistent on Threads in 30 minutes a week while working a full-time job",
      audience: "busy creators and side-project founders"
    },
    {
      label: "Starting conversations",
      topic: "Why ending posts with 'Thoughts?' gets ignored and what to ask instead",
      audience: "Meta Threads creators"
    },
    {
      label: "Small business trust",
      topic: "Turning the top 5 questions customers ask by email into weekly Threads posts",
      audience: "small business owners"
    }
  ],
  "hook-generator": [
    {
      label: "Batching content",
      topic: "Batching a week of Threads posts on Sunday in 30 minutes"
    },
    {
      label: "First sale",
      topic: "Making your first digital product sale without a huge following"
    },
    {
      label: "Better AI writing",
      topic: "Why most AI social media posts sound robotic and how to fix them"
    }
  ],
  "bio-generator": [
    {
      label: "Creator / Educator",
      topic: "I help freelance designers price their services clearly and land steady retainers without cold pitching."
    },
    {
      label: "Small Business",
      topic: "Owner of a local coffee roastery sharing brewing tips, sourcing stories, and small-business lessons."
    },
    {
      label: "Indie Builder",
      topic: "Building simple productivity templates and sharing honest lessons on growing a one-person software business."
    }
  ],
  "reply-generator": [
    {
      label: "Creator asking about consistency",
      topic: "I keep starting strong on Threads for 4 days and then disappearing for two weeks. How do you actually stay consistent?"
    },
    {
      label: "Founder asking about pricing",
      topic: "Should my first digital workbook be $9 or $29? I have about 800 followers and zero sales so far."
    }
  ],
  "ideas-generator": [
    {
      label: "Personal Finance",
      topic: "Simple budgeting and debt payoff systems for young families"
    },
    {
      label: "Fitness Coach",
      topic: "20-minute home strength workouts for busy parents"
    },
    {
      label: "Creator Business",
      topic: "Growing on Threads and selling focused digital guides"
    }
  ]
};

const AI_TOOL_CONFIG: Record<
  "post-generator" | "hook-generator" | "bio-generator" | "reply-generator" | "ideas-generator",
  {
    mode: "post" | "hooks" | "bio" | "reply" | "ideas";
    heading: string;
    inputLabel: string;
    placeholder: string;
    buttonLabel: string;
    resultLabel: string;
  }
> = {
  "post-generator": {
    mode: "post",
    heading: "Try the Free Threads Post Generator",
    inputLabel: "What topic, lesson, or idea do you want to post about?",
    placeholder: "Example: Why posting daily fails when people still don't know what problem you solve...",
    buttonLabel: "Generate My Posts Free",
    resultLabel: "Your Personalized Threads Drafts"
  },
  "hook-generator": {
    mode: "hooks",
    heading: "Generate 5 Scroll-Stopping Threads Hooks",
    inputLabel: "Enter your post topic or core takeaway",
    placeholder: "Example: How to batch a week of Threads posts in 30 minutes...",
    buttonLabel: "Generate 5 Hooks Free",
    resultLabel: "5 Opening Hooks (Under 140 Characters)"
  },
  "bio-generator": {
    mode: "bio",
    heading: "Generate 3 Clear Meta Threads Bios",
    inputLabel: "Tell us who you help, what you share, or what you build",
    placeholder: "Example: I help solo founders turn client FAQs into digital products and consistent Threads posts...",
    buttonLabel: "Generate 3 Bios Free",
    resultLabel: "3 Meta Threads Bio Options (Under 150 Characters)"
  },
  "reply-generator": {
    mode: "reply",
    heading: "Generate 3 Natural Threads Replies",
    inputLabel: "Paste the Threads post you want to reply to",
    placeholder: "Paste the original post text here...",
    buttonLabel: "Generate 3 Replies Free",
    resultLabel: "3 Conversation-Starting Replies"
  },
  "ideas-generator": {
    mode: "ideas",
    heading: "Generate 6 Specific Threads Content Ideas",
    inputLabel: "What is your niche, expertise, or audience?",
    placeholder: "Example: Nutrition and meal prep for busy nurses working 12-hour shifts...",
    buttonLabel: "Generate 6 Ideas Free",
    resultLabel: "6 Ready-to-Write Threads Angles"
  }
};

export default function PublicFreeToolWidget({
  toolId,
  onOpenAuth,
  onNavigate
}: PublicFreeToolWidgetProps) {
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [tone, setTone] = useState("Conversational, practical, direct");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [remainingHourly, setRemainingHourly] = useState<number | null>(null);

  // Local deterministic tool state
  const [localInput, setLocalInput] = useState("");
  const [plannerNiche, setPlannerNiche] = useState("Digital products & creator systems");
  const [plannerAudience, setPlannerAudience] = useState("solo creators");
  const [plannerPostsPerWeek, setPlannerPostsPerWeek] = useState(5);
  const [plannerWeeks, setPlannerWeeks] = useState(1);

  useEffect(() => {
    trackEvent("tool_opened", {
      tool_id: toolId,
      page_path: typeof window !== "undefined" ? window.location.pathname : undefined
    });
  }, [toolId]);

  const handleCopy = (text: string, idx: number) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedIdx(idx);
    trackEvent("content_copied", { tool_id: toolId });
    setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1800);
  };

  const handleSaveAndRegister = (draftsToSave: string[]) => {
    const cleanDrafts = draftsToSave.map((c) => c.trim()).filter(Boolean);
    if (cleanDrafts.length > 0) {
      saveGuestPreservedDrafts(
        cleanDrafts.map((content, idx) => ({
          id: `guest_${Date.now()}_${idx}`,
          mode: toolId,
          topic: topic || plannerNiche || "Threads Draft",
          content,
          savedAt: new Date().toISOString()
        }))
      );
    }
    trackEvent("sign_up_started", { tool_id: toolId, method: "guest_handoff" });
    if (onOpenAuth) {
      onOpenAuth("signup");
    } else if (typeof window !== "undefined") {
      window.location.href = "/create?auth=signup";
    }
  };

  // ---------------------------------------------------------------------------
  // Deterministic Tool 1: Character Counter
  // ---------------------------------------------------------------------------
  if (toolId === "character-counter") {
    const stats = analyzeThreadsCharacters(localInput);
    return (
      <div className="rounded-3xl border border-purple-500/30 bg-zinc-950/90 p-5 sm:p-7 shadow-xl shadow-purple-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Hash className="h-4 w-4 text-purple-400" />
            <span>Live Meta Threads Character Counter</span>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              stats.isOverLimit
                ? "bg-red-500/15 text-red-300 border border-red-500/30"
                : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
            }`}
          >
            {stats.charCount} / {THREADS_MAX_CHARS} characters
          </span>
        </div>

        <label htmlFor="tw-char-counter-input" className="sr-only">
          Paste or type your Meta Threads post
        </label>
        <textarea
          id="tw-char-counter-input"
          rows={5}
          value={localInput}
          onChange={(e) => setLocalInput(e.target.value)}
          placeholder="Paste or type your Meta Threads post here to check the 500-character limit in real time..."
          className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
        />

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="text-lg font-extrabold text-white">{stats.remaining}</div>
            <div className="text-[11px] text-zinc-400">Remaining</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="text-lg font-extrabold text-white">{stats.wordCount}</div>
            <div className="text-[11px] text-zinc-400">Words</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="text-lg font-extrabold text-white">{stats.lineCount}</div>
            <div className="text-[11px] text-zinc-400">Lines</div>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
            <div className="text-lg font-extrabold text-white">{stats.estimatedParts}</div>
            <div className="text-[11px] text-zinc-400">Est. Thread Parts</div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!localInput.trim()}
            onClick={() => handleCopy(localInput, 0)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            {copiedIdx === 0 ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedIdx === 0 ? "Copied" : "Copy Text"}
          </button>
          {stats.isOverLimit && (
            <a
              href="/tools/threads-thread-splitter"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate("/tools/threads-thread-splitter");
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600/20 border border-purple-500/40 px-4 py-2 text-xs font-bold text-purple-200 hover:bg-purple-600/30"
            >
              <Scissors className="h-3.5 w-3.5" />
              Split into Multi-Part Thread
            </a>
          )}
          <button
            type="button"
            onClick={() => handleSaveAndRegister(localInput.trim() ? [localInput] : [])}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5" />
            Schedule Free in ThreadsWorks
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Deterministic Tool 2: Post Formatter
  // ---------------------------------------------------------------------------
  if (toolId === "post-formatter") {
    const formatted = formatThreadsPost(localInput);
    const stats = analyzeThreadsCharacters(formatted);
    return (
      <div className="rounded-3xl border border-purple-500/30 bg-zinc-950/90 p-5 sm:p-7 shadow-xl shadow-purple-950/20">
        <div className="flex items-center gap-2 text-sm font-bold text-white mb-4">
          <AlignLeft className="h-4 w-4 text-purple-400" />
          <span>Mobile-Friendly Meta Threads Post Formatter</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="tw-formatter-input" className="block text-xs font-semibold text-zinc-400 mb-2">
              Paste your draft paragraph
            </label>
            <textarea
              id="tw-formatter-input"
              rows={7}
              value={localInput}
              onChange={(e) => setLocalInput(e.target.value)}
              placeholder="Paste a dense paragraph here. We will isolate your opening hook and add clean mobile spacing automatically..."
              className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-400 mb-2">
              <span>Formatted Threads Preview</span>
              <span className={stats.isOverLimit ? "text-red-400" : "text-emerald-400"}>
                {stats.charCount}/{THREADS_MAX_CHARS} chars
              </span>
            </div>
            <div className="min-h-[178px] whitespace-pre-wrap rounded-2xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-sm text-zinc-100 leading-relaxed">
              {formatted || (
                <span className="text-zinc-500">
                  Your cleanly spaced Threads post will appear here instantly...
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!formatted}
            onClick={() => handleCopy(formatted, 0)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            {copiedIdx === 0 ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedIdx === 0 ? "Copied Formatted Post" : "Copy Formatted Post"}
          </button>
          <button
            type="button"
            onClick={() => handleSaveAndRegister(formatted ? [formatted] : [])}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5" />
            Save &amp; Schedule Free
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Deterministic Tool 3: Thread Splitter
  // ---------------------------------------------------------------------------
  if (toolId === "thread-splitter") {
    const parts = splitIntoThreadsParts(localInput, 480);
    return (
      <div className="rounded-3xl border border-purple-500/30 bg-zinc-950/90 p-5 sm:p-7 shadow-xl shadow-purple-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Scissors className="h-4 w-4 text-purple-400" />
            <span>Free Meta Threads Thread Splitter</span>
          </div>
          <span className="rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-300">
            {parts.length} {parts.length === 1 ? "part" : "parts"} (max 500 chars each)
          </span>
        </div>

        <label htmlFor="tw-splitter-input" className="sr-only">
          Paste long-form text to split into a Meta Threads thread
        </label>
        <textarea
          id="tw-splitter-input"
          rows={6}
          value={localInput}
          onChange={(e) => setLocalInput(e.target.value)}
          placeholder="Paste a newsletter excerpt, blog section, or long thought (500+ characters). We split it cleanly at sentence boundaries into numbered Threads parts..."
          className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
        />

        {parts.length > 0 && (
          <div className="mt-5 space-y-3">
            {parts.map((part, idx) => (
              <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
                <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                  <span className="font-bold text-purple-300">Part {idx + 1}</span>
                  <div className="flex items-center gap-3">
                    <span>{part.length}/500 chars</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(part, idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedIdx === idx ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-sm text-zinc-100 leading-relaxed">{part}</p>
              </div>
            ))}
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => handleSaveAndRegister(parts)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
              >
                <Calendar className="h-3.5 w-3.5" />
                Save &amp; Schedule This Thread Free
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Deterministic Tool 4: Content Planner & Calendar Builder
  // ---------------------------------------------------------------------------
  if (toolId === "content-planner") {
    const plan = useMemo(
      () =>
        buildThreadsContentPlan({
          niche: plannerNiche,
          audience: plannerAudience,
          postsPerWeek: plannerPostsPerWeek,
          weeks: plannerWeeks
        }),
      [plannerNiche, plannerAudience, plannerPostsPerWeek, plannerWeeks]
    );

    const exportMarkdown = plan
      .map((s) => `${s.dayLabel} [${s.goal} · ${s.format}]\n${s.promptIdea}`)
      .join("\n\n");

    return (
      <div id="free-generator-workspace" className="scroll-mt-24 rounded-3xl border border-purple-500/30 bg-zinc-950/90 p-5 sm:p-7 shadow-xl shadow-purple-950/20">
        <div className="flex items-center gap-2 text-sm font-bold text-white mb-4">
          <ListChecks className="h-4 w-4 text-purple-400" />
          <span>Interactive Threads Content Planner &amp; Calendar Builder</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-5">
          <div>
            <label htmlFor="tw-planner-niche" className="block text-xs font-semibold text-zinc-400 mb-1">
              Your Niche / Topic
            </label>
            <input
              id="tw-planner-niche"
              type="text"
              value={plannerNiche}
              onChange={(e) => setPlannerNiche(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="tw-planner-audience" className="block text-xs font-semibold text-zinc-400 mb-1">
              Ideal Audience
            </label>
            <input
              id="tw-planner-audience"
              type="text"
              value={plannerAudience}
              onChange={(e) => setPlannerAudience(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="tw-planner-freq" className="block text-xs font-semibold text-zinc-400 mb-1">
              Posts / Week
            </label>
            <select
              id="tw-planner-freq"
              value={plannerPostsPerWeek}
              onChange={(e) => setPlannerPostsPerWeek(Number(e.target.value))}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
            >
              <option value={3}>3 posts / week</option>
              <option value={5}>5 posts / week</option>
              <option value={7}>7 posts / week</option>
            </select>
          </div>
          <div>
            <label htmlFor="tw-planner-weeks" className="block text-xs font-semibold text-zinc-400 mb-1">
              Time Horizon
            </label>
            <select
              id="tw-planner-weeks"
              value={plannerWeeks}
              onChange={(e) => setPlannerWeeks(Number(e.target.value))}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-purple-500 focus:outline-none"
            >
              <option value={1}>1 Week ({plannerPostsPerWeek} posts)</option>
              <option value={2}>2 Weeks ({plannerPostsPerWeek * 2} posts)</option>
              <option value={4}>4 Weeks ({plannerPostsPerWeek * 4} posts)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
          {plan.map((slot, idx) => (
            <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5">
              <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
                <span className="font-bold text-white">{slot.dayLabel}</span>
                <span className="rounded-md bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 font-semibold text-purple-300">
                  {slot.goal}
                </span>
                <span className="text-zinc-400">{slot.format}</span>
              </div>
              <p className="text-sm text-zinc-300">{slot.promptIdea}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleCopy(exportMarkdown, 0)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 cursor-pointer"
          >
            {copiedIdx === 0 ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedIdx === 0 ? "Plan Copied" : "Copy Full Calendar Plan"}
          </button>
          <button
            type="button"
            onClick={() => handleSaveAndRegister(plan.slice(0, 7).map((s) => `${s.dayLabel}: ${s.promptIdea}`))}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {plan.length > 7 ? "Save first 7 ideas at signup" : `Save ${plan.length} ideas at signup`}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // AI-Powered Guest Tools (post, hooks, bio, reply, ideas)
  // ---------------------------------------------------------------------------
  const config = AI_TOOL_CONFIG[toolId];
  const examples = EXAMPLE_PROMPTS[toolId] || [];

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = topic.trim();
    if (trimmed.length < 4) {
      setError("Enter a topic, idea, or post (at least 4 characters) to generate.");
      return;
    }

    setLoading(true);
    setError(null);
    setRateLimited(false);
    trackEvent("generation_started", { tool_id: toolId, mode: config.mode });

    try {
      const resp = await fetch("/api/public/guest-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: config.mode,
          topic: trimmed,
          audience: audience.trim(),
          tone: tone.trim()
        })
      });
      const data: any = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        if (resp.status === 429) {
          setRateLimited(true);
        }
        trackEvent("generation_failed", {
          tool_id: toolId,
          mode: config.mode,
          error_category: resp.status === 429 ? "rate_limit" : "api_error"
        });
        setError(data?.error || "Could not generate content right now. Please try again.");
        return;
      }

      const items = Array.isArray(data?.items) ? data.items : [];
      setResults(items);
      if (typeof data?.remainingHourly === "number") {
        setRemainingHourly(data.remainingHourly);
      }
      trackEvent("generate_content", {
        tool_id: toolId,
        mode: config.mode,
        item_count: items.length
      });
    } catch {
      trackEvent("generation_failed", {
        tool_id: toolId,
        mode: config.mode,
        error_category: "network_error"
      });
      setError("Network error while reaching the AI writer. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      id="free-generator-workspace"
      className="rounded-3xl border border-purple-500/35 bg-zinc-950/95 p-5 sm:p-7 shadow-2xl shadow-purple-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-white">
          <Sparkles className="h-4 w-4 text-purple-400" />
          <span>{config.heading}</span>
        </div>
        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-300">
          No signup required
        </span>
      </div>

      <form onSubmit={handleGenerate} className="space-y-4">
        <div>
          <label htmlFor={`tw-input-${toolId}`} className="block text-xs font-semibold text-zinc-300 mb-1.5">
            {config.inputLabel}
          </label>
          <textarea
            id={`tw-input-${toolId}`}
            rows={3}
            maxLength={450}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={config.placeholder}
            className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
          />
        </div>

        {/* Example prompt chips */}
        {examples.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Try an example:
            </span>
            {examples.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setTopic(ex.topic);
                  if (ex.audience) setAudience(ex.audience);
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-purple-500/50 hover:text-white transition-colors cursor-pointer"
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`tw-audience-${toolId}`} className="block text-xs font-semibold text-zinc-400 mb-1">
              Target audience (optional)
            </label>
            <input
              id={`tw-audience-${toolId}`}
              type="text"
              maxLength={140}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="e.g., solo creators, coaches, small business owners"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor={`tw-tone-${toolId}`} className="block text-xs font-semibold text-zinc-400 mb-1">
              Voice &amp; tone (optional)
            </label>
            <input
              id={`tw-tone-${toolId}`}
              type="text"
              maxLength={100}
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              placeholder="e.g., direct, conversational, witty"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{error}</span>
            </div>
            {rateLimited && (
              <button
                type="button"
                onClick={() => handleSaveAndRegister(results)}
                className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
              >
                Create Free Account (15/mo)
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-purple-600 px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-purple-600/25 hover:bg-purple-500 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>{config.buttonLabel}</span>
              </>
            )}
          </button>

          <span className="text-xs text-zinc-400">
            Free account unlocks 15 generated posts/month + 5 scheduled Threads posts/day.
            {remainingHourly !== null ? ` (${remainingHourly} guest runs left this hour)` : ""}
          </span>
        </div>
      </form>

      {/* Generated Results */}
      {results.length > 0 && (
        <div className="mt-6 border-t border-zinc-800 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-purple-300">
              {config.resultLabel}
            </h2>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleGenerate()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate
            </button>
          </div>

          <div className="space-y-4">
            {results.map((item, idx) => (
              <div key={idx} className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4">
                <div className="flex items-center justify-between gap-2 mb-2 text-xs text-zinc-400">
                  <span className="font-bold text-white">Option {idx + 1}</span>
                  <div className="flex items-center gap-2">
                    <span className={item.length > THREADS_MAX_CHARS ? "text-red-400" : "text-zinc-400"}>
                      {item.length}/{THREADS_MAX_CHARS} chars
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(item, idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedIdx === idx ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                <textarea
                  aria-label={`Edit generated option ${idx + 1}`}
                  rows={Math.max(3, Math.min(7, item.split("\n").length + 1))}
                  value={item}
                  onChange={(e) => {
                    const next = [...results];
                    next[idx] = e.target.value;
                    setResults(next);
                  }}
                  className="w-full rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-sm text-zinc-100 leading-relaxed focus:border-purple-500 focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Natural Registration & Scheduling Handoff */}
          <div className="mt-5 rounded-2xl border border-purple-500/30 bg-purple-950/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-white">
                Want to save these drafts and schedule them to Threads automatically?
              </p>
              <p className="mt-1 text-xs text-zinc-300">
                Create a free ThreadsWorks account to keep your generated drafts, get 15 free generated posts/month, and schedule up to 5 Threads posts/day. Start your 7-day Pro trial ($7/month after trial) when you need unlimited generation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSaveAndRegister(results)}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <Calendar className="h-3.5 w-3.5" />
              Save &amp; Schedule Free
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
