import React, { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Megaphone,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  UserCheck,
  Wand2
} from "lucide-react";
import {
  MAX_BIO_CHARS,
  MAX_CREATOR_NAME_CHARS,
  MAX_FULL_DESCRIPTION_CHARS,
  MAX_SHORT_DESCRIPTION_CHARS,
  MAX_TARGET_AUDIENCE_CHARS,
  MAX_TITLE_CHARS,
  externalUploadFormats,
  formatBytesCompact,
  freebieCategories,
  mapExportFormatToExtension,
  marketplaceProductTypes,
  maxFreebieBytes,
  type MarketplaceCoverFitMode,
  type MarketplaceListing,
  type MarketplaceProfileResponse,
  type ProductWorksImportCandidate,
  type ProductWorksImportFormat,
  type StagedUploadResponse
} from "../../types/freeMarketplace";
import {
  buildDeterministicShortDescription,
  countUnicodeCharacters,
  validateMarketplaceListingFields,
  type MarketplaceFieldErrorKey,
  type MarketplaceFieldErrors
} from "../../lib/marketplaceText";
import {
  MarketplaceApiError,
  createUploadedListing,
  fetchEligibleProductWorksProducts,
  fetchMyListingById,
  fetchMyMarketplaceProfile,
  generateShortDescriptionFromFull,
  importProductWorksListing,
  saveMyMarketplaceProfile,
  stageMarketplaceUpload,
  syncMyMarketplaceProfileFromAccount,
  trackListingPromoHandoff,
  updateMyListing,
  uploadMyMarketplaceAvatar
} from "../../lib/marketplaceClient";
import { launchThreadsWorksPromotion } from "../../lib/marketplacePromoHandoff";
import { CoverImageStudio } from "./CoverImageStudio";
import { MarketplaceProductCard } from "./MarketplaceProductCard";
import { SafeRichText } from "./SafeRichText";
import {
  CreatorAvatar,
  MK_BTN_PRIMARY,
  MK_BTN_SECONDARY,
  MK_FILE_INPUT,
  MK_INPUT,
  MK_INPUT_ERROR,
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

const FIELD_DOM_IDS: Record<MarketplaceFieldErrorKey, string> = {
  profile: "mk-section-profile",
  title: "mk-title",
  description: "mk-desc",
  shortDescription: "mk-short-desc",
  category: "mk-cat",
  productType: "mk-ptype",
  targetAudience: "mk-audience",
  file: "mk-file",
  cover: "mk-field-cover",
  publicationConfirmed: "mk-confirm-publish"
};

export function PublishAndImportView({
  user,
  editListingId,
  initialSource,
  initialImportProductId,
  onNavigate,
  onProfileUpdated
}: PublishAndImportViewProps) {
  const isEditMode = Boolean(editListingId);
  const descRef = useRef<HTMLTextAreaElement | null>(null);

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
  const [descTab, setDescTab] = useState<"write" | "preview">("write");
  const [shortDescription, setShortDescription] = useState("");
  const [shortDescriptionManual, setShortDescriptionManual] = useState(false);
  const [shortDescGenerating, setShortDescGenerating] = useState(false);
  const [category, setCategory] = useState<string>("Guide");
  const [productType, setProductType] = useState<string>("Guide");
  const [targetAudience, setTargetAudience] = useState("");

  // Persistent staged upload state (survives validation errors without reuploading!)
  const [pendingRawFile, setPendingRawFile] = useState<File | null>(null);
  const [stagedFile, setStagedFile] = useState<StagedUploadResponse | null>(null);
  const [fileUploadProgress, setFileUploadProgress] = useState<number | null>(null);
  const [fileUploadError, setFileUploadError] = useState("");

  // Standardized 1600x1000 cover state
  const [coverFitMode, setCoverFitMode] = useState<MarketplaceCoverFitMode>("fill");
  const [coverFocalX, setCoverFocalX] = useState<number>(50);
  const [coverFocalY, setCoverFocalY] = useState<number>(50);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [stagedCover, setStagedCover] = useState<StagedUploadResponse | null>(null);
  const [coverUploadProgress, setCoverUploadProgress] = useState<number | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);

  const [previewMode, setPreviewMode] = useState<"card" | "detail">("card");
  const [publicationConfirmed, setPublicationConfirmed] = useState(false);

  const [loadingPage, setLoadingPage] = useState(true);
  const [submitting, setSubmitting] = useState<"draft" | "publish" | "save" | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<MarketplaceFieldErrors>({});
  const [notice, setNotice] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  // Unicode-aware live character counters (identical grapheme rules to server)
  const titleChars = useMemo(() => countUnicodeCharacters(title), [title]);
  const descChars = useMemo(() => countUnicodeCharacters(description), [description]);
  const shortDescChars = useMemo(() => countUnicodeCharacters(shortDescription), [shortDescription]);
  const audienceChars = useMemo(() => countUnicodeCharacters(targetAudience), [targetAudience]);
  const bioChars = useMemo(() => countUnicodeCharacters(profileBio), [profileBio]);

  // Auto-keep short description synced from full description ONLY when not manually edited
  useEffect(() => {
    if (shortDescriptionManual) return;
    const auto = buildDeterministicShortDescription(description, title, category);
    setShortDescription(auto);
  }, [description, title, category, shortDescriptionManual]);

  const scrollToFirstFieldError = (errs: MarketplaceFieldErrors) => {
    const order: MarketplaceFieldErrorKey[] = [
      "profile",
      "title",
      "description",
      "shortDescription",
      "category",
      "productType",
      "targetAudience",
      "file",
      "cover",
      "publicationConfirmed"
    ];
    const firstKey = order.find((k) => Boolean(errs[k]));
    if (!firstKey || typeof document === "undefined") return;
    if (firstKey === "profile") setProfileOpen(true);
    const el = document.getElementById(FIELD_DOM_IDS[firstKey]);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      if ("focus" in el && typeof (el as HTMLElement).focus === "function") {
        window.setTimeout(() => (el as HTMLElement).focus(), 200);
      }
    }
  };

  const clearFieldError = (key: MarketplaceFieldErrorKey) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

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
    setShortDescription(
      candidate.shortDescription ||
        buildDeterministicShortDescription(candidate.description, candidate.title, candidate.category)
    );
    setShortDescriptionManual(false);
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
          setShortDescription(item.shortDescription || "");
          setShortDescriptionManual(Boolean(item.shortDescriptionManuallyEdited || item.shortDescription));
          setCategory(item.category || "Guide");
          setProductType(item.productType || item.category || "Guide");
          setTargetAudience(item.targetAudience || "");
          setCoverFitMode(item.coverFitMode || "fill");
          setCoverFocalX(item.coverFocalX ?? 50);
          setCoverFocalY(item.coverFocalY ?? 50);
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

  // Stage digital product file immediately on select with real upload progress
  const runStageProductFile = async (file: File) => {
    setFileUploadError("");
    clearFieldError("file");
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!externalUploadFormats.some((f) => f === ext)) {
      const msg = `Unsupported file format (.${ext || "unknown"}). Upload a PDF, DOCX, ZIP, TXT, or Markdown file.`;
      setFileUploadError(msg);
      setFieldErrors((prev) => ({ ...prev, file: msg }));
      return;
    }
    if (file.size <= 0) {
      const msg = "The selected file is empty (0 bytes). Choose a valid digital product file.";
      setFileUploadError(msg);
      setFieldErrors((prev) => ({ ...prev, file: msg }));
      return;
    }
    if (file.size > maxFreebieBytes) {
      const msg = `This file is ${formatBytesCompact(file.size)}, which exceeds the 10 MB limit.`;
      setFileUploadError(msg);
      setFieldErrors((prev) => ({ ...prev, file: msg }));
      return;
    }

    setPendingRawFile(file);
    setStagedFile(null);
    setFileUploadProgress(5);
    try {
      const staged = await stageMarketplaceUpload(user, "file", file, (pct) => {
        setFileUploadProgress(pct);
      });
      setStagedFile(staged);
      setFileUploadProgress(100);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "File upload failed. Click Retry upload.";
      setFileUploadError(msg);
      setFieldErrors((prev) => ({ ...prev, file: msg }));
      setFileUploadProgress(null);
    }
  };

  // Stage processed 1600x1000 cover image when ready
  const handleProcessedCoverReady = async (file: File | null, previewUrl: string | null) => {
    setCoverFile(file);
    setCoverPreviewUrl(previewUrl);
    setStagedCover(null);
    clearFieldError("cover");
    if (!file) {
      setCoverUploadProgress(null);
      return;
    }
    setCoverUploadProgress(5);
    try {
      const staged = await stageMarketplaceUpload(user, "cover", file, (pct) => {
        setCoverUploadProgress(pct);
      });
      setStagedCover(staged);
      setCoverUploadProgress(100);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cover upload failed.";
      setFieldErrors((prev) => ({ ...prev, cover: msg }));
      setCoverUploadProgress(null);
    }
  };

  const handleGenerateShortDescription = async () => {
    if (!title.trim() && !description.trim()) {
      setFieldErrors((prev) => ({
        ...prev,
        description: "Add a title or full description before generating a short summary."
      }));
      return;
    }
    setShortDescGenerating(true);
    clearFieldError("shortDescription");
    try {
      const res = await generateShortDescriptionFromFull(user, {
        title: title.trim(),
        description,
        category,
        targetAudience: targetAudience.trim()
      });
      setShortDescription(res.shortDescription);
      setShortDescriptionManual(true);
    } catch {
      setShortDescription(buildDeterministicShortDescription(description, title, category));
    } finally {
      setShortDescGenerating(false);
    }
  };

  const insertFormatting = (kind: "heading" | "bold" | "italic" | "ul" | "ol" | "link") => {
    const el = descRef.current;
    const start = el?.selectionStart ?? description.length;
    const end = el?.selectionEnd ?? description.length;
    const selected = description.slice(start, end);
    let snippet = "";
    if (kind === "heading") snippet = `\n## ${selected || "Section Heading"}\n`;
    else if (kind === "bold") snippet = `**${selected || "bold text"}**`;
    else if (kind === "italic") snippet = `*${selected || "italic text"}*`;
    else if (kind === "ul") snippet = `\n- ${selected || "Key takeaway"}`;
    else if (kind === "ol") snippet = `\n1. ${selected || "Step one"}`;
    else if (kind === "link") snippet = `[${selected || "Resource link"}](https://example.com)`;
    const next = description.slice(0, start) + snippet + description.slice(end);
    setDescription(next);
    clearFieldError("description");
    window.setTimeout(() => {
      if (el) {
        el.focus();
        const cursor = start + snippet.length;
        el.setSelectionRange(cursor, cursor);
      }
    }, 20);
  };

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
    clearFieldError("profile");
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

    // Client-side validation using the EXACT same shared validator as the server
    const validation = validateMarketplaceListingFields({
      title,
      description,
      shortDescription,
      category,
      productType,
      targetAudience,
      allowedCategories: freebieCategories,
      allowedProductTypes: marketplaceProductTypes
    });
    const nextErrors: MarketplaceFieldErrors = { ...validation.fieldErrors };

    if (mode === "publish") {
      if (!profileName.trim()) {
        nextErrors.profile = "Save your public creator display name before publishing.";
      }
      if (!publicationConfirmed) {
        nextErrors.publicationConfirmed =
          "Check the public publication review box before publishing to StoreWorks.";
      }
    }

    if (!isEditMode && sourceMode === "upload" && !stagedFile && !pendingRawFile) {
      nextErrors.file = "Select a downloadable file (PDF, DOCX, ZIP, TXT, or Markdown up to 10 MB).";
    }
    if (!isEditMode && sourceMode === "productworks" && !selectedProductId) {
      setError("Select a completed ProductWorks product to import.");
      return;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(Object.values(nextErrors)[0] || "Please fix the highlighted fields below.");
      scrollToFirstFieldError(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(mode);

    try {
      // Auto-save unconfirmed profile fields when publishing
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
        const { listing } = await updateMyListing(user, editingListing.id, {
          title: validation.normalized.title,
          description: validation.normalized.description,
          shortDescription: validation.normalized.shortDescription || undefined,
          shortDescriptionManuallyEdited: shortDescriptionManual,
          category,
          productType,
          targetAudience: validation.normalized.targetAudience,
          ...(mode === "publish"
            ? { status: "published", publicationConfirmed: true }
            : mode === "draft"
            ? { status: "unpublished" }
            : {}),
          ...(stagedFile ? { stagedFileId: stagedFile.stagedUploadId } : {}),
          ...(stagedCover ? { stagedCoverId: stagedCover.stagedUploadId } : {}),
          ...(removeExistingCover && !stagedCover ? { removeCover: true } : {}),
          coverFitMode,
          coverFocalX,
          coverFocalY
        });
        setEditingListing(listing);
        setPendingRawFile(null);
        setStagedFile(null);
        setCoverFile(null);
        setStagedCover(null);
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
        const { listing, updatedExisting } = await importProductWorksListing(user, {
          productId: selectedProductId,
          exportFormat,
          title: validation.normalized.title,
          description: validation.normalized.description,
          shortDescription: validation.normalized.shortDescription || undefined,
          shortDescriptionManuallyEdited: shortDescriptionManual,
          category,
          productType,
          targetAudience: validation.normalized.targetAudience,
          mode: mode === "publish" ? "publish" : "draft",
          publicationConfirmed: mode === "publish",
          updateExisting: updateExistingOnDuplicate,
          ...(stagedCover ? { stagedCoverId: stagedCover.stagedUploadId } : {}),
          coverFitMode,
          coverFocalX,
          coverFocalY
        });

        if (listing.status === "published") {
          onNavigate(`/marketplace/products/${encodeURIComponent(listing.id)}`);
        } else {
          setNotice(
            updatedExisting
              ? "Updated your existing StoreWorks listing draft from ProductWorks."
              : "Imported as a private StoreWorks draft."
          );
          onNavigate("/marketplace/my-products");
        }
        return;
      }

      // External upload: prefer zero-reupload stagedFileId / stagedCoverId when already uploaded
      let created: { id: string; listing: MarketplaceListing };
      if (stagedFile) {
        created = await createUploadedListing(user, {
          title: validation.normalized.title,
          description: validation.normalized.description,
          shortDescription: validation.normalized.shortDescription || undefined,
          shortDescriptionManuallyEdited: shortDescriptionManual,
          category,
          productType,
          targetAudience: validation.normalized.targetAudience,
          status: mode === "publish" ? "published" : "draft",
          publicationConfirmed: mode === "publish",
          requestId,
          stagedFileId: stagedFile.stagedUploadId,
          ...(stagedCover ? { stagedCoverId: stagedCover.stagedUploadId } : {}),
          coverFitMode,
          coverFocalX,
          coverFocalY
        });
      } else {
        const form = new FormData();
        form.set("title", validation.normalized.title);
        form.set("description", validation.normalized.description);
        if (validation.normalized.shortDescription) {
          form.set("shortDescription", validation.normalized.shortDescription);
          form.set("shortDescriptionManuallyEdited", String(shortDescriptionManual));
        }
        form.set("category", category);
        form.set("productType", productType);
        form.set("targetAudience", validation.normalized.targetAudience);
        form.set("status", mode === "publish" ? "published" : "draft");
        if (mode === "publish") form.set("publicationConfirmed", "true");
        form.set("requestId", requestId);
        form.set("coverFitMode", coverFitMode);
        form.set("coverFocalX", String(coverFocalX));
        form.set("coverFocalY", String(coverFocalY));
        if (pendingRawFile) form.set("file", pendingRawFile);
        if (stagedCover) {
          form.set("stagedCoverId", stagedCover.stagedUploadId);
        } else if (coverFile) {
          form.set("cover", coverFile);
        }
        created = await createUploadedListing(user, form);
      }

      // Only rotate idempotency key AFTER successful creation so retries stay idempotent!
      setRequestId(crypto.randomUUID());
      if (created.listing.status === "published") {
        onNavigate(`/marketplace/products/${encodeURIComponent(created.listing.id)}`);
      } else {
        onNavigate("/marketplace/my-products");
      }
    } catch (err) {
      if (err instanceof MarketplaceApiError) {
        if (err.code === "DUPLICATE_PRODUCT_LISTING") {
          setUpdateExistingOnDuplicate(true);
        }
        if (err.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
          scrollToFirstFieldError(err.fieldErrors);
        }
      }
      setError(err instanceof Error ? err.message : "Could not save this listing.");
    } finally {
      setSubmitting(null);
    }
  };

  // Live preview listing object (never displays misleading 0 KB!)
  const previewListing: MarketplaceListing = useMemo(() => {
    const format = isEditMode
      ? stagedFile?.format || editingListing?.format || "pdf"
      : sourceMode === "productworks"
      ? mapExportFormatToExtension(exportFormat)
      : stagedFile?.format || pendingRawFile?.name.split(".").pop()?.toLowerCase() || "pdf";
    const bytes = isEditMode
      ? stagedFile?.bytes || pendingRawFile?.size || editingListing?.bytes || 0
      : sourceMode === "upload"
      ? stagedFile?.bytes || pendingRawFile?.size || 0
      : 0;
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
      shortDescription:
        shortDescription.trim() ||
        buildDeterministicShortDescription(description, title || "Your Digital Product", category),
      category,
      productType,
      targetAudience,
      format,
      bytes,
      status: editingListing?.status || "draft",
      sourceType: isEditMode ? editingListing?.sourceType || "upload" : sourceMode,
      coverImageUrl,
      coverFitMode: coverFile ? "fill" : coverFitMode,
      coverFocalX: coverFile ? 50 : coverFocalX,
      coverFocalY: coverFile ? 50 : coverFocalY,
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
    stagedFile,
    pendingRawFile,
    coverPreviewUrl,
    coverFile,
    coverFitMode,
    coverFocalX,
    coverFocalY,
    removeExistingCover,
    title,
    description,
    shortDescription,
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

  const step1Done = isEditMode || (sourceMode === "productworks" ? Boolean(selectedProductId) : Boolean(stagedFile));
  const step2Done = Boolean(title.trim()) && descChars <= MAX_FULL_DESCRIPTION_CHARS && shortDescChars <= MAX_SHORT_DESCRIPTION_CHARS;
  const step3Done = Boolean(coverPreviewUrl || (!removeExistingCover && editingListing?.coverImageUrl));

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
              ? "Update your product details, cover artwork, file, or visibility without losing existing data."
              : "Import directly from ProductWorks or upload an external free digital product. Nothing goes public until you confirm."}
          </p>
        </div>

        {isEditMode && editingListing && (
          <button
            type="button"
            onClick={() =>
              launchThreadsWorksPromotion(editingListing, {
                onTrackHandoff: () => trackListingPromoHandoff(user, editingListing.id)
              })
            }
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-brand-surface hover:bg-brand-surface-hover border border-brand-border px-4 py-2 text-xs sm:text-sm font-bold text-brand-text-strong transition cursor-pointer"
          >
            <Megaphone className="h-4 w-4 text-brand-text" aria-hidden="true" />
            <span>Promote in ThreadsWorks</span>
          </button>
        )}
      </div>

      {/* Streamlined 5-Step Workflow Progress Bar */}
      <ol
        aria-label="Publication steps"
        className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs"
      >
        {[
          { num: 1, label: isEditMode ? "File" : "Select / Import", done: step1Done, href: "#mk-step-source" },
          { num: 2, label: "Product Details", done: step2Done, href: "#mk-step-details" },
          { num: 3, label: "16:10 Cover", done: step3Done, href: "#mk-field-cover" },
          { num: 4, label: "Preview", done: step2Done, href: "#mk-step-preview" },
          { num: 5, label: "Publish", done: publicationConfirmed, href: "#mk-step-publish" }
        ].map((step) => (
          <li key={step.num}>
            <a
              href={step.href}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-semibold transition ${
                step.done
                  ? "border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                  : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 text-slate-700 dark:text-zinc-300 hover:border-violet-400"
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  step.done
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300"
                }`}
              >
                {step.done ? <Check className="h-3 w-3" aria-hidden="true" /> : step.num}
              </span>
              <span className="truncate">{step.label}</span>
            </a>
          </li>
        ))}
      </ol>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 space-y-1"
        >
          <div className="flex items-start gap-2.5 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {Object.keys(fieldErrors).length > 1 && (
            <ul className="list-disc pl-8 text-xs space-y-0.5">
              {Object.entries(fieldErrors).map(([key, msg]) => (
                <li key={key}>{msg}</li>
              ))}
            </ul>
          )}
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

      {/* Account-Connected Public Creator Profile */}
      <section id="mk-section-profile" className={MK_PANEL}>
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

          <div className="flex flex-wrap items-center gap-2">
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

        {fieldErrors.profile && (
          <p role="alert" className="mt-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {fieldErrors.profile}
          </p>
        )}

        {profileNotice && (
          <p className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {profileNotice}
          </p>
        )}

        {profileOpen && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-5 pt-5 border-t border-slate-200 dark:border-zinc-800 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="mk-prof-name" className={`${MK_LABEL} mb-0`}>
                    Public display name *
                  </label>
                  <span className="text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                    {countUnicodeCharacters(profileName)} / {MAX_CREATOR_NAME_CHARS}
                  </span>
                </div>
                <input
                  id="mk-prof-name"
                  required
                  value={profileName}
                  onChange={(e) => {
                    setProfileName(e.target.value);
                    clearFieldError("profile");
                  }}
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
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="mk-prof-bio" className={`${MK_LABEL} mb-0`}>
                  Public biography (optional)
                </label>
                <span
                  className={`text-[11px] tabular-nums ${
                    bioChars > MAX_BIO_CHARS
                      ? "font-bold text-rose-600 dark:text-rose-400"
                      : "text-slate-500 dark:text-zinc-400"
                  }`}
                >
                  {bioChars} / {MAX_BIO_CHARS}
                </span>
              </div>
              <textarea
                id="mk-prof-bio"
                rows={2}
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
          {/* Step 1: Source Selector (New Listings Only) */}
          {!isEditMode && (
            <div id="mk-step-source" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  Upload a free PDF, DOCX, ZIP, TXT, or Markdown resource (up to 10 MB).
                </p>
              </button>
            </div>
          )}

          {/* ProductWorks Library Picker */}
          {!isEditMode && sourceMode === "productworks" && (
            <section className={`${MK_PANEL} space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  1. Select a completed ProductWorks product
                </h2>
                <a
                  href="/apps/productworks"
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
                    <a href="/apps/productworks" className={`${MK_BTN_PRIMARY} text-xs`}>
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
                          Pinned to v{selectedCandidate.currentVersion}. Original ProductWorks drafts and version history stay untouched.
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
                              <span>Update my existing StoreWorks listing instead</span>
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

          {/* Step 2 & 3: Listing Details, Rich Description, Short Summary, File & 16:10 Cover */}
          <section id="mk-step-details" className={`${MK_PANEL} space-y-5`}>
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              2. Product Information
            </h2>

            {/* Title */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="mk-title" className={`${MK_LABEL} mb-0`}>
                  Product title *
                </label>
                <span
                  className={`text-[11px] tabular-nums ${
                    titleChars > MAX_TITLE_CHARS
                      ? "font-bold text-rose-600 dark:text-rose-400"
                      : "text-slate-500 dark:text-zinc-400"
                  }`}
                >
                  {titleChars.toLocaleString()} / {MAX_TITLE_CHARS.toLocaleString()}
                </span>
              </div>
              <input
                id="mk-title"
                required
                aria-invalid={Boolean(fieldErrors.title)}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  clearFieldError("title");
                }}
                placeholder="e.g., First 1,000 Followers Content Workbook"
                className={fieldErrors.title ? MK_INPUT_ERROR : MK_INPUT}
              />
              {fieldErrors.title && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {fieldErrors.title}
                </p>
              )}
            </div>

            {/* Full Description (up to 10,000 Unicode characters + Rich Text Toolbar & Preview) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="mk-desc" className={`${MK_LABEL} mb-0`}>
                  Full description (up to {MAX_FULL_DESCRIPTION_CHARS.toLocaleString()} characters · supports formatting, emojis &amp; international text)
                </label>
                <span
                  data-testid="mk-desc-counter"
                  className={`text-[11px] tabular-nums ${
                    descChars > MAX_FULL_DESCRIPTION_CHARS
                      ? "font-bold text-rose-600 dark:text-rose-400"
                      : descChars > MAX_FULL_DESCRIPTION_CHARS * 0.9
                      ? "font-semibold text-amber-600 dark:text-amber-400"
                      : "text-slate-500 dark:text-zinc-400"
                  }`}
                >
                  {descChars.toLocaleString()} / {MAX_FULL_DESCRIPTION_CHARS.toLocaleString()}
                </span>
              </div>

              {/* Formatting Toolbar + Write/Preview Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border border-b-0 border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 px-2.5 py-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: "heading", label: "Heading", icon: Heading2 },
                    { id: "bold", label: "Bold", icon: Bold },
                    { id: "italic", label: "Italic", icon: Italic },
                    { id: "ul", label: "Bullets", icon: List },
                    { id: "ol", label: "Numbered", icon: ListOrdered },
                    { id: "link", label: "Link", icon: Link2 }
                  ].map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        title={tool.label}
                        onClick={() => insertFormatting(tool.id as any)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-200/80 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setDescTab("write")}
                    className={`rounded-md px-2.5 py-1 cursor-pointer ${
                      descTab === "write"
                        ? "bg-violet-600 text-white"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setDescTab("preview")}
                    className={`rounded-md px-2.5 py-1 cursor-pointer ${
                      descTab === "preview"
                        ? "bg-violet-600 text-white"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Preview
                  </button>
                </div>
              </div>

              {descTab === "write" ? (
                <textarea
                  ref={descRef}
                  id="mk-desc"
                  rows={8}
                  aria-invalid={Boolean(fieldErrors.description)}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    clearFieldError("description");
                  }}
                  placeholder="Paste directly from ChatGPT or Google Docs — headings (##), **bold**, *italic*, bullet points, numbered lists, emojis, symbols (™, ©, ®, €, →), and https:// links are all supported."
                  className={`${
                    fieldErrors.description ? MK_INPUT_ERROR : MK_INPUT
                  } rounded-t-none -mt-2`}
                />
              ) : (
                <div className="min-h-[190px] rounded-b-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 p-4 -mt-2">
                  {description.trim() ? (
                    <SafeRichText content={description} />
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Nothing written yet. Switch to Write to add your formatted product description.
                    </p>
                  )}
                </div>
              )}

              {fieldErrors.description && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {/* Short Description (auto-derived or AI-generated, editable, never overwritten without permission) */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="mk-short-desc" className={`${MK_LABEL} mb-0`}>
                  Short card summary (appears on marketplace cards · auto-filled from full description)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={shortDescGenerating}
                    onClick={() => void handleGenerateShortDescription()}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-300 dark:border-violet-700/60 bg-violet-50 dark:bg-violet-950/40 px-2.5 py-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-950/70 disabled:opacity-50 cursor-pointer"
                  >
                    {shortDescGenerating ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Wand2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{shortDescGenerating ? "Summarizing…" : "Generate with AI"}</span>
                  </button>
                  <span
                    data-testid="mk-short-desc-counter"
                    className={`text-[11px] tabular-nums ${
                      shortDescChars > MAX_SHORT_DESCRIPTION_CHARS
                        ? "font-bold text-rose-600 dark:text-rose-400"
                        : "text-slate-500 dark:text-zinc-400"
                    }`}
                  >
                    {shortDescChars} / {MAX_SHORT_DESCRIPTION_CHARS}
                  </span>
                </div>
              </div>
              <textarea
                id="mk-short-desc"
                rows={2}
                aria-invalid={Boolean(fieldErrors.shortDescription)}
                value={shortDescription}
                onChange={(e) => {
                  setShortDescription(e.target.value);
                  setShortDescriptionManual(Boolean(e.target.value.trim()));
                  clearFieldError("shortDescription");
                }}
                placeholder="Concise 1–2 sentence preview shown on mobile and desktop marketplace cards."
                className={fieldErrors.shortDescription ? MK_INPUT_ERROR : MK_INPUT}
              />
              {fieldErrors.shortDescription && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  {fieldErrors.shortDescription}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mk-cat" className={MK_LABEL}>
                  Category
                </label>
                <select
                  id="mk-cat"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    clearFieldError("category");
                  }}
                  className={MK_SELECT}
                >
                  {freebieCategories.map((c) => (
                    <option className={MK_OPTION} key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {fieldErrors.category && (
                  <p role="alert" className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                    {fieldErrors.category}
                  </p>
                )}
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
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="mk-audience" className={`${MK_LABEL} mb-0`}>
                  Target audience (optional — reused when promoting in ThreadsWorks)
                </label>
                <span className="text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                  {audienceChars} / {MAX_TARGET_AUDIENCE_CHARS}
                </span>
              </div>
              <input
                id="mk-audience"
                aria-invalid={Boolean(fieldErrors.targetAudience)}
                value={targetAudience}
                onChange={(e) => {
                  setTargetAudience(e.target.value);
                  clearFieldError("targetAudience");
                }}
                placeholder="e.g., Solo creators launching their first digital guide"
                className={fieldErrors.targetAudience ? MK_INPUT_ERROR : MK_INPUT}
              />
              {fieldErrors.targetAudience && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {fieldErrors.targetAudience}
                </p>
              )}
            </div>

            {/* Downloadable File Upload with Real Progress & Zero-Reupload Retry Persistence */}
            {(isEditMode || sourceMode === "upload") && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <label htmlFor="mk-file" className={MK_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                    {isEditMode
                      ? `Replace downloadable file (optional · current: ${editingListing?.filename || editingListing?.format.toUpperCase()}${
                          editingListing?.bytes ? ` · ${formatBytesCompact(editingListing.bytes)}` : ""
                        })`
                      : "Downloadable digital product file * (PDF, DOCX, ZIP, TXT, or Markdown · up to 10 MB)"}
                  </span>
                </label>
                <input
                  id="mk-file"
                  type="file"
                  accept=".pdf,.docx,.zip,.md,.txt"
                  onChange={(e) => {
                    const selected = e.target.files?.[0] || null;
                    if (selected) void runStageProductFile(selected);
                  }}
                  className={MK_FILE_INPUT}
                />

                {typeof fileUploadProgress === "number" && fileUploadProgress > 0 && fileUploadProgress < 100 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                      <span>Uploading and verifying file…</span>
                      <span className="tabular-nums">{fileUploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-violet-600 transition-all duration-150"
                        style={{ width: `${fileUploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {stagedFile && (
                  <div className="rounded-xl border border-emerald-300/80 dark:border-emerald-700/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold break-all">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      {stagedFile.filename} · {(stagedFile.format || "").toUpperCase()} ·{" "}
                      {formatBytesCompact(stagedFile.bytes)} (verified &amp; ready — preserved on retry)
                    </span>
                  </div>
                )}

                {(fileUploadError || fieldErrors.file) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                    <span role="alert" className="font-medium">
                      {fileUploadError || fieldErrors.file}
                    </span>
                    {pendingRawFile && !stagedFile && (
                      <button
                        type="button"
                        onClick={() => void runStageProductFile(pendingRawFile)}
                        className="underline font-bold cursor-pointer"
                      >
                        Retry upload
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Standardized 1600x1000 Product Cover Studio */}
            <div className="pt-3 border-t border-slate-100 dark:border-zinc-800">
              <h3 className="text-sm font-bold text-slate-950 dark:text-white mb-3">
                3. Standardized 16:10 Product Cover
              </h3>
              <CoverImageStudio
                existingCoverUrl={editingListing?.coverImageUrl}
                fitMode={coverFitMode}
                focalX={coverFocalX}
                focalY={coverFocalY}
                removeExistingCover={removeExistingCover}
                uploadProgress={coverUploadProgress}
                stagedCoverInfo={stagedCover}
                error={fieldErrors.cover}
                onChangeFitMode={setCoverFitMode}
                onChangeFocal={(x, y) => {
                  setCoverFocalX(x);
                  setCoverFocalY(y);
                }}
                onChangeRemoveExisting={setRemoveExistingCover}
                onProcessedCoverReady={(file, url) => void handleProcessedCoverReady(file, url)}
              />
            </div>

            {/* Step 5: Explicit Publication Consent & Actions */}
            <div id="mk-step-publish" className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-4">
              <label
                id="mk-confirm-publish"
                className={`flex items-start gap-2.5 rounded-xl border p-3.5 cursor-pointer ${
                  fieldErrors.publicationConfirmed
                    ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/30"
                    : "border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                }`}
              >
                <input
                  type="checkbox"
                  checked={publicationConfirmed}
                  onChange={(e) => {
                    setPublicationConfirmed(e.target.checked);
                    clearFieldError("publicationConfirmed");
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span className="text-xs sm:text-sm text-slate-800 dark:text-zinc-200 leading-relaxed">
                  <strong>Public publication review:</strong> I confirm this free digital product, cover image, and my public creator profile are ready to be publicly listed and downloaded on StoreWorks.
                </span>
              </label>

              {fieldErrors.publicationConfirmed && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  {fieldErrors.publicationConfirmed}
                </p>
              )}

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
                        disabled={submitting !== null}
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
                      disabled={submitting !== null}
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

        {/* Step 4: Live Card & Detail Preview Sidebar */}
        <aside id="mk-step-preview" className="lg:col-span-4 space-y-4 lg:sticky lg:top-32">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              <Eye className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <span>4. Live Preview</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPreviewMode("card")}
                className={`rounded-md px-2 py-0.5 cursor-pointer ${
                  previewMode === "card"
                    ? "bg-violet-600 text-white"
                    : "text-slate-600 dark:text-zinc-400"
                }`}
              >
                Card
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("detail")}
                className={`rounded-md px-2 py-0.5 cursor-pointer ${
                  previewMode === "detail"
                    ? "bg-violet-600 text-white"
                    : "text-slate-600 dark:text-zinc-400"
                }`}
              >
                Detail
              </button>
            </div>
          </div>

          {previewMode === "card" ? (
            <MarketplaceProductCard
              listing={previewListing}
              user={user}
              previewOnly
              pendingFileSizeLabel={
                sourceMode === "productworks" && !isEditMode ? "Exported on save" : undefined
              }
            />
          ) : (
            <div className={`${MK_PANEL} space-y-3 max-h-[520px] overflow-y-auto`}>
              <h3 className="text-base font-bold text-slate-950 dark:text-white break-words">
                {previewListing.title}
              </h3>
              {previewListing.shortDescription && (
                <p className="text-xs text-slate-600 dark:text-zinc-400 italic">
                  {previewListing.shortDescription}
                </p>
              )}
              <div className="border-t border-slate-100 dark:border-zinc-800 pt-3">
                <SafeRichText content={previewListing.description} />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/70 p-3.5 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
            <strong className="text-slate-900 dark:text-zinc-200">Free Marketplace Distribution:</strong>{" "}
            StoreWorks distributes free digital products so creators can build audience trust with zero friction. All descriptions, Unicode symbols, and 16:10 covers are validated and preserved across retries.
          </div>
        </aside>
      </div>
    </div>
  );
}
