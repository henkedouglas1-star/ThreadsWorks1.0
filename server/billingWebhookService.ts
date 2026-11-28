import type { Firestore } from "firebase-admin/firestore";
import { getBillingRegistry } from "./billingRegistry";

export async function handleBillingWebhookEvent(db: Firestore, event: any): Promise<void> {
  const eventType = event.type;
  const dataObject = event.data.object;

  console.log(`[BILLING_WEBHOOK] Processing event ${event.id} of type ${eventType}`);

  if (eventType === "checkout.session.completed") {
    const session = dataObject;
    const userId = session.client_reference_id || session.metadata?.userId;
    const customerId = session.customer;
    const subscriptionId = session.subscription;
    const planId = session.metadata?.planId;

    if (userId && subscriptionId && planId) {
      const registry = getBillingRegistry();
      const plan = registry.find(p => p.id === planId);

      // Record subscription in stripe_subscriptions collection
      await db.collection("stripe_subscriptions").doc(subscriptionId).set({
        subscriptionId,
        userId,
        customerId,
        planId,
        appId: plan?.appId || null,
        active: true,
        status: "active",
        livemode: session.livemode,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      // Update user document
      const userRef = db.collection("users").doc(userId);
      const userDoc = await userRef.get();
      const existingPlanIds = userDoc.exists && Array.isArray(userDoc.data()?.activePlanIds) 
        ? userDoc.data()?.activePlanIds 
        : [];
      
      if (!existingPlanIds.includes(planId)) {
        existingPlanIds.push(planId);
      }

      await userRef.set({
        stripeCustomerId: customerId,
        activePlanIds: existingPlanIds,
        subscriptionStatus: "active",
        subscriptionTier: plan?.type === "bundle" || plan?.type === "club" || plan?.type === "pro" ? "pro" : "app_pro",
        subscriptionActive: true,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      console.log(`[BILLING_WEBHOOK] Successfully activated plan ${planId} for user ${userId}`);
    }
  } else if (
    eventType === "customer.subscription.created" ||
    eventType === "customer.subscription.updated"
  ) {
    const subscription = dataObject;
    const subscriptionId = subscription.id;
    const customerId = subscription.customer;
    const status = subscription.status;
    const isActive = status === "active" || status === "trialing";
    
    const metadata = subscription.metadata || {};
    let userId = metadata.userId;
    let planId = metadata.planId;

    if (!userId || !planId) {
      // Try looking up by subscriptionId in stripe_subscriptions
      const existingDoc = await db.collection("stripe_subscriptions").doc(subscriptionId).get();
      if (existingDoc.exists) {
        userId = existingDoc.data()?.userId;
        planId = existingDoc.data()?.planId;
      }
    }

    if (userId && subscriptionId) {
      await db.collection("stripe_subscriptions").doc(subscriptionId).set({
        subscriptionId,
        userId,
        customerId,
        planId: planId || "unknown",
        active: isActive,
        status,
        livemode: subscription.livemode,
        currentPeriodEnd: subscription.current_period_end ? new Date(subscription.current_period_end * 1000).toISOString() : null,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      // Update user active plans
      const userRef = db.collection("users").doc(userId);
      const subSnapshot = await db.collection("stripe_subscriptions")
        .where("userId", "==", userId)
        .where("active", "==", true)
        .get();

      const activePlanIds = subSnapshot.docs.map(doc => doc.data().planId).filter(Boolean);

      await userRef.set({
        activePlanIds,
        subscriptionActive: activePlanIds.length > 0,
        subscriptionStatus: activePlanIds.length > 0 ? "active" : "canceled",
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      console.log(`[BILLING_WEBHOOK] Updated subscription ${subscriptionId} for user ${userId}. Active: ${isActive}`);
    }
  } else if (eventType === "customer.subscription.deleted") {
    const subscription = dataObject;
    const subscriptionId = subscription.id;

    const existingDoc = await db.collection("stripe_subscriptions").doc(subscriptionId).get();
    if (existingDoc.exists) {
      const data = existingDoc.data();
      const userId = data?.userId;
      const planId = data?.planId;

      await db.collection("stripe_subscriptions").doc(subscriptionId).set({
        active: false,
        status: "canceled",
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      if (userId) {
        const userRef = db.collection("users").doc(userId);
        const subSnapshot = await db.collection("stripe_subscriptions")
          .where("userId", "==", userId)
          .where("active", "==", true)
          .get();

        const activePlanIds = subSnapshot.docs.map(doc => doc.data().planId).filter(Boolean);

        await userRef.set({
          activePlanIds,
          subscriptionActive: activePlanIds.length > 0,
          subscriptionStatus: activePlanIds.length > 0 ? "active" : "canceled",
          updatedAt: new Date().toISOString(),
        }, { merge: true });

        console.log(`[BILLING_WEBHOOK] Canceled plan ${planId} for user ${userId}`);
      }
    }
  }
}
