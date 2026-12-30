import React, { useEffect, useState } from "react";
import { LifeBuoy, Send, ShieldCheck, CheckCircle2, Star, RefreshCw } from "lucide-react";
import type {
  SupportDashboardMetrics,
  SupportTicket,
  SupportTicketCategory,
} from "../../../shared/customerExperienceTypes";
import { auth } from "../../firebase";
import { trackCxEvent } from "../../utils/customerExperienceAnalytics";

interface SupportPortalViewProps {
  mode?: "customer" | "admin";
  onNavigate: (path: string) => void;
}

export const SupportPortalView: React.FC<SupportPortalViewProps> = ({
  mode = "customer",
  onNavigate,
}) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [metrics, setMetrics] = useState<SupportDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<SupportTicketCategory>("technical");
  const [contactEmail, setContactEmail] = useState(auth.currentUser?.email || "");
  const [submitting, setSubmitting] = useState(false);
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});

  const fetchTickets = async () => {
    setLoading(true);
    setError("");
    try {
      const headers: Record<string, string> = {};
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const endpoint =
        mode === "admin" ? "/api/cx/admin/support/dashboard" : "/api/cx/support/tickets";
      const res = await fetch(endpoint, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Unable to load support tickets.");
      setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      if (data.metrics) setMetrics(data.metrics);
    } catch (err: any) {
      setError(err?.message || "Unable to load support tickets.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [mode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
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
          contactEmail: contactEmail || auth.currentUser?.email || "",
          subject,
          description,
          category,
          relevantPage: "/support",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not create support ticket.");
      trackCxEvent("support_ticket_created", { category });
      setSubject("");
      setDescription("");
      await fetchTickets();
    } catch (err: any) {
      setError(err?.message || "Could not create support ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (ticketId: string, resolveTicket = false) => {
    const body = (replyByTicket[ticketId] || "").trim();
    if (!body) return;
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const endpoint =
        mode === "admin"
          ? `/api/cx/admin/support/tickets/${ticketId}/reply`
          : `/api/cx/support/tickets/${ticketId}/reply`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          body,
          ...(mode === "admin" && resolveTicket ? { status: "resolved", resolution: body } : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data?.error || "Reply failed.");
      }
      setReplyByTicket((prev) => ({ ...prev, [ticketId]: "" }));
      await fetchTickets();
    } catch (err: any) {
      setError(err?.message || "Could not send reply.");
    }
  };

  const handleRate = async (ticketId: string, rating: number) => {
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      await fetch(`/api/cx/support/tickets/${ticketId}/rate`, {
        method: "POST",
        headers,
        body: JSON.stringify({ rating }),
      });
      trackCxEvent("support_feedback_submitted", { rating });
      await fetchTickets();
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {mode === "admin" ? (
            <ShieldCheck className="w-6 h-6 text-brand-primary" />
          ) : (
            <LifeBuoy className="w-6 h-6 text-brand-primary" />
          )}
          <div>
            <h1 className="text-2xl font-extrabold text-text-primary">
              {mode === "admin" ? "Administrator Support Center" : "ThreadsWorks Support"}
            </h1>
            <p className="text-xs text-text-secondary">
              {mode === "admin"
                ? "Manage customer tickets, review diagnostics, and publish verified knowledge."
                : "Submit a support ticket, track responses, and review troubleshooting history."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchTickets}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary text-xs font-semibold text-text-secondary hover:text-text-primary"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/workspace")}
            className="px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold"
          >
            Back to Workspace
          </button>
        </div>
      </div>

      {mode === "admin" && metrics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Tickets", value: metrics.totalTickets },
            { label: "New / Open", value: metrics.newTickets + metrics.openTickets },
            { label: "Critical", value: metrics.criticalTickets },
            { label: "Resolved", value: metrics.resolvedTickets },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-border-primary bg-bg-card p-3.5"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                {card.label}
              </div>
              <div className="mt-1 text-2xl font-extrabold text-text-primary">{card.value}</div>
            </div>
          ))}
        </div>
      )}

      {mode === "customer" && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-text-primary">Create a Support Ticket</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="email"
              required
              placeholder="Contact email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
              className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
            >
              <option value="account">Account & Sign-In</option>
              <option value="threads_connection">Threads Connection</option>
              <option value="content_generation">Content Generation</option>
              <option value="publishing_scheduling">Publishing & Scheduling</option>
              <option value="billing">Billing & Subscriptions</option>
              <option value="application_support">Application Support</option>
              <option value="technical">Technical Issue</option>
              <option value="feedback">Feedback / Request</option>
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <textarea
            required
            rows={4}
            placeholder="Describe what happened, what you expected, and any steps you already tried..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? "Submitting..." : "Submit Support Ticket"}
          </button>
        </form>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-text-secondary">Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <div className="rounded-2xl border border-border-primary bg-bg-card p-6 text-center text-sm text-text-secondary">
            No support tickets yet.
          </div>
        ) : (
          tickets.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-mono font-bold text-brand-primary mr-2">
                    {t.ticketNumber}
                  </span>
                  <span className="text-sm font-bold text-text-primary">{t.subject}</span>
                </div>
                <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-bg-secondary border border-border-primary text-text-secondary">
                  {t.status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="text-xs text-text-secondary whitespace-pre-wrap">{t.description}</p>

              {t.replies.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border-primary">
                  {t.replies.map((r) => (
                    <div
                      key={r.id}
                      className={`rounded-xl p-3 text-xs ${
                        r.authorType === "admin"
                          ? "bg-brand-primary/10 border border-brand-primary/25"
                          : "bg-bg-secondary/60 border border-border-primary"
                      }`}
                    >
                      <div className="font-bold text-text-primary mb-1">
                        {r.authorLabel} {r.isInternalNote ? "(Internal Note)" : ""}
                      </div>
                      <div className="text-text-secondary whitespace-pre-wrap">{r.body}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <input
                  type="text"
                  placeholder={mode === "admin" ? "Write administrator reply..." : "Add a follow-up message..."}
                  value={replyByTicket[t.id] || ""}
                  onChange={(e) =>
                    setReplyByTicket((prev) => ({ ...prev, [t.id]: e.target.value }))
                  }
                  className="flex-1 min-w-[200px] rounded-lg border border-border-primary bg-bg-input px-3 py-1.5 text-xs text-text-primary"
                />
                <button
                  type="button"
                  onClick={() => handleReply(t.id, false)}
                  className="px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold"
                >
                  Reply
                </button>
                {mode === "admin" && t.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => handleReply(t.id, true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Reply & Resolve
                  </button>
                )}
                {mode === "customer" && t.status === "resolved" && !t.customerRating && (
                  <div className="flex items-center gap-1 text-xs text-text-muted">
                    <span>Rate:</span>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => handleRate(t.id, star)}
                        aria-label={`Rate ${star} stars`}
                        className="p-0.5 text-amber-400 hover:scale-110"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default SupportPortalView;
