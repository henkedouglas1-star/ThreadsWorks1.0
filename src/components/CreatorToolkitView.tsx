import React, { useEffect, useMemo, useState } from "react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  DEFAULT_AFFILIATE_DISCLOSURE,
  TOOLKIT_ITEM_TYPES,
  type CreatorToolkit,
  type ToolkitAnalyticsSummary,
  type ToolkitContentMatch,
  type ToolkitEntitlementSummary,
  type ToolkitItem,
  type ToolkitItemType,
  type ToolkitRecommendationFrequency,
  type ToolkitTheme,
  type ToolkitTrackingMode,
} from "../types/creatorToolkit";

interface CreatorToolkitViewProps {
  profile: UserProfile | null;
  onNavigateToTab: (tab: string) => void;
}

interface ItemFormState {
  id?: string;
  destinationUrl: string;
  type: ToolkitItemType;
  title: string;
  category: string;
  tagsText: string;
  shortDescription: string;
  whyIRecommend: string;
  ctaLabel: string;
  imageUrl: string;
  affiliateDisclosureRequired: boolean;
  disclosureText: string;
  confirmedPersonalUse: boolean;
  trackingMode: ToolkitTrackingMode;
  featured: boolean;
  active: boolean;
}

const EMPTY_ITEM_FORM: ItemFormState = {
  destinationUrl: "",
  type: "affiliate_tool",
  title: "",
  category: "Creator Tools",
  tagsText: "",
  shortDescription: "",
  whyIRecommend: "",
  ctaLabel: "Check It Out",
  imageUrl: "",
  affiliateDisclosureRequired: true,
  disclosureText: DEFAULT_AFFILIATE_DISCLOSURE,
  confirmedPersonalUse: false,
  trackingMode: "direct",
  featured: false,
  active: true,
};

