import React from "react";
import { Check } from "lucide-react";
import type { GuidedWorkflowStage } from "../../../types/productworks";

const STAGES: ReadonlyArray<{ id: GuidedWorkflowStage; number: number; label: string }> = [
  { id: "idea", number: 1, label: "Idea" },
  { id: "strategy", number: 2, label: "Strategy" },
  { id: "blueprint", number: 3, label: "Blueprint" },
  { id: "create", number: 4, label: "Create" },
  { id: "finish", number: 5, label: "Finish" }
];

export interface WorkflowProgressBarProps {
  currentStage: GuidedWorkflowStage;
  completedStages: ReadonlySet<GuidedWorkflowStage>;
  canNavigateToStage: (stage: GuidedWorkflowStage) => boolean;
  onSelectStage: (stage: GuidedWorkflowStage) => void;
}

export function WorkflowProgressBar({
  currentStage,
  completedStages,
  canNavigateToStage,
  onSelectStage
}: WorkflowProgressBarProps) {
  return (
    <nav aria-label="Product creation stages" className="w-full min-w-0">
      <ol className="flex items-center justify-between gap-1 sm:gap-2 overflow-x-auto pb-1">
        {STAGES.map((stage, idx) => {
          const isCurrent = stage.id === currentStage;
          const isCompleted = completedStages.has(stage.id) && !isCurrent;
          const clickable = canNavigateToStage(stage.id) && !isCurrent;

          return (
            <li key={stage.id} className="flex items-center flex-1 min-w-0 last:flex-none">
              <button
                type="button"
                disabled={!clickable}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => clickable && onSelectStage(stage.id)}
                className={`group flex items-center gap-1.5 min-h-[44px] px-1.5 sm:px-2 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  clickable
                    ? "cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-900"
                    : "cursor-default"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? "bg-indigo-600 text-white"
                      : isCompleted
                      ? "bg-emerald-600 text-white dark:bg-emerald-500"
                      : "border border-slate-300 dark:border-zinc-700 text-slate-500 dark:text-zinc-400"
                  }`}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : stage.number}
                </span>
                <span
                  className={`text-xs sm:text-sm whitespace-nowrap transition-colors ${
                    isCurrent
                      ? "font-semibold text-slate-950 dark:text-white"
                      : isCompleted
                      ? "font-medium text-slate-700 dark:text-zinc-300 group-hover:text-slate-950 dark:group-hover:text-white"
                      : "font-normal text-slate-500 dark:text-zinc-500"
                  }`}
                >
                  {stage.label}
                </span>
              </button>
              {idx < STAGES.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`hidden sm:block h-px flex-1 mx-1 transition-colors ${
                    isCompleted
                      ? "bg-emerald-500/60 dark:bg-emerald-500/40"
                      : "bg-slate-200 dark:bg-zinc-800"
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
