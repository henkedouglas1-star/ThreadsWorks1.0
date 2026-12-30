import type { Firestore } from "firebase-admin/firestore";
import { AutomationStore, hashApiKey, verifyScopedApiKey } from "./automationService";
import type { ApiKeyScope } from "../../shared/automationSmartLinksCollabTypes";

const COLLECTION = "automation_integration_state";
export class DurableAutomationState {
  constructor(private db: Firestore) {}
  async read(uid: string) {
    const snap = await this.db.collection(COLLECTION).doc(uid).get();
    return new AutomationStore().hydrate(snap.data() as ReturnType<AutomationStore["snapshot"]> || {keys: [], webhooks: [], logs: []});
  }
  async mutate<T>(uid: string, work: (store: AutomationStore) => T): Promise<T> {
    const ref = this.db.collection(COLLECTION).doc(uid);
    return this.db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const store = new AutomationStore().hydrate(snap.data() as ReturnType<AutomationStore["snapshot"]> || {keys: [], webhooks: [], logs: []});
      const result = work(store);
      const state = store.snapshot(uid);
      tx.set(ref, {...state, activeKeyHashes: state.keys.filter(k => !k.revoked).map(k => k.keyHash)});
      return result;
    });
  }
  async verify(raw: string, scope: ApiKeyScope): Promise<ReturnType<typeof verifyScopedApiKey>> {
    const hash = hashApiKey(raw);
    const candidates = await this.db.collection(COLLECTION).where("activeKeyHashes", "array-contains", hash).limit(2).get();
    if (candidates.size !== 1) return {ok: false, statusCode: 401, error: "Invalid or revoked API key."};
    return this.mutate(candidates.docs[0].id, store => verifyScopedApiKey(store, raw, scope));
  }
}
