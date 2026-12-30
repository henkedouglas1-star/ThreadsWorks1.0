import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { resolveLegacyIdToUnifiedApp } from '../../../shared/unifiedAppsRegistry';
import { getClientConsolidationFlags } from '../../config/featureFlags';
import { getUnifiedHubEntries, getUnifiedHubGroups, getUnifiedHubPath } from '../../lib/unifiedHubNavigation';
import type { AppHubEntry } from '../../data/appHubRegistry';

// Use each existing canonical tool route; do not introduce a second scheduler,
// a new AI engine or a second source of user state.
export function UnifiedToolNavigation({ entryId, onSelect, onBack }: {entryId: string; onSelect: (entry: AppHubEntry) => void; onBack?: (path: string) => void}) {
  const flags = getClientConsolidationFlags();
  const resolved = resolveLegacyIdToUnifiedApp(entryId);
  if (!flags.unifiedAppHubV1 || !resolved || (resolved.unifiedApp.id === 'threadsworks' && !flags.unifiedStudiosV1)) return null;
  const app = resolved.unifiedApp;
  const siblings = getUnifiedHubEntries(app.id, flags.experimentalAutomationAgents).filter(entry => entry.id !== 'threadsworks');
  const groups = getUnifiedHubGroups(app.id, flags.experimentalAutomationAgents, flags.unifiedStudiosV1);
  const selected = siblings.some(entry => entry.id === entryId) ? entryId : '';
  const path = getUnifiedHubPath(app.id);
  return <nav aria-label={`${app.name} tools`} className="flex flex-wrap gap-2 items-center justify-between p-3 rounded-xl border border-border-primary bg-bg-card" data-testid="unified-tool-nav">
    <a href={path} onClick={onBack ? event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onBack(path); } : undefined} className="inline-flex gap-1.5 items-center font-semibold text-sm text-brand-text hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{app.name}</a>
    <label className="flex gap-2 items-center min-w-0 text-xs text-text-secondary">Switch tool
      <select aria-label={`Switch ${app.name} tool`} value={selected} onChange={event => { const entry = siblings.find(item => item.id === event.target.value); if (entry) onSelect(entry); }} className="min-h-10 max-w-[210px] min-w-0 border border-border-primary rounded-lg bg-bg-app text-text-primary p-2 text-xs">
        {!selected && <option value="">Choose a tool</option>}
        {groups.filter(group => group.entries.length > 0).map(group => <optgroup key={group.id} label={group.label}>{group.entries.filter(entry => entry.id !== "threadsworks").map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>)}
      </select>
    </label>
  </nav>;
}
