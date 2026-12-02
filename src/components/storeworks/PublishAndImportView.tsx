import React, { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  UserCheck
} from "lucide-react";
import {
  freebieCategories,
  mapExportFormatToExtension,
  marketplaceProductTypes,
  maxCoverImageBytes,
  maxFreebieBytes,
  type MarketplaceListing,
  type MarketplaceProfileResponse,
  type ProductWorksImportCandidate,
  type ProductWorksImportFormat
} from "../../types/freeMarketplace";
import {
  MarketplaceApiError,
  createUploadedListing,
  fetchEligibleProductWorksProducts,
  fetchMyListingById,
  fetchMyMarketplaceProfile,
  importProductWorksListing,
  saveMyMarketplaceProfile,
  syncMyMarketplaceProfileFromAccount,
  updateMyListing,
  uploadListingCover,
  uploadMyMarketplaceAvatar
} from "../../lib/marketplaceClient";
import { launchThreadsWorksPromotion } from "../../lib/marketplacePromoHandoff";
import { MarketplaceProductCard } from "./MarketplaceProductCard";
import {
  CreatorAvatar,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_FILE_INPUT,
  MK_INPUT,
  MK_LABEL,
  MK_OPTION,
  MK_PANEL,
  MK_SELECT
} from "./marketplaceStyles";

interface PublishAndImportViewProps {
  user: User;
  editListingId?: string;
  initialSource?: "productworks" | "upload";
  initialImportProductId?: string;
  onNavigate: (path: string) => void;
  onProfileUpdated?: (profile: MarketplaceProfileResponse) => void;
}

