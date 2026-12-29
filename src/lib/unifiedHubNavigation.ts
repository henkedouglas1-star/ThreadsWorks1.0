import { UNIFIED_APPLICATIONS, THREADSWORKS_UNIFIED_STUDIOS, getUnifiedAppById, resolveLegacyIdToUnifiedApp, type UnifiedAppId } from '../../shared/unifiedAppsRegistry';
import { APP_HUB_REGISTRY, type AppHubEntry } from '../data/appHubRegistry';

// This is a view over the authoritative legacy registry, not a second registry.
// Keep each tool's own route, availability and server-side entitlement checks.
export function getUnifiedHubEntries(appId: UnifiedAppId, experimental = false): AppHubEntry[] {
  return APP_HUB_REGISTRY.filter(entry => {
    const target = resolveLegacyIdToUnifiedApp(entry.id);
    return target?.unifiedApp.id === appId && (experimental || !target.isExperimental);
  });
}

export function getUnifiedHubGroups(appId: UnifiedAppId, experimental = false, studiosEnabled = true) {
  const app = getUnifiedAppById(appId)!;
  const entries = getUnifiedHubEntries(appId, experimental);
  if (appId === 'threadsworks' && studiosEnabled) {
    return THREADSWORKS_UNIFIED_STUDIOS.map(studio => ({
      id: studio.id, label: studio.name, description: studio.tagline,
      // Prefer the actual writing workspace over the redundant ThreadsWorks launch alias.
      entries: entries.filter(entry => entry.id !== 'threadsworks' && resolveLegacyIdToUnifiedApp(entry.id)?.studioId === studio.id),
    }));
  }
  // Group by workflow stage, retaining tools once at their canonical stage.
  return app.stages.map(stage => ({
    id: stage.id, label: stage.label, description: stage.description,
    entries: entries.filter(entry => resolveLegacyIdToUnifiedApp(entry.id)?.stageId === stage.id),
  })).filter(group => group.entries.length > 0 || (appId === 'growthworks' && group.id === 'engage'));
}

export function getUnifiedPlatformEntries() {
  return APP_HUB_REGISTRY.filter(entry => !resolveLegacyIdToUnifiedApp(entry.id));
}

export function getUnifiedHubAppFromSearch(search: string): UnifiedAppId | null {
  return getUnifiedAppById(new URLSearchParams(search).get('group'))?.id ?? null;
}

export function getUnifiedHubPath(appId?: UnifiedAppId | null) {
  return appId ? `/app-hub?group=${encodeURIComponent(appId)}` : '/app-hub';
}

export const unifiedHubApps = UNIFIED_APPLICATIONS;
