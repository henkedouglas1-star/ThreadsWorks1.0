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

/** Scoped ProductWorks reconciliation, called after Stripe signature verification. */
export async function handleProductWorksBillingEvent(db: Firestore, stripe: any, event: any): Promise<boolean> {
  const obj = event.data?.object;
  const checkout = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed"].includes(event.type);
  const lifecycle = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed"].includes(event.type);
  if (!checkout && !lifecycle) return false;
  const id = event.type.startsWith("customer.subscription.") ? obj?.id : obj?.subscription;
  if (typeof id !== "string" || !/^sub_[a-zA-Z0-9_]+$/.test(id)) return false;
  const ref = db.collection("stripe_subscriptions").doc(id);
  const existing = (await ref.get()).data();
  const sub = await stripe.subscriptions.retrieve(id);
  const scoped = existing?.planId === "app-productworks" || sub.metadata?.planId === "app-productworks" || obj.metadata?.planId === "app-productworks";
  if (!scoped) return false;
  const mode = process.env.MEMBERSHIP_STRIPE_MODE;
  if ((mode !== "live" && mode !== "test") || event.livemode !== (mode === "live") || sub.livemode !== event.livemode) return true;
  const price = process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID?.trim();
  const items = sub.items?.data || [];
  const validPrice = !!price && items.length === 1 && sub.items?.has_more !== true && items[0]?.price?.id === price && items[0]?.quantity === 1;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  const intentRef = checkout ? db.collection("stripe_checkout_intents").doc(obj.id) : null;
  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const intent = intentRef ? (await tx.get(intentRef)).data() : undefined;
    const userId = record?.planId === "app-productworks" ? record.userId : intent?.userId;
    if (!userId || typeof userId !== "string" || userId.includes("/") || !customerId) return;
    if (record && (record.userId !== userId || record.customerId !== customerId || record.livemode !== event.livemode)) return;
    if (!record && (!checkout || intent?.planId !== "app-productworks" || intent?.livemode !== event.livemode || obj.client_reference_id !== userId || obj.customer !== customerId || obj.payment_status !== "paid" || sub.metadata?.userId !== userId || !validPrice)) return;
    if (record?.eventCreated > event.created || (record?.status === "canceled" && record?.eventCreated === event.created)) return;
    const active = validPrice && sub.status === "active" && event.type !== "customer.subscription.deleted";
    const customerRef = db.collection("stripe_customers_by_user").doc(userId);
    const customerRecord = (await tx.get(customerRef)).data();
    if (customerRecord?.customerId && customerRecord.customerId !== customerId) throw new Error("Stripe customer association conflict.");
    tx.set(ref, { subscriptionId: id, userId, customerId, planId: "app-productworks", appId: "productworks", active, status: event.type === "customer.subscription.deleted" ? "canceled" : sub.status, livemode: event.livemode, eventCreated: event.created, updatedAt: new Date().toISOString() }, {merge:true});
    tx.set(customerRef, {customerId, userId, livemode: event.livemode}, {merge:true});
    if (intentRef && intent) tx.set(intentRef, {status:"consumed", subscriptionId:id}, {merge:true});
  });
  return true;
}
