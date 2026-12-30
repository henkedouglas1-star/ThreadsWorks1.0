import React, { useState } from 'react';
import { ArrowRight, Briefcase, DollarSign, MessagesSquare, Package, Sparkles, TrendingUp, Workflow } from 'lucide-react';
import type { UnifiedAppId } from '../../../shared/unifiedAppsRegistry';
import { getUnifiedAppById } from '../../../shared/unifiedAppsRegistry';
import { getUnifiedHubGroups, unifiedHubApps } from '../../lib/unifiedHubNavigation';
import type { AppHubEntry } from '../../data/appHubRegistry';
import { UnifiedWorkspaceShell } from './UnifiedWorkspaceShell';

const icons = { package: Package, sparkles: Sparkles, briefcase: Briefcase, 'messages-square': MessagesSquare, 'trending-up': TrendingUp, workflow: Workflow, 'dollar-sign': DollarSign };

export function UnifiedHubCards({ onSelect, appIds }: { onSelect: (appId: UnifiedAppId) => void; appIds?: readonly UnifiedAppId[] }) {
  return <section aria-label="Creator applications" data-testid="unified-hub-apps" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
    {unifiedHubApps.filter(app => !appIds || appIds.includes(app.id)).map(app => {
      const Icon = icons[app.icon];
      return <button key={app.id} type="button" data-testid={`unified-hub-${app.id}`} onClick={() => onSelect(app.id)} className="group flex items-start gap-3 min-w-0 rounded-2xl border border-border-primary bg-bg-card p-4 text-left hover:border-brand-border hover:bg-bg-card-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 transition cursor-pointer">
        <span className="shrink-0 rounded-xl bg-brand-surface text-brand-text p-3"><Icon className="w-5 h-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-text-secondary">{app.objective}</span><span className="block text-base font-bold text-text-primary">{app.name}</span><span className="block text-xs leading-relaxed text-text-secondary mt-1">{app.tagline}</span></span>
        <ArrowRight className="w-4 h-4 shrink-0 mt-1 text-text-muted group-hover:text-brand-text" aria-hidden="true" />
      </button>;
    })}
  </section>;
}

// The grouped workspace launches the existing implementations, so their drafts,
// validation, permissions, publishing safeguards and billing do not change.
export function UnifiedGroupWorkspace({ appId, experimental, studiosEnabled, onBack, renderTile }: {
  appId: UnifiedAppId; experimental: boolean; studiosEnabled: boolean; onBack: () => void; renderTile: (entry: AppHubEntry) => React.ReactNode;
}) {
  const app = getUnifiedAppById(appId)!;
  const groups = getUnifiedHubGroups(appId, experimental, studiosEnabled);
  const [selected, setSelected] = useState<string | null>(null);
  const current = groups.find(group => group.id === selected);
  const displayGroups = current ? [current] : groups;
  const tabs = [{ id: 'all', label: 'All' }, ...groups.map(group => ({ id: group.id, label: group.label }))];
  return <UnifiedWorkspaceShell app={app} activeStageId={app.stages[0].id} onSelectStage={(stageId) => {
      if (appId === 'threadsworks' && studiosEnabled) {
        setSelected(null);
      } else {
        const group = groups.find(item => item.id === stageId);
        setSelected(group?.id ?? null);
      }
    }} tabs={tabs} activeTabId={current?.id ?? 'all'} onSelectTab={id => setSelected(id === 'all' ? null : id)} onBackToHub={onBack} showWorkflowStages={false}>
    <div className="space-y-5" data-testid={`unified-workspace-${appId}`}>
      {displayGroups.map(group => <section key={group.id} aria-label={group.label} className="space-y-2">
        <h2 className="font-bold text-sm text-text-primary">{group.label}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {group.entries.map(renderTile)}
          {appId === 'growthworks' && group.id === 'engage' && <Shortcut href="/growth" label="Growth Operator" />}
          {appId === 'threadsworks' && group.id === 'creator-profile' && <Shortcut href="/profile" label="Creator Profile & Voice" />}
          {appId === 'threadsworks' && group.id === 'publishing' && <Shortcut href="/saved-content" label="Content Library & Drafts" />}
        </div>
      </section>)}
    </div>
  </UnifiedWorkspaceShell>;
}
function Shortcut({href, label}: {href: string; label: string}) {
  return <a href={href} className="min-h-[76px] flex items-center justify-center text-center rounded-xl border border-border-primary bg-bg-card p-3 text-sm font-semibold text-text-primary hover:border-brand-border">{label}</a>;
}
