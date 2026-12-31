import CreatorDesk from "./CreatorDesk";
import CopyableResult from "./CopyableResult";
import React, { useState, useEffect, useRef } from "react";
import { UserProfile } from "../types";
import { useContentPersistence } from "../context/ContentPersistenceContext";
import { auth } from "../firebase";
import CreateBestPostView from "./CreateBestPostView";
import FunnelConceptView from "../features/funnelworks/FunnelConceptView";
import type { FunnelConcept } from "../features/funnelworks/FunnelConceptView";
import { downloadSlidePng } from "../features/funnelworks/carouselExport";
import { downloadPlaybookPdf } from "../features/funnelworks/playbookExport";
import { downloadCarouselZip, downloadCompanionPostsTxt, downloadStorefrontTxt, downloadCompleteProductWorksZip } from "../features/funnelworks/carouselZip";
import { ContentPaysUsUnifiedWorkspace } from "./contentpaysus/ContentPaysUsUnifiedWorkspace";
import PageShareButton from "./PageShareButton";
import { resolveAppHubRoute } from "../lib/appHubRouting";

interface DashboardViewProps {
  user?: { uid: string; email?: string | null; displayName?: string | null } | null;
  profile: UserProfile | null;
  onRefreshProfile: () => void;
  onNavigateToTab?: (tab: string) => void;
  subscriptionStatus?: string;
}

