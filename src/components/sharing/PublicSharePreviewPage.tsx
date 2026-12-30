import React, { useEffect, useState } from "react";
import { ArrowRight, Sparkles, Lock } from "lucide-react";
import type { ShareableSnapshot } from "../../../shared/customerExperienceTypes";
import { trackCxEvent } from "../../utils/customerExperienceAnalytics";

interface PublicSharePreviewPageProps {
  shareId: string;
  onNavigate: (path: string) => void;
}

export const PublicSharePreviewPage: React.FC<PublicSharePreviewPageProps> = ({
  shareId,
  onNavigate,
}) => {
  const [snapshot, setSnapshot] = useState<Omit<ShareableSnapshot, "ownerUid"> | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/cx/share/${encodeURIComponent(shareId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Shared link unavailable.");
        if (active && data?.snapshot) {
          setSnapshot(data.snapshot);
          trackCxEvent("share_link_visited", {
            resource_type: data.snapshot.resourceType,
            visibility: data.snapshot.visibility,
          });
        }
      })
      .catch((err: any) => {
        if (active) setError(err?.message || "Shared snapshot unavailable.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-app text-text-primary flex items-center justify-center p-6">
        <p className="text-sm text-text-secondary">Loading shared preview...</p>
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="min-h-screen bg-bg-app text-text-primary flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border-primary bg-bg-card p-6 text-center space-y-3">
          <Lock className="w-8 h-8 text-text-muted mx-auto" />
          <h1 className="text-lg font-bold">Shared Preview Unavailable</h1>
          <p className="text-sm text-text-secondary">{error || "This shared link may have expired or been revoked."}</p>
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
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="rounded-2xl border border-border-primary bg-bg-card p-6 sm:p-8 shadow-lg space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-brand-primary/10 text-brand-primary">
              Read-only Snapshot
            </span>
            {snapshot.creatorDisplayName && (
              <span className="text-xs text-text-muted">Shared by {snapshot.creatorDisplayName}</span>
            )}
          </div>

          <h1 className="text-2xl font-extrabold text-text-primary leading-tight">
            {snapshot.title}
          </h1>

          <div className="space-y-3">
            {snapshot.contentBlocks.map((block, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border-primary bg-bg-secondary/40 p-4 whitespace-pre-wrap text-sm sm:text-base text-text-primary leading-relaxed"
              >
                {block}
              </div>
            ))}
          </div>

          {snapshot.showThreadsWorksAttribution && (
            <div className="pt-4 border-t border-border-primary flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <Sparkles className="w-4 h-4 text-brand-primary" />
                <span>Powered by ThreadsWorks — Free to start (15 generated posts/month).</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(snapshot.ctaRoute || "/?auth=signup")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-bold hover:opacity-95"
              >
                {snapshot.ctaLabel}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PublicSharePreviewPage;
