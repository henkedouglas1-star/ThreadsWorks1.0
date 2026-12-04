import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  History,
  Loader2,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Tag
} from "lucide-react";
import { ecosystemFetch, exportStructuredAsset } from "../../services/ecosystemClient";
import type { ToolTransferPayload } from "./UniversalToolWorkspace";

interface OfferObjectionItem {
  objection: string;
  response: string;
}

interface OfferValidationItem {
  id: string;
  label: string;
  passed: boolean;
  severity: "required" | "recommended" | "safety";
  message: string;
}

interface OfferRevisionSnapshot {
  version: number;
  savedAt: string;
  changeSummary: string;
  fields: {
    title: string;
    problem: string;
    audience: string;
    outcome: string;
    evidence: string;
    positioning: string;
    offerScope: string;
    pricingRationale: string;
    priceCents: number;
    objections: OfferObjectionItem[];
    projectId: string | null;
    productId: string | null;
  };
}

interface OfferRecord {
  id: string;
  version: number;
  status: "draft" | "validated" | "archived";
  title: string;
  problem: string;
  audience: string;
  outcome: string;
  evidence: string;
  positioning: string;
  offerScope: string;
  pricingRationale: string;
  priceCents: number;
  objections: OfferObjectionItem[];
  projectId: string | null;
  productId: string | null;
  revisions: OfferRevisionSnapshot[];
  validationChecklist: OfferValidationItem[];
  validationScore: number;
  hasUnverifiedClaimWarning: boolean;
  createdAt: string;
  updatedAt: string;
}

const CARD_CLS =
  "rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111116] p-5 shadow-sm space-y-4";
const INPUT_CLS =
  "w-full rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#0d0d11] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40";
const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 cursor-pointer";
const BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 px-3 py-2 text-xs font-semibold transition disabled:opacity-50 cursor-pointer";

function formatUsd(cents: number): string {
  return `$${((cents || 0) / 100).toFixed(2)}`;
}

