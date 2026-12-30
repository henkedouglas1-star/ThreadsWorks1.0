import CopyableResult from "../CopyableResult";
import React, { useEffect, useState } from "react";
import { Users, CheckCircle2, Calendar, Sparkles, AlertTriangle } from "lucide-react";
import { auth } from "../../firebase";

interface CollaborationSchedulerViewProps {
  onNavigate: (path: string) => void;
}

export const CollaborationSchedulerView: React.FC<CollaborationSchedulerViewProps> = ({
  onNavigate,
}) => {
  const [items, setItems] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [contentText, setContentText] = useState("");
  const [collaboratorUsername, setCollaboratorUsername] = useState("");
  const [collaborationType, setCollaborationType] = useState("coordinated_campaign");
  const [assistantPlan, setAssistantPlan] = useState<any>(null);
  const [error, setError] = useState("");

  const authHeaders = async () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  const load = async () => {
    const res = await fetch("/api/v1/collaboration/items", { headers: await authHeaders() });
    const data = await res.json();
    if (res.ok) setItems(data.items || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/v1/collaboration/items", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        title,
        contentText,
        collaboratorUsername,
        collaborationType,
        requiresApproval: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Could not create collaboration draft.");
    else {
      setTitle("");
      setContentText("");
      await load();
    }
  };

  const handleTransition = async (id: string, action: string) => {
    setError("");
    const res = await fetch(`/api/v1/collaboration/items/${id}/transition`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Action failed.");
    else await load();
  };

  const handleAssistant = async () => {
    setError("");
    const res = await fetch("/api/v1/collaboration/assistant", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        creatorNiche: title || "Meta Threads growth",
        collaboratorHandle: collaboratorUsername || "partner",
      }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "AI Collaboration Assistant unavailable.");
    else setAssistantPlan(data.plan);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="w-6 h-6 text-brand-primary" />
          <div>
            <h1 className="text-2xl font-extrabold text-text-primary">Collaboration Scheduling</h1>
            <p className="text-xs text-text-secondary">
              Prepare collaboration plans, record approvals and coordinate a manual publishing time. No external invitations or posts are sent here.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("/workspace")}
          className="px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold"
        >
          Back to Workspace
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">{error}</div>}

      <form onSubmit={handleCreate} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-text-primary">New Collaboration Draft</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Campaign / post title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <input
            type="text"
            required
            placeholder="Collaborator @username"
            value={collaboratorUsername}
            onChange={(e) => setCollaboratorUsername(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <select
            value={collaborationType}
            onChange={(e) => setCollaborationType(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          >
            <option value="coordinated_campaign">Coordinated Campaign</option>
            <option value="guest_feature">Guest Feature</option>
            <option value="internal_review">Internal Team Review</option>
            <option value="co_authored_post">Native Co-Authored Post (Manual Checklist)</option>
          </select>
        </div>
        <textarea
          required
          rows={3}
          placeholder="Draft post content..."
          value={contentText}
          onChange={(e) => setContentText(e.target.value)}
          className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold">
            Create Shared Draft
          </button>
          <button
            type="button"
            onClick={handleAssistant}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-brand-primary/40 bg-brand-primary/10 text-brand-primary text-xs font-bold"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Collaboration Assistant
          </button>
        </div>
      </form>

      {assistantPlan && (
        <div className="rounded-2xl border border-brand-primary/30 bg-brand-primary/5 p-5 space-y-2.5 text-xs">
          <div className="font-bold text-text-primary">AI Collaboration Plan</div>
          <CopyableResult title="Invitation" text={assistantPlan.outreachInvitation} />
          <ul className="list-disc pl-5 space-y-1 text-text-secondary">
            {assistantPlan.collaborationIdeas.map((idea: string, idx: number) => (
              <li key={idx}><CopyableResult title={`Idea ${idx + 1}`} text={idea} /></li>
            ))}
          </ul>
          <CopyableResult title="Suggested call to action" text={assistantPlan.recommendedSmartLinkCta} />
        </div>
      )}

      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.id} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-text-primary">{item.title}</div>
                <div className="text-xs text-text-muted">Collaborator: @{item.collaboratorUsername}</div>
              </div>
              <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-bg-secondary border border-border-primary text-text-secondary">
                {String(item.status).replace(/_/g, " ")}
              </span>
            </div>
            <p className="text-xs text-text-secondary whitespace-pre-wrap">{item.contentText}</p>
            {item.status === "manual_action_required" && item.manualCompletionChecklist && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Manual Co-Author Completion Required
                </div>
                {item.manualCompletionChecklist.map((step: string, i: number) => (
                  <div key={i}>• {step}</div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleTransition(item.id, "request_approval")}
                className="px-3 py-1.5 rounded-lg border border-border-primary text-xs font-semibold text-text-primary"
              >
                Request Approval
              </button>
              <button
                type="button"
                onClick={() => handleTransition(item.id, "approve")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
              <button
                type="button"
                onClick={() => handleTransition(item.id, "schedule")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold"
              >
                <Calendar className="w-3.5 h-3.5" /> Plan time
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default CollaborationSchedulerView;
