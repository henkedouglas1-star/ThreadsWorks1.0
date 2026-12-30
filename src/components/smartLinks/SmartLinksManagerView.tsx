import React, { useEffect, useState } from "react";
import { Link as LinkIcon, Plus, Trash2, Pin, ExternalLink, BarChart3 } from "lucide-react";
import { auth } from "../../firebase";

interface SmartLinksManagerViewProps {
  onNavigate: (path: string) => void;
}

export const SmartLinksManagerView: React.FC<SmartLinksManagerViewProps> = ({ onNavigate }) => {
  const [profile, setProfile] = useState<any>(null);
  const [caps, setCaps] = useState<any>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const authHeaders = async () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  const load = async () => {
    try {
      const res = await fetch("/api/v1/smart-links/me", { headers: await authHeaders() });
      const data = await res.json();
      if (res.ok) {
        setProfile(data.profile);
        setCaps(data.capabilities);
        if (data.profile) {
          setUsername(data.profile.username || "");
          setDisplayName(data.profile.displayName || "");
          setBio(data.profile.bio || "");
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    const res = await fetch("/api/v1/smart-links/profile", {
      method: "PUT",
      headers: await authHeaders(),
      body: JSON.stringify({ username, displayName, bio }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Could not save profile.");
    else {
      setProfile(data.profile);
      setStatusMsg(`Public page saved at /links/${data.profile.username}`);
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/v1/smart-links/links", {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ title: newTitle, url: newUrl }),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Could not add link.");
    else {
      setProfile(data.profile);
      setNewTitle("");
      setNewUrl("");
    }
  };

  const handleDelete = async (linkId: string) => {
    const res = await fetch(`/api/v1/smart-links/links/${linkId}`, {
      method: "DELETE",
      headers: await authHeaders(),
    });
    const data = await res.json();
    if (res.ok) setProfile(data.profile);
  };

  const handleTogglePin = async (link: any) => {
    const res = await fetch(`/api/v1/smart-links/links/${link.id}`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify({ pinned: !link.pinned }),
    });
    const data = await res.json();
    if (res.ok) setProfile(data.profile);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LinkIcon className="w-6 h-6 text-brand-primary" />
          <div>
            <h1 className="text-2xl font-extrabold text-text-primary">ThreadsWorks Smart Links</h1>
            <p className="text-xs text-text-secondary">
              Connect your published Threads posts to destination URLs at threadsworks.com/links/{username || "username"}.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {profile?.username && (
            <button
              type="button"
              onClick={() => onNavigate(`/links/${profile.username}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary text-xs font-bold text-text-primary"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Preview Public Page
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("/workspace")}
            className="px-3 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold"
          >
            Back to Workspace
          </button>
        </div>
      </div>

      {profile?.analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-border-primary bg-bg-card p-3.5">
            <div className="text-[11px] font-bold uppercase text-text-muted flex items-center gap-1">
              <BarChart3 className="w-3.5 h-3.5 text-brand-primary" /> Page Visits
            </div>
            <div className="mt-1 text-2xl font-extrabold text-text-primary">{profile.analytics.pageVisits || 0}</div>
          </div>
          <div className="rounded-xl border border-border-primary bg-bg-card p-3.5">
            <div className="text-[11px] font-bold uppercase text-text-muted">Total Clicks</div>
            <div className="mt-1 text-2xl font-extrabold text-text-primary">
              {(profile.links || []).reduce((sum: number, l: any) => sum + (l.clicks || 0), 0)}
            </div>
          </div>
          <div className="rounded-xl border border-border-primary bg-bg-card p-3.5">
            <div className="text-[11px] font-bold uppercase text-text-muted">Active Links</div>
            <div className="mt-1 text-2xl font-extrabold text-text-primary">
              {(profile.links || []).filter((l: any) => l.status === "active").length} / {caps?.maxActiveSmartLinks ?? 5}
            </div>
          </div>
        </div>
      )}

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">{error}</div>}
      {statusMsg && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-400">{statusMsg}</div>}

      <form onSubmit={saveProfile} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-text-primary">Public Page Identity</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            placeholder="Username (e.g. douglas)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <input
            type="text"
            required
            placeholder="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
        </div>
        <textarea
          rows={2}
          placeholder="Short creator biography..."
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className="w-full rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold">
          Save Public Profile
        </button>
      </form>

      <form onSubmit={handleAddLink} className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-text-primary">Add Destination Link</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            placeholder="Link title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
          <input
            type="url"
            required
            placeholder="https://example.com/resource"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            className="rounded-xl border border-border-primary bg-bg-input px-3 py-2 text-sm text-text-primary"
          />
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold">
          <Plus className="w-3.5 h-3.5" />
          Add to Smart Links
        </button>
      </form>

      <div className="space-y-2.5">
        {(profile?.links || []).map((link: any) => (
          <div key={link.id} className="rounded-xl border border-border-primary bg-bg-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-bold text-sm text-text-primary truncate">{link.title}</div>
              <div className="text-xs text-text-muted truncate">{link.url} • {link.clicks || 0} clicks</div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleTogglePin(link)}
                aria-label="Toggle pin"
                className={`p-2 rounded-lg border ${link.pinned ? "border-brand-primary text-brand-primary" : "border-border-primary text-text-muted"}`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(link.id)}
                aria-label="Delete link"
                className="p-2 rounded-lg border border-border-primary text-text-muted hover:text-red-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SmartLinksManagerView;
