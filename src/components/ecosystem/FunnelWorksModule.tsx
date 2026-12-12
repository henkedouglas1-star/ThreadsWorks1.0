import React, { useEffect, useState } from "react";
import { auth } from "../../firebase";
import { CheckCircle2, Eye, Globe, Mail, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";

interface FunnelPage {
  id: string;
  kind: "landing" | "lead_magnet" | "thank_you" | "follow_up_sequence";
  title: string;
  slug: string;
  status: "draft" | "published";
  version: number;
  content: {
    headline: string;
    subheadline: string;
    bullets: string[];
    ctaLabel: string;
    consentText: string;
    purpose: string;
    thankYouMessage: string;
    followUpEmails: Array<{ id: string; subject: string; body: string; delayDays: number }>;
  };
  doubleOptIn: boolean;
  updatedAt: string;
}

interface ProviderStatus {
  configured: boolean;
  mode: "disabled" | "test";
  liveSendsEnabled: boolean;
  provider: string | null;
  message: string;
}

interface FunnelStats {
  leadsCaptured: number;
  confirmed: number;
  pendingConfirmation: number;
  unsubscribed: number;
  suppressed: number;
  pageViews: number | null;
  conversionRate: number | null;
  note: string;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(`/api/ecosystem/funnels${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}

export const FunnelWorksModule: React.FC<{ focusedRecordId?: string | null }> = ({ focusedRecordId }) => {
  const [pages, setPages] = useState<FunnelPage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(focusedRecordId || null);
  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [stats, setStats] = useState<FunnelStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newKind, setNewKind] = useState<FunnelPage["kind"]>("lead_magnet");
  const [newTitle, setNewTitle] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  const selected = pages.find((p) => p.id === selectedId) || pages[0] || null;

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, sRes] = await Promise.all([
        apiFetch<{ pages: FunnelPage[] }>("/"),
        apiFetch<{ provider: ProviderStatus }>("/email-provider/status")
      ]);
      setPages(pRes.pages || []);
      setProvider(sRes.provider || null);
      if (!selectedId && pRes.pages?.length) setSelectedId(pRes.pages[0].id);
    } catch (e: any) {
      setError(e.message || "Could not load FunnelWorks pages.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    if (!selected) {
      setStats(null);
      return;
    }
    apiFetch<{ stats: FunnelStats }>(`/${selected.id}/stats`)
      .then((r) => setStats(r.stats))
      .catch(() => setStats(null));
  }, [selected?.id, selected?.version]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ page: FunnelPage }>("/", {
        method: "POST",
        body: JSON.stringify({ kind: newKind, title: newTitle.trim() || undefined })
      });
      setPages((prev) => [res.page, ...prev]);
      setSelectedId(res.page.id);
      setNewTitle("");
      setNotice("Draft page created with unique slug.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (patch: Partial<FunnelPage>) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ page: FunnelPage }>(`/${selected.id}`, {
        method: "PUT",
        body: JSON.stringify(patch)
      });
      setPages((prev) => prev.map((p) => (p.id === res.page.id ? res.page : p)));
      setNotice(`Saved revision v${res.page.version}.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublish = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const action = selected.status === "published" ? "unpublish" : "publish";
      const res = await apiFetch<{ page: FunnelPage }>(`/${selected.id}/${action}`, { method: "POST" });
      setPages((prev) => prev.map((p) => (p.id === res.page.id ? res.page : p)));
      setNotice(res.page.status === "published" ? `Published at /api/ecosystem/funnel-pages/${res.page.slug}` : "Unpublished back to draft.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">FunnelWorks — Consent-Based Lead Capture</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Create editable landing pages, lead magnets, thank-you pages, and draft follow-up sequences synced into SalesWorks CRM.
            </p>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {provider && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <Mail className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold uppercase tracking-wide mr-1.5">Email Provider: {provider.mode}</span>
              <span>{provider.message}</span>
            </div>
          </div>
        )}

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</div>}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
          </div>
        )}

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <select
            aria-label="Template kind"
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as FunnelPage["kind"])}
            className="sm:col-span-4 min-h-[40px] rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-xs text-slate-900 dark:text-zinc-100"
          >
            <option value="lead_magnet">Lead Magnet Page</option>
            <option value="landing">Landing Page</option>
            <option value="thank_you">Thank-You Page</option>
            <option value="follow_up_sequence">Follow-Up Email Sequence (Draft)</option>
          </select>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Page title (optional — defaults from template)"
            className="sm:col-span-5 min-h-[40px] rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 text-xs text-slate-900 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="sm:col-span-3 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> New Draft
          </button>
        </form>
      </div>

      {selected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-zinc-300 px-1">Your Pages ({pages.length})</div>
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                  p.id === selected.id
                    ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30"
                    : "border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                }`}
              >
                <div className="font-semibold text-slate-900 dark:text-zinc-100 truncate">{p.title}</div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>/{p.slug}</span>
                  <span className={p.status === "published" ? "text-emerald-600 font-semibold" : "text-slate-500"}>
                    {p.status} · v{p.version}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-zinc-100">{selected.title}</div>
                <div className="text-[11px] text-slate-500">Stable slug: <code>/{selected.slug}</code> · Consent-logged CRM sync</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-700 px-3 text-xs font-semibold text-slate-700 dark:text-zinc-200 cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" /> {showPreview ? "Edit" : "Mobile Preview"}
                </button>
                {selected.kind !== "follow_up_sequence" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleTogglePublish}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg px-3 text-xs font-bold text-white cursor-pointer ${
                      selected.status === "published" ? "bg-slate-700 hover:bg-slate-800" : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" /> {selected.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                )}
              </div>
            </div>

            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-950 p-2.5">
                  <div className="text-[11px] text-slate-500 flex items-center gap-1"><Users className="h-3 w-3" /> Leads</div>
                  <div className="text-base font-bold text-slate-900 dark:text-zinc-100">{stats.leadsCaptured}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-950 p-2.5">
                  <div className="text-[11px] text-slate-500">Confirmed</div>
                  <div className="text-base font-bold text-emerald-600">{stats.confirmed}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-950 p-2.5">
                  <div className="text-[11px] text-slate-500">Unsubscribed</div>
                  <div className="text-base font-bold text-slate-700 dark:text-zinc-300">{stats.unsubscribed}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-950 p-2.5">
                  <div className="text-[11px] text-slate-500">Conversion Rate</div>
                  <div className="text-xs font-semibold text-slate-500 mt-1">Unavailable (no view tracking)</div>
                </div>
              </div>
            )}

            {showPreview ? (
              <div className="mx-auto max-w-sm rounded-2xl border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-4 space-y-3">
                <h4 className="text-lg font-bold text-slate-900 dark:text-zinc-100">{selected.content.headline}</h4>
                <p className="text-xs text-slate-600 dark:text-zinc-300">{selected.content.subheadline}</p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-zinc-300">
                  {selected.content.bullets.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
                  <input disabled placeholder="you@example.com" className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs bg-white" />
                  <div className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-zinc-400">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{selected.content.consentText}</span>
                  </div>
                  <div className="min-h-[44px] flex items-center justify-center rounded-xl bg-indigo-600 text-xs font-bold text-white">
                    {selected.content.ctaLabel}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700 dark:text-zinc-300">Headline</span>
                  <input
                    type="text"
                    value={selected.content.headline}
                    onChange={(e) =>
                      setPages((prev) =>
                        prev.map((p) => (p.id === selected.id ? { ...p, content: { ...p.content, headline: e.target.value } } : p))
                      )
                    }
                    className="mt-1 w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700 dark:text-zinc-300">Consent Statement (required before publish)</span>
                  <textarea
                    rows={2}
                    value={selected.content.consentText}
                    onChange={(e) =>
                      setPages((prev) =>
                        prev.map((p) => (p.id === selected.id ? { ...p, content: { ...p.content, consentText: e.target.value } } : p))
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-2.5"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSave({ content: selected.content })}
                  className="min-h-[38px] rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  Save Revision
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
