import React, { useState, useRef } from "react";
import {
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Target,
  Trash2,
  AlertCircle
} from "lucide-react";
import { auth } from "../firebase";
import { withDiscoveryRequestDeadline } from "../services/discoveryRequestRecovery";
import type { UserProfile } from "../types";

export interface TheMessengerProps {
  profile: UserProfile | null;
  subscriptionStatus?: string;
  /** Optional dependency injection for automated tests */
  requestResponder?: (payload: MessengerRequestPayload, signal: AbortSignal) => Promise<MessengerApiResponse>;
  /** Optional clipboard override for automated tests */
  copyText?: (text: string) => Promise<void>;
}

export interface MessengerRequestPayload {
  conversation: string;
  mode: "respond" | "improve";
  tone: MessengerTone;
  goal: MessengerGoal;
  objective: string;
  previousResponse?: string;
}

export interface MessengerApiResponse {
  success?: boolean;
  result?: MessengerResult;
  error?: string;
}

export type MessengerTone = "natural" | "warm" | "professional" | "playful" | "direct";
export type MessengerGoal = "answer" | "continue" | "qualify" | "recommend" | "sell" | "boundary";

export interface MessengerResult {
  inputType: string;
  primaryObjective: string;
  suggestedResponse: string;
  relationshipState: string;
  evidence: string[];
  inferences: string[];
  unknowns: string[];
  strengths: string[];
  weaknesses: string[];
  buyingReadiness: "Low" | "Medium" | "High" | "Unknown" | string;
  trustAssessment: string;
  primaryConstraint: string;
  primaryOpportunity: string;
  commercialRisk: string;
  recommendedNextAction: string;
  strategicRationale: string;
  futureDirection: string;
}

const TONE_OPTIONS: Array<{ value: MessengerTone; label: string }> = [
  { value: "natural", label: "Natural" },
  { value: "warm", label: "Warm" },
  { value: "professional", label: "Professional" },
  { value: "playful", label: "Playful" },
  { value: "direct", label: "Direct" }
];

const GOAL_OPTIONS: Array<{ value: MessengerGoal; label: string }> = [
  { value: "answer", label: "Answer Question" },
  { value: "continue", label: "Continue Conversation" },
  { value: "qualify", label: "Qualify Interest" },
  { value: "recommend", label: "Recommend Resource" },
  { value: "sell", label: "Make an Offer / Sell" },
  { value: "boundary", label: "Set a Boundary" }
];

async function copyToClipboardWithFallback(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to legacy textarea selection copy for mobile webviews
    }
  }
  if (typeof document !== "undefined") {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
    document.body.removeChild(helper);
    if (ok) return;
  }
  throw new Error("Could not access clipboard. Select the response and copy it manually.");
}

