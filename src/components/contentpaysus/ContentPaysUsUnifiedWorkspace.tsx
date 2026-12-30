import React, { useEffect, useRef, useState } from "react";
import TopicSniper from "../TopicSniper";
import PostResponder from "../PostResponder";
import TheMessenger from "../TheMessenger";
import PartnerHubView from "../PartnerHub/PartnerHubView";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  FolderKanban,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles
} from "lucide-react";
import { addDoc, collection } from "firebase/firestore";
import { db, withTimeout } from "../../firebase";
import { EcosystemProject } from "../../types/sharedProjects";
import {
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_OBJECTIVE_MAX_LENGTH,
  classifyProjectError,
  createUserProject,
  listUserProjects,
  toggleUserProjectArchive,
  updateUserProject,
  validateProjectInput,
  type SharedProjectsClientAdapter
} from "../../services/sharedProjectsService";
import firebaseConfig from "../../../firebase-applet-config.json";
import {
  CONTENT_PAYS_US_APPS,
  getAvailabilityDotClass,
  getAvailabilityTextClass,
  getEcosystemAppById
} from "../../data/contentPaysUsRegistry";
import { getToolsForApp } from "../../data/ecosystemToolRegistry";
import {
  type AppHubEntry,
  type AppHubSectionId
} from "../../data/appHubRegistry";
import {
  createDefaultAppHubPreferences,
  loadAppHubPreferences,
  recordRecentAppOpen,
  saveAppHubPreferences,
  toggleFavoriteApp,
  toggleSectionCollapsed,
  type AppHubUserPreferences
} from "../../lib/appHubPreferences";
import { fetchCommerceEntitlements } from "../../services/commerceClient";
import type { CommerceEntitlementsSummary } from "../../types/commerce";
import { getAppHubEntryById } from "../../data/appHubRegistry";
import {
  getCanonicalPathForWorkspaceState,
  getMetadataForAppHubEntry,
  getShareableUrlForEntry,
  resolveAppHubRoute
} from "../../lib/appHubRouting";
import PageShareButton from "../PageShareButton";
import { UnifiedToolNavigation } from "../unified/UnifiedToolNavigation";
import { AppHubLauncher } from "../apphub/AppHubLauncher";
import { AppHubSettingsPanel } from "../apphub/AppHubSettingsPanel";
import { MembershipPanel } from "./MembershipPanel";
import { ContentPaysUsAcademyView } from "./ContentPaysUsAcademyView";
import { FirstSaleEnginePanel } from "../ecosystem/FirstSaleEnginePanel";
import { ProductWorksStudio } from "../ecosystem/ProductWorksStudio";
import { DemandResearchPanel } from "../ecosystem/DemandResearchPanel";
import {
  ToolTransferPayload,
  UniversalToolWorkspace
} from "../ecosystem/UniversalToolWorkspace";
import {
  AffiliateWorksModule,
  AutomationWorksModule,
  CommunityWorksModule,
  DeliveryWorksModule,
  FinanceWorksModule,
  GrowthWorksModule,
  MeetingWorksModule,
  ProofWorksModule,
  SalesWorksCrmModule,
  SharedIntelligenceMemoryPanel,
  StoreWorksModule,
  TeamWorksModule
} from "../ecosystem/OperationalAppModules";
import { OfferWorksModule } from "../ecosystem/OfferWorksModule";
import { FunnelWorksModule } from "../ecosystem/FunnelWorksModule";
import { BusinessDiscoveryCard } from "../ecosystem/BusinessDiscoveryCard";
import { BusinessDiscoveryModal } from "../ecosystem/BusinessDiscoveryModal";
import {
  fetchBusinessDiscoveryState,
  type BusinessDiscoveryStateResponse
} from "../../services/businessDiscoveryClient";

interface ContentPaysUsUnifiedWorkspaceProps {
  user: any;
  profile: any;
  subscriptionStatus: string;
  onNavigateToTab: (tab: string) => void;
  onRefreshProfile: () => void;
  onOpenProductWorksStudio?: () => void;
  onOpenCreateBestPost?: () => void;
  /** Optional dependency injection for automated tests */
  projectsAdapter?: SharedProjectsClientAdapter;
}

type WorkspaceSubTab =
  | "hub"
  | "first-sale"
  | "applications"
  | "projects"
  | "academy"
  | "memberships"
  | "memory"
  | "settings"
  | "partner-hub"
  | "post-responder"
  | "messenger";

type ProjectLoadStatus = "idle" | "loading" | "loaded" | "permission_denied" | "error";

