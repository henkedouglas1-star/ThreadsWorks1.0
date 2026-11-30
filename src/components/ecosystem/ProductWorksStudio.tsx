import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  Check,
  FolderOpen,
  Loader2,
  PlusCircle,
  Sparkles
} from "lucide-react";
import {
  getFormatDefinition,
  type BrandThemePresetId,
  type GuidedWorkflowStage,
  type ProductBlueprint,
  type ProductDocument,
  type ProductGuidedPreferences,
  type ProductJob,
  type ProductProject,
  type ProductStrategy,
  type ProductWorksContextSummary,
  type ProductWorksEntitlementStatus,
  type SavedKnowledgeUnit
} from "../../types/productworks";
import {
  archiveProductProject,
  cancelProductJob,
  createAndDownloadProductExport,
  fetchProductDocument,
  fetchProductJob,
  fetchProductWorksContext,
  fetchProductWorksProducts,
  fetchProductWorksProjects,
  fetchProductWorksStatus,
  fetchSavedKnowledge,
  generateProductBlueprintRequest,
  generateProductStrategyRequest,
  retryProductById,
  retryProductJob,
  saveGuidedDraft,
  saveKnowledgeFromProduct,
  startProductGeneration,
  startProductWorksCheckout,
  syncProductToSharedBrain,
  updateKnowledgeApproval
} from "../../services/productworksClient";
import { ProductWorksEditorWorkspace } from "./ProductWorksEditorWorkspace";
import { ProductWorksEnhancedPanel } from "./ProductWorksEnhancedPanel";
import { WorkflowProgressBar } from "./productworks/WorkflowProgressBar";
import { CompactEntitlementBar } from "./productworks/CompactEntitlementBar";
import { IdeaStageView } from "./productworks/IdeaStageView";
import { StrategyStageView } from "./productworks/StrategyStageView";
import { BlueprintStageView } from "./productworks/BlueprintStageView";
import { CreateProgressStageView } from "./productworks/CreateProgressStageView";
import { FinishStageView } from "./productworks/FinishStageView";
import { MyProductsView } from "./productworks/MyProductsView";

interface ProductWorksStudioProps {
  onNavigateToThreadsWorksLibrary?: () => void;
  onOpenEcosystemDraft?: (appId: "offerworks" | "funnelworks" | "storeworks" | "deliveryworks", assetId: string) => void;
  onOpenOriginalStudio?: () => void;
}

type StudioView = "create" | "products" | "knowledge" | "editor" | "launch_kit";

const ACTIVE_JOB_STORAGE_KEY = "productworks_active_job_id";
const ACTIVE_DRAFT_STORAGE_KEY = "productworks_active_draft_id";
const TERMINAL_JOB_STATES = new Set(["ready_for_review", "partially_completed", "failed", "cancelled"]);

function safeSessionGet(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage restriction in private iframes
  }
}

function safeSessionRemove(key: string): void {
  try {
    if (typeof window !== "undefined") window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage restriction
  }
}

