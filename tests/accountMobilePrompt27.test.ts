import test from "node:test";
import assert from "node:assert/strict";
import {
  AccountPreferencesError,
  getAccountPreferences,
  getPwaAuthAuditReport,
  migrateLocalAccountPreferences,
  updateAccountPreferences,
  validateSafeAuthReturnPath
} from "../server/accountPreferencesService";

function createMockDb() {
  const store = new Map<string, Record<string, any>>();
  return {
    store,
    collection(col: string) {
      return {
        doc(id: string) {
          const key = `${col}/${id}`;
          return {
            id,
            async get() {
              const d = store.get(key);
              return { exists: Boolean(d), id: docId(id), data: () => (d ? structuredClone(d) : undefined) };
            },
            async set(data: Record<string, any>, opts?: { merge?: boolean }) {
              store.set(key, opts?.merge ? { ...(store.get(key) || {}), ...structuredClone(data) } : structuredClone(data));
            }
          };
        }
      };
    }
  } as any;
}
function docId(id: string) {
  return id;
}

test("Prompt 27: cross-device preferences, non-destructive local migration, conflict merging, and account isolation", async () => {
  const db = createMockDb();

  // Default opt-in notifications are off
  const defaults = await getAccountPreferences(db, "u1");
  assert.equal(defaults.theme, "system");
  assert.equal(defaults.notifications.productUpdates, false);
  assert.equal(defaults.notifications.highPerformerAlerts, false);

  // Cross-account read denied (403)
  await assert.rejects(
    () => getAccountPreferences(db, "intruder", "u1"),
    (e: any) => e instanceof AccountPreferencesError && e.status === 403
  );

  // Save on Device A
  const saved = await updateAccountPreferences(db, "u1", {
    theme: "dark",
    favoriteAppIds: ["offerworks", "productworks"],
    timezone: "America/Los_Angeles"
  });
  assert.equal(saved.preferences.theme, "dark");
  assert.equal(saved.conflictDetected, false);

  // Local migration from Device B never overwrites server theme/timezone and preserves favorites non-destructively
  const migrated = await migrateLocalAccountPreferences(db, "u1", {
    theme: "light",
    favoriteAppIds: ["funnelworks"],
    timezone: "America/New_York"
  });
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.preferences.theme, "dark");
  assert.equal(migrated.preferences.timezone, "America/Los_Angeles");
  assert.deepEqual(migrated.preferences.favoriteAppIds, ["offerworks", "productworks", "funnelworks"]);

  // Stale device update triggers non-destructive conflict merge (unions favorites)
  const merged = await updateAccountPreferences(db, "u1", {
    expectedVersion: 1,
    favoriteAppIds: ["salesworks"]
  });
  assert.equal(merged.conflictDetected, true);
  assert.ok(merged.preferences.favoriteAppIds.includes("offerworks"));
  assert.ok(merged.preferences.favoriteAppIds.includes("salesworks"));
});

test("Prompt 27: safe auth return paths block open redirects and PWA device OAuth is honestly marked unverified", () => {
  assert.equal(validateSafeAuthReturnPath("/apps/offerworks?tab=drafts"), "/apps/offerworks?tab=drafts");
  assert.equal(validateSafeAuthReturnPath("https://evil.example"), "/app-hub");
  assert.equal(validateSafeAuthReturnPath("//evil.example/phish"), "/app-hub");
  assert.equal(validateSafeAuthReturnPath("javascript:alert(1)"), "/app-hub");

  const audit = getPwaAuthAuditReport();
  assert.equal(audit.installedPwaDeviceOAuthVerified, false);
  assert.match(audit.unverifiedLiveRequirement, /physical iOS Safari and Android Chrome/i);
});