export default function TheMessenger({
  profile: _profile,
  subscriptionStatus: _subscriptionStatus,
  requestResponder,
  copyText
}: TheMessengerProps) {
  const [conversationText, setConversationText] = useState("");
  const [lastSubmittedText, setLastSubmittedText] = useState("");
  const [tone, setTone] = useState<MessengerTone>("natural");
  const [goal, setGoal] = useState<MessengerGoal>("continue");
  const [contextNote, setContextNote] = useState("");
  const [refinementNote, setRefinementNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [result, setResult] = useState<MessengerResult | null>(null);
  const [editableResponse, setEditableResponse] = useState("");
  const [copied, setCopied] = useState(false);
  const [isAnalysisExpanded, setIsAnalysisExpanded] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultCardRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const defaultRequestResponder = async (
    payload: MessengerRequestPayload,
    signal: AbortSignal
  ): Promise<MessengerApiResponse> => {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in to use The Messenger.");

    const sendOnce = async (forceRefresh: boolean) => {
      const token = await user.getIdToken(forceRefresh);
      if (signal.aborted || auth.currentUser?.uid !== user.uid) {
        throw new Error("Session changed. Please sign in again.");
      }
      return fetch("/api/messenger", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify(payload)
      });
    };

    let response = await sendOnce(false);
    if (response.status === 401) {
      response = await sendOnce(true);
    }

    const data = (await response.json().catch(() => null)) as MessengerApiResponse | null;
    if (!response.ok) {
      throw new Error(data?.error || `Messenger request failed (${response.status}).`);
    }
    return data || {};
  };

  const handleGenerate = async (isRegenerate = false) => {
    if (inFlight.current) return;

    const sourceText = isRegenerate
      ? (conversationText.trim() || lastSubmittedText.trim())
      : conversationText.trim();

    if (!sourceText) {
      setError("Paste an incoming DM, message, or email first.");
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setError(null);
    setCopyError(null);

    const payload: MessengerRequestPayload = {
      conversation: sourceText,
      mode: isRegenerate ? "improve" : "respond",
      tone,
      goal,
      objective: [
        `Tone: ${tone}`,
        `Goal: ${goal}`,
        contextNote.trim(),
        isRegenerate ? (refinementNote.trim() || "Write a distinct natural alternative.") : ""
      ]
        .filter(Boolean)
        .join(" | "),
      previousResponse: isRegenerate ? (editableResponse || result?.suggestedResponse) : undefined
    };

    try {
      const caller = requestResponder || defaultRequestResponder;
      const res = await withDiscoveryRequestDeadline((signal) => caller(payload, signal), 30_000);

      const generatedText =
        typeof res?.result?.suggestedResponse === "string" ? res.result.suggestedResponse.trim() : "";

      if (res?.success && res.result && generatedText) {
        setResult(res.result);
        setEditableResponse(generatedText);
        setLastSubmittedText(sourceText);
        setCopied(false);
        if (isRegenerate) setRefinementNote("");
        setTimeout(() => {
          resultCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        }, 50);
      } else {
        throw new Error(res?.error || "Received an empty response. Your pasted message is preserved—please try again.");
      }
    } catch (err: any) {
      const msg =
        err?.name === "AbortError" || /timed out|timeout/i.test(String(err?.message || ""))
          ? "Response timed out. Your pasted message is preserved—please try again."
          : err?.message || "Unable to generate a response right now. Your pasted message is preserved—please try again.";
      setError(msg);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    const textToCopy = editableResponse.trim();
    if (!textToCopy) return;
    setCopyError(null);
    try {
      if (copyText) {
        await copyText(textToCopy);
      } else {
        await copyToClipboardWithFallback(textToCopy);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err: any) {
      setCopyError(err?.message || "Could not copy automatically. Select the text and copy manually.");
    }
  };

  const handleClear = () => {
    setConversationText("");
    setLastSubmittedText("");
    setContextNote("");
    setRefinementNote("");
    setResult(null);
    setEditableResponse("");
    setError(null);
    setCopyError(null);
    setCopied(false);
    setIsAnalysisExpanded(false);
    textareaRef.current?.focus();
  };

  const readinessColor = (readiness?: string) => {
    switch (readiness) {
      case "High":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "Medium":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      case "Low":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
      default:
        return "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20";
    }
  };

  const hasContentToClear = Boolean(conversationText || result || contextNote || error);

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-20 animate-fade-in">
      {/* Header Banner */}
      <div className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 shadow-sm">
        <div className="flex items-start sm:items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-md">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-text-primary tracking-tight">
                Messenger &amp; DM Responder
              </h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Paste any incoming DM, Threads message, Instagram message, or email. Get a natural reply ready to copy and send—no account connection required.
              </p>
            </div>
          </div>
          {hasContentToClear && (
            <button
              type="button"
              id="messenger-clear-btn"
              disabled={loading}
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-bg-card-hover transition cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Start Over</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Responsive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Paste Input & Simple Controls */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-5 shadow-sm space-y-4">
            <label
              htmlFor="messenger-conversation-input"
              className="block text-xs font-bold text-text-primary uppercase tracking-wider"
            >
              Paste Incoming Message or DM
            </label>

            <textarea
              id="messenger-conversation-input"
              ref={textareaRef}
              rows={7}
              maxLength={20000}
              value={conversationText}
              disabled={loading}
              onChange={(e) => {
                setConversationText(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Paste the incoming DM, Messenger thread, Instagram message, Threads reply, or email you want to answer..."
              className="w-full rounded-xl border border-border-primary bg-bg-app p-3.5 text-sm text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-y leading-relaxed font-sans"
            />

            {/* Simple Optional Tone & Goal Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="messenger-tone-select"
                  className="block text-[11px] font-bold text-text-secondary uppercase tracking-wider mb-1"
                >
                  Tone
                </label>
                <select
                  id="messenger-tone-select"
                  value={tone}
                  disabled={loading}
                  onChange={(e) => setTone(e.target.value as MessengerTone)}
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {TONE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="messenger-goal-select"
                  className="block text-[11px] font-bold text-text-secondary uppercase tracking-wider mb-1"
                >
                  Goal
                </label>
                <select
                  id="messenger-goal-select"
                  value={goal}
                  disabled={loading}
                  onChange={(e) => setGoal(e.target.value as MessengerGoal)}
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  {GOAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <input
              id="messenger-context-note"
              type="text"
              maxLength={400}
              value={contextNote}
              disabled={loading}
              onChange={(e) => setContextNote(e.target.value)}
              placeholder="Optional note (e.g. they asked about my coaching or digital workbook)"
              className="w-full rounded-xl border border-border-primary bg-bg-app px-3.5 py-2.5 text-xs text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />

            {error && (
              <div
                role="alert"
                id="messenger-error-alert"
                className="flex items-start gap-2 rounded-xl bg-red-500/10 border border-red-500/25 p-3 text-xs text-red-600 dark:text-red-400"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-text-secondary">
                {conversationText.length > 0 ? `${conversationText.length} characters` : "Works with any platform"}
              </span>
              <button
                type="button"
                id="messenger-generate-btn"
                disabled={loading || !conversationText.trim()}
                onClick={() => void handleGenerate(false)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-5 py-3 text-sm transition shadow-md shadow-purple-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Generating Response...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Response</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Editable Response Card & Optional Intelligence */}
        <div ref={resultCardRef} className="lg:col-span-6 space-y-4">
          {!result && !loading && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-6 sm:p-8 text-center space-y-3 shadow-sm flex flex-col items-center justify-center min-h-[280px]">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400">
                <Target className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text-primary">Your Reply Will Appear Here</h3>
                <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                  Paste any message on the left and tap Generate Response. You can edit the reply right here and copy it in one tap.
                </p>
              </div>
            </div>
          )}

          {loading && (
            <div
              id="messenger-loading-card"
              className="rounded-2xl border border-border-primary bg-bg-card p-6 sm:p-8 text-center space-y-3 shadow-sm flex flex-col items-center justify-center min-h-[280px]"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 animate-pulse">
                <RefreshCw className="h-6 w-6 animate-spin" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text-primary">Crafting Your Natural Reply...</h3>
                <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                  Reading the message, matching your voice, and preparing a clear copy-ready response.
                </p>
              </div>
            </div>
          )}

          {result && !loading && (
            <div
              id="messenger-response-card"
              className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-5 shadow-lg space-y-4 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-600 to-indigo-600" />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-purple-500/10 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                    {result.inputType || "Suggested Reply"}
                  </span>
                  {result.buyingReadiness && (
                    <span className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${readinessColor(result.buyingReadiness)}`}>
                      Readiness: {result.buyingReadiness}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  id="messenger-copy-btn"
                  disabled={!editableResponse.trim()}
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-2 text-xs transition cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? "Copied!" : "Copy Response"}</span>
                </button>
              </div>

              {/* Editable Response Textarea */}
              <div>
                <label
                  htmlFor="messenger-response-output"
                  className="block text-[11px] font-bold text-text-secondary uppercase tracking-wider mb-1.5"
                >
                  Review &amp; Edit Before Sending
                </label>
                <textarea
                  id="messenger-response-output"
                  rows={6}
                  value={editableResponse}
                  onChange={(e) => {
                    setEditableResponse(e.target.value);
                    setCopied(false);
                  }}
                  className="w-full rounded-xl border border-border-primary bg-bg-app p-3.5 text-sm font-medium text-text-primary leading-relaxed focus:outline-none focus:ring-2 focus:ring-purple-500 resize-y font-sans"
                />
                {copyError && (
                  <p role="alert" className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                    {copyError}
                  </p>
                )}
              </div>

              {/* Quick Regenerate / Refine Bar */}
              <div className="space-y-2 pt-1 border-t border-border-primary">
                <input
                  id="messenger-refinement-input"
                  type="text"
                  maxLength={300}
                  value={refinementNote}
                  onChange={(e) => setRefinementNote(e.target.value)}
                  placeholder="Optional tweak (e.g. shorter, warmer, ask a follow-up question)"
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3 py-2 text-xs text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id="messenger-regenerate-btn"
                    disabled={loading}
                    onClick={() => void handleGenerate(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app hover:bg-bg-card-hover px-3.5 py-2 text-xs font-bold text-text-primary transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{refinementNote.trim() ? "Refine Response" : "Regenerate"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-primary bg-bg-app hover:bg-bg-card-hover px-3.5 py-2 text-xs font-semibold text-text-secondary hover:text-text-primary transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              {/* Optional Collapsible Conversation Context */}
              {(result.recommendedNextAction || result.strategicRationale) && (
                <div className="pt-2 border-t border-border-primary">
                  <button
                    type="button"
                    onClick={() => setIsAnalysisExpanded(!isAnalysisExpanded)}
                    className="w-full flex items-center justify-between text-xs font-bold text-text-primary hover:text-purple-600 transition cursor-pointer py-1"
                  >
                    <span className="flex items-center gap-1.5">
                      <Lightbulb className="h-3.5 w-3.5 text-purple-500" />
                      <span>Why This Reply &amp; Next Step</span>
                    </span>
                    {isAnalysisExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>

                  {isAnalysisExpanded && (
                    <div className="mt-3 space-y-2.5 pt-2 text-xs text-text-secondary border-t border-border-primary">
                      {result.recommendedNextAction && (
                        <div>
                          <span className="font-bold text-text-primary">Recommended Next Step: </span>
                          <span>{result.recommendedNextAction}</span>
                        </div>
                      )}
                      {result.strategicRationale && (
                        <div>
                          <span className="font-bold text-text-primary">Why This Works: </span>
                          <span>{result.strategicRationale}</span>
                        </div>
                      )}
                      {result.evidence && result.evidence.length > 0 && (
                        <div>
                          <span className="font-bold text-text-primary block mb-1">Observed Signals:</span>
                          <ul className="list-disc list-inside space-y-0.5">
                            {result.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
