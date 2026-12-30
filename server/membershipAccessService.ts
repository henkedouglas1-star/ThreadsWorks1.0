import { hasOwnerEntitlement } from "./ownerEntitlement";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { resolveMembershipAccess } from "../src/data/membershipCatalog";
import { MEMBERSHIP_SUBSCRIPTIONS } from "./membershipWebhookService";

/** Only a dedicated Preview revision may grant the already allowlisted test UIDs Pro access.
 * No payments, founder privileges or production entitlements are created.
 */
export function hasPreviewMcpTestPro(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.THREADSWORKS_DISABLE_BACKGROUND_WORKERS !== "1" || env.MCP_SERVER_ENABLED !== "true") return false;
  if (!/^https:\/\/[a-z0-9-]+---[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(env.MCP_PUBLIC_BASE_URL || "")) return false;
  const uids = (env.MCP_PREVIEW_TEST_UIDS || "").split(":");
  return Boolean(userId && userId !== env.CONTENTPAYS_FOUNDER_UID?.trim() && uids.every(uid => /^[A-Za-z0-9_-]{1,128}$/.test(uid)) && uids.includes(userId));
}

export async function readMembershipAccess(
  db: Firestore,
  userId: string,
  transaction?: Transaction,
  env: NodeJS.ProcessEnv = process.env
) {
  if (!userId || userId.includes("/") || userId === "anonymous") throw new Error("Authentication required.");
  if (await hasOwnerEntitlement(userId, env)) {
    const planIds = ["contentpaysbundle"];
    return { planIds, appIds: resolveMembershipAccess(planIds), isOwner: true };
  }
  if (hasPreviewMcpTestPro(userId, env)) {
    const planIds = ["threadsworks-pro"];
    return { planIds, appIds: resolveMembershipAccess(planIds), isOwner: false };
  }
  const mode = env.MEMBERSHIP_STRIPE_MODE;
  if (mode !== "live" && mode !== "test") return { planIds: [] as string[], appIds: [] as string[], isOwner: false };
  // Query only the authenticated owner's server-written records.
  const query = db.collection(MEMBERSHIP_SUBSCRIPTIONS).where("userId", "==", userId);
  const snapshot = transaction ? await transaction.get(query) : await query.get();
  const planIds = [...new Set(snapshot.docs.map(doc => doc.data()).filter(data =>
    data.userId === userId &&
    data.active === true &&
    (data.status === "active" || data.status === "trialing") &&
    data.livemode === (mode === "live") &&
    (data.planId === "contentpaysclub" || data.planId === "contentpaysbundle")
  ).map(data => data.planId as string))].sort();
  return { planIds, appIds: resolveMembershipAccess(planIds), isOwner: false };
}
