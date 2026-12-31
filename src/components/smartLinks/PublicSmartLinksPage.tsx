import {trackEvent} from "../../utils/analytics";
import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, Search, Pin, Sparkles, ArrowRight } from "lucide-react";

interface PublicSmartLinksPageProps {
  username: string;
  onNavigate: (path: string) => void;
}

export const PublicSmartLinksPage: React.FC<PublicSmartLinksPageProps> = ({
  username,
  onNavigate,
}) => {
  const [page, setPage] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    const utm = new URLSearchParams(window.location.search).get("utm_campaign") || "";
    const url = `/api/v1/public/links/${encodeURIComponent(username)}${utm ? `?utm_campaign=${encodeURIComponent(utm)}` : ""}`;
    fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Smart Links page not found.");
        if (active) setPage(data.page);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || "Smart Links page not found.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [username]);

  const filteredLinks = useMemo(() => {
    const links = Array.isArray(page?.links) ? page.links : [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return links;
    return links.filter(
      (l: any) =>
        String(l.title || "").toLowerCase().includes(q) ||
        String(l.description || "").toLowerCase().includes(q)
    );
  }, [page, searchQuery]);

  const handleLinkClick = async (link: any) => {
    try {
      const tag = new URLSearchParams(window.location.search).get("utm_campaign") || "";
      const campaign = /^camp-[A-Za-z0-9_-]{1,55}$/.test(tag) ? tag : "";
      if(campaign) trackEvent("campaign_link_click",{utm_campaign:campaign});
      await fetch(`/api/v1/public/links/${encodeURIComponent(username)}/click/${encodeURIComponent(link.id)}?utm_campaign=${encodeURIComponent(campaign)}`, {
        method: "POST",
      });
    } catch {
      // non-blocking click telemetry
    }
    window.open(link.url, "_blank", "noopener,noreferrer");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-app text-text-primary flex items-center justify-center p-6">
        <p className="text-sm text-text-secondary">Loading Smart Links...</p>
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="min-h-screen bg-bg-app text-text-primary flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border-primary bg-bg-card p-6 text-center space-y-3">
          <h1 className="text-lg font-bold">Smart Links Page Not Found</h1>
          <p className="text-sm text-text-secondary">{error}</p>
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-primary text-white text-sm font-bold"
          >
            Explore ThreadsWorks <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-app text-text-primary py-10 px-4">
      <div className="max-w-lg mx-auto space-y-6">
        <header className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-full mx-auto bg-gradient-to-br from-[#635BFF] to-[#8B5CF6] text-white flex items-center justify-center text-xl font-extrabold shadow-lg">
            {String(page.displayName || page.username || "C").slice(0, 1).toUpperCase()}
          </div>
          <h1 className="text-2xl font-extrabold text-text-primary">{page.displayName}</h1>
          <p className="text-xs font-mono text-text-muted">@{page.username}</p>
          {page.bio && <p className="text-sm text-text-secondary max-w-md mx-auto leading-relaxed">{page.bio}</p>}
        </header>

        {page.links?.length > 3 && (
          <div className="relative">
            <Search className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search links..."
              className="w-full rounded-xl border border-border-primary bg-bg-card pl-10 pr-4 py-2.5 text-sm text-text-primary"
            />
          </div>
        )}

        <div className="space-y-3">
          {filteredLinks.map((link: any) => (
            <button
              key={link.id}
              type="button"
              onClick={() => handleLinkClick(link)}
              className="w-full text-left rounded-2xl border border-border-primary bg-bg-card hover:border-brand-primary p-4 transition-all flex items-center justify-between gap-3 shadow-sm cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {link.pinned && <Pin className="w-3.5 h-3.5 text-brand-primary shrink-0" />}
                  <span className="font-bold text-sm text-text-primary truncate">{link.title}</span>
                </div>
                {link.description && (
                  <p className="mt-1 text-xs text-text-secondary line-clamp-2">{link.description}</p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-primary/10 text-brand-primary text-xs font-bold shrink-0">
                {link.ctaLabel || "Open"}
                <ExternalLink className="w-3 h-3" />
              </span>
            </button>
          ))}
        </div>

        {page.showThreadsWorksBranding && (
          <footer className="pt-4 text-center">
            <button
              type="button"
              onClick={() => onNavigate("/?auth=signup")}
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-primary" />
              <span>Create your free Smart Links page on ThreadsWorks</span>
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};

export default PublicSmartLinksPage;
