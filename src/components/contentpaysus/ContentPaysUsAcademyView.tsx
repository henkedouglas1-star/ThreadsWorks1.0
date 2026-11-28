import React from "react";
import { AcademyHub } from "../academy/AcademyHub";

interface ContentPaysUsAcademyViewProps {
  courseSlug?: string | null;
  embeddedInWorkspace?: boolean;
  isAuthenticated: boolean;
  learnerDisplayName?: string;
  onNavigate?: (route: string) => void;
  onLaunchApp?: (appId: string) => void;
  onNavigateWorkspaceTab?: (tab: string) => void;
  onOpenAuth?: (mode: "signin" | "signup") => void;
}

export function ContentPaysUsAcademyView({
  courseSlug = null,
  embeddedInWorkspace = false,
  isAuthenticated,
  learnerDisplayName = "",
  onNavigate,
  onLaunchApp,
  onNavigateWorkspaceTab,
  onOpenAuth,
}: ContentPaysUsAcademyViewProps) {
  return (
    <AcademyHub
      courseSlug={courseSlug}
      embeddedInWorkspace={embeddedInWorkspace}
      isAuthenticated={isAuthenticated}
      learnerDisplayName={learnerDisplayName}
      onNavigate={onNavigate}
      onLaunchApp={onLaunchApp}
      onNavigateWorkspaceTab={onNavigateWorkspaceTab}
      onOpenAuth={onOpenAuth}
    />
  );
}
