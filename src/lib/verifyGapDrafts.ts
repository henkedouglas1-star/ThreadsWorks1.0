import { auth, db } from "../firebase";
import { doc, getDocFromServer } from "firebase/firestore";
import { isLocalOnlyId, toIsoStringSafe } from "./canonicalContent";

export async function verifyGapDrafts(
  userId: string,
  ids: readonly string[]
): Promise<{id: string; updatedAt: string}[]> {
  if (!userId || auth.currentUser?.uid !== userId) throw new Error("Sign in before scheduling.");
  if (ids.length < 1 || ids.length > 499 || new Set(ids).size !== ids.length || ids.some(id => !id || id.includes("/") || id === "." || id === ".." || isLocalOnlyId(id))) {
    throw new Error("All selected drafts must be synced before scheduling.");
  }
  const snapshots = await Promise.all(ids.map(id => getDocFromServer(doc(db, "posts", id))));
  if (auth.currentUser?.uid !== userId) throw new Error("Account changed during verification.");
  return snapshots.map(snapshot => {
    const data = snapshot.data();
    if (!data || data.userId !== userId || data.status !== "Draft" || (data.stage && data.stage !== "Draft") || data.scheduledFor || data.isPublished || data.isIdea || data.cancelRequested || data.publishingClaimToken || data.isCanceled || data.isCancelled) {
      throw new Error("A selected draft is unavailable. Refresh before scheduling.");
    }
    const updatedAt = toIsoStringSafe(data.updatedAt) || toIsoStringSafe(data.createdAt);
    if (!updatedAt) throw new Error("Draft revision could not be verified.");
    return {id: snapshot.id, updatedAt};
  });
}