export function OfferWorksModule({
  focusedRecordId,
  onTransferToApp
}: {
  focusedRecordId?: string | null;
  onTransferToApp?: (payload: ToolTransferPayload) => void;
}) {
  const [offers, setOffers] = useState<OfferRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(focusedRecordId || null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showRevisions, setShowRevisions] = useState(false);
  const [handoffPreview, setHandoffPreview] = useState<{
    targetApp: string;
    title: string;
    draftContent: string;
    recordId: string | null;
  } | null>(null);

  // Guided form fields
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [audience, setAudience] = useState("");
  const [outcome, setOutcome] = useState("");
  const [evidence, setEvidence] = useState("");
  const [positioning, setPositioning] = useState("");
  const [offerScope, setOfferScope] = useState("");
  const [pricingRationale, setPricingRationale] = useState("");
  const [priceDollars, setPriceDollars] = useState("29");
  const [projectId, setProjectId] = useState("");
  const [productId, setProductId] = useState("");
  const [objectionsText, setObjectionsText] = useState("");
  const [changeSummary, setChangeSummary] = useState("");

  const activeOffer = offers.find((o) => o.id === selectedId) || null;

  const populateFormFromOffer = (offer: OfferRecord) => {
    setSelectedId(offer.id);
    setTitle(offer.title || "");
    setProblem(offer.problem || "");
    setAudience(offer.audience || "");
    setOutcome(offer.outcome || "");
    setEvidence(offer.evidence || "");
    setPositioning(offer.positioning || "");
    setOfferScope(offer.offerScope || "");
    setPricingRationale(offer.pricingRationale || "");
    setPriceDollars(offer.priceCents ? String((offer.priceCents / 100).toFixed(2)) : "0");
    setProjectId(offer.projectId || "");
    setProductId(offer.productId || "");
    setObjectionsText(
      (offer.objections || [])
        .map((o) => `${o.objection} :: ${o.response}`)
        .join("\n")
    );
    setChangeSummary("");
    setShowRevisions(false);
  };

  const resetForNewOffer = () => {
    setSelectedId(null);
    setTitle("");
    setProblem("");
    setAudience("");
    setOutcome("");
    setEvidence("");
    setPositioning("");
    setOfferScope("");
    setPricingRationale("");
    setPriceDollars("29");
    setProjectId("");
    setProductId("");
    setObjectionsText("");
    setChangeSummary("");
    setShowRevisions(false);
    setHandoffPreview(null);
  };

  const loadOffers = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await ecosystemFetch<{ offers: OfferRecord[] }>("/api/ecosystem/offers");
      const list = data.offers || [];
      setOffers(list);
      if (focusedRecordId) {
        const match = list.find((o) => o.id === focusedRecordId);
        if (match) populateFormFromOffer(match);
      } else if (list.length > 0 && !selectedId) {
        populateFormFromOffer(list[0]);
      }
    } catch (err: any) {
      setError(err?.message || "Could not load OfferWorks offers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOffers();
  }, []);

  const parseObjections = (): OfferObjectionItem[] =>
    objectionsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [obj, ...rest] = line.split("::");
        return {
          objection: (obj || "").trim(),
          response: rest.join("::").trim()
        };
      })
      .filter((item) => item.objection || item.response);

  const handleGenerateDraft = async () => {
    setDrafting(true);
    setError(null);
    setNotice(null);
    try {
      const data = await ecosystemFetch<{
        draft: OfferRevisionSnapshot["fields"];
        disclaimer: string;
      }>("/api/ecosystem/offers/draft", {
        method: "POST",
        body: {
          title: title.trim() || undefined,
          problem: problem.trim() || undefined,
          audience: audience.trim() || undefined,
          priceCents: Math.round((Number(priceDollars) || 0) * 100),
          projectId: projectId.trim() || undefined,
          productId: productId.trim() || undefined
        }
      });
      const d = data.draft;
      setTitle(d.title || "");
      setProblem(d.problem || "");
      setAudience(d.audience || "");
      setOutcome(d.outcome || "");
      setEvidence(d.evidence || "");
      setPositioning(d.positioning || "");
      setOfferScope(d.offerScope || "");
      setPricingRationale(d.pricingRationale || "");
      setPriceDollars(String(((d.priceCents || 0) / 100).toFixed(2)));
      setObjectionsText((d.objections || []).map((o) => `${o.objection} :: ${o.response}`).join("\n"));
      setNotice(data.disclaimer);
    } catch (err: any) {
      setError(err?.message || "Could not generate offer draft.");
    } finally {
      setDrafting(false);
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Offer title is required.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload = {
      title: title.trim(),
      problem: problem.trim(),
      audience: audience.trim(),
      outcome: outcome.trim(),
      evidence: evidence.trim(),
      positioning: positioning.trim(),
      offerScope: offerScope.trim(),
      pricingRationale: pricingRationale.trim(),
      priceCents: Math.max(0, Math.round((Number(priceDollars) || 0) * 100)),
      objections: parseObjections(),
      projectId: projectId.trim() || null,
      productId: productId.trim() || null,
      changeSummary: changeSummary.trim() || undefined
    };

    try {
      if (selectedId) {
        const data = await ecosystemFetch<{ offer: OfferRecord }>(`/api/ecosystem/offers/${selectedId}`, {
          method: "PUT",
          body: payload
        });
        setOffers((prev) => prev.map((o) => (o.id === data.offer.id ? data.offer : o)));
        populateFormFromOffer(data.offer);
        setNotice(`Saved v${data.offer.version}. Prior revision preserved in history.`);
      } else {
        const data = await ecosystemFetch<{ offer: OfferRecord }>("/api/ecosystem/offers", {
          method: "POST",
          body: payload
        });
        setOffers((prev) => [data.offer, ...prev]);
        populateFormFromOffer(data.offer);
        setNotice(`Created "${data.offer.title}" (v1).`);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to save offer.");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreRevision = async (version: number) => {
    if (!activeOffer) return;
    setSaving(true);
    setError(null);
    try {
      const data = await ecosystemFetch<{ offer: OfferRecord }>(
        `/api/ecosystem/offers/${activeOffer.id}/restore/${version}`,
        { method: "POST" }
      );
      setOffers((prev) => prev.map((o) => (o.id === data.offer.id ? data.offer : o)));
      populateFormFromOffer(data.offer);
      setNotice(`Restored v${version} as new revision v${data.offer.version} (originals preserved).`);
    } catch (err: any) {
      setError(err?.message || "Failed to restore revision.");
    } finally {
      setSaving(false);
    }
  };

  const handleHandoff = async (targetApp: "productworks" | "threadsworks" | "storeworks") => {
    if (!activeOffer) return;
    setError(null);
    setNotice(null);
    try {
      const data = await ecosystemFetch<{
        handoff: {
          targetApp: "productworks" | "threadsworks" | "storeworks";
          draftOnly: true;
          published: false;
          recordId: string | null;
          title: string;
          draftContent: string;
        };
      }>(`/api/ecosystem/offers/${activeOffer.id}/handoff`, {
        method: "POST",
        body: { targetApp }
      });

      setHandoffPreview({
        targetApp: data.handoff.targetApp,
        title: data.handoff.title,
        draftContent: data.handoff.draftContent,
        recordId: data.handoff.recordId
      });
      setNotice(
        targetApp === "storeworks"
          ? "Draft-only StoreWorks listing created (not published). Review in StoreWorks before publishing."
          : `Draft-only handoff prepared for ${targetApp}.`
      );
      if (onTransferToApp && targetApp !== "storeworks") {
        onTransferToApp({
          sourceAppId: "offerworks",
          targetAppId: targetApp,
          title: `Offer Draft: ${activeOffer.title}`,
          content: data.handoff.draftContent
        });
      }
    } catch (err: any) {
      setError(err?.message || "Could not prepare draft handoff.");
    }
  };

  const copyOfferBrief = async () => {
    const text = [
      `Offer: ${title}`,
      `Price: ${formatUsd(Math.round((Number(priceDollars) || 0) * 100))}`,
      `Audience: ${audience}`,
      `Problem: ${problem}`,
      `Outcome: ${outcome}`,
      `Scope: ${offerScope}`,
      `Positioning: ${positioning}`,
      `Evidence: ${evidence}`,
      `Pricing Rationale: ${pricingRationale}`
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Offer brief copied to clipboard.");
    } catch {
      setNotice("Copy ready — select text or export Markdown below.");
    }
  };

  return (
    <div className={CARD_CLS}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
            <Tag className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            OfferWorks Guided Builder & Versioned Offers
          </h3>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Structure clear, honest offers with preserved version history, validation checks, and draft-only handoffs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={resetForNewOffer} className={BTN_SECONDARY}>
            <Plus className="h-3.5 w-3.5" /> New Offer
          </button>
          <button
            type="button"
            onClick={handleGenerateDraft}
            disabled={drafting}
            className={BTN_SECONDARY}
          >
            {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-indigo-500" />}
            Generate Editable Draft
          </button>
          <button type="button" onClick={copyOfferBrief} className={BTN_SECONDARY}>
            <Copy className="h-3.5 w-3.5" /> Copy Brief
          </button>
          {activeOffer && (
            <button
              type="button"
              onClick={() =>
                exportStructuredAsset(
                  "md",
                  `offerworks-${activeOffer.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "offer"}-v${activeOffer.version}`,
                  [
                    { label: "Offer Title", value: `${activeOffer.title} (v${activeOffer.version})` },
                    { label: "Price", value: formatUsd(activeOffer.priceCents) },
                    { label: "Audience", value: activeOffer.audience },
                    { label: "Problem", value: activeOffer.problem },
                    { label: "Practical Outcome", value: activeOffer.outcome },
                    { label: "Offer Scope", value: activeOffer.offerScope },
                    { label: "Positioning", value: activeOffer.positioning },
                    { label: "Honest Evidence", value: activeOffer.evidence },
                    { label: "Pricing Rationale", value: activeOffer.pricingRationale }
                  ],
                  { appId: "offerworks", provenance: "user_provided_fact" }
                )
              }
              className={BTN_SECONDARY}
            >
              <Download className="h-3.5 w-3.5" /> Export MD
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 p-3 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!loading && offers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {offers.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => populateFormFromOffer(o)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                o.id === selectedId
                  ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                  : "border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300"
              }`}
            >
              {o.title} <span className="font-mono opacity-75">v{o.version}</span>
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSaveOffer} className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-zinc-800">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Offer Title *</label>
          <input className={INPUT_CLS} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Threads Starter Playbook" required />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Price (USD)</label>
            <input className={INPUT_CLS} type="number" min="0" step="0.01" value={priceDollars} onChange={(e) => setPriceDollars(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Project ID</label>
            <input className={INPUT_CLS} value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="optional" />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Product ID</label>
            <input className={INPUT_CLS} value={productId} onChange={(e) => setProductId(e.target.value)} placeholder="optional" />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Customer Problem</label>
          <textarea rows={2} className={INPUT_CLS} value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="What real bottleneck does your buyer face today?" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Target Audience</label>
          <textarea rows={2} className={INPUT_CLS} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Who specifically is this offer designed for?" />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Practical Outcome (No Guaranteed Claims)</label>
          <textarea rows={2} className={INPUT_CLS} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Describe the concrete workflow or deliverable outcome honestly." />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Honest Evidence (Real Experience / Samples Only)</label>
          <textarea rows={2} className={INPUT_CLS} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Only include real experience, samples, or verifiable buyer feedback." />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Positioning & Differentiation</label>
          <textarea rows={2} className={INPUT_CLS} value={positioning} onChange={(e) => setPositioning(e.target.value)} placeholder="Why is this approach clearer or better suited to your buyer?" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Offer Scope & Boundaries</label>
          <textarea rows={2} className={INPUT_CLS} value={offerScope} onChange={(e) => setOfferScope(e.target.value)} placeholder="What is included, and what is explicitly out of scope?" />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Pricing Rationale</label>
          <textarea rows={2} className={INPUT_CLS} value={pricingRationale} onChange={(e) => setPricingRationale(e.target.value)} placeholder="Why does this price make clear sense for the buyer?" />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Objections & Honest Responses (one per line: Objection :: Response)</label>
          <textarea rows={2} className={INPUT_CLS} value={objectionsText} onChange={(e) => setObjectionsText(e.target.value)} placeholder="Will this work for beginners? :: Yes, steps are sequential..." />
        </div>

        {selectedId && (
          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">Revision Note (optional — prior version is preserved automatically)</label>
            <input className={INPUT_CLS} value={changeSummary} onChange={(e) => setChangeSummary(e.target.value)} placeholder="e.g., Clarified scope and starter pricing" />
          </div>
        )}

        <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {selectedId ? `Save New Revision (v${(activeOffer?.version || 1) + 1})` : "Save Offer (v1)"}
          </button>

          {activeOffer && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRevisions((v) => !v)}
                className={BTN_SECONDARY}
              >
                <History className="h-3.5 w-3.5" />
                Revisions ({activeOffer.revisions?.length || 0})
              </button>
              <button type="button" onClick={() => handleHandoff("productworks")} className={BTN_SECONDARY}>
                Draft to ProductWorks <ArrowRight className="h-3 w-3" />
              </button>
              <button type="button" onClick={() => handleHandoff("threadsworks")} className={BTN_SECONDARY}>
                Draft to ThreadsWorks <ArrowRight className="h-3 w-3" />
              </button>
              <button type="button" onClick={() => handleHandoff("storeworks")} className={BTN_SECONDARY}>
                Marketplace Draft Only <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </form>

      {activeOffer && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Offer Validation Checklist — {activeOffer.validationScore}% ready
            </span>
            {activeOffer.hasUnverifiedClaimWarning && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[11px] font-semibold">
                <ShieldAlert className="h-3 w-3" /> Remove guarantee / unverified proof language
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(activeOffer.validationChecklist || []).map((item) => (
              <div
                key={item.id}
                className={`rounded-lg border p-2 text-xs ${
                  item.passed
                    ? "border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200"
                    : item.severity === "safety"
                      ? "border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200"
                      : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 text-slate-700 dark:text-zinc-300"
                }`}
              >
                <div className="font-semibold">{item.passed ? "✓" : "•"} {item.label}</div>
                <div className="text-[11px] opacity-80">{item.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showRevisions && activeOffer && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d0d11] p-4 space-y-2">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Preserved Revision History (Current: v{activeOffer.version})
          </div>
          {(activeOffer.revisions || []).length === 0 ? (
            <p className="text-xs text-slate-500">No prior revisions yet. Saving edits automatically preserves previous versions.</p>
          ) : (
            <div className="space-y-2">
              {[...activeOffer.revisions].reverse().map((rev) => (
                <div
                  key={rev.version}
                  className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      v{rev.version} — {rev.fields.title} ({formatUsd(rev.fields.priceCents)})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {rev.changeSummary} · {new Date(rev.savedAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreRevision(rev.version)}
                    disabled={saving}
                    className={BTN_SECONDARY}
                  >
                    <RotateCcw className="h-3 w-3" /> Restore as v{activeOffer.version + 1}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {handoffPreview && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
              Draft-Only Handoff Preview → {handoffPreview.targetApp}
            </span>
            <button
              type="button"
              onClick={() => setHandoffPreview(null)}
              className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-zinc-200 cursor-pointer"
            >
              Close
            </button>
          </div>
          <pre className="whitespace-pre-wrap text-xs text-slate-800 dark:text-zinc-200 font-sans">
            {handoffPreview.draftContent}
          </pre>
        </div>
      )}
    </div>
  );
}
