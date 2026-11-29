import React, { useState, useRef } from "react";
import { MessageSquare, Sparkles, Copy, Check, RefreshCw, ChevronDown, ChevronUp, Send, ShieldCheck, HelpCircle, ArrowRight, Lightbulb, AlertTriangle, Target, Users } from "lucide-react";
import { auth } from "../firebase";
import { withDiscoveryRequestDeadline } from "../services/discoveryRequestRecovery";
import type { UserProfile } from "../types";

interface TheMessengerProps {
  profile: UserProfile | null;
  subscriptionStatus?: string;
}

interface MessengerResult {
  inputType: string;
  primaryObjective: string;
  suggestedResponse: string;
  relationshipState: string;
  evidence: string[];
  inferences: string[];
  unknowns: string[];
  strengths: string[];
  weaknesses: string[];
  buyingReadiness: "Low" | "Medium" | "High" | "Unknown";
  trustAssessment: string;
  primaryConstraint: string;
  primaryOpportunity: string;
  commercialRisk: string;
  recommendedNextAction: string;
  strategicRationale: string;
  futureDirection: string;
}

export default function TheMessenger({ profile, subscriptionStatus }: TheMessengerProps) {
  const [conversationText, setConversationText] = useState("");
  const [contextNote, setContextNote] = useState("");
  const [platform, setPlatform] = useState("Threads / DM");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MessengerResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [isAnalysisExpanded, setIsAnalysisExpanded] = useState(false);
  const [refinementNote, setRefinementNote] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);

  const handleGenerate = async (overrideText?: string) => {
    if (inFlight.current) return;
    const textToSubmit = overrideText !== undefined ? overrideText : conversationText;
    if (!textToSubmit.trim()) {
      setError("Please paste a conversation, direct message, or customer inquiry.");
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Sign in to use The Messenger.");
      const res = await withDiscoveryRequestDeadline(async signal => {
        const request = async (refresh: boolean) => {
          const token = await user.getIdToken(refresh);
          if (signal.aborted || auth.currentUser?.uid !== user.uid) throw new Error("Session changed. Sign in again.");
          return fetch("/api/messenger", {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({
              conversation: textToSubmit, mode: overrideText !== undefined ? "improve" : "respond",
              objective: [platform, contextNote, refinementNote].filter(Boolean).join(" | "),
              previousResponse: overrideText !== undefined ? result?.suggestedResponse : undefined
            })
          });
        };
        let response = await request(false);
        if (response.status === 401) response = await request(true);
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || `Messenger request failed (${response.status}).`);
        return data;
      }, 30_000);
      if (auth.currentUser?.uid !== user.uid) return;
      if (res?.success && typeof res.result?.suggestedResponse === "string" && res.result.suggestedResponse.trim()) {
        setResult(res.result);
        if (overrideText === undefined) {
          setConversationText(""); // Clear input on success as per spec
          setRefinementNote("");
        }
      } else {
        throw new Error(res?.error || "Failed to generate response");
      }
    } catch (err: any) {
      console.error("Messenger generation error:", err);
      setError(err?.message || "Failed to generate communication response. Please try again.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!result?.suggestedResponse) return;
    navigator.clipboard.writeText(result.suggestedResponse);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const readinessColor = (readiness?: string) => {
    switch (readiness) {
      case "High": return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "Medium": return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      case "Low": return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
      default: return "bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/20";
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16 animate-fade-in">
      {/* Header Banner */}
      <div className="rounded-2xl border border-border-primary bg-bg-card p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-md">
              <MessageSquare className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-text-primary tracking-tight">The Messenger</h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Know what to say, why to say it, and what to do next. Powered by The Sales Communicator.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 border border-purple-500/20 px-3 py-1 text-xs font-semibold text-purple-700 dark:text-purple-300">
              <Sparkles className="h-3.5 w-3.5" />
              14 Intelligence Frameworks Coordinated
            </span>
          </div>
        </div>
      </div>

      {/* Input Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-border-primary bg-bg-card p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-primary uppercase tracking-wider">
                Conversation, DM or Customer Inquiry
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="rounded-lg border border-border-primary bg-bg-app px-2.5 py-1 text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="Threads / DM">Threads DM</option>
                  <option value="Email">Email</option>
                  <option value="Instagram">Instagram</option>
                  <option value="LinkedIn">LinkedIn</option>
                  <option value="Sales Inquiry">Sales Inquiry</option>
                  <option value="Objection">Objection Handling</option>
                  <option value="Partnership">Partnership Proposal</option>
                </select>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              rows={7}
              value={conversationText}
              onChange={(e) => setConversationText(e.target.value)}
              placeholder="Paste conversation history, direct messages, email threads, customer questions, or objection details here..."
              className="w-full rounded-xl border border-border-primary bg-bg-app p-4 text-sm text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500 resize-y leading-relaxed font-sans"
            />

            <div className="space-y-2">
              <input
                type="text"
                value={contextNote}
                onChange={(e) => setContextNote(e.target.value)}
                placeholder="Optional background note (e.g. they asked about pricing for consulting)"
                className="w-full rounded-xl border border-border-primary bg-bg-app px-3.5 py-2 text-xs text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />

              {result && (
                <input
                  type="text"
                  value={refinementNote}
                  onChange={(e) => setRefinementNote(e.target.value)}
                  placeholder="Optional refinement instruction (e.g. make it shorter, warmer, or more direct)"
                  className="w-full rounded-xl border border-border-primary bg-bg-app px-3.5 py-2 text-xs text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-text-secondary">
                Analyzes relationship state, buying readiness, and optimal response.
              </span>
              <button
                type="button"
                disabled={loading || !conversationText.trim()}
                onClick={() => handleGenerate()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-5 py-2.5 text-xs transition shadow-md shadow-purple-500/20 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Analyzing & Reasoning...</span>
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

        {/* Output & Strategic Summary Panel */}
        <div className="lg:col-span-5 space-y-4">
          {!result && !loading && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-8 text-center space-y-4 shadow-sm flex flex-col items-center justify-center min-h-[360px]">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400">
                <Target className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text-primary">Ready for Conversation Input</h3>
                <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                  Paste any customer message, sales inquiry, or partnership email above to determine the optimal strategic response.
                </p>
              </div>
            </div>
          )}

          {loading && (
            <div className="rounded-2xl border border-border-primary bg-bg-card p-8 text-center space-y-4 shadow-sm flex flex-col items-center justify-center min-h-[360px]">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 animate-pulse">
                <RefreshCw className="h-7 w-7 animate-spin" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-text-primary">Running Sales Communicator AI</h3>
                <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                  Evaluating 14 intelligence frameworks, relationship state, buying readiness, and communication leverage...
                </p>
              </div>
            </div>
          )}

          {result && !loading && (
            <div className="space-y-4">
              {/* Primary Generated Response Card */}
              <div className="rounded-2xl border border-border-primary bg-bg-card p-5 shadow-lg space-y-4 relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-600 to-indigo-600" />
                
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-purple-500/10 px-2.5 py-0.5 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                      {result.inputType || "Response"}
                    </span>
                    <span className={`rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${readinessColor(result.buyingReadiness)}`}>
                      Readiness: {result.buyingReadiness}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold px-3.5 py-1.5 text-xs transition cursor-pointer shadow-sm active:scale-95"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copied!" : "Copy Response"}</span>
                  </button>
                </div>

                <div className="rounded-xl border border-border-primary bg-bg-app p-4">
                  <p className="text-sm font-medium text-text-primary leading-relaxed whitespace-pre-wrap font-sans">
                    {result.suggestedResponse}
                  </p>
                </div>

                {/* Concise Summary Section */}
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="rounded-xl border border-border-primary bg-bg-app p-3 space-y-1">
                    <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block">Relationship Stage</span>
                    <span className="font-semibold text-text-primary block truncate">{result.relationshipState}</span>
                  </div>
                  <div className="rounded-xl border border-border-primary bg-bg-app p-3 space-y-1">
                    <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block">Recommended Action</span>
                    <span className="font-semibold text-purple-600 dark:text-purple-400 block truncate">{result.recommendedNextAction}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-border-primary bg-bg-app p-3 space-y-1">
                  <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider block">Primary Opportunity</span>
                  <span className="text-xs text-text-primary font-medium block">{result.primaryOpportunity}</span>
                </div>

                {/* Collapsible Strategic Analysis Section */}
                <div className="pt-2 border-t border-border-primary">
                  <button
                    type="button"
                    onClick={() => setIsAnalysisExpanded(!isAnalysisExpanded)}
                    className="w-full flex items-center justify-between text-xs font-bold text-text-primary hover:text-purple-600 transition cursor-pointer py-1"
                  >
                    <span className="flex items-center gap-1.5">
                      <Lightbulb className="h-3.5 w-3.5 text-purple-500" />
                      <span>Strategic Analysis & Framework Breakdown</span>
                    </span>
                    {isAnalysisExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>

                  {isAnalysisExpanded && (
                    <div className="mt-3 space-y-3 pt-2 text-xs text-text-secondary border-t border-border-primary animate-fade-in">
                      <div className="space-y-1">
                        <span className="font-bold text-text-primary">Strategic Rationale:</span>
                        <p className="leading-relaxed">{result.strategicRationale}</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="rounded-lg border border-border-primary bg-bg-card p-2.5 space-y-1">
                          <span className="font-bold text-text-primary block">Primary Constraint:</span>
                          <p>{result.primaryConstraint}</p>
                        </div>
                        <div className="rounded-lg border border-border-primary bg-bg-card p-2.5 space-y-1">
                          <span className="font-bold text-text-primary block">Commercial Risk:</span>
                          <p>{result.commercialRisk}</p>
                        </div>
                      </div>

                      {result.evidence && result.evidence.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <span className="font-bold text-text-primary block">Observed Evidence:</span>
                          <ul className="list-disc list-inside space-y-0.5 pl-1">
                            {result.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="space-y-1 pt-1">
                        <span className="font-bold text-text-primary block">Future Direction:</span>
                        <p className="leading-relaxed">{result.futureDirection}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
