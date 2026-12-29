import React, { useState, useRef, useEffect } from "react";
import {
  MessageSquare,
  X,
  Send,
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  LifeBuoy,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  type AskThreadsWorksResponse,
  DEMO_SIGNUP_HANDOFF_KEY,
  isAskThreadsWorksEnabled,
} from "../../../shared/customerExperienceTypes";
import { auth } from "../../firebase";
import { trackCxEvent } from "../../utils/customerExperienceAnalytics";

interface AskThreadsWorksWidgetProps {
  currentPath: string;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
}

interface ChatTurn {
  id: string;
  role: "assistant" | "user";
  text: string;
  response?: AskThreadsWorksResponse;
}

const DEFAULT_QUICK_ACTIONS = [
  "Create my first post",
  "Plan my week",
  "Grow my audience",
  "Explore applications",
  "Fix a problem",
  "Billing and subscriptions",
  "Contact support",
];

export const AskThreadsWorksWidget: React.FC<AskThreadsWorksWidgetProps> = ({
  currentPath,
  isAuthenticated,
  onNavigate,
  onOpenAuth,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [ticketEmail, setTicketEmail] = useState(auth.currentUser?.email || "");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketStatusMsg, setTicketStatusMsg] = useState("");
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi, I'm Ask ThreadsWorks.\n\nI'm your AI assistant for creating content, growing your audience, and getting support.\n\nWhat would you like to accomplish today?",
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, loading, open]);

  if (!isAskThreadsWorksEnabled()) return null;

  const handleOpen = () => {
    setOpen(true);
    trackCxEvent("assistant_opened", { route: currentPath, authenticated: isAuthenticated });
  };

  const submitMessage = async (rawText: string) => {
    const message = rawText.trim();
    if (!message || loading) return;

    setTurns((prev) => [...prev, { id: `u_${Date.now()}`, role: "user", text: message }]);
    setInput("");
    setLoading(true);
    trackCxEvent("assistant_message_submitted", { route: currentPath, authenticated: isAuthenticated });

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // continue without token
        }
      }

      const res = await fetch("/api/cx/assistant/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ message, currentPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Ask ThreadsWorks is temporarily unavailable.");
      }

      const replyData = data as AskThreadsWorksResponse;
      if (replyData.demoPosts?.length) {
        trackCxEvent("assistant_demo_generated", { authenticated: isAuthenticated });
      }

      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          text: replyData.reply,
          response: replyData,
        },
      ]);
    } catch (err: any) {
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          text:
            err?.message ||
            "I couldn't reach the assistant right now. You can browse our guides or submit a support ticket.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleActionClick = (action: AskThreadsWorksResponse["actions"][number], turn?: ChatTurn) => {
    if (action.type === "create_ticket") {
      setShowTicketForm(true);
      trackCxEvent("assistant_escalation_requested", { authenticated: isAuthenticated });
      return;
    }
    if (action.type === "signup_handoff") {
      if (turn?.response?.demoPosts?.length) {
        try {
          localStorage.setItem(
            DEMO_SIGNUP_HANDOFF_KEY,
            JSON.stringify({
              savedAt: Date.now(),
              posts: turn.response.demoPosts,
            })
          );
        } catch {
          // ignore storage errors
        }
      }
      trackCxEvent("assistant_signup_started", { route: currentPath });
      if (onOpenAuth) onOpenAuth("signup");
      else onNavigate("/?auth=signup");
      setOpen(false);
      return;
    }
    if (action.route) {
      trackCxEvent("assistant_tool_opened", { route: action.route });
      onNavigate(action.route);
      setOpen(false);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingTicket(true);
    setTicketStatusMsg("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch("/api/cx/support/tickets", {
        method: "POST",
        headers,
        body: JSON.stringify({
          contactEmail: ticketEmail || auth.currentUser?.email || "",
          subject: ticketSubject,
          description: ticketDescription,
          relevantPage: currentPath,
          aiIssueSummary: turns
            .filter((t) => t.role === "user")
            .slice(-3)
            .map((t) => t.text)
            .join(" | "),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not submit ticket.");
      trackCxEvent("support_ticket_created", { authenticated: isAuthenticated });
      setTicketStatusMsg(`Ticket ${data.ticket?.ticketNumber} submitted! You can track updates in Support.`);
      setTicketSubject("");
      setTicketDescription("");
    } catch (err: any) {
      setTicketStatusMsg(err?.message || "Could not submit ticket.");
    } finally {
      setSubmittingTicket(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={handleOpen}
          aria-label="Open Ask ThreadsWorks AI Assistant"
          data-testid="ask-threadsworks-launcher"
          className="fixed right-4 bottom-20 md:bottom-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-[#635BFF] via-[#8B5CF6] to-[#3B82F6] text-white text-xs sm:text-sm font-bold shadow-lg shadow-indigo-500/25 hover:opacity-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Ask ThreadsWorks</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Ask ThreadsWorks AI Assistant"
          data-testid="ask-threadsworks-panel"
          className={`fixed z-50 flex flex-col bg-bg-card border border-border-primary shadow-2xl overflow-hidden transition-all ${
            expanded
              ? "inset-3 sm:inset-6 rounded-2xl"
              : "inset-x-2 bottom-20 md:inset-x-auto md:right-5 md:bottom-5 md:w-[400px] h-[72vh] max-h-[620px] rounded-2xl"
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border-primary bg-gradient-to-r from-[#635BFF]/10 via-[#8B5CF6]/10 to-[#3B82F6]/10">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-text-primary truncate">Ask ThreadsWorks</div>
                <div className="text-[10px] font-medium text-text-muted">AI Assistant • Content, Growth & Support</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                aria-label={expanded ? "Restore panel size" : "Expand assistant workspace"}
                className="hidden md:inline-flex p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Ask ThreadsWorks"
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-sm">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col ${turn.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 whitespace-pre-wrap leading-relaxed text-xs sm:text-sm ${
                    turn.role === "user"
                      ? "bg-[#635BFF] text-white"
                      : "bg-bg-secondary/70 border border-border-primary text-text-primary"
                  }`}
                >
                  {turn.text}
                </div>

                {/* Onboarding Steps */}
                {turn.response?.onboardingStep && (
                  <div className="mt-2 w-full rounded-xl border border-border-primary bg-bg-secondary/40 p-3 space-y-1.5 text-xs">
                    <div className="font-bold text-text-primary">{turn.response.onboardingStep.objective}</div>
                    {turn.response.onboardingStep.steps.map((s, idx) => (
                      <div key={idx} className="text-text-secondary">
                        {s}
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive Demo Posts */}
                {turn.response?.demoPosts && turn.response.demoPosts.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {turn.response.demoPosts.map((demo) => (
                      <div
                        key={demo.id}
                        className="rounded-xl border border-border-primary bg-bg-card p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-primary">
                            {demo.angle}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(demo.text);
                              setCopiedId(demo.id);
                              window.setTimeout(() => setCopiedId(""), 1500);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-muted hover:text-text-primary"
                          >
                            {copiedId === demo.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            {copiedId === demo.id ? "Copied" : "Copy"}
                          </button>
                        </div>
                        <p className="text-xs text-text-primary whitespace-pre-wrap leading-relaxed">
                          {demo.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Buttons */}
                {turn.response?.actions && turn.response.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {turn.response.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleActionClick(act, turn)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-primary/35 bg-brand-primary/10 text-brand-primary hover:bg-brand-primary/20 text-[11px] font-bold transition-colors"
                      >
                        <span>{act.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {turns.length === 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {DEFAULT_QUICK_ACTIONS.map((qa) => (
                  <button
                    key={qa}
                    type="button"
                    onClick={() => submitMessage(qa)}
                    className="px-2.5 py-1.5 rounded-full border border-border-primary bg-bg-secondary/50 hover:border-brand-primary text-[11px] font-semibold text-text-secondary hover:text-text-primary transition-colors"
                  >
                    {qa}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="text-xs text-text-muted animate-pulse">Ask ThreadsWorks is thinking...</div>
            )}

            {/* Inline Confirmed Support Ticket Form */}
            {showTicketForm && (
              <form
                onSubmit={handleSubmitTicket}
                className="rounded-xl border border-border-primary bg-bg-secondary/50 p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-primary inline-flex items-center gap-1.5">
                    <LifeBuoy className="w-3.5 h-3.5 text-brand-primary" />
                    Review & Submit Support Ticket
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTicketForm(false)}
                    className="text-text-muted hover:text-text-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="email"
                  required
                  placeholder="Your email address"
                  value={ticketEmail}
                  onChange={(e) => setTicketEmail(e.target.value)}
                  className="w-full rounded-lg border border-border-primary bg-bg-input px-2.5 py-1.5 text-xs text-text-primary"
                />
                <input
                  type="text"
                  required
                  placeholder="Short summary of the issue"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  className="w-full rounded-lg border border-border-primary bg-bg-input px-2.5 py-1.5 text-xs text-text-primary"
                />
                <textarea
                  required
                  rows={3}
                  placeholder="Describe what happened so our team can help..."
                  value={ticketDescription}
                  onChange={(e) => setTicketDescription(e.target.value)}
                  className="w-full rounded-lg border border-border-primary bg-bg-input px-2.5 py-1.5 text-xs text-text-primary"
                />
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="w-full py-2 rounded-lg bg-brand-primary text-white font-bold text-xs disabled:opacity-50"
                >
                  {submittingTicket ? "Submitting..." : "Confirm & Submit Support Ticket"}
                </button>
                {ticketStatusMsg && <p className="text-[11px] text-emerald-500 font-medium">{ticketStatusMsg}</p>}
              </form>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitMessage(input);
            }}
            className="flex items-center gap-2 p-3 border-t border-border-primary bg-bg-card"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about ThreadsWorks..."
              maxLength={1500}
              className="flex-1 rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-brand-primary text-white disabled:opacity-40 hover:opacity-95 transition-opacity"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
};

export default AskThreadsWorksWidget;
