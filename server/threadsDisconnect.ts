import type { Firestore } from "firebase-admin/firestore";

export async function deleteThreadsConnection(db: Firestore, verifiedUid: string): Promise<void> {
  const batch = db.batch();
  batch.delete(db.collection("connections").doc(verifiedUid));
  batch.delete(db.collection("connections_secure").doc(verifiedUid));
  await batch.commit();
}
