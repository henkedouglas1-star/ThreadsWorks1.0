import React from "react";
import { ArrowRight, Layers, Calendar } from "lucide-react";
import type { AcademyOperatingModel } from "../../types/academy";

interface OperatingModelDiagramProps {
  model: AcademyOperatingModel;
}

export function OperatingModelDiagram({ model }: OperatingModelDiagramProps) {
  const layout = model.layout || "flow";

  return (
    <section
      aria-label={model.title}
      className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-gradient-to-b from-amber-50/60 to-white dark:from-amber-950/20 dark:to-[#111115] p-5 space-y-4"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          {layout === "ladder" ? (
            <Layers className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          ) : layout === "weekly" ? (
            <Calendar className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
          ) : (
            <span
              className="inline-block h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400 shrink-0"
              aria-hidden="true"
            />
          )}
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800 dark:text-amber-400">
            Operating Model
          </p>
        </div>
        <h4 className="text-base font-extrabold tracking-tight text-slate-950 dark:text-white">
          {model.title}
        </h4>
        {model.subtitle && (
          <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
            {model.subtitle}
          </p>
        )}
      </div>

      {layout === "ladder" ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {model.steps.map((step, index) => (
            <div
              key={`${model.id}-ladder-${index}`}
              className="rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-white dark:bg-[#0d0d11] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                  Tier {index + 1}
                </span>
                {step.meta && (
                  <span className="font-mono text-xs font-extrabold text-slate-950 dark:text-white">
                    {step.meta}
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-slate-950 dark:text-white">{step.label}</p>
              {step.detail && (
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                  {step.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : layout === "weekly" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {model.steps.map((step, index) => (
            <div
              key={`${model.id}-week-${index}`}
              className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d11] px-3.5 py-3 space-y-1"
            >
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                Day {index + 1} · {step.label}
              </p>
              <p className="text-sm font-bold text-slate-950 dark:text-white">
                {step.detail || step.label}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <ol
          className="flex flex-wrap items-stretch gap-y-3 gap-x-1.5"
          aria-label={`${model.title} steps`}
        >
          {model.steps.map((step, index) => (
            <li
              key={`${model.id}-step-${index}`}
              className="flex items-center gap-1.5 max-w-full"
            >
              <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0d0d11] px-3 py-2.5 min-w-[104px] shadow-xs">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-600/15 dark:bg-amber-400/15 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
                    {index + 1}
                  </span>
                  <span className="text-xs font-bold text-slate-950 dark:text-white leading-snug">
                    {step.label}
                  </span>
                </div>
                {step.detail && (
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-zinc-400 leading-snug">
                    {step.detail}
                  </p>
                )}
              </div>
              {index < model.steps.length - 1 && (
                <ArrowRight
                  className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
