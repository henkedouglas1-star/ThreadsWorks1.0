import { useEffect, useState } from "react";
import { auth } from "../firebase";

type Provider = "gemini" | "openai";
type ProviderSettings = { provider: Provider; openaiAvailable: boolean };

function parseSettings(raw: unknown): ProviderSettings {
  const data = raw as Partial<ProviderSettings> | null;
  if (!data || (data.provider !== "gemini" && data.provider !== "openai") || typeof data.openaiAvailable !== "boolean") {
    throw new Error("Writing settings unavailable.");
  }
  return { provider: data.provider, openaiAvailable: data.openaiAvailable };
}

export default function WritingProviderSettings() {
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const uid = auth.currentUser?.uid;

  useEffect(() => {
    const user = auth.currentUser;
    const controller = new AbortController();
    setSettings(null);
    setError("");
    if (!user) return;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/settings/writing-provider", {
          headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal
        });
        if (!response.ok) throw new Error("Could not load writing settings.");
        const next = parseSettings(await response.json());
        if (!controller.signal.aborted && auth.currentUser?.uid === user.uid) setSettings(next);
      } catch {
        if (!controller.signal.aborted) setError("Could not load writing settings. Try again.");
      }
    })();
    return () => controller.abort();
  }, [uid, reload]);

  async function save(provider: Provider) {
    const user = auth.currentUser;
    if (!user || !settings || saving || provider === settings.provider) return;
    setSaving(true);
    setError("");
    try {
      const token = await user.getIdToken();
      if (auth.currentUser?.uid !== user.uid) return;
      const response = await fetch("/api/settings/writing-provider", {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ provider })
      });
      if (!response.ok) throw new Error("Could not save writing settings.");
      const next = parseSettings(await response.json());
      if (auth.currentUser?.uid === user.uid) setSettings(next);
    } catch {
      if (auth.currentUser?.uid === user.uid) setError("Could not save writing provider. Your previous selection is unchanged.");
    } finally {
      setSaving(false);
    }
  }

  if (!uid) return null;
  return (
    <section className="p-5 rounded-2xl border border-border-primary bg-bg-app space-y-3" aria-label="AI writing provider">
      <div>
        <h3 className="text-xs font-bold text-text-primary">AI writing provider</h3>
        <p className="text-[11px] text-text-muted mt-1">Choose which AI writes, reviews and revises new generated posts using your Creator Context.</p>
      </div>
      {settings ? (
        <>
          <label htmlFor="writing-provider" className="sr-only">Writing provider</label>
          <select
            id="writing-provider"
            className="w-full rounded-xl border border-border-primary bg-bg-card px-3 py-2 text-sm text-text-primary disabled:opacity-70"
            value={settings.provider}
            disabled={saving}
            onChange={event => { void save(event.target.value as Provider); }}
          >
            <option value="gemini">Google Gemini (default)</option>
            <option value="openai" disabled={!settings.openaiAvailable}>OpenAI (GPT){settings.openaiAvailable ? "" : " — unavailable"}</option>
          </select>
          {settings.provider === "openai" && !settings.openaiAvailable && <p role="status" className="text-xs text-text-muted">OpenAI is unavailable. Select Gemini to resume new generations.</p>}
          {settings.provider === "openai" && settings.openaiAvailable && <p className="text-xs text-text-muted">OpenAI is subject to shared daily capacity. Gemini remains available.</p>}
          {saving && <p role="status" className="text-xs text-text-muted">Saving…</p>}
        </>
      ) : error ? (
        <button type="button" onClick={() => setReload(value => value + 1)} className="text-xs font-bold text-brand-text-strong">Retry</button>
      ) : <p role="status" className="text-xs text-text-muted">Loading writing settings…</p>}
      {error && <p role="alert" className="text-xs text-status-danger-text">{error}</p>}
    </section>
  );
}