export function ContentPaysUsUnifiedWorkspace({
  user,
  profile,
  subscriptionStatus,
  onNavigateToTab,
  onRefreshProfile,
  onOpenProductWorksStudio,
  onOpenCreateBestPost,
  projectsAdapter
}: ContentPaysUsUnifiedWorkspaceProps) {
  const [activeSubTab, setActiveSubTab] = useState<WorkspaceSubTab>("hub");
  const [activeEcosystemAppId, setActiveEcosystemAppId] = useState<string | null>(null);
  const [entitlements, setEntitlements] = useState<CommerceEntitlementsSummary | null>(null);
  const [hubPrefs, setHubPrefs] = useState<AppHubUserPreferences>(() =>
    loadAppHubPreferences(user?.uid)
  );

  // Preserved unsaved drafts across app switches (strictly cleared on UID switch)
  const [draftCache, setDraftCache] = useState<
    Record<string, { toolId: string; inputs: Record<string, string>; sections: Record<string, string>; title: string }>
  >({});
  const [incomingTransfer, setIncomingTransfer] = useState<ToolTransferPayload | null>(null);

  // Shared projects state (strictly separates empty collection from permission / load errors)
  const [projects, setProjects] = useState<EcosystemProject[]>([]);
  const [projectLoadStatus, setProjectLoadStatus] = useState<ProjectLoadStatus>("idle");
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectSuccessMessage, setProjectSuccessMessage] = useState<string | null>(null);

  // Project modal state (Create / Edit) with multi-app association
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [projectObjective, setProjectObjective] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectStatus, setProjectStatus] = useState<"active" | "archived" | "completed">("active");
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>(["threadsworks"]);
  const [submittingProject, setSubmittingProject] = useState(false);

  // AI Business Discovery onboarding & status state (strictly non-blocking)
  const [discoveryData, setDiscoveryData] = useState<BusinessDiscoveryStateResponse | null>(null);
  const [discoveryModalOpen, setDiscoveryModalOpen] = useState(false);
  const [discoveryModalMode, setDiscoveryModalMode] = useState<"input" | "progress" | "review">("input");
  const [isFirstTimeDiscoveryPrompt, setIsFirstTimeDiscoveryPrompt] = useState(false);
  const promptedOnboardingUidRef = useRef<string | null>(null);
  const [focusedHandoff, setFocusedHandoff] = useState<{ appId: string; recordId: string } | null>(null);

  const activeUidRef = useRef<string | null>(user?.uid || null);
  activeUidRef.current = user?.uid || null;
  const lastResolvedUidRef = useRef<string | null>(null);
  const projectFetchSeqRef = useRef(0);

  const loadProjectsForUid = async (requestUid: string) => {
    const fetchSeq = ++projectFetchSeqRef.current;
    setProjectLoadStatus("loading");
    setProjectLoadError(null);
    try {
      const list = await listUserProjects(requestUid, projectsAdapter);
      if (activeUidRef.current !== requestUid || projectFetchSeqRef.current !== fetchSeq) return;
      setProjects(list);
      setProjectLoadStatus("loaded");
      setProjectLoadError(null);
    } catch (err: any) {
      if (activeUidRef.current !== requestUid || projectFetchSeqRef.current !== fetchSeq) return;
      const classified = classifyProjectError(err, "Could not load shared projects.");
      setProjects([]);
      setProjectLoadStatus(classified.isPermissionError ? "permission_denied" : "error");
      setProjectLoadError(classified.message);
    }
  };

  const syncWorkspaceUrl = (
    nextSubTab: WorkspaceSubTab,
    nextAppId?: string | null,
    replace = false
  ) => {
    if (typeof window === "undefined") return;
    const canonicalPath = getCanonicalPathForWorkspaceState(nextSubTab, nextAppId);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== canonicalPath) {
      if (replace) {
        window.history.replaceState(null, "", canonicalPath);
      } else {
        window.history.pushState(null, "", canonicalPath);
      }
    }
    window.dispatchEvent(new CustomEvent("apphub-route-change", { detail: { path: canonicalPath } }));
  };

  const applyResolvedLocation = () => {
    if (typeof window === "undefined") return;
    const resolved = resolveAppHubRoute(
      window.location.pathname,
      window.location.search,
      window.location.hash
    );
    if (!resolved) return;

    if (resolved.entry?.id === "threadsworks") {
      onNavigateToTab("engine");
      return;
    }
    if (resolved.entry?.id === "storeworks") {
      window.location.assign("/marketplace");
      return;
    }
    if (resolved.workspaceSubTab === "create-best-post" && onOpenCreateBestPost) {
      onOpenCreateBestPost();
      return;
    }
    if (resolved.workspaceSubTab === "applications" && resolved.ecosystemAppId) {
      const found = getEcosystemAppById(resolved.ecosystemAppId);
      if (found) {
        setActiveSubTab("applications");
        setActiveEcosystemAppId(found.id);
        syncWorkspaceUrl("applications", found.id, true);
      }
      return;
    }
    if (resolved.workspaceSubTab && resolved.workspaceSubTab !== "create-best-post") {
      setActiveEcosystemAppId(null);
      setActiveSubTab(resolved.workspaceSubTab);
      if (resolved.workspaceSubTab !== "hub") {
        syncWorkspaceUrl(resolved.workspaceSubTab, null, true);
      }
    }
  };

  // Listen for canonical App Hub / Workspace root navigation events and browser Back/Forward
  useEffect(() => {
    const handleReset = () => {
      setActiveEcosystemAppId(null);
      setActiveSubTab("hub");
    };
    const handlePopState = () => {
      applyResolvedLocation();
    };
    window.addEventListener("reset-workspace-root", handleReset);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("reset-workspace-root", handleReset);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  // Reset ALL workspace, project, draft cache, entitlements, and personalization on UID change,
  // while honoring explicit canonical paths (/apps/:id, /projects, /memory, /settings, etc.)
  // and legacy deep-links (?app=<id>, ?tool=..., ?tab=..., #projects, #memory).
  useEffect(() => {
    const requestUid = user?.uid || null;
    projectFetchSeqRef.current += 1;
    setProjects([]);
    setProjectLoadStatus("idle");
    setProjectLoadError(null);
    setProjectError(null);
    setProjectSuccessMessage(null);
    setShowProjectModal(false);
    setEditingProjectId(null);
    setProjectName("");
    setProjectObjective("");
    setProjectDescription("");
    setProjectStatus("active");
    setSelectedAppIds(["threadsworks"]);
    setSubmittingProject(false);
    setActiveEcosystemAppId(null);
    setDraftCache({});
    setIncomingTransfer(null);
    setFocusedHandoff(null);
    setActiveSubTab("hub");
    setEntitlements(null);
    setHubPrefs(requestUid ? loadAppHubPreferences(requestUid) : createDefaultAppHubPreferences());

    if (!requestUid) {
      lastResolvedUidRef.current = null;
      return;
    }

    const switchedAccount = Boolean(
      lastResolvedUidRef.current && lastResolvedUidRef.current !== requestUid
    );
    lastResolvedUidRef.current = requestUid;

    if (switchedAccount) {
      syncWorkspaceUrl("hub", null, true);
    } else {
      applyResolvedLocation();
    }

    loadProjectsForUid(requestUid);

    // Non-blocking server-authoritative entitlement fetch (never grants client-side privileges)
    fetchCommerceEntitlements()
      .then((ent) => {
        if (activeUidRef.current === requestUid) setEntitlements(ent);
      })
      .catch(() => {});

    // Load AI Business Discovery state non-blockingly for first-time onboarding & pending review indicator
    setDiscoveryData(null);
    setDiscoveryModalOpen(false);
    fetchBusinessDiscoveryState()
      .then((res) => {
        if (activeUidRef.current !== requestUid) return;
        setDiscoveryData(res);
        if (res.shouldPromptOnboarding && promptedOnboardingUidRef.current !== requestUid) {
          promptedOnboardingUidRef.current = requestUid;
          setIsFirstTimeDiscoveryPrompt(true);
          setDiscoveryModalMode("input");
          setDiscoveryModalOpen(true);
        }
      })
      .catch(() => {
        // Never block App Hub loading if discovery state is unavailable
      });
  }, [user?.uid, projectsAdapter]);

  const recordRecent = (entryId: string) => {
    setHubPrefs((prev) => {
      const next = recordRecentAppOpen(prev, entryId);
      saveAppHubPreferences(user?.uid, next);
      return next;
    });
  };

  const handleToggleFavorite = (entryId: string) => {
    setHubPrefs((prev) => {
      const next = toggleFavoriteApp(prev, entryId);
      saveAppHubPreferences(user?.uid, next);
      return next;
    });
  };

  const handleToggleSection = (sectionId: AppHubSectionId) => {
    setHubPrefs((prev) => {
      const next = toggleSectionCollapsed(prev, sectionId);
      saveAppHubPreferences(user?.uid, next);
      return next;
    });
  };

  const handleLaunchApp = (appId: string) => {
    recordRecent(appId);
    if (appId === "threadsworks") {
      onNavigateToTab("engine");
      return;
    }
    if (appId === "storeworks") {
      if (typeof window !== "undefined") {
        window.location.assign("/marketplace");
      }
      return;
    }
    setActiveSubTab("applications");
    setActiveEcosystemAppId(appId);
    syncWorkspaceUrl("applications", appId);
  };

  const handleLaunchHubEntry = (entry: AppHubEntry) => {
    recordRecent(entry.id);
    const { action } = entry;
    if (action.type === "marketplace") {
      if (typeof window !== "undefined") {
        window.location.assign(action.path);
      }
      return;
    }
    if (action.type === "route") {
      if (action.path === "/how-to-start") {
        onNavigateToTab("how-to-start");
        return;
      }
      if (typeof window !== "undefined") {
        window.location.assign(action.path);
      }
      return;
    }
    if (action.type === "tab") {
      onNavigateToTab(action.tab);
      return;
    }
    if (action.type === "subtab") {
      if (action.subtab === "create-best-post") {
        if (onOpenCreateBestPost) {
          onOpenCreateBestPost();
        } else {
          onNavigateToTab("engine");
        }
        return;
      }
      setActiveEcosystemAppId(null);
      setActiveSubTab(action.subtab);
      syncWorkspaceUrl(action.subtab, null);
      return;
    }
    if (action.type === "ecosystem") {
      handleLaunchApp(action.appId);
    }
  };

  const handleBackToHub = () => {
    setActiveEcosystemAppId(null);
    setActiveSubTab("hub");
    syncWorkspaceUrl("hub", null);
  };

  const handleTransferToApp = (payload: ToolTransferPayload) => {
    setIncomingTransfer(payload);
    if (payload.targetAppId === "threadsworks") {
      handleSendBriefToThreadsWorks(payload.title, payload.content);
      return;
    }
    handleLaunchApp(payload.targetAppId);
  };

  const handleSendBriefToThreadsWorks = async (title: string, body: string) => {
    const requestUid = user?.uid;
    if (!requestUid) return;
    const now = new Date().toISOString();
    try {
      await withTimeout(
        addDoc(collection(db, "posts"), {
          userId: requestUid,
          title: title.slice(0, 140),
          hook: body.split("\n")[0]?.slice(0, 260) || title,
          singlePost: body.slice(0, 500),
          threadParts: [body.slice(0, 500)],
          topic: title.slice(0, 120),
          stage: "draft",
          status: "draft",
          format: "single",
          notes: "Transferred safely as a draft from ContentPaysUs ecosystem. Review before scheduling or publishing.",
          createdAt: now,
          updatedAt: now
        }),
        5000,
        true
      );
      if (activeUidRef.current !== requestUid) return;
      setProjectSuccessMessage(`Saved "${title}" as a draft in your ThreadsWorks Library (never auto-published).`);
      setTimeout(() => {
        if (activeUidRef.current === requestUid) setProjectSuccessMessage(null);
      }, 4500);
    } catch (err: any) {
      if (activeUidRef.current === requestUid) {
        setProjectError(err?.message || "Could not save draft to ThreadsWorks Library.");
      }
    }
  };

  // Project CRUD handlers
  const handleToggleAppSelection = (appId: string) => {
    setSelectedAppIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  };

  const handleOpenCreateModal = () => {
    setEditingProjectId(null);
    setProjectName("");
    setProjectObjective("");
    setProjectDescription("");
    setProjectStatus("active");
    setSelectedAppIds(["threadsworks"]);
    setProjectError(null);
    setShowProjectModal(true);
  };

  const handleOpenEditModal = (proj: EcosystemProject) => {
    setEditingProjectId(proj.id);
    setProjectName(proj.name);
    setProjectObjective(proj.objective);
    setProjectDescription(proj.description || "");
    setProjectStatus(proj.status);
    setSelectedAppIds(
      Array.isArray(proj.associatedAppIds) && proj.associatedAppIds.length > 0
        ? [...proj.associatedAppIds]
        : ["threadsworks"]
    );
    setProjectError(null);
    setShowProjectModal(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const requestUid = user?.uid;
    if (!requestUid) {
      setProjectError("Please sign in to save projects.");
      return;
    }

    const validation = validateProjectInput({
      name: projectName,
      objective: projectObjective,
      description: projectDescription,
      status: editingProjectId ? projectStatus : "active",
      associatedAppIds: selectedAppIds
    });

    if (!validation.valid) {
      setProjectError(validation.errors[0] || "Please check your project details.");
      return;
    }

    setSubmittingProject(true);
    setProjectError(null);
    setProjectSuccessMessage(null);

    try {
      if (editingProjectId) {
        const targetId = editingProjectId;
        const patch = await updateUserProject(
          requestUid,
          targetId,
          {
            name: projectName,
            objective: projectObjective,
            description: projectDescription,
            status: projectStatus,
            associatedAppIds: selectedAppIds
          },
          projectsAdapter
        );
        if (activeUidRef.current !== requestUid) return;
        setProjects((prev) =>
          prev.map((p) => (p.id === targetId ? { ...p, ...patch } : p))
        );
        setProjectSuccessMessage("Project updated successfully.");
      } else {
        const created = await createUserProject(
          requestUid,
          {
            name: projectName,
            objective: projectObjective,
            description: projectDescription,
            status: "active",
            associatedAppIds: selectedAppIds
          },
          projectsAdapter
        );
        if (activeUidRef.current !== requestUid) return;
        setProjects((prev) => [created, ...prev]);
        setProjectLoadStatus("loaded");
        setProjectLoadError(null);
        setProjectSuccessMessage("Project created successfully.");
      }
      setShowProjectModal(false);
      setTimeout(() => {
        if (activeUidRef.current === requestUid) setProjectSuccessMessage(null);
      }, 4000);
    } catch (err: any) {
      if (activeUidRef.current !== requestUid) return;
      const classified = classifyProjectError(err, "Failed to save project.");
      setProjectError(classified.message);
    } finally {
      if (activeUidRef.current === requestUid) setSubmittingProject(false);
    }
  };

  const handleToggleArchive = async (projectId: string, currentStatus: EcosystemProject["status"]) => {
    const requestUid = user?.uid;
    if (!requestUid) return;
    setProjectError(null);
    try {
      const patch = await toggleUserProjectArchive(
        requestUid,
        projectId,
        currentStatus,
        projectsAdapter
      );
      if (activeUidRef.current !== requestUid) return;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId ? { ...p, status: patch.status, updatedAt: patch.updatedAt } : p
        )
      );
      setProjectSuccessMessage(
        patch.status === "active" ? "Project restored to active." : "Project archived."
      );
      setTimeout(() => {
        if (activeUidRef.current === requestUid) setProjectSuccessMessage(null);
      }, 3000);
    } catch (err: any) {
      if (activeUidRef.current !== requestUid) return;
      const classified = classifyProjectError(err, "Failed to update project status.");
      setProjectError(classified.message);
    }
  };

  const activeAppObj = activeEcosystemAppId ? getEcosystemAppById(activeEcosystemAppId) : null;
  const activeAppHasAiTools = activeEcosystemAppId
    ? getToolsForApp(activeEcosystemAppId).some((t) => !(t.mode === "operational" && t.outputSchema.length === 0))
    : false;
  const activeProjectsCount = projects.filter((p) => p.status === "active").length;

  const handleOpenEcosystemHandoff = (
    targetApp: "threadsworks" | "offerworks" | "funnelworks" | "storeworks" | "deliveryworks",
    recordId: string
  ) => {
    if (targetApp === "threadsworks") {
      onNavigateToTab("calendar");
      return;
    }
    setFocusedHandoff({ appId: targetApp, recordId });
    handleLaunchApp(targetApp);
  };

  const renderOperationalModule = (appId: string) => {
    switch (appId) {
      case "offerworks":
        return (
          <OfferWorksModule
            focusedRecordId={focusedHandoff?.appId === "offerworks" ? focusedHandoff.recordId : null}
            onTransferToApp={handleTransferToApp}
          />
        );
      case "funnelworks":
        return (
          <FunnelWorksModule
            focusedRecordId={focusedHandoff?.appId === "funnelworks" ? focusedHandoff.recordId : null}
          />
        );
      case "salesworks":
        return <SalesWorksCrmModule onTransferToApp={handleTransferToApp} />;
      case "storeworks":
        return (
          <StoreWorksModule
            focusedRecordId={focusedHandoff?.appId === "storeworks" ? focusedHandoff.recordId : null}
          />
        );
      case "deliveryworks":
        return (
          <DeliveryWorksModule
            focusedRecordId={focusedHandoff?.appId === "deliveryworks" ? focusedHandoff.recordId : null}
          />
        );
      case "communityworks":
        return <CommunityWorksModule currentUid={user?.uid} />;
      case "meetingworks":
        return <MeetingWorksModule onTransferToApp={handleTransferToApp} />;
      case "proofworks":
        return <ProofWorksModule />;
      case "teamworks":
        return <TeamWorksModule />;
      case "affiliateworks":
        return <AffiliateWorksModule currentUid={user?.uid} />;
      case "growthworks":
        return <GrowthWorksModule />;
      case "automationworks":
        return <AutomationWorksModule />;
      case "financeworks":
        return <FinanceWorksModule issuerEmail={profile?.email || user?.email} />;
      default:
        return null;
    }
  };

  const getSharePropsForSubView = (
    subtab: Exclude<WorkspaceSubTab, "hub" | "applications">,
    fallbackLabel: string
  ) => {
    const entryIdMap: Partial<Record<Exclude<WorkspaceSubTab, "hub" | "applications">, string>> = {
      projects: "projects",
      memory: "memory",
      settings: "settings",
      "partner-hub": "partner-hub",
      "post-responder": "post-responder",
      messenger: "messenger",
      academy: "academy"
    };
    const entryId = entryIdMap[subtab];
    const entry = entryId ? getAppHubEntryById(entryId) : undefined;
    if (entry) {
      const meta = getMetadataForAppHubEntry(entry);
      return {
        url: getShareableUrlForEntry(entry),
        title: meta.title,
        description: meta.description,
        ariaLabel: `Share ${entry.name} link`
      };
    }
    const path = getCanonicalPathForWorkspaceState(subtab, null);
    return {
      url: path,
      title: `${fallbackLabel} | ThreadsWorks & ContentPaysUs`,
      description: `Open ${fallbackLabel} inside the ContentPaysUs Creator OS.`,
      ariaLabel: `Share ${fallbackLabel} link`
    };
  };

  const renderSubViewBackBar = (
    label: string,
    subtab: Exclude<WorkspaceSubTab, "hub" | "applications">
  ) => {
    const shareProps = getSharePropsForSubView(subtab, label);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBackToHub}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to App Hub</span>
        </button>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">{label}</span>
          <PageShareButton
            url={shareProps.url}
            title={shareProps.title}
            description={shareProps.description}
            label="Share"
            ariaLabel={shareProps.ariaLabel}
          />
        </div>
      </div>
    );
  };

  const activeHubEntry = activeAppObj ? getAppHubEntryById(activeAppObj.id) : undefined;
  const activeHubMeta = activeHubEntry ? getMetadataForAppHubEntry(activeHubEntry) : null;

  return (
    <div className="cpu-public-site space-y-5 animate-fade-in text-left">
      {/* Notifications */}
      {projectSuccessMessage && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{projectSuccessMessage}</span>
        </div>
      )}
      {projectError && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{projectError}</span>
        </div>
      )}

      {/* Non-blocking AI Business Discovery Banner (on Hub home when review/onboarding pending) */}
      {activeSubTab === "hub" &&
        discoveryData &&
        (discoveryData.state.onboardingStatus === "ready_for_review" ||
          (discoveryData.state.pendingUpdates?.length ?? 0) > 0 ||
          discoveryData.shouldPromptOnboarding) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/30">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-bold text-violet-950 dark:text-violet-200">
                <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>
                  {discoveryData.state.onboardingStatus === "ready_for_review" ||
                  (discoveryData.state.pendingUpdates?.length ?? 0) > 0
                    ? "AI Business Discovery is ready for your review"
                    : "Let AI get to know your business."}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                {discoveryData.state.onboardingStatus === "ready_for_review" ||
                (discoveryData.state.pendingUpdates?.length ?? 0) > 0
                  ? "Approve or refine your discovered business profile, brand identity, and voice recommendations."
                  : "Enter your website or social profile once so every ContentPaysUs application understands your business."}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const hasReview =
                    discoveryData.state.onboardingStatus === "ready_for_review" ||
                    Boolean(discoveryData.state.latestExtraction);
                  setIsFirstTimeDiscoveryPrompt(!hasReview);
                  setDiscoveryModalMode(hasReview ? "review" : "input");
                  setDiscoveryModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white cursor-pointer"
              >
                {discoveryData.state.onboardingStatus === "ready_for_review" ||
                (discoveryData.state.pendingUpdates?.length ?? 0) > 0
                  ? "Review Intelligence"
                  : "Start Discovery"}
              </button>
            </div>
          </div>
        )}

      {/* UNIFIED APP HUB LAUNCHER */}
      {activeSubTab === "hub" && (
        <AppHubLauncher
          entitlements={entitlements}
          subscriptionStatus={subscriptionStatus}
          activeProjectsCount={activeProjectsCount}
          preferences={hubPrefs}
          onLaunchEntry={handleLaunchHubEntry}
          onOpenFirstSaleEngine={() => {
            setActiveEcosystemAppId(null);
            setActiveSubTab("first-sale");
            syncWorkspaceUrl("first-sale", null);
          }}
          onOpenMemberships={() => {
            setActiveEcosystemAppId(null);
            setActiveSubTab("memberships");
            syncWorkspaceUrl("memberships", null);
          }}
          onOpenSettings={() => {
            setActiveEcosystemAppId(null);
            setActiveSubTab("settings");
            syncWorkspaceUrl("settings", null);
          }}
          onToggleFavorite={handleToggleFavorite}
          onToggleSection={handleToggleSection}
        />
      )}

      {/* LAUNCHED ECOSYSTEM APPLICATION */}
      {activeSubTab === "applications" && activeAppObj && (
        <div className="space-y-5">
          <UnifiedToolNavigation entryId={activeAppObj.id} onSelect={handleLaunchHubEntry} onBack={path => {
            setActiveEcosystemAppId(null);
            window.history.pushState(null, "", path);
            window.dispatchEvent(new CustomEvent("apphub-route-change", {detail: {path}}));
            setActiveSubTab("hub");
          }} />
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleBackToHub}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to App Hub
                </button>
                <span className="text-slate-300 dark:text-zinc-700">/</span>
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">{activeAppObj.category}</span>
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${getAvailabilityTextClass(activeAppObj.availability)}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${getAvailabilityDotClass(activeAppObj.availability)}`} />
                  {activeAppObj.availability}
                </span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-950 dark:text-white">{activeAppObj.name}</h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">{activeAppObj.headline}</p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeHubEntry && activeHubMeta && (
                <PageShareButton
                  url={getShareableUrlForEntry(activeHubEntry)}
                  title={activeHubMeta.title}
                  description={activeHubMeta.description}
                  label="Share Link"
                  ariaLabel={`Share ${activeAppObj.name} link`}
                />
              )}
              {activeAppObj.connectedAppIds.slice(0, 3).map((connId) => {
                const conn = getEcosystemAppById(connId);
                if (!conn) return null;
                return (
                  <button
                    key={conn.id}
                    type="button"
                    onClick={() => handleLaunchApp(conn.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-[11px] font-semibold text-slate-700 dark:text-zinc-300 hover:border-violet-400 cursor-pointer"
                  >
                    → {conn.name}
                  </button>
                );
              })}
            </div>
          </div>

          {activeAppObj.id === "topic-sniper" && <TopicSniper key={user?.uid} />}
          {activeAppObj.id === "demandworks" && <DemandResearchPanel projects={projects} />}

          {activeAppObj.id === "productworks" && (
            <ProductWorksStudio
              onNavigateToThreadsWorksLibrary={() => onNavigateToTab("calendar")}
              onOpenOriginalStudio={onOpenProductWorksStudio}
              onOpenEcosystemHandoff={handleOpenEcosystemHandoff}
            />
          )}

          {renderOperationalModule(activeAppObj.id)}

          {activeAppHasAiTools && (
            <UniversalToolWorkspace
              key={activeAppObj.id}
              appId={activeAppObj.id}
              projects={projects}
              draftCache={draftCache}
              onUpdateDraftCache={(id, draft) =>
                setDraftCache((prev) => ({ ...prev, [id]: draft }))
              }
              incomingTransfer={
                incomingTransfer && incomingTransfer.targetAppId === activeAppObj.id
                  ? incomingTransfer
                  : null
              }
              onConsumeTransfer={() => setIncomingTransfer(null)}
              focusedAssetId={
                focusedHandoff && focusedHandoff.appId === activeAppObj.id
                  ? focusedHandoff.recordId
                  : null
              }
              onConsumeFocusedAsset={() => setFocusedHandoff(null)}
              onTransferToApp={handleTransferToApp}
              onSendBriefToThreadsWorks={handleSendBriefToThreadsWorks}
              onProfileSynced={onRefreshProfile}
            />
          )}
        </div>
      )}

      {/* SUB-VIEW: FIRST SALE ENGINE */}
      {activeSubTab === "first-sale" && (
        <div className="space-y-5">
          {renderSubViewBackBar("First Sale Engine", "first-sale")}
          <FirstSaleEnginePanel
            onLaunchApp={handleLaunchApp}
            onLaunchThreadsWorks={() => onNavigateToTab("engine")}
          />
        </div>
      )}

      {/* SUB-VIEW: PARTNER HUB (Centralized Affiliate Dashboard) */}
      {activeSubTab === "partner-hub" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Partner Hub", "partner-hub")}
          <PartnerHubView userEmail={profile?.email || user?.email} />
        </div>
      )}

      {/* SUB-VIEW: POST RESPONDER (Direct Access, Preserving Screenshot/Image Support) */}
      {activeSubTab === "post-responder" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Post Responder", "post-responder")}
          <PostResponder />
        </div>
      )}

      {/* SUB-VIEW: MESSENGER (Direct Access) */}
      {activeSubTab === "messenger" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Messenger", "messenger")}
          <TheMessenger profile={profile} subscriptionStatus={subscriptionStatus} />
        </div>
      )}

      {/* SUB-VIEW: CONTENTPAYSUS ACADEMY */}
      {activeSubTab === "academy" && (
        <div className="space-y-5">
          {renderSubViewBackBar("ContentPaysUs Academy", "academy")}
          <ContentPaysUsAcademyView
            embeddedInWorkspace
            isAuthenticated={Boolean(user?.uid)}
            learnerDisplayName={user?.displayName || user?.email || ""}
            onLaunchApp={handleLaunchApp}
            onNavigateWorkspaceTab={(tab) => {
              if (tab === "projects") {
                setActiveEcosystemAppId(null);
                setActiveSubTab("projects");
                syncWorkspaceUrl("projects", null);
                return;
              }
              onNavigateToTab(tab);
            }}
          />
        </div>
      )}

      {/* SUB-VIEW: MEMBERSHIPS */}
      {activeSubTab === "memberships" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Memberships", "memberships")}
          <MembershipPanel key={user?.uid} onOpenThreadsWorksPricing={() => onNavigateToTab("pricing")} />
        </div>
      )}

      {/* SUB-VIEW: SHARED INTELLIGENCE MEMORY */}
      {activeSubTab === "memory" && (
        <div className="space-y-6">
          {renderSubViewBackBar("Memory & Shared Intelligence", "memory")}
          <BusinessDiscoveryCard compact onProfileSynced={() => onRefreshProfile()} />
          <SharedIntelligenceMemoryPanel />
        </div>
      )}

      {/* SUB-VIEW: SHARED PROJECTS */}
      {activeSubTab === "projects" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Shared Creator Projects", "projects")}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-950 dark:text-white">Shared Creator Projects</h2>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Persistent project records shared across every ContentPaysUs application.
              </p>
            </div>
            <button
              type="button"
              aria-label="Create New Ecosystem Project"
              onClick={handleOpenCreateModal}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Project
            </button>
          </div>

          {projectLoadStatus === "loading" ? (
            <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-violet-600" /> Loading projects...
            </div>
          ) : projectLoadStatus === "permission_denied" ? (
            <div
              role="alert"
              data-projects-state="permission-denied"
              className="rounded-2xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/25 p-6 space-y-3"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                    Unable to access Shared Creator Projects — {projectLoadError || "Missing or insufficient permissions."}
                  </h3>
                  <p className="text-xs text-rose-800 dark:text-rose-300 leading-relaxed">
                    Your account is authenticated, but Firestore denied access to the <code className="font-mono">/projects</code> collection on database{" "}
                    <code className="font-mono">{(firebaseConfig as any).firestoreDatabaseId || "(default)"}</code> (project{" "}
                    <code className="font-mono">{firebaseConfig.projectId}</code>). This is a Firestore security rules permission error, not an empty project list.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 pl-8">
                <button
                  type="button"
                  onClick={() => user?.uid && loadProjectsForUid(user.uid)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white cursor-pointer"
                >
                  Retry Loading Projects
                </button>
              </div>
            </div>
          ) : projectLoadStatus === "error" ? (
            <div
              role="alert"
              data-projects-state="load-error"
              className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 p-6 space-y-3"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    Could not retrieve Shared Creator Projects
                  </h3>
                  <p className="text-xs text-amber-900 dark:text-amber-300">
                    {projectLoadError || "A network or database error prevented loading your projects."}
                  </p>
                </div>
              </div>
              <div className="pl-8">
                <button
                  type="button"
                  onClick={() => user?.uid && loadProjectsForUid(user.uid)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white cursor-pointer"
                >
                  Retry Loading Projects
                </button>
              </div>
            </div>
          ) : projects.length === 0 ? (
            <div
              data-projects-state="empty"
              className="rounded-2xl border border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#111115] p-10 text-center space-y-3"
            >
              <FolderKanban className="h-8 w-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">No projects created yet</h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400 max-w-sm mx-auto">
                Create your first ecosystem project so your offer, product, and content stay aligned across apps.
              </p>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 text-white cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> Create Project
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                          proj.status === "active"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
                        }`}
                      >
                        {proj.status}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Updated {new Date(proj.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-950 dark:text-white">{proj.name}</h3>
                    <p className="text-xs font-medium text-violet-700 dark:text-violet-400 mt-1">{proj.objective}</p>
                    {proj.description && (
                      <p className="text-xs text-slate-600 dark:text-zinc-400 mt-2">{proj.description}</p>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                    <div className="flex flex-wrap gap-1.5">
                      {proj.associatedAppIds?.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleLaunchApp(id)}
                          className="px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-mono text-[10px] uppercase hover:text-violet-600 cursor-pointer"
                        >
                          {id}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(proj)}
                        className="text-xs text-violet-700 dark:text-violet-400 hover:underline flex items-center gap-1 cursor-pointer font-semibold"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(proj.id, proj.status)}
                        className="text-xs text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white flex items-center gap-1 cursor-pointer font-semibold"
                      >
                        {proj.status === "archived" ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" /> Restore
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5 text-rose-600" /> Archive
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showProjectModal && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl space-y-4">
                <h3 className="text-lg font-bold text-slate-950 dark:text-white">
                  {editingProjectId ? "Edit Ecosystem Project" : "Create Ecosystem Project"}
                </h3>
                {projectError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-semibold"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{projectError}</span>
                  </div>
                )}
                <form onSubmit={handleSaveProject} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="project-name-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                    >
                      Project Name (max {PROJECT_NAME_MAX_LENGTH} chars)
                    </label>
                    <input
                      id="project-name-input"
                      type="text"
                      required
                      maxLength={PROJECT_NAME_MAX_LENGTH}
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder="e.g. First Digital Playbook Launch"
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="project-objective-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                    >
                      Primary Objective (max {PROJECT_OBJECTIVE_MAX_LENGTH} chars)
                    </label>
                    <input
                      id="project-objective-input"
                      type="text"
                      maxLength={PROJECT_OBJECTIVE_MAX_LENGTH}
                      value={projectObjective}
                      onChange={(e) => setProjectObjective(e.target.value)}
                      placeholder="e.g. Earn first verified sale from Meta Threads audience"
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="project-description-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                    >
                      Description (Optional, max {PROJECT_DESCRIPTION_MAX_LENGTH} chars)
                    </label>
                    <textarea
                      id="project-description-input"
                      rows={3}
                      maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
                      value={projectDescription}
                      onChange={(e) => setProjectDescription(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] p-3 text-xs text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                        Associated Applications ({selectedAppIds.length} selected)
                      </label>
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Select one or more apps
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#09090b] p-2">
                      {CONTENT_PAYS_US_APPS.map((app) => {
                        const checked = selectedAppIds.includes(app.id);
                        return (
                          <label
                            key={app.id}
                            className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-[11px] font-medium cursor-pointer border transition-colors ${
                              checked
                                ? "bg-violet-50 dark:bg-violet-950/40 border-violet-400 dark:border-violet-500/60 text-violet-900 dark:text-violet-200"
                                : "bg-white dark:bg-[#111115] border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-slate-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleAppSelection(app.id)}
                              className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                            />
                            <span className="truncate">{app.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  {editingProjectId && (
                    <div>
                      <label
                        htmlFor="project-status-select"
                        className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1"
                      >
                        Status
                      </label>
                      <select
                        id="project-status-select"
                        value={projectStatus}
                        onChange={(e) => setProjectStatus(e.target.value as any)}
                        className="w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100"
                      >
                        <option value="active">Active</option>
                        <option value="archived">Archived</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                  )}
                  <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProjectModal(false)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingProject || selectedAppIds.length === 0}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {submittingProject && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {editingProjectId ? "Save Changes" : "Create Project"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW: CONSOLIDATED SETTINGS */}
      {activeSubTab === "settings" && (
        <div className="space-y-5">
          {renderSubViewBackBar("Settings", "settings")}
          <AppHubSettingsPanel
            user={user}
            profile={profile}
            subscriptionStatus={subscriptionStatus}
            entitlements={entitlements}
            onNavigateToProfile={() => onNavigateToTab("profile")}
            onOpenMemberships={() => {
              setActiveEcosystemAppId(null);
              setActiveSubTab("memberships");
              syncWorkspaceUrl("memberships", null);
            }}
          />
        </div>
      )}

      <BusinessDiscoveryModal
        isOpen={discoveryModalOpen}
        initialMode={discoveryModalMode}
        discoveryData={discoveryData}
        isFirstTimeOnboarding={isFirstTimeDiscoveryPrompt}
        onClose={() => setDiscoveryModalOpen(false)}
        onStateUpdated={(nextState, nextProfile) => {
          setDiscoveryData((prev) =>
            prev
              ? {
                  ...prev,
                  state: nextState,
                  shouldPromptOnboarding: false
                }
              : prev
          );
          if (nextProfile) {
            onRefreshProfile();
            setProjectSuccessMessage("AI Business Discovery saved to your Creator Context & Intelligence Hub.");
            setTimeout(() => {
              if (activeUidRef.current === user?.uid) setProjectSuccessMessage(null);
            }, 4500);
          }
        }}
      />
    </div>
  );
}
