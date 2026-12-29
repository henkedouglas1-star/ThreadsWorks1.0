import type { Firestore } from "firebase-admin/firestore";
import { CollaborationStore } from "./collaborationService";
import type { CollaborationItem } from "../../shared/automationSmartLinksCollabTypes";

export class DurableCollaborationState {
  constructor(private db: Firestore) {}
  async read(uid: string) {
    const snap = await this.db.collection("collaboration_owner_state").doc(uid).get();
    const store = new CollaborationStore();
    for (const item of (snap.data()?.items || []) as CollaborationItem[]) store.save(item);
    return store;
  }
  async mutate<T>(uid: string, work: (store: CollaborationStore) => T): Promise<T> {
    const ref = this.db.collection("collaboration_owner_state").doc(uid);
    return this.db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const store = new CollaborationStore();
      for (const item of (snap.data()?.items || []) as CollaborationItem[]) store.save(item);
      const result = work(store);
      tx.set(ref, JSON.parse(JSON.stringify({items: store.listByOwner(uid)})));
      return result;
    });
  }
}
