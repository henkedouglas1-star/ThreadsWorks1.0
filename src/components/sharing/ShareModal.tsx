import React, { useState } from "react";
import {
  Share2,
  Copy,
  Check,
  X,
  Download,
  Link as LinkIcon,
  Mail,
  ExternalLink,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  type ShareImageFormat,
  type ShareResourceType,
  type ShareVisibility,
  isShareV2Enabled,
} from "../../../shared/customerExperienceTypes";
import { apiFetch } from "../../lib/api";
import { trackCxEvent } from "../../utils/customerExperienceAnalytics";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  contentText: string;
  shareUrl?: string;
  resourceType?: ShareResourceType;
  isPrivateResource?: boolean;
  creatorDisplayName?: string;
}

const IMAGE_FORMATS: Array<{ id: ShareImageFormat; label: string; w: number; h: number }> = [
  { id: "social_1200x630", label: "Social 1200×630", w: 1200, h: 630 },
  { id: "square_1080x1080", label: "Square 1080×1080", w: 1080, h: 1080 },
  { id: "portrait_1080x1350", label: "Portrait 1080×1350", w: 1080, h: 1350 },
  { id: "story_1080x1920", label: "Story 1080×1920", w: 1080, h: 1920 },
];

/**
 * Renders a deterministic branded share graphic on HTML5 Canvas (0 AI image cost).
 */
