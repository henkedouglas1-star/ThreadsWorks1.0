import type { Firestore } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { getUserEntitlements } from "./entitlementService";

// Legacy Launch Kit accepts only explicit FunnelWorks or ProductWorks access.
// Caller email and client-writable profile fields are not entitlement evidence.
export async function checkFunnelPro(db: Firestore, uid: string, _email?: string): Promise<boolean> {
  const access = await getUserEntitlements(db, uid);
  return access.isBundleSubscriber ||
    access.accessibleAppIds.includes("funnelworks") ||
    access.accessibleAppIds.includes("productworks");
}

export async function reserveFunnelGeneration(db: Firestore, uid: string, pro: boolean) {
  const ref = db.collection("funnelworks_usage").doc(uid);
  const reservationId = randomUUID();
  const result = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data() || {};
    const now = Date.now();
    const pending = data.pending as { id: string; expiresAt: number } | undefined;
    if (pending && pending.expiresAt > now) return { allowed: false, reason: "IN_PROGRESS" as const };
    if (!pro && data.completed === true) return { allowed: false, reason: "FREE_USED" as const };
    transaction.set(ref, { pending: { id: reservationId, expiresAt: now + 120000 } }, { merge: true });
    return { allowed: true as const, reservationId };
  });
  return result;
}

export async function finishFunnelGeneration(db: Firestore, uid: string, reservationId: string, success: boolean, funnel?: Record<string, unknown>) {
  const ref = db.collection("funnelworks_usage").doc(uid);
  await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.pending?.id !== reservationId) return;
    if (success && funnel) {
      transaction.set(db.collection("funnelworks_projects").doc(uid).collection("projects").doc(reservationId), funnel);
    }
    transaction.set(ref, { pending: null, ...(success ? { completed: true, completedAt: new Date().toISOString() } : {}) }, { merge: true });
  });
}
