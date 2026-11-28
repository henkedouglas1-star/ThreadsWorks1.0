import React, { useRef, useState } from "react";
import { MessageCircle, Sparkles, RefreshCw } from "lucide-react";
import { auth } from "../firebase";
import CopyableResult from "./CopyableResult";
import type { SalesCommunicatorResult } from "../../server/salesCommunicatorService";

export default function Messenger() {
  const [conversation, setConversation] = useState("");
  const [result, setResult] = useState<SalesCommunicatorResult | null>(null);
  const [reply, setReply] = useState("");
  const [lastInput, setLastInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refinement, setRefinement] = useState("");
  const inFlight = useRef(false);

  async function generate(source: string, improve = false, objective = "") {
    if (inFlight.current || !source.trim()) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const submitted = source.trim();
    const user = auth.currentUser;
    try {
      if (!user) throw new Error("Please sign in again.");
      const token = await user.getIdToken();
      const response = await fetch("/api/messenger", {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ conversation: submitted, mode: improve ? "improve" : "respond",
          objective, previousResponse: improve ? reply : undefined })
      });
      const data = await response.json();
      if (!response.ok || typeof data.result?.suggestedResponse !== "string" || !data.result.suggestedResponse.trim()) {
        throw new Error(data.error || "Unable to generate a message.");
      }
      if (auth.currentUser?.uid !== user.uid) return;
      setResult(data.result);
      setReply(data.result.suggestedResponse);
      setLastInput(submitted);
      setConversation(current => current.trim() === submitted ? "" : current);
      setRefinement("");
    } catch (err) {
      if (auth.currentUser?.uid !== user?.uid) return;
      setError(err instanceof Error && err.name !== "AbortError" ? err.message : "Response timed out. Please try again.");
    } finally {
      clearTimeout(timer);
      inFlight.current = false;
      setBusy(false);
    }
  }

  const analysisFields: Array<[string, string | null | undefined]> = result ? [
    ["Objective", result.primaryObjective], ["Relationship state", result.relationshipState],
    ["Buying readiness", result.buyingReadiness], ["Trust", result.trustAssessment],
    ["Constraint", result.primaryConstraint], ["Opportunity", result.primaryOpportunity],
    ["Risk", result.commercialRisk], ["Recommended action", result.recommendedNextAction],
    ["Why this approach", result.strategicRationale], ["Future direction", result.futureDirection]
  ] : [];
  const evidenceFields: Array<[string, string[]]> = result ? [
    ["Evidence", result.evidence], ["Inferences", result.inferences], ["Unknowns", result.unknowns],
    ["Strengths", result.strengths], ["Weaknesses", result.weaknesses]
  ] : [];

  return <section className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 space-y-4">
    <div className="flex items-center gap-2 text-text-primary"><MessageCircle className="h-5 w-5" /><h2 className="text-lg font-bold">The Messenger</h2></div>
    <p className="text-sm text-text-muted">Paste a conversation or message. Get a suggested response and understand the next step using your saved business intelligence.</p>
    <p className="text-xs text-text-muted">Uses saved creator and business context when available. Currently requires ContentPaysBundle access.</p>
    <label htmlFor="messenger-conversation" className="block text-sm font-semibold text-text-primary">Conversation or message</label>
    <textarea id="messenger-conversation" rows={6} maxLength={20000} value={conversation} disabled={busy}
      onChange={e => { setConversation(e.target.value); setError(""); }}
      className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary"
      placeholder="Paste a message, conversation, or business situation..." />
    <button type="button" disabled={busy || !conversation.trim()} onClick={() => void generate(conversation)}
      className="flex items-center gap-2 rounded-xl bg-purple-600 text-white px-4 py-3 font-semibold disabled:opacity-50">
      <Sparkles className="h-4 w-4" />{busy ? "Analyzing conversation..." : "Generate response"}
    </button>
    {error && <p role="alert" className="text-sm text-status-danger-text">{error}</p>}
    {result && <>
      <CopyableResult title="Your suggested response" text={reply} onEdit={setReply} maxLength={4000} disabled={busy} />
      <div className="space-y-2">
        <label htmlFor="messenger-refinement" className="block text-sm font-semibold text-text-primary">Refine your response (optional)</label>
        <input id="messenger-refinement" value={refinement} maxLength={2000} disabled={busy}
          onChange={e => setRefinement(e.target.value)} placeholder="Make it shorter, warmer, or more direct"
          className="w-full rounded-xl border border-border-primary bg-bg-input p-3 text-text-primary" />
        <button type="button" disabled={busy || !lastInput} onClick={() => void generate(lastInput, true, refinement || "Offer a distinct alternative response.")}
          className="flex items-center gap-2 rounded-xl border border-border-primary px-4 py-3 font-semibold text-text-primary disabled:opacity-50">
          <RefreshCw className="h-4 w-4" />{refinement.trim() ? "Refine response" : "Regenerate response"}
        </button>
      </div>
      <details className="rounded-xl border border-border-primary p-4">
        <summary className="cursor-pointer font-semibold text-text-primary">Conversation intelligence</summary>
        <div className="mt-4 space-y-3">
          {analysisFields.filter(([, value]) => value).map(([label, value]) => <div key={label}>
            <h3 className="text-sm font-semibold text-text-primary">{label}</h3>
            <p className="text-sm whitespace-pre-wrap break-words text-text-muted">{value}</p>
          </div>)}
          {evidenceFields.filter(([, values]) => Array.isArray(values) && values.length).map(([label, values]) => <div key={label}>
            <h3 className="text-sm font-semibold text-text-primary">{label}</h3>
            <ul className="list-disc pl-5 text-sm text-text-muted">{values.map((value, i) => <li key={i}>{value}</li>)}</ul>
          </div>)}
        </div>
      </details>
    </>}
  </section>;
}
