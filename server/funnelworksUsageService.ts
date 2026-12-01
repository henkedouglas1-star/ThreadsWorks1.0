import type { Firestore } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { getUserEntitlements } from "./entitlementService";
import { sanitizeForFirestoreWrite } from "./productworksService";

/**
 * Legacy Launch Kit (FunnelWorks) entitlements share the single server-authoritative
 * entitlement engine with ProductWorks and Universal Commerce.
 * Never trusts client-writable `/users/{uid}` fields or unverified email strings.
 * All checks fail closed on database or authentication errors.
 */
export async function checkFunnelPro(
  db: Firestore,
  uid: string,
  _email?: string,
  options?: { env?: NodeJS.ProcessEnv }
): Promise<boolean> {
  if (!uid || uid.includes("/") || uid === "anonymous" || uid === "unknown_or_anonymous") {
    return false;
  }
  const entitlements = await getUserEntitlements(db, uid, { env: options?.env });
  return (
    entitlements.isBundleSubscriber ||
    entitlements.accessibleAppIds.includes("funnelworks") ||
    entitlements.accessibleAppIds.includes("productworks")
  );
}

export async function reserveFunnelGeneration(db: Firestore, uid: string, pro: boolean) {
  if (!uid || uid.includes("/") || uid === "anonymous" || uid === "unknown_or_anonymous") {
    return { allowed: false as const, reason: "AUTH_REQUIRED" as const };
  }
  const ref = db.collection("funnelworks_usage").doc(uid);
  const reservationId = randomUUID();
  const result = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data() || {};
    const now = Date.now();
    const pending = data.pending as { id: string; expiresAt: number } | undefined;
    if (pending && pending.expiresAt > now) return { allowed: false, reason: "IN_PROGRESS" as const };
    if (!pro && data.completed === true) return { allowed: false, reason: "FREE_USED" as const };
    transaction.set(
      ref,
      sanitizeForFirestoreWrite({ userId: uid, pending: { id: reservationId, expiresAt: now + 120000 } }),
      { merge: true }
    );
    return { allowed: true as const, reservationId };
  });
  return result;
}

export async function finishFunnelGeneration(
  db: Firestore,
  uid: string,
  reservationId: string,
  success: boolean,
  funnel?: Record<string, unknown>
) {
  const ref = db.collection("funnelworks_usage").doc(uid);
  await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.pending?.id !== reservationId) return;
    if (success && funnel) {
      transaction.set(
        db.collection("funnelworks_projects").doc(uid).collection("projects").doc(reservationId),
        sanitizeForFirestoreWrite(funnel)
      );
    }
    transaction.set(
      ref,
      sanitizeForFirestoreWrite({
        userId: uid,
        pending: null,
        ...(success ? { completed: true, completedAt: new Date().toISOString() } : {})
      }),
      { merge: true }
    );
  });
}