async function tkFetch(path: string, options: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to manage your Creator Toolkit.");
  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/creator-toolkit${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Creator Toolkit request failed.");
  return data;
}

export default function CreatorToolkitView({ profile, onNavigateToTab }: CreatorToolkitViewProps) {
  const [section, setSection] = useState<"dashboard" | "settings" | "content" | "analytics">("dashboard");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [toolkit, setToolkit] = useState<CreatorToolkit | null>(null);
  const [items, setItems] = useState<ToolkitItem[]>([]);
  const [entitlements, setEntitlements] = useState<ToolkitEntitlementSummary | null>(null);
  const [analytics, setAnalytics] = useState<ToolkitAnalyticsSummary | null>(null);

  // Page settings form
  const [handle, setHandle] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [title, setTitle] = useState("My Creator Toolkit");
  const [subtitle, setSubtitle] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [threadsHandle, setThreadsHandle] = useState("");
  const [theme, setTheme] = useState<ToolkitTheme>("light");
  const [defaultDisclosure, setDefaultDisclosure] = useState(DEFAULT_AFFILIATE_DISCLOSURE);
  const [recommendationFrequency, setRecommendationFrequency] =
    useState<ToolkitRecommendationFrequency>("max_3_per_week");
  const [showThreadsWorksCta, setShowThreadsWorksCta] = useState(true);

  // Add/Edit item form
  const [showItemForm, setShowItemForm] = useState(false);
  const [itemForm, setItemForm] = useState<ItemFormState>(EMPTY_ITEM_FORM);
  const [suggesting, setSuggesting] = useState(false);

  // Content & First-Reply Integration
  const [postTopic, setPostTopic] = useState("");
  const [postDraftText, setPostDraftText] = useState("");
  const [matches, setMatches] = useState<ToolkitContentMatch[]>([]);
  const [matchChecked, setMatchChecked] = useState(false);
  const [replyLinkMode, setReplyLinkMode] = useState<"toolkit_page" | "specific_item">("toolkit_page");
  const [selectedReplyItemId, setSelectedReplyItemId] = useState("");
  const [generatedReply, setGeneratedReply] = useState("");
  const [replyLoading, setReplyLoading] = useState(false);

  const hydrateFromResponse = (data: {
    toolkit?: CreatorToolkit | null;
    items?: ToolkitItem[];
    entitlements?: ToolkitEntitlementSummary;
    analytics?: ToolkitAnalyticsSummary;
  }) => {
    if (data.toolkit !== undefined) {
      setToolkit(data.toolkit);
      if (data.toolkit) {
        setHandle(data.toolkit.handle);
        setCreatorName(data.toolkit.creatorName);
        setTitle(data.toolkit.title);
        setSubtitle(data.toolkit.subtitle);
        setBio(data.toolkit.bio);
        setAvatarUrl(data.toolkit.avatarUrl);
        setThreadsHandle(data.toolkit.threadsHandle);
        setTheme(data.toolkit.theme);
        setDefaultDisclosure(data.toolkit.defaultDisclosure || DEFAULT_AFFILIATE_DISCLOSURE);
        setRecommendationFrequency(data.toolkit.recommendationFrequency || "max_3_per_week");
        setShowThreadsWorksCta(data.toolkit.showThreadsWorksCta);
      } else {
        const emailPrefix = auth.currentUser?.email?.split("@")[0]?.replace(/[^a-z0-9]/gi, "").toLowerCase() || "";
        if (emailPrefix && !handle) setHandle(emailPrefix.slice(0, 24));
        if (auth.currentUser?.displayName && !creatorName) setCreatorName(auth.currentUser.displayName);
      }
    }
    if (Array.isArray(data.items)) setItems(data.items);
    if (data.entitlements) setEntitlements(data.entitlements);
    if (data.analytics) setAnalytics(data.analytics);
  };

  const loadAll = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await tkFetch("");
      hydrateFromResponse(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load Creator Toolkit.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const publicUrl = useMemo(() => {
    const clean = toolkit?.handle || handle.trim().toLowerCase();
    if (!clean) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "https://threadsworks.com";
    return `${origin}/toolkit/${clean}`;
  }, [toolkit?.handle, handle]);

  const handleSaveToolkit = async (targetVisibility?: "draft" | "published") => {
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const nextVisibility = targetVisibility || toolkit?.visibility || "draft";
      const data = await tkFetch("", {
        method: "PUT",
        body: JSON.stringify({
          handle,
          creatorName,
          title,
          subtitle,
          bio,
          avatarUrl,
          threadsHandle,
          theme,
          visibility: nextVisibility,
          defaultDisclosure,
          recommendationFrequency,
          showThreadsWorksCta,
        }),
      });
      hydrateFromResponse(data);
      setNotice(
        targetVisibility === "published"
          ? "Creator Toolkit published! Your public link is now live."
          : targetVisibility === "draft"
            ? "Creator Toolkit unpublished (set to Draft)."
            : "Saved Creator Toolkit page settings."
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save Creator Toolkit.");
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestFields = async () => {
    if (!itemForm.destinationUrl.trim() || suggesting) return;
    setSuggesting(true);
    setError("");
    try {
      const data = await tkFetch("/suggest-fields", {
        method: "POST",
        body: JSON.stringify({
          url: itemForm.destinationUrl.trim(),
          type: itemForm.type,
          notes: itemForm.whyIRecommend || itemForm.shortDescription,
        }),
      });
      const s = data.suggestion;
      setItemForm(prev => ({
        ...prev,
        title: prev.title.trim() ? prev.title : s.title,
        category: s.category || prev.category,
        shortDescription: prev.shortDescription.trim() ? prev.shortDescription : s.shortDescription,
        ctaLabel: s.ctaLabel || prev.ctaLabel,
      }));
      setNotice("Suggested editable fields from your URL. Review and customize before saving.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not suggest item fields.");
    } finally {
      setSuggesting(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      // Ensure toolkit exists before saving first item
      if (!toolkit) {
        const init = await tkFetch("", {
          method: "PUT",
          body: JSON.stringify({
            handle: handle || `creator-${Date.now().toString(36).slice(-5)}`,
            creatorName: creatorName || "Creator",
            title,
            subtitle,
            bio,
            defaultDisclosure,
            visibility: "draft",
          }),
        });
        hydrateFromResponse(init);
      }

      const payload = {
        destinationUrl: itemForm.destinationUrl.trim(),
        type: itemForm.type,
        title: itemForm.title.trim(),
        category: itemForm.category.trim(),
        tags: itemForm.tagsText.split(",").map(t => t.trim()).filter(Boolean),
        shortDescription: itemForm.shortDescription.trim(),
        whyIRecommend: itemForm.whyIRecommend.trim(),
        ctaLabel: itemForm.ctaLabel.trim(),
        imageUrl: itemForm.imageUrl.trim(),
        affiliateDisclosureRequired: itemForm.affiliateDisclosureRequired,
        disclosureText: itemForm.disclosureText.trim(),
        confirmedPersonalUse: itemForm.confirmedPersonalUse,
        trackingMode: itemForm.trackingMode,
        featured: itemForm.featured,
        active: itemForm.active,
      };

      if (itemForm.id) {
        await tkFetch(`/items/${itemForm.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        setNotice(`Updated "${payload.title}".`);
      } else {
        await tkFetch("/items", { method: "POST", body: JSON.stringify(payload) });
        setNotice(`Added "${payload.title}" to your Creator Toolkit.`);
      }
      setShowItemForm(false);
      setItemForm({ ...EMPTY_ITEM_FORM, disclosureText: defaultDisclosure });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save recommendation.");
    } finally {
      setSaving(false);
    }
  };

  const handleReorder = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setItems(copy);
    try {
      await tkFetch("/items/reorder", {
        method: "POST",
        body: JSON.stringify({ orderedIds: copy.map(i => i.id) }),
      });
    } catch {
      await loadAll();
    }
  };

  const handleDeleteItem = async (item: ToolkitItem) => {
    try {
      await tkFetch(`/items/${item.id}`, { method: "DELETE" });
      setNotice(`Removed "${item.title}".`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete item.");
    }
  };

  const handleSuggestMatches = async () => {
    if (!postTopic.trim() && !postDraftText.trim()) return;
    setError("");
    setMatchChecked(false);
    try {
      const data = await tkFetch("/match-content", {
        method: "POST",
        body: JSON.stringify({
          postTopic: postTopic.trim(),
          postBody: postDraftText.trim(),
          audience: profile?.audience || "",
        }),
      });
      setMatches(Array.isArray(data.matches) ? data.matches : []);
      setMatchChecked(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check toolkit matches.");
    }
  };

  const handleGenerateFirstReply = async () => {
    if (replyLoading) return;
    setReplyLoading(true);
    setError("");
    try {
      const data = await tkFetch("/generate-first-reply", {
        method: "POST",
        body: JSON.stringify({
          postText: `${postTopic}\n${postDraftText}`.trim(),
          linkMode: replyLinkMode,
          itemId: replyLinkMode === "specific_item" ? selectedReplyItemId : undefined,
          creatorVoice: profile?.writingStyle || "",
          origin: typeof window !== "undefined" ? window.location.origin : "https://threadsworks.com",
        }),
      });
      setGeneratedReply(data.replyText || "");
      setNotice("Generated conversational first reply with link and required disclosure.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate first reply.");
    } finally {
      setReplyLoading(false);
    }
  };

  if (loading) {
    return (
      <section className="max-w-6xl mx-auto p-6">
        <p role="status" className="text-sm text-text-secondary">Loading Creator Toolkit…</p>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" aria-label="Creator Toolkit">
      {/* Header & Publishing Controls */}
      <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">Monetize · Creator Toolkit</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  toolkit?.visibility === "published"
                    ? "bg-emerald-500/15 text-emerald-600"
                    : "bg-amber-500/15 text-amber-700"
                }`}
              >
                {toolkit?.visibility === "published" ? "Published" : "Draft"}
              </span>
              {entitlements && (
                <span className="px-2 py-0.5 rounded-full text-[11px] border border-border-primary text-text-secondary">
                  {entitlements.tierLabel} · {entitlements.activeItemCount}/{entitlements.maxActiveItems} active items
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-text-primary mt-1">Creator Toolkit</h1>
            <p className="text-xs text-text-secondary mt-0.5">
              Share your trusted affiliate tools, products, courses, and resources on one clean public page connected to your Threads content.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {publicUrl && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const bioUrl = `${publicUrl}?source=profile`;
                    navigator.clipboard?.writeText(bioUrl).catch(() => {});
                    setNotice(`Copied Threads bio link (with profile attribution): ${bioUrl}`);
                  }}
                  className="rounded-xl border border-border-primary bg-bg-primary px-3 py-2 font-semibold"
                >
                  Copy Profile Link
                </button>
                <a
                  href={`/toolkit/${toolkit?.handle || handle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-border-primary bg-bg-primary px-3 py-2 font-semibold"
                >
                  Preview Page ↗
                </a>
              </>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveToolkit(toolkit?.visibility === "published" ? "draft" : "published")}
              className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {toolkit?.visibility === "published" ? "Unpublish" : "Publish Toolkit"}
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-border-primary text-xs">
          {(
            [
              ["dashboard", `Recommendations (${items.length})`],
              ["settings", "Page Settings & Disclosure"],
              ["content", "Content & First-Reply Integration"],
              ["analytics", "Analytics"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              aria-pressed={section === id}
              className={`px-3 py-1.5 rounded-lg border font-semibold ${
                section === id ? "border-brand-primary bg-brand-primary text-white" : "border-border-primary bg-bg-primary text-text-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}

      {/* KPI Strip */}
      {analytics && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4">
            <div className="text-text-secondary">Page Views</div>
            <div className="text-2xl font-bold text-text-primary mt-1">{analytics.pageViews}</div>
          </div>
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4">
            <div className="text-text-secondary">Total Clicks</div>
            <div className="text-2xl font-bold text-text-primary mt-1">{analytics.totalClicks}</div>
          </div>
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4">
            <div className="text-text-secondary">Click-Through Rate</div>
            <div className="text-2xl font-bold text-text-primary mt-1">{analytics.clickThroughRatePct}%</div>
          </div>
          <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4">
            <div className="text-text-secondary">Most-Clicked Item</div>
            <div className="text-sm font-bold text-text-primary mt-1 truncate">
              {analytics.topItem ? `${analytics.topItem.title} (${analytics.topItem.clicks})` : "No clicks yet"}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 1: RECOMMENDATIONS LIST & ADD/EDIT FORM */}
      {section === "dashboard" && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-text-primary">Toolkit Recommendations</h2>
            <button
              type="button"
              onClick={() => {
                setItemForm({ ...EMPTY_ITEM_FORM, disclosureText: defaultDisclosure });
                setShowItemForm(true);
              }}
              className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold"
            >
              + Add Recommendation
            </button>
          </div>

          {showItemForm && (
            <form onSubmit={handleSaveItem} className="rounded-2xl border border-brand-primary/40 bg-bg-secondary p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-text-primary">
                  {itemForm.id ? "Edit Recommendation" : "Add Recommendation"}
                </h3>
                <button type="button" onClick={() => setShowItemForm(false)} className="text-text-secondary underline">
                  Cancel
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  required
                  value={itemForm.destinationUrl}
                  onChange={e => setItemForm({ ...itemForm, destinationUrl: e.target.value })}
                  placeholder="Paste destination URL (https://…)"
                  className="flex-1 rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={!itemForm.destinationUrl.trim() || suggesting || Boolean(entitlements && !entitlements.aiSuggestionsEnabled)}
                  onClick={handleSuggestFields}
                  className="rounded-lg border border-brand-border px-3 py-2 font-semibold disabled:opacity-50"
                >
                  {suggesting
                    ? "Suggesting…"
                    : entitlements && !entitlements.aiSuggestionsEnabled
                      ? "AI Suggest (Pro/Bundle)"
                      : "AI Suggest Fields"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-semibold">Item Type</span>
                  <select
                    value={itemForm.type}
                    onChange={e => {
                      const nextType = e.target.value as ToolkitItemType;
                      const meta = TOOLKIT_ITEM_TYPES.find(t => t.id === nextType);
                      setItemForm({
                        ...itemForm,
                        type: nextType,
                        affiliateDisclosureRequired: meta?.defaultAffiliate ?? itemForm.affiliateDisclosureRequired,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  >
                    {TOOLKIT_ITEM_TYPES.map(t => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold">Title *</span>
                  <input
                    required
                    value={itemForm.title}
                    onChange={e => setItemForm({ ...itemForm, title: e.target.value })}
                    placeholder="Resource or tool name"
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold">Category</span>
                  <input
                    value={itemForm.category}
                    onChange={e => setItemForm({ ...itemForm, category: e.target.value })}
                    placeholder="e.g., Writing, Video, Courses"
                    className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={itemForm.ctaLabel}
                  onChange={e => setItemForm({ ...itemForm, ctaLabel: e.target.value })}
                  placeholder="CTA label (e.g., Try It Free, Get the Guide)"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
                <input
                  value={itemForm.tagsText}
                  onChange={e => setItemForm({ ...itemForm, tagsText: e.target.value })}
                  placeholder="Tags (comma-separated, e.g., threads, scheduling, video)"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
              </div>

              <textarea
                rows={2}
                value={itemForm.shortDescription}
                onChange={e => setItemForm({ ...itemForm, shortDescription: e.target.value })}
                placeholder="Short description of what this resource helps someone do"
                className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
              />
              <textarea
                rows={2}
                value={itemForm.whyIRecommend}
                onChange={e => setItemForm({ ...itemForm, whyIRecommend: e.target.value })}
                placeholder="Why I recommend it (your authentic perspective)"
                className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="url"
                  value={itemForm.imageUrl}
                  onChange={e => setItemForm({ ...itemForm, imageUrl: e.target.value })}
                  placeholder="Optional logo or image URL (https://…)"
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                />
                <select
                  value={itemForm.trackingMode}
                  onChange={e => setItemForm({ ...itemForm, trackingMode: e.target.value as ToolkitTrackingMode })}
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
                >
                  <option value="direct">Direct Link (Recommended for strict affiliate programs)</option>
                  <option value="tracked">Transparent Tracked Redirect</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={itemForm.affiliateDisclosureRequired}
                    onChange={e => setItemForm({ ...itemForm, affiliateDisclosureRequired: e.target.checked })}
                  />
                  Affiliate link (disclosure required)
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={itemForm.confirmedPersonalUse}
                    onChange={e => setItemForm({ ...itemForm, confirmedPersonalUse: e.target.checked })}
                  />
                  I personally use this
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={itemForm.featured}
                    onChange={e => setItemForm({ ...itemForm, featured: e.target.checked })}
                  />
                  Featured
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={itemForm.active}
                    onChange={e => setItemForm({ ...itemForm, active: e.target.checked })}
                  />
                  Active
                </label>
              </div>

              {itemForm.affiliateDisclosureRequired && (
                <label className="block">
                  <span className="font-semibold text-amber-700">Required Affiliate Disclosure *</span>
                  <input
                    required
                    value={itemForm.disclosureText}
                    onChange={e => setItemForm({ ...itemForm, disclosureText: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-amber-500/40 bg-bg-primary px-2.5 py-2"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-brand-primary text-white px-5 py-2 font-semibold disabled:opacity-50"
              >
                {saving ? "Saving…" : itemForm.id ? "Update Recommendation" : "Save Recommendation"}
              </button>
            </form>
          )}

          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-primary bg-bg-secondary p-8 text-center space-y-2">
              <div className="text-sm font-bold text-text-primary">No recommendations yet</div>
              <p className="text-text-secondary">
                Add your first affiliate tool, digital product, course, or free resource to start building your public Creator Toolkit.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-border-primary bg-bg-secondary p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-text-primary">{item.title}</span>
                      <span className="px-2 py-0.5 rounded bg-bg-primary border border-border-primary text-[10px]">
                        {TOOLKIT_ITEM_TYPES.find(t => t.id === item.type)?.label || item.type}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-bg-primary border border-border-primary text-[10px]">
                        {item.category}
                      </span>
                      {item.affiliateDisclosureRequired && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 font-semibold text-[10px]">
                          Affiliate
                        </span>
                      )}
                      {item.featured && (
                        <span className="px-2 py-0.5 rounded bg-brand-primary/15 text-brand-primary font-semibold text-[10px]">
                          Featured
                        </span>
                      )}
                      {!item.active && (
                        <span className="px-2 py-0.5 rounded bg-slate-500/15 text-text-secondary text-[10px]">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-text-secondary truncate">{item.destinationUrl}</div>
                    <div className="text-[11px] text-text-secondary">
                      Clicks: <strong>{item.clickCount}</strong> · Tracking: {item.trackingMode}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleReorder(idx, -1)}
                      className="px-2 py-1 rounded-lg border border-border-primary disabled:opacity-40"
                      aria-label={`Move ${item.title} up`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => handleReorder(idx, 1)}
                      className="px-2 py-1 rounded-lg border border-border-primary disabled:opacity-40"
                      aria-label={`Move ${item.title} down`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItemForm({
                          id: item.id,
                          destinationUrl: item.destinationUrl,
                          type: item.type,
                          title: item.title,
                          category: item.category,
                          tagsText: item.tags.join(", "),
                          shortDescription: item.shortDescription,
                          whyIRecommend: item.whyIRecommend,
                          ctaLabel: item.ctaLabel,
                          imageUrl: item.imageUrl,
                          affiliateDisclosureRequired: item.affiliateDisclosureRequired,
                          disclosureText: item.disclosureText,
                          confirmedPersonalUse: item.confirmedPersonalUse,
                          trackingMode: item.trackingMode,
                          featured: item.featured,
                          active: item.active,
                        });
                        setShowItemForm(true);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-border-primary font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: PAGE SETTINGS & DISCLOSURE */}
      {section === "settings" && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
          <h2 className="text-base font-bold text-text-primary">Public Page Settings & Affiliate Disclosure</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="font-semibold">Public Handle (e.g., yourname) *</span>
              <input
                value={handle}
                onChange={e => setHandle(e.target.value)}
                placeholder="your-handle"
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold">Creator Display Name</span>
              <input
                value={creatorName}
                onChange={e => setCreatorName(e.target.value)}
                placeholder="Your name or brand"
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold">Page Title</span>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold">Threads Handle (optional)</span>
              <input
                value={threadsHandle}
                onChange={e => setThreadsHandle(e.target.value)}
                placeholder="@yourhandle"
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
              />
            </label>
          </div>
          <input
            value={subtitle}
            onChange={e => setSubtitle(e.target.value)}
            placeholder="Short subtitle"
            className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2"
          />
          <textarea
            rows={2}
            value={bio}
            onChange={e => setBio(e.target.value)}
            placeholder="Short introduction explaining who these resources help"
            className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="font-semibold">Avatar Image URL (https://…)</span>
              <input
                value={avatarUrl}
                onChange={e => setAvatarUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
              />
            </label>
            <label className="block">
              <span className="font-semibold">Theme {entitlements && !entitlements.customThemesEnabled ? "(Pro/Bundle)" : ""}</span>
              <select
                value={theme}
                disabled={Boolean(entitlements && !entitlements.customThemesEnabled)}
                onChange={e => setTheme(e.target.value as ToolkitTheme)}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2 disabled:opacity-50"
              >
                <option value="light">Clean Light</option>
                <option value="dark">Editorial Dark</option>
                <option value="brand">Brand Gradient</option>
              </select>
            </label>
            <label className="block">
              <span className="font-semibold">Recommendation Frequency Guard</span>
              <select
                value={recommendationFrequency}
                onChange={e => setRecommendationFrequency(e.target.value as ToolkitRecommendationFrequency)}
                className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary px-2.5 py-2"
              >
                <option value="max_3_per_week">Max 3 recommendations per week (Recommended)</option>
                <option value="max_1_per_day">Max 1 recommendation per day</option>
                <option value="no_limit">No limit</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="font-semibold">Default Affiliate Disclosure</span>
            <textarea
              rows={2}
              value={defaultDisclosure}
              onChange={e => setDefaultDisclosure(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
            />
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={showThreadsWorksCta}
              onChange={e => setShowThreadsWorksCta(e.target.checked)}
            />
            Show subtle “Built with ThreadsWorks” footer link
          </label>
          <div>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveToolkit()}
              className="rounded-xl bg-brand-primary text-white px-5 py-2.5 font-semibold disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save Page Settings"}
            </button>
          </div>
        </div>
      )}

      {/* SECTION 3: CONTENT ENGINE & FIRST-REPLY INTEGRATION */}
      {section === "content" && (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-5 space-y-4 text-xs">
          <div>
            <h2 className="text-base font-bold text-text-primary">ThreadsWorks Content & First-Reply Integration</h2>
            <p className="text-text-secondary mt-0.5">
              Find strong contextual matches from your Creator Toolkit and generate a conversational first reply with proper affiliate disclosure—only when you approve it.
            </p>
          </div>

          <input
            value={postTopic}
            onChange={e => setPostTopic(e.target.value)}
            placeholder="Post topic (e.g., Weekly Threads scheduling workflow)"
            className="w-full rounded-lg border border-border-primary bg-bg-primary px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            value={postDraftText}
            onChange={e => setPostDraftText(e.target.value)}
            placeholder="Paste your Threads post draft here…"
            className="w-full rounded-lg border border-border-primary bg-bg-primary p-2.5"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSuggestMatches}
              className="rounded-xl border border-brand-border px-4 py-2 font-semibold"
            >
              Suggest Toolkit Item
            </button>
            <button
              type="button"
              onClick={() => onNavigateToTab("engine")}
              className="rounded-xl border border-border-primary px-4 py-2 font-semibold"
            >
              Open Content Engine
            </button>
          </div>

          {matchChecked && (
            <div className="rounded-xl border border-border-primary bg-bg-primary p-3 space-y-2">
              {matches.length === 0 ? (
                <p className="text-text-secondary">
                  No strong contextual toolkit match for this post. ThreadsWorks recommends skipping a link on this post to keep trust high.
                </p>
              ) : (
                matches.map(m => (
                  <div key={m.item.id} className="flex flex-wrap items-center justify-between gap-2 border-b last:border-b-0 border-border-primary pb-2 last:pb-0">
                    <div>
                      <div className="font-bold text-text-primary">{m.item.title}</div>
                      <div className="text-text-secondary">{m.reason}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyLinkMode("specific_item");
                        setSelectedReplyItemId(m.item.id);
                      }}
                      className="px-3 py-1 rounded-lg bg-brand-primary text-white font-semibold"
                    >
                      Select Item
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="pt-3 border-t border-border-primary space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={replyLinkMode === "toolkit_page"}
                  onChange={() => setReplyLinkMode("toolkit_page")}
                />
                Link to Public Toolkit Page
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={replyLinkMode === "specific_item"}
                  onChange={() => setReplyLinkMode("specific_item")}
                />
                Link to Specific Toolkit Item
              </label>
              {replyLinkMode === "specific_item" && (
                <select
                  value={selectedReplyItemId}
                  onChange={e => setSelectedReplyItemId(e.target.value)}
                  className="rounded-lg border border-border-primary bg-bg-primary px-2.5 py-1.5"
                >
                  <option value="">Choose an item…</option>
                  {items.filter(i => i.active).map(i => (
                    <option key={i.id} value={i.id}>{i.title}</option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              disabled={replyLoading || (replyLinkMode === "specific_item" && !selectedReplyItemId)}
              onClick={handleGenerateFirstReply}
              className="rounded-xl bg-brand-primary text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {replyLoading ? "Generating First Reply…" : "Generate First Reply with Link"}
            </button>

            {generatedReply && (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={generatedReply}
                  onChange={e => setGeneratedReply(e.target.value)}
                  className="w-full rounded-xl border border-border-primary bg-bg-primary p-3 text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedReply).catch(() => {});
                      setNotice("Copied first reply to clipboard.");
                    }}
                    className="rounded-lg border border-border-primary px-3 py-1.5 font-semibold"
                  >
                    Copy First Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        window.localStorage.setItem(
                          "tw_creator_toolkit_handoff_v1",
                          JSON.stringify({
                            postTopic,
                            postDraftText,
                            firstReply: generatedReply,
                            linkMode: replyLinkMode,
                            itemId: selectedReplyItemId || null,
                            createdAt: new Date().toISOString(),
                          })
                        );
                      } catch {
                        // ignore storage quota errors
                      }
                      onNavigateToTab("engine");
                    }}
                    className="rounded-lg bg-brand-primary text-white px-3 py-1.5 font-semibold"
                  >
                    Send Post + First Reply to Content Engine →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: ANALYTICS */}
      {section === "analytics" && analytics && (
        <div className="space-y-4 text-xs">
          {analytics.advancedAnalyticsLocked && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800">
              Free plan includes Page Views, Total Clicks, CTR, and Top Item. Upgrade to Pro or Bundle for source attribution, category breakdown, and post-level tracking.
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
              <h3 className="text-sm font-bold text-text-primary">Clicks by Source</h3>
              {Object.entries(analytics.clicksBySource).map(([src, count]) => (
                <div key={src} className="flex items-center justify-between border-b border-border-primary/50 py-1.5">
                  <span className="capitalize">{src.replace(/_/g, " ")}</span>
                  <span className="font-bold">{count}</span>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-2">
              <h3 className="text-sm font-bold text-text-primary">Top Category & Post Attribution</h3>
              <div>
                <strong>Top Category:</strong>{" "}
                {analytics.topCategory ? `${analytics.topCategory.category} (${analytics.topCategory.clicks} clicks)` : "No data yet"}
              </div>
              <div>
                <strong>Top Post / First Reply:</strong>{" "}
                {analytics.topSourcePost ? `${analytics.topSourcePost.sourceId} (${analytics.topSourcePost.clicks} clicks)` : "No post-attributed clicks yet"}
              </div>
              <div className="pt-2">
                <strong>Recent Click Activity:</strong>
                {analytics.recentEvents.length === 0 ? (
                  <p className="text-text-secondary mt-1">No click events recorded yet.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {analytics.recentEvents.slice(0, 6).map(ev => (
                      <li key={ev.id} className="text-text-secondary">
                        • {ev.itemTitle} ({ev.source.replace(/_/g, " ")}) — {ev.createdAt.slice(0, 16)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
