import { getAuth } from "firebase-admin/auth";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { resolveMembershipAccess } from "../src/data/membershipCatalog";
import { MEMBERSHIP_SUBSCRIPTIONS } from "./membershipWebhookService";

export async function readMembershipAccess(
  db: Firestore,
  userId: string,
  transaction?: Transaction,
  env: NodeJS.ProcessEnv = process.env
) {
  if (!userId || userId.includes("/") || userId === "anonymous") throw new Error("Authentication required.");
  const founderEmail = env.CONTENTPAYS_FOUNDER_EMAIL?.trim().toLowerCase();
  if (founderEmail) {
    try {
      const account = await getAuth().getUser(userId);
      if (!account.disabled && account.emailVerified && account.email?.trim().toLowerCase() === founderEmail) {
        const planIds = ["contentpaysbundle"];
        return { planIds, appIds: resolveMembershipAccess(planIds) };
      }
    } catch { /* Identity lookup failure never grants founder access. */ }
  }
  const mode = env.MEMBERSHIP_STRIPE_MODE;
  if (mode !== "live" && mode !== "test") return { planIds: [] as string[], appIds: [] as string[] };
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
  return { planIds, appIds: resolveMembershipAccess(planIds) };
}
