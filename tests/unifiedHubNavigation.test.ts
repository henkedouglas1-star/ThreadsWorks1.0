import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UNIFIED_APPLICATIONS, THREADSWORKS_UNIFIED_STUDIOS } from '../shared/unifiedAppsRegistry';
import { APP_HUB_REGISTRY } from '../src/data/appHubRegistry';
import { resolveAppHubRoute } from '../src/lib/appHubRouting';
import { getUnifiedHubGroups, getUnifiedPlatformEntries, getUnifiedHubAppFromSearch, getUnifiedHubPath } from '../src/lib/unifiedHubNavigation';
import { UnifiedHubCards, UnifiedGroupWorkspace } from '../src/components/unified/UnifiedHubView';
import { executeUnifiedAiGeneration } from '../server/unifiedAiService';

test('seven primary app cards and all nine ThreadsWorks studios render', () => {
  const html = renderToStaticMarkup(React.createElement(UnifiedHubCards, { onSelect: () => {} }));
  assert.equal((html.match(/data-testid="unified-hub-(?!apps)[^"]+"/g) || []).length, 7);
  const studios = getUnifiedHubGroups('threadsworks');
  assert.deepEqual(studios.map(s => s.id), THREADSWORKS_UNIFIED_STUDIOS.map(s => s.id));
  for (const app of UNIFIED_APPLICATIONS) {
    const html = renderToStaticMarkup(React.createElement(UnifiedGroupWorkspace, { appId: app.id, experimental: false, studiosEnabled: true, onBack: () => {}, renderTile: entry => React.createElement('a', {key: entry.id, href: entry.canonicalRoute}, entry.name) }));
    assert.ok(html.includes(`data-testid="unified-workspace-${app.id}"`));
    for (const group of getUnifiedHubGroups(app.id)) for (const entry of group.entries) assert.ok(html.includes(`href="${entry.canonicalRoute}"`));
  }
});

test('every legacy tool remains available in a group or utility, with only duplicate and experimental exceptions', () => {
  const entries = UNIFIED_APPLICATIONS.flatMap(app => getUnifiedHubGroups(app.id).flatMap(group => group.entries));
  entries.push(...getUnifiedPlatformEntries());
  assert.equal(new Set(entries.map(e => e.id)).size, entries.length);
  for (const entry of APP_HUB_REGISTRY) {
    if (!['threadsworks', 'projectz'].includes(entry.id)) assert.ok(entries.some(e => e.id === entry.id), `missing ${entry.id}`);
    const url = new URL(entry.canonicalRoute, 'https://threadsworks.com');
    assert.ok(resolveAppHubRoute(url.pathname, url.search), `legacy route ${entry.canonicalRoute} lost`);
  }
  assert.ok(!entries.some(e => e.id === 'projectz'));
  assert.ok(getUnifiedHubGroups('automationworks', true).some(group => group.entries.some(e => e.id === 'projectz')));
  for (const app of UNIFIED_APPLICATIONS) {
    const url = new URL(getUnifiedHubPath(app.id), 'https://threadsworks.com');
    assert.equal(getUnifiedHubAppFromSearch(url.search), app.id);
    assert.equal(resolveAppHubRoute(url.pathname, url.search)?.appTab, 'apps');
  }
  assert.equal(getUnifiedHubAppFromSearch('?group=unknown'), null);
});

test('unified AI rejects cross-application mode spoofing and unavailable entitlement lookup', async () => {
  const invokeModel = async () => { throw new Error('must never call model'); };
  await assert.rejects(executeUnifiedAiGeneration({userId: 'user1', mode: 'product_blueprint', appId: 'threadsworks', prompt: 'Test mode'}, {invokeModel}), /does not belong/);
  await assert.rejects(executeUnifiedAiGeneration({userId: 'user2', mode: 'product_blueprint', prompt: 'Test mode'}, {invokeModel}), /subscription is required/);
});