export function PublishAndImportView({
  user,
  editListingId,
  initialSource,
  initialImportProductId,
  onNavigate,
  onProfileUpdated
}: PublishAndImportViewProps) {
  const isEditMode = Boolean(editListingId);

  const [profile, setProfile] = useState<MarketplaceProfileResponse | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileWebsite, setProfileWebsite] = useState("");
  const [profileSocialsText, setProfileSocialsText] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");

  const [sourceMode, setSourceMode] = useState<"productworks" | "upload">(
    initialImportProductId
      ? "productworks"
      : initialSource === "upload"
      ? "upload"
      : "productworks"
  );

  // ProductWorks eligible library
  const [pwProducts, setPwProducts] = useState<ProductWorksImportCandidate[]>([]);
  const [pwLoading, setPwLoading] = useState(!isEditMode);
  const [selectedProductId, setSelectedProductId] = useState(initialImportProductId || "");
  const [exportFormat, setExportFormat] = useState<ProductWorksImportFormat>("pdf");
  const [updateExistingOnDuplicate, setUpdateExistingOnDuplicate] = useState(false);

  // Shared listing form fields
  const [editingListing, setEditingListing] = useState<MarketplaceListing | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("Guide");
  const [productType, setProductType] = useState<string>("Guide");
  const [targetAudience, setTargetAudience] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [publicationConfirmed, setPublicationConfirmed] = useState(false);

  const [loadingPage, setLoadingPage] = useState(true);
  const [submitting, setSubmitting] = useState<"draft" | "publish" | "save" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  // Clean up local object URL for cover preview
  useEffect(() => {
    if (!coverFile) {
      setCoverPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const hydrateProfileFields = (p: MarketplaceProfileResponse) => {
    setProfile(p);
    setProfileName(p.name || "");
    setProfileBio(p.bio || "");
    setProfileWebsite(p.website || "");
    setProfileSocialsText((p.socials || []).join("\n"));
    setProfileAvatarUrl(p.avatarUrl || "");
    setProfileOpen(!p.name || !p.profileConfirmed);
    onProfileUpdated?.(p);
  };

  const applyCandidateToForm = (candidate: ProductWorksImportCandidate) => {
    setSelectedProductId(candidate.productId);
    setTitle(candidate.title);
    setDescription(candidate.description);
    setCategory(candidate.category);
    setProductType(candidate.productType);
    setTargetAudience(candidate.targetAudience || "");
    setUpdateExistingOnDuplicate(Boolean(candidate.existingListingId));
  };

  useEffect(() => {
    let active = true;
    setLoadingPage(true);
    setError("");

    const tasks: Promise<unknown>[] = [
      fetchMyMarketplaceProfile(user).then((p) => {
        if (active) hydrateProfileFields(p);
      })
    ];

    if (editListingId) {
      tasks.push(
        fetchMyListingById(user, editListingId).then((item) => {
          if (!active) return;
          setEditingListing(item);
          setTitle(item.title);
          setDescription(item.description || "");
          setCategory(item.category || "Guide");
          setProductType(item.productType || item.category || "Guide");
          setTargetAudience(item.targetAudience || "");
          setPublicationConfirmed(item.status === "published");
        })
      );
    } else {
      setPwLoading(true);
      tasks.push(
        fetchEligibleProductWorksProducts(user)
          .then((list) => {
            if (!active) return;
            setPwProducts(list);
            const preselected = initialImportProductId
              ? list.find((p) => p.productId === initialImportProductId)
              : list[0];
            if (preselected) {
              applyCandidateToForm(preselected);
            } else if (!initialImportProductId && initialSource !== "productworks") {
              setSourceMode("upload");
            }
          })
          .finally(() => {
            if (active) setPwLoading(false);
          })
      );
    }

    Promise.all(tasks)
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load publishing studio.");
      })
      .finally(() => {
        if (active) setLoadingPage(false);
      });

    return () => {
      active = false;
    };
  }, [user, editListingId, initialImportProductId]);

  const selectedCandidate = useMemo(
    () => pwProducts.find((p) => p.productId === selectedProductId) || null,
    [pwProducts, selectedProductId]
  );

  const handleSyncFromAccount = async () => {
    setProfileBusy(true);
    setError("");
    setProfileNotice("");
    try {
      const synced = await syncMyMarketplaceProfileFromAccount(user);
      hydrateProfileFields(synced);
      setProfileOpen(true);
      setProfileNotice("Synced public profile fields from your account. Review and save to confirm.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync account details.");
    } finally {
      setProfileBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setError("");
    setProfileNotice("");
    try {
      const saved = await saveMyMarketplaceProfile(user, {
        name: profileName.trim(),
        bio: profileBio.trim(),
        avatarUrl: profileAvatarUrl.trim(),
        website: profileWebsite.trim(),
        socials: profileSocialsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      });
      const updated: MarketplaceProfileResponse = {
        ...profile,
        ...saved,
        profileConfirmed: true
      };
      setProfile(updated);
      setProfileAvatarUrl(saved.avatarUrl || "");
      setProfileOpen(false);
      setProfileNotice("Public creator profile saved.");
      onProfileUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save public creator profile.");
    } finally {
      setProfileBusy(false);
    }
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    if (file.size > maxCoverImageBytes) {
      setError("Profile picture must be 5 MB or smaller.");
      return;
    }
    setProfileBusy(true);
    setError("");
    setProfileNotice("");
    try {
      const res = await uploadMyMarketplaceAvatar(user, file);
      const updated: MarketplaceProfileResponse = { ...profile, ...res.profile };
      setProfile(updated);
      setProfileAvatarUrl(res.avatarUrl);
      setProfileNotice("Profile picture updated.");
      onProfileUpdated?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload profile picture.");
    } finally {
      setProfileBusy(false);
    }
  };

  const handleSubmit = async (mode: "draft" | "publish" | "save") => {
    setError("");
    setNotice("");

    if (!title.trim()) {
      setError("Enter a product title.");
      return;
    }
    if (mode === "publish") {
      if (!profileName.trim()) {
        setProfileOpen(true);
        setError("Save your public creator display name before publishing.");
        return;
      }
      if (!publicationConfirmed) {
        setError("Check the confirmation box before publishing publicly to StoreWorks.");
        return;
      }
    }

    setSubmitting(mode);
    try {
      // Auto-save unconfirmed profile fields if user filled display name and is publishing
      if (mode === "publish" && (!profile?.profileConfirmed || profile.name !== profileName.trim())) {
        const savedProf = await saveMyMarketplaceProfile(user, {
          name: profileName.trim(),
          bio: profileBio.trim(),
          avatarUrl: profileAvatarUrl.trim(),
          website: profileWebsite.trim(),
          socials: profileSocialsText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
        });
        const merged = { ...profile, ...savedProf, profileConfirmed: true };
        setProfile(merged);
        onProfileUpdated?.(merged);
      }

      if (isEditMode && editingListing) {
        const form = new FormData();
        form.set("title", title.trim());
        form.set("description", description.trim());
        form.set("category", category);
        form.set("productType", productType);
        form.set("targetAudience", targetAudience.trim());
        if (mode === "publish") {
          form.set("status", "published");
          form.set("publicationConfirmed", "true");
        } else if (mode === "draft") {
          form.set("status", "unpublished");
        }
        if (uploadFile) {
          if (uploadFile.size > maxFreebieBytes) {
            throw new Error("Replacement file must be 10 MB or smaller.");
          }
          form.set("file", uploadFile);
        }
        if (coverFile) {
          if (coverFile.size > maxCoverImageBytes) {
            throw new Error("Cover image must be 5 MB or smaller.");
          }
          form.set("cover", coverFile);
        } else if (removeExistingCover) {
          form.set("removeCover", "true");
        }

        const { listing } = await updateMyListing(user, editingListing.id, form);
        setEditingListing(listing);
        setUploadFile(null);
        setCoverFile(null);
        setRemoveExistingCover(false);
        setNotice(
          mode === "publish"
            ? `"${listing.title}" is now live on StoreWorks Marketplace.`
            : mode === "draft"
            ? `"${listing.title}" was unpublished.`
            : "Listing changes saved."
        );
        return;
      }

      if (sourceMode === "productworks") {
        if (!selectedProductId) {
          throw new Error("Select a completed ProductWorks product to import.");
        }
        const { listing, updatedExisting } = await importProductWorksListing(user, {
          productId: selectedProductId,
          exportFormat,
          title: title.trim(),
          description: description.trim(),
          category,
          productType,
          targetAudience: targetAudience.trim(),
          mode: mode === "publish" ? "publish" : "draft",
          publicationConfirmed: mode === "publish",
          updateExisting: updateExistingOnDuplicate
        });

        let finalListing = listing;
        if (coverFile) {
          if (coverFile.size > maxCoverImageBytes) {
            throw new Error("Cover image must be 5 MB or smaller.");
          }
          const coverRes = await uploadListingCover(user, listing.id, coverFile);
          finalListing = coverRes.listing;
        }

        if (finalListing.status === "published") {
          onNavigate(`/marketplace/products/${encodeURIComponent(finalListing.id)}`);
        } else {
          setNotice(
            updatedExisting
              ? "Updated your existing StoreWorks listing draft from ProductWorks."
              : "Imported as a private StoreWorks draft. Review and publish whenever you're ready."
          );
          onNavigate("/marketplace/my-products");
        }
        return;
      }

      // External file upload flow
      if (!uploadFile || !uploadFile.size) {
        throw new Error("Select a downloadable file (PDF, DOCX, ZIP, TXT, or Markdown up to 10 MB).");
      }
      if (uploadFile.size > maxFreebieBytes) {
        throw new Error("File must be 10 MB or smaller.");
      }
      if (coverFile && coverFile.size > maxCoverImageBytes) {
        throw new Error("Cover image must be 5 MB or smaller.");
      }

      const form = new FormData();
      form.set("title", title.trim());
      form.set("description", description.trim());
      form.set("category", category);
      form.set("productType", productType);
      form.set("targetAudience", targetAudience.trim());
      form.set("status", mode === "publish" ? "published" : "draft");
      if (mode === "publish") form.set("publicationConfirmed", "true");
      form.set("requestId", requestId);
      form.set("file", uploadFile);
      if (coverFile) form.set("cover", coverFile);

      const created = await createUploadedListing(user, form);
      setRequestId(crypto.randomUUID());
      if (created.listing.status === "published") {
        onNavigate(`/marketplace/products/${encodeURIComponent(created.listing.id)}`);
      } else {
        onNavigate("/marketplace/my-products");
      }
    } catch (err) {
      if (err instanceof MarketplaceApiError && err.code === "DUPLICATE_PRODUCT_LISTING") {
        setUpdateExistingOnDuplicate(true);
      }
      setError(err instanceof Error ? err.message : "Could not save this listing.");
    } finally {
      setSubmitting(null);
    }
  };

  // Live preview listing object
  const previewListing: MarketplaceListing = useMemo(() => {
    const format = isEditMode
      ? editingListing?.format || "pdf"
      : sourceMode === "productworks"
      ? mapExportFormatToExtension(exportFormat)
      : uploadFile?.name.split(".").pop()?.toLowerCase() || "pdf";
    const bytes = isEditMode
      ? uploadFile?.size || editingListing?.bytes || 0
      : uploadFile?.size || 0;
    const coverImageUrl = coverPreviewUrl
      ? coverPreviewUrl
      : removeExistingCover
      ? null
      : editingListing?.coverImageUrl || null;

    return {
      id: editingListing?.id || "preview",
      title: title.trim() || "Your Digital Product Title",
      description:
        description.trim() ||
        "Add a clear description explaining what readers get and how it helps them.",
      category,
      productType,
      targetAudience,
      format,
      bytes,
      status: editingListing?.status || "draft",
      sourceType: isEditMode ? editingListing?.sourceType || "upload" : sourceMode,
      coverImageUrl,
      downloadCount: editingListing?.downloadCount || 0,
      isFree: true,
      creator: {
        id: profile?.id || "creator",
        name: profileName.trim() || user.displayName || "Your Creator Name",
        avatarUrl: profileAvatarUrl || undefined,
        bio: profileBio.trim(),
        website: profileWebsite.trim(),
        socials: profileSocialsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      }
    };
  }, [
    isEditMode,
    editingListing,
    sourceMode,
    exportFormat,
    uploadFile,
    coverPreviewUrl,
    removeExistingCover,
    title,
    description,
    category,
    productType,
    targetAudience,
    profile,
    profileName,
    profileAvatarUrl,
    profileBio,
    profileWebsite,
    profileSocialsText,
    user.displayName
  ]);

  if (loadingPage) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-600 dark:text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" aria-hidden="true" />
        <span>Loading StoreWorks publishing studio…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => onNavigate("/marketplace/my-products")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-violet-700 dark:hover:text-violet-300 mb-2 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to My Products</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            {isEditMode ? "Edit Marketplace Listing" : "Publish or Import a Free Product"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1">
            {isEditMode
              ? "Update your listing metadata, cover art, file, or publication status."
              : "Import directly from ProductWorks or upload an external free digital product. Nothing goes public until you review and confirm."}
          </p>
        </div>

        {isEditMode && editingListing && (
          <button
            type="button"
            onClick={() => launchThreadsWorksPromotion(editingListing)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-brand-surface hover:bg-brand-surface-hover border border-brand-border px-4 py-2 text-xs sm:text-sm font-bold text-brand-text-strong transition cursor-pointer"
          >
            <Megaphone className="h-4 w-4 text-brand-text" aria-hidden="true" />
            <span>Promote in ThreadsWorks</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* 1. Account-Connected Public Creator Profile */}
      <section className={MK_PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CreatorAvatar
              name={profileName || user.displayName || "Creator"}
              avatarUrl={profileAvatarUrl || undefined}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white">
                  Public Creator Profile
                </h2>
                {profile?.profileConfirmed && profileName ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-700/50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    <span>Ready</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-surface border border-brand-border px-2 py-0.5 text-[11px] font-semibold text-brand-text-strong">
                    Synced from Account — Review &amp; Confirm
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400 truncate">
                {profileName
                  ? `${profileName}${profileWebsite ? ` · ${profileWebsite}` : ""}`
                  : "Pre-filled from your ThreadsWorks account. Private account details (such as email) are never published."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={profileBusy}
              onClick={handleSyncFromAccount}
              className={`${MK_BTN_SECONDARY} min-h-[36px] text-xs px-3`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${profileBusy ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>Sync from Account</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileOpen((o) => !o)}
              className={`${MK_BTN_SECONDARY} min-h-[36px] text-xs px-3`}
            >
              {profileOpen ? "Hide" : "Edit Public Profile"}
            </button>
          </div>
        </div>

        {profileNotice && (
          <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">{profileNotice}</p>
        )}

        {profileOpen && (
          <form onSubmit={handleSaveProfile} className="mt-5 pt-5 border-t border-slate-200 dark:border-zinc-800 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mk-prof-name" className={MK_LABEL}>
                  Public display name *
                </label>
                <input
                  id="mk-prof-name"
                  required
                  maxLength={80}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Your name or creator brand"
                  className={MK_INPUT}
                />
              </div>
              <div>
                <label htmlFor="mk-prof-website" className={MK_LABEL}>
                  Public website (optional)
                </label>
                <input
                  id="mk-prof-website"
                  type="url"
                  value={profileWebsite}
                  onChange={(e) => setProfileWebsite(e.target.value)}
                  placeholder="https://yourwebsite.com"
                  className={MK_INPUT}
                />
              </div>
            </div>

            <div>
              <label htmlFor="mk-prof-bio" className={MK_LABEL}>
                Public biography (optional, up to 600 characters)
              </label>
              <textarea
                id="mk-prof-bio"
                rows={2}
                maxLength={600}
                value={profileBio}
                onChange={(e) => setProfileBio(e.target.value)}
                placeholder="Share what you create and who your digital products help."
                className={MK_INPUT}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mk-prof-socials" className={MK_LABEL}>
                  Public social links (one https:// URL per line, up to 6)
                </label>
                <textarea
                  id="mk-prof-socials"
                  rows={3}
                  value={profileSocialsText}
                  onChange={(e) => setProfileSocialsText(e.target.value)}
                  placeholder="https://www.threads.com/@yourhandle"
                  className={MK_INPUT}
                />
              </div>
              <div className="space-y-3">
                <div>
                  <label htmlFor="mk-prof-avatar-upload" className={MK_LABEL}>
                    Profile picture (PNG, JPEG, or WebP up to 5 MB)
                  </label>
                  <input
                    id="mk-prof-avatar-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0] || null)}
                    className={MK_FILE_INPUT}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Only fields you save here appear on your public StoreWorks storefront. Your account email and private workspace data are never exposed.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={profileBusy} className={MK_BTN_PRIMARY}>
                {profileBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Saving profile…</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Save Public Profile</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Main Two-Column Editor + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Source Selector (New Listings Only) */}
          {!isEditMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSourceMode("productworks")}
                className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                  sourceMode === "productworks"
                    ? "border-violet-500 bg-brand-surface/70 dark:bg-violet-950/30 ring-2 ring-violet-500/20"
                    : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-violet-300 dark:hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                  <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <span>Import from ProductWorks</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">
                  Pick a completed product from your ProductWorks library and export directly—zero downloading or re-uploading.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSourceMode("upload")}
                className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                  sourceMode === "upload"
                    ? "border-violet-500 bg-brand-surface/70 dark:bg-violet-950/30 ring-2 ring-violet-500/20"
                    : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-violet-300 dark:hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                  <Upload className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <span>Upload External File</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">
                  Upload a free PDF, DOCX, ZIP, TXT, or Markdown resource you created outside ProductWorks.
                </p>
              </button>
            </div>
          )}

          {/* ProductWorks Library Picker */}
          {!isEditMode && sourceMode === "productworks" && (
            <section className={`${MK_PANEL} space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  Select a completed ProductWorks product
                </h2>
                <a
                  href="/workspace?app=productworks"
                  className="text-xs font-semibold text-violet-700 dark:text-violet-300 hover:underline"
                >
                  Open ProductWorks →
                </a>
              </div>

              {pwLoading ? (
                <div className="flex items-center gap-2 py-4 text-xs text-slate-500 dark:text-zinc-400">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Loading your ProductWorks library…</span>
                </div>
              ) : pwProducts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950/60 p-5 text-center space-y-2.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    No completed ProductWorks products ready yet
                  </p>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    Finish a product in ProductWorks to import it directly, or switch to Upload External File.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <a href="/workspace?app=productworks" className={`${MK_BTN_PRIMARY} text-xs`}>
                      Build in ProductWorks
                    </a>
                    <button
                      type="button"
                      onClick={() => setSourceMode("upload")}
                      className={`${MK_BTN_SECONDARY} text-xs`}
                    >
                      Upload External File
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {pwProducts.map((cand) => {
                      const active = cand.productId === selectedProductId;
                      return (
                        <button
                          key={cand.productId}
                          type="button"
                          onClick={() => applyCandidateToForm(cand)}
                          className={`w-full rounded-xl border p-3.5 text-left transition cursor-pointer ${
                            active
                              ? "border-violet-500 bg-brand-surface/60 dark:bg-violet-950/35"
                              : "border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 hover:border-violet-300 dark:hover:border-zinc-700"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-950 dark:text-white">
                              {cand.title}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-zinc-300">
                                v{cand.currentVersion} · {cand.formatLabel}
                              </span>
                              {cand.existingListingId && (
                                <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-600/40 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300">
                                  Already in StoreWorks ({cand.existingListingStatus})
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 tabular-nums">
                            {cand.completedSections}/{cand.totalSections} sections ·{" "}
                            {cand.totalWordCount.toLocaleString()} words
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {selectedCandidate && (
                    <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-zinc-800">
                      <div>
                        <label htmlFor="mk-pw-export-format" className={MK_LABEL}>
                          Select downloadable export format
                        </label>
                        <select
                          id="mk-pw-export-format"
                          value={exportFormat}
                          onChange={(e) =>
                            setExportFormat(e.target.value as ProductWorksImportFormat)
                          }
                          className={MK_SELECT}
                        >
                          {selectedCandidate.availableExportFormats.map((opt) => (
                            <option className={MK_OPTION} key={opt.id} value={opt.id}>
                              {opt.label} — {opt.detail}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                          Uses ProductWorks&apos;s verified export generator pinned to v{selectedCandidate.currentVersion}. Your original ProductWorks project and version history stay untouched.
                        </p>
                      </div>

                      {selectedCandidate.existingListingId && (
                        <div className="rounded-xl border border-amber-300 dark:border-amber-600/40 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-200 space-y-2">
                          <p className="font-semibold">
                            Duplicate protection: this product already has a StoreWorks listing ({selectedCandidate.existingListingStatus}, v{selectedCandidate.existingListingVersionNumber || 1}).
                          </p>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                              <input
                                type="checkbox"
                                checked={updateExistingOnDuplicate}
                                onChange={(e) => setUpdateExistingOnDuplicate(e.target.checked)}
                                className="h-4 w-4 rounded border-amber-400 text-violet-600"
                              />
                              <span>Update my existing StoreWorks listing with this export instead</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  `/marketplace/edit/${encodeURIComponent(
                                    selectedCandidate.existingListingId!
                                  )}`
                                )
                              }
                              className="underline font-bold cursor-pointer"
                            >
                              Open existing listing
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Listing Metadata & Files Form */}
          <section className={`${MK_PANEL} space-y-4`}>
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              Listing Details
            </h2>

            <div>
              <label htmlFor="mk-title" className={MK_LABEL}>
                Product title *
              </label>
              <input
                id="mk-title"
                required
                maxLength={160}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setRequestId(crypto.randomUUID());
                }}
                placeholder="e.g., First 1,000 Followers Content Workbook"
                className={MK_INPUT}
              />
            </div>

            <div>
              <label htmlFor="mk-desc" className={MK_LABEL}>
                Description
              </label>
              <textarea
                id="mk-desc"
                rows={5}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what is inside, what problem it helps solve, and how readers can use it."
                className={MK_INPUT}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mk-cat" className={MK_LABEL}>
                  Category
                </label>
                <select
                  id="mk-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={MK_SELECT}
                >
                  {freebieCategories.map((c) => (
                    <option className={MK_OPTION} key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mk-ptype" className={MK_LABEL}>
                  Product type
                </label>
                <select
                  id="mk-ptype"
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  className={MK_SELECT}
                >
                  {marketplaceProductTypes.map((t) => (
                    <option className={MK_OPTION} key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="mk-audience" className={MK_LABEL}>
                Target audience (optional — also used when promoting in ThreadsWorks)
              </label>
              <input
                id="mk-audience"
                maxLength={240}
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="e.g., Solo creators launching their first digital guide"
                className={MK_INPUT}
              />
            </div>

            {/* Downloadable File Input (External Upload or Replacement in Edit Mode) */}
            {(isEditMode || sourceMode === "upload") && (
              <div>
                <label htmlFor="mk-file" className={MK_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                    {isEditMode
                      ? `Replace downloadable file (optional — current: ${editingListing?.filename || editingListing?.format.toUpperCase()})`
                      : "Downloadable file * (PDF, DOCX, ZIP, TXT, or Markdown · up to 10 MB)"}
                  </span>
                </label>
                <input
                  id="mk-file"
                  type="file"
                  accept=".pdf,.docx,.zip,.md,.txt"
                  onChange={(e) => {
                    setUploadFile(e.target.files?.[0] || null);
                    setRequestId(crypto.randomUUID());
                  }}
                  className={MK_FILE_INPUT}
                />
              </div>
            )}

            {/* Cover Image Upload */}
            <div>
              <label htmlFor="mk-cover" className={MK_LABEL}>
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  Product cover image (optional · PNG, JPEG, or WebP up to 5 MB)
                </span>
              </label>
              <input
                id="mk-cover"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  setCoverFile(e.target.files?.[0] || null);
                  setRemoveExistingCover(false);
                }}
                className={MK_FILE_INPUT}
              />
              {isEditMode && editingListing?.coverImageUrl && !coverFile && (
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeExistingCover}
                    onChange={(e) => setRemoveExistingCover(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300"
                  />
                  <span>Remove current cover image</span>
                </label>
              )}
            </div>

            {/* Explicit Publication Consent */}
            <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-4">
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publicationConfirmed}
                  onChange={(e) => setPublicationConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-xs sm:text-sm text-slate-800 dark:text-zinc-200 leading-relaxed">
                  <strong>Public publication review:</strong> I confirm this free digital product, cover image, and my public creator profile are ready to be publicly listed and downloaded on StoreWorks.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {isEditMode ? (
                  <>
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => void handleSubmit("save")}
                      className={MK_BTN_SECONDARY}
                    >
                      {submitting === "save" ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Save Changes</span>
                    </button>
                    {editingListing?.status === "published" ? (
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => void handleSubmit("draft")}
                        className={MK_BTN_SECONDARY}
                      >
                        <span>Unpublish</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting !== null || !publicationConfirmed}
                        onClick={() => void handleSubmit("publish")}
                        className={MK_BTN_PRIMARY}
                      >
                        {submitting === "publish" ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>Publish to Marketplace</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => void handleSubmit("draft")}
                      className={MK_BTN_SECONDARY}
                    >
                      {submitting === "draft" ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Save as Private Draft</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting !== null || !publicationConfirmed}
                      onClick={() => void handleSubmit("publish")}
                      className={MK_BTN_PRIMARY}
                    >
                      {submitting === "publish" ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Confirm &amp; Publish Free Product</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Live Listing Preview Sidebar */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-32">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            <Eye className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>Live Marketplace Card Preview</span>
          </div>
          <MarketplaceProductCard listing={previewListing} user={user} previewOnly />
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-3.5 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
            <strong className="text-slate-900 dark:text-zinc-200">Free Marketplace Only:</strong>{" "}
            StoreWorks currently distributes free digital products so creators can build audience trust and lead magnets with zero friction. No paid checkout is required.
          </div>
        </aside>
      </div>
    </div>
  );
}