export function renderShareGraphicDataUrl(params: {
  title: string;
  contentText: string;
  creatorDisplayName?: string;
  showAttribution: boolean;
  format: ShareImageFormat;
}): string | null {
  if (typeof document === "undefined") return null;
  const spec = IMAGE_FORMATS.find((f) => f.id === params.format) || IMAGE_FORMATS[0];
  const canvas = document.createElement("canvas");
  canvas.width = spec.w;
  canvas.height = spec.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Premium Electric Indigo -> Deep Midnight gradient background
  const grad = ctx.createLinearGradient(0, 0, spec.w, spec.h);
  grad.addColorStop(0, "#080A10");
  grad.addColorStop(0.55, "#151936");
  grad.addColorStop(1, "#2A1F5D");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, spec.w, spec.h);

  // Subtle accent bar
  const barGrad = ctx.createLinearGradient(64, 64, 340, 64);
  barGrad.addColorStop(0, "#635BFF");
  barGrad.addColorStop(0.5, "#8B5CF6");
  barGrad.addColorStop(1, "#22D3EE");
  ctx.fillStyle = barGrad;
  ctx.fillRect(64, 64, 160, 8);

  // Title
  ctx.fillStyle = "#F8FAFC";
  ctx.font = `700 ${Math.round(spec.w * 0.036)}px "Plus Jakarta Sans", Inter, sans-serif`;
  ctx.fillText(params.title.slice(0, 56), 64, 130);

  // Wrapped body text
  ctx.fillStyle = "#CBD5E1";
  const fontSize = Math.round(spec.w * 0.028);
  ctx.font = `500 ${fontSize}px Inter, sans-serif`;
  const words = params.contentText.replace(/\s+/g, " ").trim().slice(0, 360).split(" ");
  let line = "";
  let y = 210;
  const maxWidth = spec.w - 128;
  const lineHeight = Math.round(fontSize * 1.48);

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, 64, y);
      line = w;
      y += lineHeight;
      if (y > spec.h - 140) break;
    } else {
      line = test;
    }
  }
  if (line && y <= spec.h - 140) {
    ctx.fillText(line, 64, y);
  }

  // Footer
  ctx.fillStyle = "#94A3B8";
  ctx.font = `600 ${Math.round(spec.w * 0.02)}px Inter, sans-serif`;
  const footerLeft = params.creatorDisplayName ? `By ${params.creatorDisplayName}` : "";
  const footerRight = params.showAttribution ? "Created with ThreadsWorks" : "";
  if (footerLeft) ctx.fillText(footerLeft, 64, spec.h - 60);
  if (footerRight) {
    const rw = ctx.measureText(footerRight).width;
    ctx.fillText(footerRight, spec.w - 64 - rw, spec.h - 60);
  }

  return canvas.toDataURL("image/png");
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  title,
  contentText,
  shareUrl: initialShareUrl,
  resourceType = "post",
  isPrivateResource = false,
  creatorDisplayName,
}) => {
  const [copiedKey, setCopiedKey] = useState<string>("");
  const [visibility, setVisibility] = useState<ShareVisibility>("unlisted");
  const [expiresInDays, setExpiresInDays] = useState<number | null>(30);
  const [showAttribution, setShowAttribution] = useState(true);
  const [createdUrl, setCreatedUrl] = useState<string>(initialShareUrl || "");
  const [creatingLink, setCreatingLink] = useState(false);
  const [error, setError] = useState("");
  const [selectedFormat, setSelectedFormat] = useState<ShareImageFormat>("social_1200x630");

  if (!isOpen || !isShareV2Enabled()) return null;

  const activeUrl =
    createdUrl ||
    initialShareUrl ||
    (typeof window !== "undefined" ? window.location.href : "https://threadsworks.com");

  const fullActiveUrl = activeUrl.startsWith("http")
    ? activeUrl
    : `${typeof window !== "undefined" ? window.location.origin : "https://threadsworks.com"}${activeUrl}`;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(""), 2000);
    } catch {
      setError("Clipboard access unavailable — please copy manually.");
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: contentText.slice(0, 240), url: fullActiveUrl });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await copyText(fullActiveUrl, "link");
  };

  const handleCreateSnapshotLink = async () => {
    setCreatingLink(true);
    setError("");
    try {
      const res = await apiFetch<any>("/api/cx/share/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceType,
          visibility,
          title,
          summary: contentText.slice(0, 180),
          contentBlocks: [contentText],
          creatorDisplayName,
          showThreadsWorksAttribution: showAttribution,
          expiresInDays,
        }),
      });
      if (res?.shareUrl) {
        setCreatedUrl(res.shareUrl);
        trackCxEvent("share_link_created", { resource_type: resourceType, visibility });
      }
    } catch (err: any) {
      setError(err?.message || "Could not create shareable snapshot link.");
    } finally {
      setCreatingLink(false);
    }
  };

  const handleDownloadGraphic = () => {
    const dataUrl = renderShareGraphicDataUrl({
      title,
      contentText,
      creatorDisplayName,
      showAttribution,
      format: selectedFormat,
    });
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `threadsworks-share-${selectedFormat}.png`;
    a.click();
  };

  const encodedUrl = encodeURIComponent(fullActiveUrl);
  const encodedText = encodeURIComponent(`${title}\n\n${contentText.slice(0, 220)}`);

  const platformIntents = [
    { name: "Threads", href: `https://www.threads.net/intent/post?text=${encodedText}%20${encodedUrl}` },
    { name: "X", href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodedUrl}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}` },
    { name: "WhatsApp", href: `https://api.whatsapp.com/send?text=${encodedText}%20${encodedUrl}` },
    { name: "Email", href: `mailto:?subject=${encodeURIComponent(title)}&body=${encodedText}%0A%0A${encodedUrl}` },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-v2-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-border-primary bg-bg-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-primary">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-brand-primary" aria-hidden="true" />
            <h2 id="share-v2-modal-title" className="text-base font-bold text-text-primary">
              Share Experience
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-sm">
          {/* Private Resource Snapshot Controls */}
          {isPrivateResource && (
            <div className="rounded-xl border border-border-primary bg-bg-secondary/40 p-3.5 space-y-3">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-brand-primary mt-0.5 shrink-0" />
                <div className="text-xs text-text-secondary">
                  <strong className="text-text-primary">Private by default.</strong> Create an explicit read-only snapshot link below. Anyone with an unlisted link can view the approved snapshot (excluded from search engines).
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs">
                  <span className="block font-semibold text-text-muted mb-1">Visibility</span>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as ShareVisibility)}
                    className="w-full rounded-lg border border-border-primary bg-bg-input px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    <option value="unlisted">Unlisted (link-only, noindex)</option>
                    <option value="public">Public read-only snapshot</option>
                  </select>
                </label>

                <label className="text-xs">
                  <span className="block font-semibold text-text-muted mb-1">Expiration</span>
                  <select
                    value={expiresInDays ?? 0}
                    onChange={(e) => setExpiresInDays(Number(e.target.value) || null)}
                    className="w-full rounded-lg border border-border-primary bg-bg-input px-2.5 py-1.5 text-xs text-text-primary"
                  >
                    <option value={7}>Expires in 7 days</option>
                    <option value={30}>Expires in 30 days</option>
                    <option value={90}>Expires in 90 days</option>
                    <option value={0}>No expiration (revoke anytime)</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAttribution}
                  onChange={(e) => setShowAttribution(e.target.checked)}
                />
                Include optional "Powered by ThreadsWorks" attribution
              </label>

              <button
                type="button"
                disabled={creatingLink}
                onClick={handleCreateSnapshotLink}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-brand-primary text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
              >
                <LinkIcon className="w-3.5 h-3.5" />
                {creatingLink ? "Creating snapshot link..." : createdUrl ? "Create fresh snapshot link" : "Create read-only share link"}
              </button>
            </div>
          )}

          {/* Quick Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-border-primary bg-bg-secondary/50 text-xs font-bold text-text-primary hover:bg-bg-secondary"
            >
              <Share2 className="w-3.5 h-3.5" />
              Native Share
            </button>
            <button
              type="button"
              onClick={() => copyText(fullActiveUrl, "link")}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-border-primary bg-bg-secondary/50 text-xs font-bold text-text-primary hover:bg-bg-secondary"
            >
              {copiedKey === "link" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === "link" ? "Link Copied" : "Copy Link"}
            </button>
            <button
              type="button"
              onClick={() => copyText(contentText, "content")}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-border-primary bg-bg-secondary/50 text-xs font-bold text-text-primary hover:bg-bg-secondary"
            >
              {copiedKey === "content" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === "content" ? "Copied" : "Copy Content"}
            </button>
          </div>

          {/* Supported Platform Share Intents */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted mb-2">
              Share To Platform
            </div>
            <div className="flex flex-wrap gap-1.5">
              {platformIntents.map((p) => (
                <a
                  key={p.name}
                  href={p.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border-primary bg-bg-card hover:border-brand-primary text-xs font-semibold text-text-primary transition-colors"
                >
                  {p.name === "Email" ? <Mail className="w-3 h-3" /> : <ExternalLink className="w-3 h-3" />}
                  {p.name}
                </a>
              ))}
            </div>
          </div>

          {/* Deterministic Branded Share Graphic Exporter */}
          <div className="rounded-xl border border-border-primary bg-bg-secondary/30 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-text-primary">
                <Sparkles className="w-3.5 h-3.5 text-brand-primary" />
                Export Branded Share Graphic
              </span>
              <span className="text-[11px] text-text-muted">Instant PNG (0 AI cost)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFormat(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                    selectedFormat === f.id
                      ? "border-brand-primary bg-brand-primary/15 text-brand-primary"
                      : "border-border-primary text-text-secondary"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleDownloadGraphic}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-brand-primary/40 bg-brand-primary/10 text-brand-primary text-xs font-bold hover:bg-brand-primary/20"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG ({selectedFormat.replace("_", " ")})
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-500">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default ShareModal;
