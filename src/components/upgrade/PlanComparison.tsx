import React, { useState } from "react";
import { ChevronDown, ChevronUp, Layers } from "lucide-react";
import {
  buildFeatureComparisonRows,
  type AppUpgradeConfig
} from "../../config/upgradeRegistry";

export interface PlanComparisonProps {
  appConfig: AppUpgradeConfig;
  defaultExpanded?: boolean;
}

export function PlanComparison({
  appConfig,
  defaultExpanded = false
}: PlanComparisonProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const rows = buildFeatureComparisonRows(appConfig);

  return (
    <section
      aria-labelledby="plan-comparison-heading"
      className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer min-h-[56px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <div>
            <h2
              id="plan-comparison-heading"
              className="text-sm sm:text-base font-bold text-slate-900 dark:text-white"
            >
              Compare Free, {appConfig.proPlanName}, and ContentPaysBundle
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Verified allowances and capabilities side by side
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-slate-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500 dark:text-zinc-400 shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-200 dark:border-zinc-800">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <th className="px-5 py-3.5">Capability</th>
                  <th className="px-5 py-3.5">Free ($0)</th>
                  <th className="px-5 py-3.5 text-indigo-700 dark:text-indigo-300">
                    {appConfig.proPlanName} ({appConfig.monthlyPriceLabel})
                  </th>
                  <th className="px-5 py-3.5 text-purple-700 dark:text-purple-300">
                    ContentPaysBundle ($100/mo)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800 text-sm">
                {rows.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/30">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{row.feature}</div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400">{row.category}</div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-zinc-400">{row.free}</td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-zinc-100">{row.pro}</td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-zinc-100">{row.bundle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (Zero Horizontal Overflow on iPhone) */}
          <div className="md:hidden divide-y divide-slate-200 dark:divide-zinc-800">
            {rows.map((row) => (
              <div key={row.feature} className="p-4 space-y-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    {row.category}
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{row.feature}</p>
                </div>
                <div className="grid grid-cols-1 gap-1.5 text-xs">
                  <div className="flex justify-between gap-2 rounded-lg bg-slate-50 dark:bg-zinc-950/60 px-3 py-2">
                    <span className="font-semibold text-slate-500 dark:text-zinc-400">Free</span>
                    <span className="text-right text-slate-700 dark:text-zinc-300">{row.free}</span>
                  </div>
                  <div className="flex justify-between gap-2 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 px-3 py-2">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                      {appConfig.proPlanName}
                    </span>
                    <span className="text-right font-semibold text-slate-900 dark:text-white">{row.pro}</span>
                  </div>
                  <div className="flex justify-between gap-2 rounded-lg bg-purple-50/70 dark:bg-purple-950/30 px-3 py-2">
                    <span className="font-semibold text-purple-700 dark:text-purple-300">Bundle</span>
                    <span className="text-right font-semibold text-slate-900 dark:text-white">{row.bundle}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