export default function DashboardView({
  user: sessionUser,
  profile,
  onRefreshProfile,
  onNavigateToTab,
  subscriptionStatus
}: DashboardViewProps) {
  const effectiveUser = sessionUser || auth.currentUser;
  const activeUidRef = useRef<string | null>(effectiveUser?.uid || null);
  activeUidRef.current = effectiveUser?.uid || null;
  const {
    activeIdea,
    setActiveIdea,
    customInstruction,
    rawCreatorThought,
    setRawCreatorThought,
    postsToCreate,
    setPostsToCreate
  } = useContentPersistence();
  const [activeAppId, setActiveAppId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const resolved = resolveAppHubRoute(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
    return resolved?.workspaceSubTab === "create-best-post" ? "create-best-post" : null;
  });
  const [approvedFunnelConcept, setApprovedFunnelConcept] = useState<FunnelConcept | null>(null);
  const [generatedFunnel, setGeneratedFunnel] = useState<any>(null);
  const [funnelLoading, setFunnelLoading] = useState(false);
  const [savedFunnels, setSavedFunnels] = useState<any[]>([]);
  const [funnelError, setFunnelError] = useState<string | null>(null);

  const syncDashboardUrl = (nextPath: string) => {
    if (typeof window === "undefined") return;
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
    window.dispatchEvent(new CustomEvent("apphub-route-change", { detail: { path: nextPath } }));
  };

  const loadSavedFunnels = async () => {
    const requestUid = auth.currentUser?.uid;
    if (!auth.currentUser || !requestUid) return;
    try {
      let token = await auth.currentUser.getIdToken();
      let response = await fetch("/api/funnelworks/projects", {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.status === 401 && auth.currentUser) {
        token = await auth.currentUser.getIdToken(true);
        response = await fetch("/api/funnelworks/projects", {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      const data = await response.json().catch(() => null);
      if (activeUidRef.current !== requestUid) return;
      if (!response.ok) {
        throw new Error(
          data?.error ||
            (response.status >= 502 && response.status <= 504
              ? `ProductWorks is temporarily unavailable (${response.status}). Please try again.`
              : `Could not load projects (${response.status}).`)
        );
      }
      if (!data) throw new Error("Server returned an unreadable response while loading projects.");
      setSavedFunnels(data.projects || []);
    } catch (error: any) {
      if (activeUidRef.current === requestUid) {
        setFunnelError(error?.message || "Could not load projects.");
      }
    }
  };

  const generateFunnel = async () => {
    if (!approvedFunnelConcept || funnelLoading) return;
    const requestUid = auth.currentUser?.uid;
    if (!auth.currentUser || !requestUid) {
      setFunnelError("Please sign in to generate a product package.");
      return;
    }
    setFunnelLoading(true);
    setFunnelError(null);
    try {
      let token = await auth.currentUser.getIdToken();
      const payload = JSON.stringify({ concept: approvedFunnelConcept });
      let response = await fetch("/api/funnelworks/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: payload
      });
      if (response.status === 401 && auth.currentUser) {
        token = await auth.currentUser.getIdToken(true);
        response = await fetch("/api/funnelworks/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: payload
        });
      }
      const data = await response.json().catch(() => null);
      if (activeUidRef.current !== requestUid) return;
      if (!response.ok || !data?.funnel) {
        throw new Error(
          data?.error ||
            (response.status >= 502 && response.status <= 504
              ? `ProductWorks timed out or is temporarily unavailable (${response.status}). Your allowance was not used—please try again.`
              : `Generation failed (${response.status}). Please try again.`)
        );
      }
      setGeneratedFunnel(data.funnel);
      setSavedFunnels(previous => [data.funnel, ...previous]);
    } catch (error: any) {
      if (activeUidRef.current === requestUid) {
        setFunnelError(error?.message || "Generation failed. Please try again.");
      }
    } finally {
      if (activeUidRef.current === requestUid) setFunnelLoading(false);
    }
  };

  // Listen for canonical App Hub navigation and browser Back/Forward
  useEffect(() => {
    const handleReset = () => {
      setActiveAppId(null);
    };
    const handlePopState = () => {
      const resolved = resolveAppHubRoute(
        window.location.pathname,
        window.location.search,
        window.location.hash
      );
      if (resolved?.workspaceSubTab === "create-best-post") {
        setActiveAppId("create-best-post");
      } else {
        setActiveAppId(null);
      }
    };
    window.addEventListener("reset-workspace-root", handleReset);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("reset-workspace-root", handleReset);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const handleNavigate = (tab: string) => {
    if (onNavigateToTab) {
      onNavigateToTab(tab);
    }
  };

  if (activeAppId === "funnelworks") {
    return (
      <div className="space-y-6 animate-fade-in pb-12 max-w-5xl mx-auto">
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => setActiveAppId(null)} className="text-sm text-text-secondary hover:text-text-primary cursor-pointer">← Back to App Hub</button>
          <div className="flex items-center gap-3">
            <button type="button" onClick={loadSavedFunnels} className="rounded-xl border border-border-primary bg-bg-card px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-card-hover transition cursor-pointer">Load saved products</button>
            {savedFunnels.length > 0 && (
              <select aria-label="Saved product projects" defaultValue="" onChange={e => { const selected = savedFunnels.find(f => f.id === e.target.value); if (selected) { setGeneratedFunnel(selected); setApprovedFunnelConcept({ source: selected.sourceTopic || "Saved product", audience: "Saved project", outcome: selected.storefront?.productTitle || "Saved product", title: selected.storefront?.productTitle || "Saved product", creatorBrand: selected.creatorBrand || "", goal: selected.goal, theme: selected.theme }); } }} className="rounded-xl border border-border-primary bg-bg-card px-3 py-2 text-sm text-text-primary">
                <option value="">Select saved product...</option>
                {savedFunnels.map(f => <option key={f.id} value={f.id}>{f.storefront?.productTitle || f.id}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border-primary bg-bg-card p-5 md:p-6 shadow-sm">
          <h2 className="text-xl font-bold text-text-primary">ProductWorks Generator</h2>
          <p className="mt-1 text-sm text-text-secondary">Turn any post or idea into a complete, downloadable product package (carousel slides, playbook PDF, companion posts, and storefront copy kit).</p>
        </div>

        <FunnelConceptView onApprove={(concept) => { setApprovedFunnelConcept(concept); setGeneratedFunnel(null); setFunnelError(null); }} disabled={funnelLoading} />

        {approvedFunnelConcept && (
          <div className="rounded-2xl border border-border-primary bg-bg-card p-6 space-y-4" role="status">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-purple-400">Concept Approved</p>
                <h3 className="text-lg font-bold text-text-primary mt-1">{approvedFunnelConcept.title}</h3>
                <p className="text-sm text-text-secondary">{approvedFunnelConcept.outcome}</p>
              </div>
              {!generatedFunnel && (
                <button type="button" disabled={funnelLoading} onClick={generateFunnel} className="rounded-xl bg-purple-600 hover:bg-purple-500 px-5 py-3 text-sm font-bold text-white shadow-lg transition disabled:opacity-50 cursor-pointer">
                  {funnelLoading ? "Generating product package..." : "Generate Product Package"}
                </button>
              )}
            </div>

            {funnelLoading && (
              <div className="flex items-center gap-3 py-6 justify-center text-purple-400">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
                <span className="text-sm font-medium">Building your slides, playbook, and storefront kit with Gemini AI...</span>
              </div>
            )}

            {funnelError && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-300">
                ⚠️ {funnelError}
              </div>
            )}

            {generatedFunnel && (
              <div className="space-y-6 pt-4 border-t border-border-primary">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-purple-950/30 border border-purple-500/30 p-4 rounded-xl">
                  <div>
                    <h4 className="font-bold text-purple-200 text-sm">Product Package Ready for Download</h4>
                    <p className="text-xs text-text-secondary mt-0.5">All assets below reflect your current edits. Download individually or as a complete bundle.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => downloadCompleteProductWorksZip(generatedFunnel).catch((err) => setFunnelError(err.message))} className="rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-xs font-bold text-white shadow transition cursor-pointer">
                      📦 Download Complete Package (ZIP)
                    </button>
                    <button type="button" onClick={() => downloadCarouselZip(generatedFunnel).catch((err) => setFunnelError(err.message))} className="rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover px-3.5 py-2.5 text-xs font-semibold text-text-primary transition cursor-pointer">
                      🖼️ Download 7 Slides (ZIP)
                    </button>
                    <button type="button" onClick={() => downloadPlaybookPdf(generatedFunnel).catch((err) => setFunnelError(err.message))} className="rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover px-3.5 py-2.5 text-xs font-semibold text-text-primary transition cursor-pointer">
                      📄 Download Playbook (PDF)
                    </button>
                    <button type="button" onClick={() => downloadCompanionPostsTxt(generatedFunnel)} className="rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover px-3.5 py-2.5 text-xs font-semibold text-text-primary transition cursor-pointer">
                      💬 Companion Posts (TXT)
                    </button>
                    <button type="button" onClick={() => downloadStorefrontTxt(generatedFunnel)} className="rounded-xl border border-border-primary bg-bg-card hover:bg-bg-card-hover px-3.5 py-2.5 text-xs font-semibold text-text-primary transition cursor-pointer">
                      🛍️ Storefront Copy (TXT)
                    </button>
                  </div>
                </div>

                {/* Editable Carousel Slides Section */}
                <div className="space-y-3">
                  <h4 className="font-bold text-text-primary text-sm uppercase tracking-wider">1. Carousel Slides (Editable 7-Slide Deck)</h4>
                  <div className="grid gap-4 md:grid-cols-2">
                    {(generatedFunnel.slides || []).map((slide: any, index: number) => (
                      <div key={index} className="rounded-xl border border-border-primary bg-bg-main p-4 space-y-3">
                        <div className="flex justify-between items-center text-xs text-text-muted">
                          <span>Slide {index + 1} ({slide.role})</span>
                          <input value={slide.eyebrow || ""} onChange={e => {
                            const updated = { ...generatedFunnel };
                            updated.slides[index].eyebrow = e.target.value;
                            setGeneratedFunnel({ ...updated });
                          }} className="text-xs bg-bg-card border border-border-primary rounded px-2 py-1 text-text-primary w-36" placeholder="Eyebrow" />
                        </div>
                        <input value={slide.headline || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.slides[index].headline = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full font-bold text-text-primary bg-bg-card border border-border-primary rounded-lg p-2 text-sm" placeholder="Slide headline" />
                        <textarea rows={3} value={slide.body || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.slides[index].body = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full text-xs text-text-secondary bg-bg-card border border-border-primary rounded-lg p-2" placeholder="Slide body" />
                        <div className="flex justify-end">
                          <button type="button" className="rounded-lg border border-border-primary px-3 py-1.5 text-xs text-text-primary hover:bg-bg-card-hover transition cursor-pointer" onClick={() => downloadSlidePng(slide, generatedFunnel.theme, generatedFunnel.creatorBrand).catch((err) => setFunnelError(err.message))}>
                            Download Slide {index + 1} (PNG)
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Editable Playbook Section */}
                <div className="space-y-3 pt-4 border-t border-border-primary">
                  <h4 className="font-bold text-text-primary text-sm uppercase tracking-wider">2. Two-Page Playbook (PDF Content)</h4>
                  <div className="rounded-xl border border-border-primary bg-bg-main p-4 space-y-3">
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="text-xs font-medium text-text-secondary">Playbook Title
                        <input value={generatedFunnel.playbook?.title || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.playbook.title = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-sm" />
                      </label>
                      <label className="text-xs font-medium text-text-secondary">Playbook Subtitle
                        <input value={generatedFunnel.playbook?.subtitle || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.playbook.subtitle = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-sm" />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Editable Companion Posts Section */}
                <div className="space-y-3 pt-4 border-t border-border-primary">
                  <h4 className="font-bold text-text-primary text-sm uppercase tracking-wider">3. Social Companion Posts (Threads, X, LinkedIn)</h4>
                  <div className="grid gap-4 md:grid-cols-3">
                    <CopyableResult title="Threads Post" text={generatedFunnel.companionPosts?.threads || ""} onEdit={value => setGeneratedFunnel({ ...generatedFunnel, companionPosts: { ...generatedFunnel.companionPosts, threads: value } })} />
                    <CopyableResult title="X (Twitter) Post" text={generatedFunnel.companionPosts?.x || ""} onEdit={value => setGeneratedFunnel({ ...generatedFunnel, companionPosts: { ...generatedFunnel.companionPosts, x: value } })} />
                    <CopyableResult title="LinkedIn Post" text={generatedFunnel.companionPosts?.linkedin || ""} onEdit={value => setGeneratedFunnel({ ...generatedFunnel, companionPosts: { ...generatedFunnel.companionPosts, linkedin: value } })} />
                  </div>
                </div>

                {/* Editable Storefront Kit Section */}
                <div className="space-y-3 pt-4 border-t border-border-primary">
                  <h4 className="font-bold text-text-primary text-sm uppercase tracking-wider">4. Storefront Kit & Landing Copy</h4>
                  <div className="rounded-xl border border-border-primary bg-bg-main p-4 space-y-3">
                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="text-xs font-medium text-text-secondary">Product Title
                        <input value={generatedFunnel.storefront?.productTitle || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.storefront.productTitle = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-sm" />
                      </label>
                      <label className="text-xs font-medium text-text-secondary">Suggested Price (Suggestion)
                        <input value={generatedFunnel.storefront?.suggestedPrice || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.storefront.suggestedPrice = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-sm" placeholder="e.g. $29" />
                      </label>
                      <label className="text-xs font-medium text-text-secondary">CTA Keyword
                        <input value={generatedFunnel.storefront?.ctaKeyword || ""} onChange={e => {
                          const updated = { ...generatedFunnel };
                          updated.storefront.ctaKeyword = e.target.value;
                          setGeneratedFunnel({ ...updated });
                        }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-sm" placeholder="e.g. START" />
                      </label>
                    </div>
                    <label className="block text-xs font-medium text-text-secondary">Checkout Description
                      <textarea rows={2} value={generatedFunnel.storefront?.checkoutDescription || ""} onChange={e => {
                        const updated = { ...generatedFunnel };
                        updated.storefront.checkoutDescription = e.target.value;
                        setGeneratedFunnel({ ...updated });
                      }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-xs" />
                    </label>
                    <label className="block text-xs font-medium text-text-secondary">Optional Add-On / Order Bump Copy
                      <input value={generatedFunnel.storefront?.orderBumpPitch || ""} onChange={e => {
                        const updated = { ...generatedFunnel };
                        updated.storefront.orderBumpPitch = e.target.value;
                        setGeneratedFunnel({ ...updated });
                      }} className="w-full mt-1 rounded-lg border border-border-primary bg-bg-card p-2 text-text-primary text-xs" placeholder="e.g. Add the VIP Masterclass for $19" />
                    </label>
                  </div>
                </div>

              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (activeAppId === "create-best-post") {
    return (
      <div className="space-y-4 animate-fade-in pb-8 max-w-7xl mx-auto" id="create-best-post-app-view">
        <div className="flex items-center justify-end">
          <PageShareButton
            url="/create-best-post"
            title="Create Best Post | ContentPaysUs on ThreadsWorks"
            description="Synthesize your strongest single next post calibrated to your Creator Profile."
            label="Share Link"
          />
        </div>
        <CreateBestPostView
          profile={profile}
          subscriptionStatus={subscriptionStatus}
          onNavigateToTab={handleNavigate}
          onBack={() => {
            setActiveAppId(null);
            syncDashboardUrl("/app-hub");
          }}
          initialTopic={rawCreatorThought || activeIdea?.topic || activeIdea?.title || ""}
        />
      </div>
    );
  }

  if (activeAppId === "cta-studio") {
    // Redirect old CTA Studio route directly to Profile -> Your Links
    if (onNavigateToTab) {
      onNavigateToTab("profile");
    }
    return null;
  }

  return (
    <div className="animate-fade-in pb-8 max-w-7xl mx-auto">
      {effectiveUser?.uid && <CreatorDesk key={effectiveUser.uid} compact open={()=>onNavigateToTab?.("campaign-generator")} />}
      {/* Unified ContentPaysUs App Hub (replaces duplicate Applications directory & legacy Command Center) */}
      <ContentPaysUsUnifiedWorkspace
        user={effectiveUser}
        profile={profile}
        subscriptionStatus={subscriptionStatus || "free"}
        onNavigateToTab={handleNavigate}
        onRefreshProfile={onRefreshProfile}
        onOpenProductWorksStudio={() => setActiveAppId("funnelworks")}
        onOpenCreateBestPost={() => {
          setActiveAppId("create-best-post");
          syncDashboardUrl("/create-best-post");
        }}
      />
    </div>
  );
}
