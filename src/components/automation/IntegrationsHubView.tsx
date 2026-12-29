import React, { useEffect, useState } from "react";
import { Webhook, KeyRound, Plus, RotateCw, Trash2 } from "lucide-react";
import { auth } from "../../firebase";

interface IntegrationsHubViewProps {
  onNavigate: (path: string) => void;
}

export const IntegrationsHubView: React.FC<IntegrationsHubViewProps> = ({ onNavigate }) => {
  const [keys, setKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [newKeyName, setNewKeyName] = useState("Zapier Integration");
  const [revealedKey, setRevealedKey] = useState("");
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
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
    const res = await fetch("/api/v1/automation/keys", { headers: await authHeaders() });
    const data = await res.json();
    if (res.ok) {
      setKeys(data.keys || []);
      setWebhooks(data.webhooks || []);
      setLogs(data.logs || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/v1/automation/keys", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ name: newKeyName }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Could not create API key.");
    else {
      setRevealedKey(data.plaintextKey);
      await load();
    }
  };

  const addWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/v1/automation/webhooks", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        targetUrl: webhookUrl,
        events: ["draft.created", "post.scheduled", "smart_link.created"],
        platformHint: "zapier",
      }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Could not create webhook.");
    else {
      setRevealedWebhookSecret(data.webhook.signingSecret);
      setWebhookUrl("");
      await load();
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Webhook className="w-6 h-6 text-brand-primary" />
          <div>
            <h1 className="text-2xl font-extrabold text-text-primary">Zapier, Make, n8n & Webhooks</h1>
            <p className="text-xs text-text-secondary">
              Connect ThreadsWorks via versioned REST API (/api/v1/automation) and HMAC-SHA256 signed webhooks. Public Zapier App Directory listing is pending Zapier review.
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
      {revealedKey && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs space-y-1">
          <div className="font-bold text-emerald-400">Save your API key now (shown once):</div>
          <code className="block font-mono break-all text-text-primary">{revealedKey}</code>
        </div>
      )}

      <form onSubmit={createKey} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-brand-primary" /> Scoped API Keys (Pro / Bundle)
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            required
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            className="flex-1 rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold">
            <Plus className="w-3.5 h-3.5" /> Create API Key
          </button>
        </div>
        <div className="space-y-2">
          {keys.map((k) => (
            <div key={k.id} className="flex items-center justify-between gap-2 rounded-xl border border-border-primary p-3 text-xs">
              <div>
                <span className="font-bold text-text-primary">{k.name}</span>{" "}
                <span className="font-mono text-text-muted">({k.keyPrefix}...)</span>{" "}
                {k.revoked && <span className="text-red-400 font-bold">Revoked</span>}
              </div>
              {!k.revoked && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch(`/api/v1/automation/keys/${k.id}/rotate`, { method: "POST", headers: await authHeaders() });
                      const data = await res.json();
                      if (res.ok) {
                        setRevealedKey(data.plaintextKey);
                        await load();
                      }
                    }}
                    className="p-1.5 rounded-lg border border-border-primary text-text-muted hover:text-text-primary"
                    title="Rotate key"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/v1/automation/keys/${k.id}/revoke`, { method: "POST", headers: await authHeaders() });
                      await load();
                    }}
                    className="p-1.5 rounded-lg border border-border-primary text-text-muted hover:text-red-500"
                    title="Revoke key"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </form>

      {revealedWebhookSecret && <div className="text-xs break-all">Save your webhook signing secret (shown once): <code>{revealedWebhookSecret}</code></div>}
      <form onSubmit={addWebhook} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-text-primary">Signed Outbound Webhooks (Zapier / Make)</h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="url"
            required
            placeholder="https://hooks.zapier.com/hooks/catch/..."
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            className="flex-1 rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold">
            Add Webhook
          </button>
        </div>
        {webhooks.map((w) => (
          <div key={w.id} className="rounded-xl border border-border-primary p-3 text-xs text-text-secondary">
            <div className="font-bold text-text-primary break-all">{w.targetUrl}</div>
            <div>Events: {w.events.join(", ")}</div>
            <button type="button" onClick={async () => { const res = await fetch(`/api/v1/automation/webhooks/${w.id}`, {method:"DELETE",headers:await authHeaders()}); if (res.ok) await load(); else setError("Could not remove webhook."); }}>Remove webhook</button>
          </div>
        ))}
      </form>

      {logs.length > 0 && (
        <div className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-2">
          <h2 className="text-sm font-bold text-text-primary">Recent Execution History</h2>
          {logs.slice(0, 10).map((l) => (
            <div key={l.id} className="text-xs text-text-secondary flex justify-between gap-2 border-b border-border-primary/50 pb-1.5">
              <span>{l.eventOrAction} — {l.summary}</span>
              <span className="font-mono uppercase">{l.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default IntegrationsHubView;
