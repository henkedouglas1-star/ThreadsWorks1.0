/**
 * Shared Unified Workspace Shell (Phase 2 — ThreadsWorks Consolidation V1).
 *
 * Mobile-first SaaS frame reused by all 7 consolidated applications so creators
 * experience one consistent navigation pattern:
 * - Objective pill + continuous workflow stage stepper
 * - Contextual tab switcher with progressive disclosure
 * - Unified loading, error, and cross-app handoff feedback banners
 * - Quick return to the Application Hub and recent context continuity
 */

import React from "react";
import { AlertCircle, ArrowLeft, ChevronRight, Layers, Loader2, Sparkles } from "lucide-react";
import type {
  UnifiedAppDefinition,
  UnifiedWorkflowStage
} from "../../../shared/unifiedAppsRegistry";

export interface UnifiedWorkspaceTab {
  id: string;
  label: string;
  description?: string;
  badge?: string;
  experimental?: boolean;
}

export interface UnifiedWorkspaceShellProps {
  app: UnifiedAppDefinition;
  activeStageId: string;
  showWorkflowStages?: boolean;
  onSelectStage: (stageId: string) => void;
  tabs?: UnifiedWorkspaceTab[];
  activeTabId?: string;
  onSelectTab?: (tabId: string) => void;
  onBackToHub?: () => void;
  headerActions?: React.ReactNode;
  contextBanner?: React.ReactNode;
  loading?: boolean;
  loadingMessage?: string;
  error?: string | null;
  onDismissError?: () => void;
  children: React.ReactNode;
}

export function UnifiedWorkspaceShell({
  app,
  activeStageId,
  showWorkflowStages = true,
  onSelectStage,
  tabs,
  activeTabId,
  onSelectTab,
  onBackToHub,
  headerActions,
  contextBanner,
  loading = false,
  loadingMessage = "Loading workspace...",
  error,
  onDismissError,
  children
}: UnifiedWorkspaceShellProps) {
  const activeStage: UnifiedWorkflowStage | undefined =
    app.stages.find((stage) => stage.id === activeStageId) ?? app.stages[0];

  return (
    <div
      data-testid={`unified-app-shell-${app.id}`}
      className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 overflow-x-clip"
    >
      {/* Top Application Header */}
      <header className="rounded-2xl border border-border-primary bg-bg-card p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {onBackToHub && (
                <button
                  type="button"
                  onClick={onBackToHub}
                  className="inline-flex items-center gap-1.5 min-h-[34px] rounded-lg border border-border-primary bg-bg-app px-2.5 py-1 text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-bg-card-hover transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>App Hub</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-text-strong">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>
                  {app.objective}
                </span>
              </span>
              <span className="text-xs font-medium text-text-muted truncate">
                {app.subtitle}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-text-primary">
              {app.name}
            </h1>
            <p className="text-xs sm:text-sm text-text-secondary leading-relaxed max-w-3xl">
              {app.tagline}
            </p>
          </div>

          {headerActions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">{headerActions}</div>
          )}
        </div>

        {/* Continuous Workflow Stage Stepper */}
        {showWorkflowStages && <nav
          aria-label={`${app.name} workflow stages`}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
        >
          {app.stages.map((stage, index) => {
            const isSelected = stage.id === activeStage?.id;
            return (
              <React.Fragment key={stage.id}>
                <button
                  type="button"
                  onClick={() => onSelectStage(stage.id)}
                  aria-current={isSelected ? "step" : undefined}
                  data-testid={`unified-stage-${app.id}-${stage.id}`}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    isSelected
                      ? "bg-brand-surface text-brand-text-strong border-brand-border shadow-2xs font-bold"
                      : "bg-bg-app text-text-secondary border-border-primary hover:text-text-primary hover:bg-bg-card-hover"
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-75">0{index + 1}</span>
                  <span>{stage.label}</span>
                </button>
                {index < app.stages.length - 1 && (
                  <ChevronRight
                    className="h-3.5 w-3.5 text-text-muted shrink-0"
                    aria-hidden="true"
                  />
                )}
              </React.Fragment>
            );
          })}
        </nav>}

        {showWorkflowStages && activeStage && (
          <div className="flex items-start gap-2 rounded-xl bg-bg-app/80 border border-border-secondary px-3.5 py-2.5 text-xs text-text-secondary">
            <Layers className="h-4 w-4 text-brand-text shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold text-text-primary">{activeStage.label}: </span>
              <span>{activeStage.description}</span>
            </div>
          </div>
        )}

        {/* Contextual Secondary Tabs (Progressive Disclosure) */}
        {tabs && tabs.length > 1 && onSelectTab && (
          <div
            role="tablist"
            aria-label={`${app.name} capabilities`}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-border-secondary"
          >
            {tabs.map((tab) => {
              const isSelected = tab.id === activeTabId;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onSelectTab(tab.id)}
                  data-testid={`unified-tab-${app.id}-${tab.id}`}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    isSelected
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-2xs"
                      : "text-text-secondary hover:text-text-primary hover:bg-bg-card-hover"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-full bg-brand-surface text-brand-text-strong px-1.5 py-0.5 text-[10px] font-bold">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {contextBanner}

      {/* Unified Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-xs sm:text-sm text-status-danger-text"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-bold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Unified Loading State or Workspace Body */}
      {loading ? (
        <div className="rounded-2xl border border-border-primary bg-bg-card p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-brand-text" aria-hidden="true" />
          <p className="text-sm font-medium text-text-secondary">{loadingMessage}</p>
        </div>
      ) : (
        <main className="min-w-0">{children}</main>
      )}
    </div>
  );
}