export function ProductWorksStudio({
  onNavigateToThreadsWorksLibrary,
  onOpenEcosystemDraft,
  onOpenOriginalStudio
}: ProductWorksStudioProps) {
  const [view, setView] = useState<StudioView>("create");
  const [entitlement, setEntitlement] = useState<ProductWorksEntitlementStatus | null>(null);
  const [products, setProducts] = useState<ProductDocument[]>([]);
  const [projects, setProjects] = useState<ProductProject[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [activeProduct, setActiveProduct] = useState<ProductDocument | null>(null);

  // Shared Intelligence & Knowledge Library State
  const [contextSummary, setContextSummary] = useState<ProductWorksContextSummary | null>(null);
  const [loadingContext, setLoadingContext] = useState(true);
  const [knowledge, setKnowledge] = useState<SavedKnowledgeUnit[]>([]);
  const [knowledgeBusy, setKnowledgeBusy] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState("");

  // Guided 5-Stage Creation Session State
  const [workflowStage, setWorkflowStage] = useState<GuidedWorkflowStage>("idea");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [idea, setIdea] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [useSharedIntelligence, setUseSharedIntelligence] = useState(true);
  const [selectedKnowledgeIds, setSelectedKnowledgeIds] = useState<string[]>([]);
  const [strategy, setStrategy] = useState<ProductStrategy | null>(null);
  const [blueprint, setBlueprint] = useState<ProductBlueprint | null>(null);
  const [preferences, setPreferences] = useState<ProductGuidedPreferences>({
    lengthPreference: "standard"
  });
  const [themePreset, setThemePreset] = useState<BrandThemePresetId>("minimal_editorial");

  // Stage Action Busy States
  const [buildingStrategy, setBuildingStrategy] = useState(false);
  const [regeneratingStrategy, setRegeneratingStrategy] = useState(false);
  const [buildingBlueprint, setBuildingBlueprint] = useState(false);
  const [regeneratingBlueprint, setRegeneratingBlueprint] = useState(false);
  const [startingGeneration, setStartingGeneration] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [showNewConfirm, setShowNewConfirm] = useState(false);

  // Durable Job & Recovery State
  const [activeJob, setActiveJob] = useState<(ProductJob & { stale?: boolean }) | null>(null);
  const [retryingJob, setRetryingJob] = useState(false);
  const [cancellingJob, setCancellingJob] = useState(false);
  const [retryingProductId, setRetryingProductId] = useState<string | null>(null);
  const [syncingBrain, setSyncingBrain] = useState(false);

  // Commerce & Notifications
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const checkoutLock = useRef(false);
  const retryLock = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const draftProjects = useMemo(
    () =>
      projects.filter(
        (p) => p.status === "draft" && !p.activeProductId && Boolean(p.idea?.trim())
      ),
    [projects]
  );

  const hydrateDraftIntoSession = useCallback((draft: ProductProject) => {
    setProjectId(draft.id);
    setIdea(draft.idea || "");
    setSourceNotes(draft.sourceNotes || "");
    setUseSharedIntelligence(draft.useSharedIntelligence !== false);
    setSelectedKnowledgeIds(Array.isArray(draft.selectedKnowledgeIds) ? draft.selectedKnowledgeIds : []);
    const restoredStrategy = draft.approvedStrategy || draft.strategy || null;
    const restoredBlueprint = draft.approvedBlueprint || null;
    setStrategy(restoredStrategy);
    setBlueprint(restoredBlueprint);
    setPreferences(draft.preferences || { lengthPreference: "standard" });
    setThemePreset(draft.themePreset || "minimal_editorial");
    setActiveJob(null);
    setActiveProduct(null);

    let nextStage: GuidedWorkflowStage = draft.workflowStage || "idea";
    if (nextStage === "blueprint" && !restoredBlueprint) {
      nextStage = restoredStrategy ? "strategy" : "idea";
    } else if (nextStage === "strategy" && !restoredStrategy) {
      nextStage = "idea";
    } else if (nextStage === "create" || nextStage === "finish") {
      nextStage = restoredBlueprint ? "blueprint" : restoredStrategy ? "strategy" : "idea";
    }
    setWorkflowStage(nextStage);
    safeSessionSet(ACTIVE_DRAFT_STORAGE_KEY, draft.id);
  }, []);

  const resetCreationSession = useCallback(() => {
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    setProjectId(null);
    setIdea("");
    setSourceNotes("");
    setUseSharedIntelligence(true);
    setSelectedKnowledgeIds((contextSummary?.approvedKnowledge || []).map((k) => k.id));
    setStrategy(null);
    setBlueprint(null);
    setPreferences({ lengthPreference: "standard" });
    setThemePreset("minimal_editorial");
    setActiveJob(null);
    setActiveProduct(null);
    setWorkflowStage("idea");
    setShowNewConfirm(false);
    setErrorMessage(null);
    safeSessionRemove(ACTIVE_DRAFT_STORAGE_KEY);
    safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
  }, [contextSummary]);

  const refreshContextAndKnowledge = useCallback(async () => {
    setLoadingContext(true);
    try {
      const [ctxRes, knowledgeRes] = await Promise.all([
        fetchProductWorksContext().catch(() => null),
        fetchSavedKnowledge().catch(() => null)
      ]);
      if (ctxRes?.context) {
        setContextSummary(ctxRes.context);
        setSelectedKnowledgeIds((prev) => {
          if (prev.length > 0) {
            const approvedSet = new Set(ctxRes.context.approvedKnowledge.map((k) => k.id));
            return prev.filter((id) => approvedSet.has(id));
          }
          return ctxRes.context.approvedKnowledge.map((k) => k.id);
        });
      }
      if (knowledgeRes?.knowledge) {
        setKnowledge(knowledgeRes.knowledge);
      }
    } finally {
      setLoadingContext(false);
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const [statusRes, prodRes, projRes, ctxRes, knowledgeRes] = await Promise.all([
        fetchProductWorksStatus().catch(() => null),
        fetchProductWorksProducts().catch(() => ({ success: true, products: [] as ProductDocument[] })),
        fetchProductWorksProjects().catch(() => ({ success: true, projects: [] as ProductProject[] })),
        fetchProductWorksContext().catch(() => null),
        fetchSavedKnowledge().catch(() => null)
      ]);

      if (statusRes?.entitlement) setEntitlement(statusRes.entitlement);
      if (prodRes?.products) setProducts(prodRes.products);
      if (projRes?.projects) setProjects(projRes.projects);
      if (ctxRes?.context) {
        setContextSummary(ctxRes.context);
        setSelectedKnowledgeIds(ctxRes.context.approvedKnowledge.map((k) => k.id));
      }
      if (knowledgeRes?.knowledge) setKnowledge(knowledgeRes.knowledge);

      // 1. Reconnect to any active durable generation job
      const persistedJobId = safeSessionGet(ACTIVE_JOB_STORAGE_KEY) || statusRes?.entitlement?.activeJobId || null;
      if (persistedJobId) {
        try {
          const jobRes = await fetchProductJob(persistedJobId);
          setActiveJob(jobRes.job);
          setProjectId(jobRes.job.projectId);
          if (jobRes.job.status === "ready_for_review" && jobRes.job.productId) {
            safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
            const full = await fetchProductDocument(jobRes.job.productId).catch(() => null);
            if (full?.product) {
              setActiveProduct(full.product);
              setWorkflowStage("finish");
              return;
            }
          } else if (jobRes.job.status !== "cancelled") {
            setWorkflowStage("create");
            return;
          }
        } catch {
          safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
        }
      }

      // 2. Otherwise restore active draft project pointer from Firestore (no private content in browser storage)
      const persistedDraftId = safeSessionGet(ACTIVE_DRAFT_STORAGE_KEY);
      if (persistedDraftId && projRes?.projects) {
        const foundDraft = projRes.projects.find(
          (p) => p.id === persistedDraftId && p.status === "draft" && !p.activeProductId
        );
        if (foundDraft) {
          hydrateDraftIntoSession(foundDraft);
        } else {
          safeSessionRemove(ACTIVE_DRAFT_STORAGE_KEY);
        }
      }
    } finally {
      setLoadingWorkspace(false);
      setLoadingContext(false);
    }
  }, [hydrateDraftIntoSession]);

  useEffect(() => {
    void loadWorkspaceData();
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    };
  }, [loadWorkspaceData]);

  // Real polling for durable async job states
  useEffect(() => {
    if (!activeJob || TERMINAL_JOB_STATES.has(activeJob.status)) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollTimerRef.current = setInterval(async () => {
      try {
        const res = await fetchProductJob(activeJob.id);
        setActiveJob(res.job);
        if (TERMINAL_JOB_STATES.has(res.job.status)) {
          safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
          const [prodRes, projRes, statusRes] = await Promise.all([
            fetchProductWorksProducts().catch(() => null),
            fetchProductWorksProjects().catch(() => null),
            fetchProductWorksStatus().catch(() => null)
          ]);
          if (prodRes?.products) setProducts(prodRes.products);
          if (projRes?.projects) setProjects(projRes.projects);
          if (statusRes?.entitlement) setEntitlement(statusRes.entitlement);

          if (res.job.status === "ready_for_review" && res.job.productId) {
            const full = await fetchProductDocument(res.job.productId).catch(() => null);
            if (full?.product) {
              setActiveProduct(full.product);
              setWorkflowStage("finish");
            }
          }
        }
      } catch {
        // Keep polling on transient network blips
      }
    }, 2200);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [activeJob?.id, activeJob?.status]);

  // Debounced Firestore draft auto-save for Strategy & Blueprint edits
  const scheduleDraftSave = useCallback(
    (override?: {
      workflowStage?: GuidedWorkflowStage;
      strategy?: ProductStrategy | null;
      blueprint?: ProductBlueprint | null;
      preferences?: ProductGuidedPreferences;
      sourceNotes?: string;
      invalidateBlueprint?: boolean;
    }) => {
      const currentIdea = idea.trim();
      if (currentIdea.length < 10) return;

      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = setTimeout(async () => {
        const nextStrategy = override?.strategy !== undefined ? override.strategy : strategy;
        const nextBlueprint = override?.blueprint !== undefined ? override.blueprint : blueprint;
        const nextPrefs = override?.preferences !== undefined ? override.preferences : preferences;
        const nextNotes = override?.sourceNotes !== undefined ? override.sourceNotes : sourceNotes;
        const nextStage = override?.workflowStage || workflowStage;

        setDraftSaving(true);
        try {
          const res = await saveGuidedDraft({
            projectId: projectId || undefined,
            idea: currentIdea,
            title: nextBlueprint?.title || nextStrategy?.title || undefined,
            sourceNotes: nextNotes,
            targetAudience: nextBlueprint?.targetAudience || nextStrategy?.targetAudience || undefined,
            desiredOutcome: nextBlueprint?.promisedOutcome || nextStrategy?.desiredTransformation || undefined,
            tone: nextBlueprint?.tone || nextStrategy?.recommendedTone || undefined,
            format: nextBlueprint?.format || nextStrategy?.recommendedFormat || "ai_decide",
            useSharedIntelligence,
            themePreset,
            workflowStage: nextStage,
            strategy: nextStrategy,
            approvedStrategy: nextStrategy,
            approvedBlueprint: override?.invalidateBlueprint ? null : nextBlueprint,
            selectedKnowledgeIds,
            preferences: nextPrefs,
            invalidateBlueprint: override?.invalidateBlueprint
          });
          setProjectId(res.project.id);
          safeSessionSet(ACTIVE_DRAFT_STORAGE_KEY, res.project.id);
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === res.project.id);
            return exists
              ? prev.map((p) => (p.id === res.project.id ? res.project : p))
              : [res.project, ...prev];
          });
        } catch {
          // Silent retry on next user edit or stage transition
        } finally {
          setDraftSaving(false);
        }
      }, 900);
    },
    [
      blueprint,
      idea,
      preferences,
      projectId,
      selectedKnowledgeIds,
      sourceNotes,
      strategy,
      themePreset,
      useSharedIntelligence,
      workflowStage
    ]
  );

  // Knowledge Library Actions
  const runKnowledgeAction = async (action?: () => Promise<unknown>) => {
    setKnowledgeBusy(true);
    setKnowledgeError("");
    try {
      if (action) await action();
      const [knowledgeRes, ctxRes] = await Promise.all([
        fetchSavedKnowledge(),
        fetchProductWorksContext().catch(() => null)
      ]);
      setKnowledge(knowledgeRes.knowledge);
      if (ctxRes?.context) {
        setContextSummary(ctxRes.context);
      }
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "Knowledge request failed.");
    } finally {
      setKnowledgeBusy(false);
    }
  };

  // Universal Commerce Upgrade Action
  const handleUpgrade = async () => {
    if (checkoutLock.current) return;
    checkoutLock.current = true;
    setCheckoutBusy(true);
    setErrorMessage(null);
    try {
      await startProductWorksCheckout();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Checkout unavailable.");
    } finally {
      checkoutLock.current = false;
      setCheckoutBusy(false);
    }
  };

  // Stage 1 -> Stage 2: Build Product Strategy
  const handleBuildStrategy = async (options?: {
    clarificationAnswer?: string;
    forceRegenerate?: boolean;
  }) => {
    setErrorMessage(null);
    if (idea.trim().length < 10) {
      setErrorMessage("Please describe your product idea in at least 10 characters.");
      return;
    }

    const isRegen = Boolean(options?.forceRegenerate || options?.clarificationAnswer);
    if (isRegen) setRegeneratingStrategy(true);
    else setBuildingStrategy(true);

    try {
      const res = await generateProductStrategyRequest({
        projectId: projectId || undefined,
        idea: idea.trim(),
        sourceNotes: sourceNotes.trim() || undefined,
        useSharedIntelligence,
        selectedKnowledgeIds,
        clarificationAnswer: options?.clarificationAnswer,
        forceRegenerate: options?.forceRegenerate
      });

      setProjectId(res.project.id);
      safeSessionSet(ACTIVE_DRAFT_STORAGE_KEY, res.project.id);
      setStrategy(res.strategy);
      if (isRegen) setBlueprint(null);
      setWorkflowStage("strategy");
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === res.project.id);
        return exists
          ? prev.map((p) => (p.id === res.project.id ? res.project : p))
          : [res.project, ...prev];
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not build product strategy.");
    } finally {
      setBuildingStrategy(false);
      setRegeneratingStrategy(false);
    }
  };

  // Stage 2 -> Stage 3: Build Product Blueprint
  const handleBuildBlueprint = async (forceRegenerate = false) => {
    if (!strategy) return;
    setErrorMessage(null);

    if (forceRegenerate) setRegeneratingBlueprint(true);
    else setBuildingBlueprint(true);

    try {
      const res = await generateProductBlueprintRequest({
        projectId: projectId || undefined,
        idea: idea.trim(),
        sourceNotes: sourceNotes.trim() || undefined,
        useSharedIntelligence,
        selectedKnowledgeIds,
        strategy,
        preferences,
        forceRegenerate
      });

      setProjectId(res.project.id);
      safeSessionSet(ACTIVE_DRAFT_STORAGE_KEY, res.project.id);
      setBlueprint(res.blueprint);
      setWorkflowStage("blueprint");
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === res.project.id);
        return exists
          ? prev.map((p) => (p.id === res.project.id ? res.project : p))
          : [res.project, ...prev];
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not build product blueprint.");
    } finally {
      setBuildingBlueprint(false);
      setRegeneratingBlueprint(false);
    }
  };

  // Stage 3 -> Stage 4: Create Product from Approved Blueprint
  const handleCreateProduct = async () => {
    if (!blueprint) return;
    setErrorMessage(null);

    const fmt = getFormatDefinition(blueprint.format);
    if (blueprint.sections.length < fmt.minSections) {
      setErrorMessage(`${fmt.label} requires at least ${fmt.minSections} sections.`);
      return;
    }

    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }

    setStartingGeneration(true);
    try {
      const idempotencyKey = `pw2_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await startProductGeneration({
        projectId: projectId || undefined,
        idea: idea.trim(),
        title: blueprint.title.trim() || strategy?.title || undefined,
        sourceNotes: sourceNotes.trim() || undefined,
        targetAudience: blueprint.targetAudience || strategy?.targetAudience || undefined,
        desiredOutcome: blueprint.promisedOutcome || strategy?.desiredTransformation || undefined,
        tone: blueprint.tone || strategy?.recommendedTone || undefined,
        format: blueprint.format,
        mode: "guided",
        guidedAnswers: strategy
          ? {
              readerStartingPoint: strategy.readerStartingPoint,
              primaryObstacle: strategy.primaryObstacle,
              keyDeliverable: strategy.keyDeliverable
            }
          : {},
        useSharedIntelligence,
        themePreset,
        approvedStrategy: strategy,
        approvedBlueprint: blueprint,
        selectedKnowledgeIds,
        preferences,
        idempotencyKey
      });

      setProjectId(res.project.id);
      setActiveJob(res.job);
      setActiveProduct(res.product);
      setWorkflowStage("create");
      safeSessionSet(ACTIVE_JOB_STORAGE_KEY, res.job.id);
      safeSessionRemove(ACTIVE_DRAFT_STORAGE_KEY);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === res.project.id);
        return exists
          ? prev.map((p) => (p.id === res.project.id ? res.project : p))
          : [res.project, ...prev];
      });
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === res.product.id);
        return exists
          ? prev.map((p) => (p.id === res.product.id ? res.product : p))
          : [res.product, ...prev];
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not start product creation.");
    } finally {
      setStartingGeneration(false);
    }
  };

  // Recovery / Retry / Cancel Job
  const handleRetryJob = async () => {
    if (!activeJob || retryingJob) return;
    setRetryingJob(true);
    setErrorMessage(null);
    try {
      const res = await retryProductJob(activeJob.id);
      setActiveJob(res.job);
      safeSessionSet(ACTIVE_JOB_STORAGE_KEY, res.job.id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not resume product creation.");
    } finally {
      setRetryingJob(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob || cancellingJob) return;
    setCancellingJob(true);
    setErrorMessage(null);
    try {
      const res = await cancelProductJob(activeJob.id);
      setActiveJob(res.job);
      safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not cancel job.");
    } finally {
      setCancellingJob(false);
    }
  };

  const handleRetryProduct = async (product: ProductDocument) => {
    if (retryLock.current) return;
    retryLock.current = true;
    setRetryingProductId(product.id);
    setErrorMessage(null);
    try {
      const res = await retryProductById(product.id);
      setActiveJob(res.job);
      setActiveProduct(res.product);
      setProducts((prev) => prev.map((p) => (p.id === res.product.id ? res.product : p)));
      if (res.alreadyComplete) {
        safeSessionRemove(ACTIVE_JOB_STORAGE_KEY);
        setWorkflowStage("finish");
        setView("create");
      } else {
        safeSessionSet(ACTIVE_JOB_STORAGE_KEY, res.job.id);
        setWorkflowStage("create");
        setView("create");
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not retry this project.");
    } finally {
      retryLock.current = false;
      setRetryingProductId(null);
    }
  };

  const handleViewProductProgress = async (product: ProductDocument) => {
    setErrorMessage(null);
    setActiveProduct(product);
    if (product.latestJobId) {
      try {
        const res = await fetchProductJob(product.latestJobId);
        setActiveJob(res.job);
        safeSessionSet(ACTIVE_JOB_STORAGE_KEY, res.job.id);
        setWorkflowStage("create");
        setView("create");
        return;
      } catch {
        // Fallback to retry/open
      }
    }
    await handleRetryProduct(product);
  };

  const handleOpenProduct = async (productId: string) => {
    setErrorMessage(null);
    try {
      const res = await fetchProductDocument(productId);
      setActiveProduct(res.product);
      setView("editor");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not open saved product.");
    }
  };

  const handleOpenFinishFromJob = async () => {
    if (!activeJob?.productId) return;
    setErrorMessage(null);
    try {
      const res = await fetchProductDocument(activeJob.productId);
      setActiveProduct(res.product);
      setWorkflowStage("finish");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not load your completed product.");
    }
  };

  const handleRetrySharedBrainSync = async () => {
    if (!activeProduct || syncingBrain) return;
    setSyncingBrain(true);
    setErrorMessage(null);
    try {
      const res = await syncProductToSharedBrain(activeProduct.id);
      setActiveProduct(res.product);
      setProducts((prev) => prev.map((p) => (p.id === res.product.id ? res.product : p)));
      if (!res.synced && res.error) {
        setErrorMessage(`Creator intelligence sync could not finish yet: ${res.error}`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not retry sync.");
    } finally {
      setSyncingBrain(false);
    }
  };

  const handleDiscardDraft = async (targetProjectId: string) => {
    setErrorMessage(null);
    try {
      await archiveProductProject(targetProjectId);
      setProjects((prev) => prev.filter((p) => p.id !== targetProjectId));
      if (projectId === targetProjectId) {
        resetCreationSession();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not discard draft.");
    }
  };

  const handleRequestStartNew = () => {
    const hasUnsavedWork =
      workflowStage !== "finish" &&
      (Boolean(projectId) || idea.trim().length > 0 || Boolean(strategy) || Boolean(blueprint)) &&
      !(activeJob && !TERMINAL_JOB_STATES.has(activeJob.status));

    if (hasUnsavedWork && view === "create") {
      setShowNewConfirm(true);
    } else {
      resetCreationSession();
      setView("create");
    }
  };

  const handleSaveAndStartNew = async () => {
    if (idea.trim().length >= 10) {
      try {
        const res = await saveGuidedDraft({
          projectId: projectId || undefined,
          idea: idea.trim(),
          title: blueprint?.title || strategy?.title || undefined,
          sourceNotes,
          targetAudience: blueprint?.targetAudience || strategy?.targetAudience || undefined,
          desiredOutcome: blueprint?.promisedOutcome || strategy?.desiredTransformation || undefined,
          tone: blueprint?.tone || strategy?.recommendedTone || undefined,
          format: blueprint?.format || strategy?.recommendedFormat || "ai_decide",
          useSharedIntelligence,
          themePreset,
          workflowStage,
          strategy,
          approvedStrategy: strategy,
          approvedBlueprint: blueprint,
          selectedKnowledgeIds,
          preferences
        });
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === res.project.id);
          return exists
            ? prev.map((p) => (p.id === res.project.id ? res.project : p))
            : [res.project, ...prev];
        });
      } catch {
        // Proceed with reset
      }
    }
    resetCreationSession();
    setView("create");
  };

  const handleQuickExportPdf = async (product: ProductDocument) => {
    setErrorMessage(null);
    try {
      await createAndDownloadProductExport(product.id, "pdf");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not export PDF.");
    }
  };

  // Progress bar navigation rules
  const isJobRunning = Boolean(activeJob && !TERMINAL_JOB_STATES.has(activeJob.status));
  const completedStages = useMemo(() => {
    const set = new Set<GuidedWorkflowStage>();
    if (strategy) set.add("idea");
    if (blueprint) {
      set.add("idea");
      set.add("strategy");
    }
    if (activeJob || activeProduct) {
      set.add("idea");
      set.add("strategy");
      set.add("blueprint");
    }
    if (workflowStage === "finish" || activeProduct?.status === "ready_for_review" || activeProduct?.status === "approved") {
      set.add("create");
    }
    return set;
  }, [activeJob, activeProduct, blueprint, strategy, workflowStage]);

  const canNavigateToStage = (stage: GuidedWorkflowStage): boolean => {
    if (isJobRunning) return stage === "create";
    if (stage === "idea") return true;
    if (stage === "strategy") return Boolean(strategy);
    if (stage === "blueprint") return Boolean(blueprint);
    if (stage === "create") return Boolean(activeJob);
    if (stage === "finish") return Boolean(activeProduct && activeProduct.totalWordCount > 0);
    return false;
  };

  const handleStageSelect = (stage: GuidedWorkflowStage) => {
    if (!canNavigateToStage(stage)) return;
    setWorkflowStage(stage);
    if (stage === "idea" || stage === "strategy" || stage === "blueprint") {
      scheduleDraftSave({ workflowStage: stage });
    }
  };

  const showTopEntitlementBar =
    (view === "create" && workflowStage === "idea") || view === "products";

  const totalProductsBadge = products.length + draftProjects.length;

  return (
    <div className="space-y-5 text-left min-w-0 max-w-5xl mx-auto">
      {/* Compact Studio Header + 3-Tab Navigation */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-800 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-950 dark:text-white leading-tight">
              ProductWorks
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
              Guided AI Digital Product Studio
            </p>
          </div>
        </div>

        <nav
          aria-label="ProductWorks workspace"
          className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-1 overflow-x-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setView("create")}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              view === "create"
                ? "bg-white dark:bg-zinc-900 text-slate-950 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white"
            }`}
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Product</span>
          </button>

          <button
            type="button"
            onClick={() => setView("products")}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
              view === "products" || view === "editor" || view === "launch_kit"
                ? "bg-white dark:bg-zinc-900 text-slate-950 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>My Products{totalProductsBadge > 0 ? ` (${totalProductsBadge})` : ""}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView("knowledge");
              void runKnowledgeAction();
            }}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              view === "knowledge"
                ? "bg-white dark:bg-zinc-900 text-slate-950 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white"
            }`}
          >
            <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Knowledge Library</span>
          </button>
        </nav>
      </header>

      {/* Compact Entitlement Bar (Never interrupts Strategy or Blueprint stages) */}
      {showTopEntitlementBar && (
        <CompactEntitlementBar
          entitlement={entitlement}
          checkoutBusy={checkoutBusy}
          onUpgrade={() => void handleUpgrade()}
        />
      )}

      {/* Global Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-sm"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 1: GUIDED 5-STAGE CREATION STUDIO                               */}
      {/* =================================================================== */}
      {view === "create" && (
        <div className="space-y-6">
          {/* Progress Bar + Draft Status / New Product Action */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <WorkflowProgressBar
                  currentStage={workflowStage}
                  completedStages={completedStages}
                  canNavigateToStage={canNavigateToStage}
                  onSelectStage={handleStageSelect}
                />
              </div>

              {(projectId || idea.trim().length > 0) && !isJobRunning && (
                <div className="flex items-center gap-3 shrink-0">
                  {draftSaving && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Saving…
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleRequestStartNew}
                    className="min-h-[40px] px-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-900 whitespace-nowrap cursor-pointer"
                  >
                    Start new
                  </button>
                </div>
              )}
            </div>

            {showNewConfirm && (
              <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <p className="text-slate-800 dark:text-zinc-200 font-medium">
                  Start a new product? You can keep your current work as a draft in My Products.
                </p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSaveAndStartNew()}
                    className="min-h-[38px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Draft & Start New
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (projectId) void handleDiscardDraft(projectId);
                      else resetCreationSession();
                    }}
                    className="min-h-[38px] px-3 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    Discard Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewConfirm(false)}
                    className="min-h-[38px] px-2.5 text-xs font-medium text-slate-600 dark:text-zinc-400 cursor-pointer"
                  >
                    Keep editing
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Focused Stage Canvas */}
          <div className="max-w-3xl mx-auto">
            {workflowStage === "idea" && (
              <IdeaStageView
                idea={idea}
                onIdeaChange={setIdea}
                sourceNotes={sourceNotes}
                onSourceNotesChange={setSourceNotes}
                useSharedIntelligence={useSharedIntelligence}
                onUseSharedIntelligenceChange={setUseSharedIntelligence}
                selectedKnowledgeIds={selectedKnowledgeIds}
                onToggleKnowledgeId={(id) =>
                  setSelectedKnowledgeIds((prev) =>
                    prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
                  )
                }
                contextSummary={contextSummary}
                loadingContext={loadingContext}
                busy={buildingStrategy}
                onBuildStrategy={() => void handleBuildStrategy()}
              />
            )}

            {workflowStage === "strategy" && strategy && (
              <StrategyStageView
                strategy={strategy}
                onStrategyChange={(nextStrategy) => {
                  const formatChanged = nextStrategy.recommendedFormat !== strategy.recommendedFormat;
                  setStrategy(nextStrategy);
                  if (formatChanged) setBlueprint(null);
                  scheduleDraftSave({
                    workflowStage: "strategy",
                    strategy: nextStrategy,
                    invalidateBlueprint: formatChanged
                  });
                }}
                onBack={() => setWorkflowStage("idea")}
                onBuildBlueprint={() => void handleBuildBlueprint(false)}
                onRegenerateStrategy={(clarificationAnswer) =>
                  void handleBuildStrategy({
                    clarificationAnswer,
                    forceRegenerate: true
                  })
                }
                busy={buildingBlueprint}
                regenerating={regeneratingStrategy}
              />
            )}

            {workflowStage === "blueprint" && blueprint && (
              <BlueprintStageView
                blueprint={blueprint}
                onBlueprintChange={(nextBlueprint) => {
                  setBlueprint(nextBlueprint);
                  scheduleDraftSave({
                    workflowStage: "blueprint",
                    blueprint: nextBlueprint
                  });
                }}
                preferences={preferences}
                onPreferencesChange={(nextPrefs) => {
                  setPreferences(nextPrefs);
                  scheduleDraftSave({
                    workflowStage: "blueprint",
                    preferences: nextPrefs
                  });
                }}
                sourceNotes={sourceNotes}
                onSourceNotesChange={(nextNotes) => {
                  setSourceNotes(nextNotes);
                  scheduleDraftSave({
                    workflowStage: "blueprint",
                    sourceNotes: nextNotes
                  });
                }}
                entitlement={entitlement}
                checkoutBusy={checkoutBusy}
                onUpgrade={() => void handleUpgrade()}
                onBack={() => setWorkflowStage("strategy")}
                onRegenerateBlueprint={() => void handleBuildBlueprint(true)}
                onCreateProduct={() => void handleCreateProduct()}
                regenerating={regeneratingBlueprint}
                creating={startingGeneration}
              />
            )}

            {workflowStage === "create" && (
              <CreateProgressStageView
                job={activeJob}
                productTitle={blueprint?.title || strategy?.title || activeProduct?.title}
                retrying={retryingJob}
                cancelling={cancellingJob}
                onRetryJob={() => void handleRetryJob()}
                onCancelJob={() => void handleCancelJob()}
                onOpenFinish={() => void handleOpenFinishFromJob()}
                onReturnToBlueprint={() => {
                  setWorkflowStage(blueprint ? "blueprint" : "idea");
                }}
              />
            )}

            {workflowStage === "finish" && activeProduct && (
              <FinishStageView
                product={activeProduct}
                onOpenEditor={() => setView("editor")}
                onOpenLaunchKit={() => setView("launch_kit")}
                onGoToMyProducts={() => setView("products")}
                onStartNewProduct={() => {
                  resetCreationSession();
                  setView("create");
                }}
                onRetrySharedBrainSync={
                  activeProduct.sharedBrainSyncError ? () => void handleRetrySharedBrainSync() : undefined
                }
                syncingBrain={syncingBrain}
                onNavigateToThreadsWorksLibrary={onNavigateToThreadsWorksLibrary}
              />
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MY PRODUCTS (SAVED PRODUCTS & UNFINISHED DRAFTS)             */}
      {/* =================================================================== */}
      {view === "products" && (
        <MyProductsView
          products={products}
          draftProjects={draftProjects}
          loading={loadingWorkspace}
          retryingProductId={retryingProductId}
          knowledgeBusy={knowledgeBusy}
          onStartNewProduct={() => {
            resetCreationSession();
            setView("create");
          }}
          onOpenProduct={(id) => void handleOpenProduct(id)}
          onViewProgress={(prod) => void handleViewProductProgress(prod)}
          onRetryProduct={(prod) => void handleRetryProduct(prod)}
          onContinueDraft={(draft) => {
            hydrateDraftIntoSession(draft);
            setView("create");
          }}
          onDiscardDraft={(id) => void handleDiscardDraft(id)}
          onSaveKnowledge={(id) => {
            setView("knowledge");
            void runKnowledgeAction(() => saveKnowledgeFromProduct(id));
          }}
          onExportPdf={(prod) => void handleQuickExportPdf(prod)}
          onOpenLaunchKit={() => setView("launch_kit")}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 3: KNOWLEDGE LIBRARY                                            */}
      {/* =================================================================== */}
      {view === "knowledge" && (
        <div className="space-y-5">
          <div className="space-y-1">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
              Knowledge Library
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Approve reusable knowledge extracted from your products. Only approved items are available to help shape future products.
            </p>
          </div>

          {knowledgeError && (
            <p role="alert" className="text-sm text-rose-700 dark:text-rose-300 font-medium">
              {knowledgeError}
            </p>
          )}

          {knowledgeBusy ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400 py-8">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading your Knowledge Library…</span>
            </div>
          ) : knowledge.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-8 text-center space-y-3">
              <Sparkles className="h-6 w-6 text-indigo-600 dark:text-indigo-400 mx-auto" aria-hidden="true" />
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                No saved knowledge yet
              </p>
              <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto">
                Open My Products and choose “Save to Knowledge Library” from any completed product to build your reusable expertise library.
              </p>
              <button
                type="button"
                onClick={() => setView("products")}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 text-sm font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 cursor-pointer"
              >
                Go to My Products
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-zinc-800 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115]">
              {knowledge.map((unit) => {
                const isApproved = unit.approvalStatus === "approved";
                return (
                  <div
                    key={unit.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm sm:text-base text-slate-900 dark:text-zinc-100 leading-relaxed">
                        {unit.content}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isApproved
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {isApproved && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          <span>{isApproved ? "Approved for reuse" : "Pending review"}</span>
                        </span>
                        <span>·</span>
                        <span>{unit.type}</span>
                        <span>·</span>
                        <span>{unit.provenance.replace(/_/g, " ")}</span>
                        <span>·</span>
                        <span>{unit.confidence} confidence</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={knowledgeBusy}
                      onClick={() =>
                        void runKnowledgeAction(() => updateKnowledgeApproval(unit.id, !isApproved))
                      }
                      className={`self-start min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold shrink-0 cursor-pointer transition-colors ${
                        isApproved
                          ? "border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900"
                          : "bg-indigo-600 hover:bg-indigo-700 text-white"
                      }`}
                    >
                      {isApproved ? "Revoke approval" : "Approve for reuse"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* CONTEXTUAL VIEW: PRODUCT EDITOR WORKSPACE (PRESERVED 100%)          */}
      {/* =================================================================== */}
      {view === "editor" && activeProduct && (
        <ProductWorksEditorWorkspace
          product={activeProduct}
          onProductUpdated={(next) => {
            setActiveProduct(next);
            setProducts((prev) => prev.map((p) => (p.id === next.id ? next : p)));
            void refreshContextAndKnowledge();
          }}
          onBackToList={() => setView("products")}
          onNavigateToThreadsWorksLibrary={onNavigateToThreadsWorksLibrary}
          onOpenEcosystemDraft={onOpenEcosystemDraft}
        />
      )}

      {/* =================================================================== */}
      {/* CONTEXTUAL VIEW: LAUNCH KIT (PRESERVED 100%)                        */}
      {/* =================================================================== */}
      {view === "launch_kit" && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setView(activeProduct && workflowStage === "finish" ? "create" : "products")}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back</span>
          </button>
          <ProductWorksEnhancedPanel
            onNavigateToThreadsWorksLibrary={onNavigateToThreadsWorksLibrary}
            onOpenOriginalStudio={onOpenOriginalStudio}
          />
        </div>
      )}
    </div>
  );
}
