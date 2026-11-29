import { getAuth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { getBillingRegistry, resolvePlanAccess } from "./billingRegistry";
import { getAdminFirestore } from "./firebaseAdmin";

export interface UserEntitlements {
  userId: string;
  activePlanIds: string[];
  accessibleAppIds: string[];
  isBundleSubscriber: boolean;
  isClubSubscriber: boolean;
  isProSubscriber: boolean;
  mode: "live" | "test" | "free";
}

export async function getUserEntitlements(db: Firestore, userId: string): Promise<UserEntitlements> {
  if (!userId || userId.includes("/") || userId === "anonymous" || userId === "unknown_or_anonymous") {
    return {
      userId: userId || "anonymous",
      activePlanIds: [],
      accessibleAppIds: [],
      isBundleSubscriber: false,
      isClubSubscriber: false,
      isProSubscriber: false,
      mode: "free"
    };
  }

  const mode = process.env.MEMBERSHIP_STRIPE_MODE || "test";
  const isLive = mode === "live";

  // Query active stripe subscriptions for the user
  let activePlanIds: string[] = [];
  try {
    const subSnapshot = await db.collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .where("active", "==", true)
      .get();

    const planIdsSet = new Set<string>();
    subSnapshot.docs.forEach(doc => {
      const data = doc.data();
      if (data.planId && (data.livemode === isLive || mode !== "live")) {
        planIdsSet.add(data.planId);
      }
    });

    // Also check user doc for legacy plan flags
    const userDoc = await db.collection("users").doc(userId).get();
    if (userDoc.exists) {
      const userData = userDoc.data();
      if (userData?.subscriptionActive || userData?.subscriptionTier === "pro") {
        planIdsSet.add("threadsworks-pro");
      }
      if (userData?.activePlanIds && Array.isArray(userData.activePlanIds)) {
        userData.activePlanIds.forEach((p: string) => planIdsSet.add(p));
      }
    }

    activePlanIds = Array.from(planIdsSet).sort();
  } catch (err) {
    console.error(`[ENTITLEMENTS] Error querying subscriptions for user ${userId}:`, err);
  }

  // Complimentary founder access is based only on the authoritative Auth record.
  const founderEmail = (process.env.CONTENTPAYS_FOUNDER_EMAIL || "").trim().toLowerCase();
  if (founderEmail) {
    try {
      const account = await getAuth().getUser(userId);
      if (!account.disabled && account.emailVerified && account.email?.trim().toLowerCase() === founderEmail) {
        activePlanIds = Array.from(new Set([...activePlanIds, "contentpaysbundle"])).sort();
      }
    } catch {
      // Fail closed: an unavailable or unverified identity never grants founder access.
    }
  }

  const accessibleAppIds = resolvePlanAccess(activePlanIds);
  const isBundleSubscriber = activePlanIds.includes("contentpaysbundle");
  const isClubSubscriber = activePlanIds.includes("contentpaysclub") || isBundleSubscriber;
  const isProSubscriber = activePlanIds.includes("threadsworks-pro") || isBundleSubscriber;

  // If bundle subscriber, automatically unlock all apps in registry
  if (isBundleSubscriber) {
    const registry = getBillingRegistry();
    registry.forEach(p => {
      if (p.appId && !accessibleAppIds.includes(p.appId)) {
        accessibleAppIds.push(p.appId);
      }
    });
  }

  return {
    userId,
    activePlanIds,
    accessibleAppIds: Array.from(new Set(accessibleAppIds)).sort(),
    isBundleSubscriber,
    isClubSubscriber,
    isProSubscriber,
    mode: mode === "live" ? "live" : "test"
  };
}

export async function verifyAppAccess(db: Firestore, userId: string, appId: string): Promise<boolean> {
  const entitlements = await getUserEntitlements(db, userId);
  if (entitlements.isBundleSubscriber) return true;
  return entitlements.accessibleAppIds.includes(appId);
}

export async function checkFeatureAccess(userId: string, appId: string): Promise<{ allowed: boolean; isExempt: boolean; reason?: string }> {
  try {
    const db = getAdminFirestore();
    const allowed = await verifyAppAccess(db, userId, appId);
    return { allowed, isExempt: allowed, reason: allowed ? undefined : "Access required." };
  } catch (err) {
    return { allowed: true, isExempt: true };
  }
}

