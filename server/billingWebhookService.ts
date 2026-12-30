import type { Firestore } from "firebase-admin/firestore";
import { findPlanDisplayMeta, getBillingRegistry } from "./billingRegistry";
import { syncMembershipToSharedBrain } from "./entitlementService";
import {
  handleCheckoutSessionExpired,
  recordCheckoutRecoveryConversionAndSuppress,
  type EmailSenderOptions,
} from "./billingRecoveryService";
import { notifyAdminOfConfirmedSale } from "./billingSalesNotificationService";

function normalizeTimestamp(epochSeconds?: number | null): string {
  if (typeof epochSeconds === "number" && Number.isFinite(epochSeconds) && epochSeconds > 0) {
    return new Date(epochSeconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

function isSafeReceiptUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function recordVerifiedPurchase(
  db: Firestore,
  params: {
    id: string;
    userId: string;
    planId: string;
    appId?: string | null;
    amountPaidCents: number;
    currency: string;
    status: "paid" | "pending" | "failed" | "refunded";
    receiptUrl?: string | null;
    billingType?: "recurring" | "one_time";
    invoiceId?: string | null;
    sessionId?: string | null;
    livemode?: boolean;
    purchaseDate?: string;
  }
): Promise<void> {
  if (!params.userId || params.userId === "unknown_or_anonymous" || params.userId.includes("/")) return;
  const meta = findPlanDisplayMeta(params.planId);
  await db.collection("stripe_purchases").doc(params.id).set(
    {
      id: params.id,
      userId: params.userId,
      planId: params.planId,
      appId: params.appId || null,
      productName: meta.name,
      purchaseDate: params.purchaseDate || new Date().toISOString(),
      amountPaidCents: Math.max(0, Number(params.amountPaidCents || 0)),
      currency: (params.currency || "usd").toLowerCase(),
      status: params.status,
      receiptUrl: isSafeReceiptUrl(params.receiptUrl),
      associatedApplication: meta.appName,
      associatedEntitlement: meta.entitlementLabel,
      billingType: params.billingType || "recurring",
      invoiceId: params.invoiceId || null,
      sessionId: params.sessionId || null,
      livemode: Boolean(params.livemode),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

async function syncUserActivePlansSummary(db: Firestore, userId: string): Promise<void> {
  if (!userId || userId === "unknown_or_anonymous" || userId.includes("/")) return;
  const subSnapshot = await db
    .collection("stripe_subscriptions")
    .where("userId", "==", userId)
    .where("active", "==", true)
    .get();

  const activePlanIds = Array.from(
    new Set(subSnapshot.docs.map(doc => doc.data().planId).filter(Boolean))
  ).sort();

  await db.collection("users").doc(userId).set(
    {
      activePlanIds,
      subscriptionActive: activePlanIds.length > 0,
      subscriptionStatus: activePlanIds.length > 0 ? "active" : "canceled",
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  await syncMembershipToSharedBrain(db, userId);
}

export async function handleBillingWebhookEvent(
  db: Firestore,
  event: any,
  options: EmailSenderOptions = {}
): Promise<void> {
  const eventType = event.type;
  const dataObject = event.data?.object;
  if (!dataObject) return;

  console.log(`[BILLING_WEBHOOK] Processing event ${event.id} of type ${eventType}`);

  if (eventType === "checkout.session.expired") {
    const recoveryResult = await handleCheckoutSessionExpired(db, event, options);
    console.log(
      `[BILLING_WEBHOOK] Checkout recovery for session ${recoveryResult.sessionId}: ${recoveryResult.action}`
    );
    return;
  }

  if (
    eventType === "checkout.session.completed" ||
    eventType === "checkout.session.async_payment_succeeded"
  ) {
    const session = dataObject;
    const userId = session.client_reference_id || session.metadata?.userId;
    const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    const planId = session.metadata?.planId;
    const isPaid =
      eventType === "checkout.session.async_payment_succeeded" ||
      session.payment_status === "paid" ||
      session.payment_status === "no_payment_required" ||
      session.payment_status === undefined;

    if (!userId || !planId) return;

    const registry = getBillingRegistry();
    const plan = registry.find(p => p.id === planId);
    const billingInterval = session.metadata?.billingInterval === "yearly" ? "yearly" : "monthly";

    // Handle delayed async payment: do not activate until paid
    if (!isPaid) {
      if (session.id) {
        await db.collection("stripe_checkout_intents").doc(session.id).set(
          { status: "pending", updatedAt: new Date().toISOString() },
          { merge: true }
        );
      }
      return;
    }

    if (customerId) {
      await db.collection("stripe_customers_by_user").doc(userId).set(
        {
          customerId,
          userId,
          livemode: Boolean(session.livemode ?? event.livemode),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    const isTrialStart = session.payment_status === "no_payment_required" && Number(session.amount_total ?? 0) === 0;

    if (subscriptionId) {
      await db.collection("stripe_subscriptions").doc(subscriptionId).set(
        {
          subscriptionId,
          userId,
          customerId: customerId || "",
          planId,
          appId: plan?.appId || session.metadata?.appId || null,
          active: true,
          status: isTrialStart ? "trialing" : "active",
          billingInterval,
          priceCents:
            billingInterval === "yearly" && plan?.annualCents
              ? plan.annualCents
              : plan?.monthlyCents ?? (typeof session.amount_total === "number" ? session.amount_total : null),
          currency: (session.currency || "usd").toLowerCase(),
          livemode: Boolean(session.livemode ?? event.livemode),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    if (session.id) {
      await db.collection("stripe_checkout_intents").doc(session.id).set(
        {
          status: "consumed",
          subscriptionId: subscriptionId || null,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    const resolvedAmountPaidCents =
      typeof session.amount_total === "number"
        ? session.amount_total
        : billingInterval === "yearly" && plan?.annualCents
        ? plan.annualCents
        : plan?.monthlyCents ?? 0;

    // Record verified purchase history entry (skip $0 trial start so no false immediate charge is recorded)
    const purchaseDocId = typeof session.invoice === "string" && session.invoice ? session.invoice : session.id;
    if (purchaseDocId && !isTrialStart) {
      await recordVerifiedPurchase(db, {
        id: purchaseDocId,
        userId,
        planId,
        appId: plan?.appId || session.metadata?.appId || null,
        amountPaidCents: resolvedAmountPaidCents,
        currency: session.currency || "usd",
        status: "paid",
        receiptUrl: session.receipt_url || null,
        billingType: session.mode === "payment" ? "one_time" : "recurring",
        invoiceId: typeof session.invoice === "string" ? session.invoice : null,
        sessionId: session.id || null,
        livemode: Boolean(session.livemode ?? event.livemode),
        purchaseDate: normalizeTimestamp(session.created || event.created),
      });
    }

    if (customerId || (planId === "threadsworks-pro" && isTrialStart)) {
      await db.collection("users").doc(userId).set(
        {
          ...(customerId ? { stripeCustomerId: customerId } : {}),
          subscriptionTier:
            plan?.type === "bundle" || plan?.type === "club" || plan?.type === "pro" ? "pro" : "app_pro",
          ...(planId === "threadsworks-pro" && isTrialStart
            ? { proTrialUsed: true, proTrialStartedAt: new Date().toISOString() }
            : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    await syncUserActivePlansSummary(db, userId);

    // Track recovered conversions & suppress any pending checkout recovery notifications
    const recoveryOutcome = await recordCheckoutRecoveryConversionAndSuppress(db, {
      sessionId: session.id || null,
      recoveredFromSessionId: typeof session.recovered_from === "string" ? session.recovered_from : null,
      userId,
      planId,
      amountPaidCents: isTrialStart ? 0 : resolvedAmountPaidCents,
      currency: session.currency || "usd",
    }).catch(() => ({ recovered: false, recoveredFromSessionId: null, suppressedCount: 0 }));

    // Idempotent administrator sales notification for confirmed paid transactions only
    if (!isTrialStart && purchaseDocId && resolvedAmountPaidCents > 0) {
      await notifyAdminOfConfirmedSale(
        db,
        {
          transactionRef: purchaseDocId,
          eventType,
          planId,
          amountPaidCents: resolvedAmountPaidCents,
          currency: session.currency || "usd",
          billingInterval,
          livemode: Boolean(session.livemode ?? event.livemode),
          isRecoveredConversion: recoveryOutcome.recovered,
        },
        options
      ).catch(err => {
        console.error("[BILLING_WEBHOOK] Admin sale notification failed (non-fatal):", err?.message || err);
      });
    }

    console.log(`[BILLING_WEBHOOK] Successfully activated plan ${planId} for user ${userId}`);
  } else if (eventType === "checkout.session.async_payment_failed") {
    const session = dataObject;
    const userId = session.client_reference_id || session.metadata?.userId;
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    const planId = session.metadata?.planId || "threadsworks-pro";

    if (session.id) {
      await db.collection("stripe_checkout_intents").doc(session.id).set(
        { status: "failed", updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
    if (subscriptionId) {
      await db.collection("stripe_subscriptions").doc(subscriptionId).set(
        { active: false, status: "unpaid", updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
    if (userId && session.id) {
      await recordVerifiedPurchase(db, {
        id: session.id,
        userId,
        planId,
        amountPaidCents: 0,
        currency: session.currency || "usd",
        status: "failed",
        sessionId: session.id,
        livemode: Boolean(session.livemode ?? event.livemode),
        purchaseDate: normalizeTimestamp(session.created || event.created),
      });
      await syncUserActivePlansSummary(db, userId);
    }
  } else if (
    eventType === "customer.subscription.created" ||
    eventType === "customer.subscription.updated"
  ) {
    const subscription = dataObject;
    const subscriptionId = subscription.id;
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
    const status = subscription.status;
    const isActive = status === "active" || status === "trialing";

    const metadata = subscription.metadata || {};
    let userId = metadata.userId;
    let planId = metadata.planId;

    if (!userId || !planId) {
      const existingDoc = await db.collection("stripe_subscriptions").doc(subscriptionId).get();
      if (existingDoc.exists) {
        userId = userId || existingDoc.data()?.userId;
        planId = planId || existingDoc.data()?.planId;
      }
    }

    if (userId && subscriptionId) {
      const priceObj = subscription.items?.data?.[0]?.price;
      const interval = priceObj?.recurring?.interval === "year" ? "yearly" : "monthly";
      await db.collection("stripe_subscriptions").doc(subscriptionId).set(
        {
          subscriptionId,
          userId,
          customerId,
          planId: planId || "unknown",
          active: isActive,
          status,
          billingInterval: interval,
          priceCents: typeof priceObj?.unit_amount === "number" ? priceObj.unit_amount : undefined,
          currency: priceObj?.currency ? String(priceObj.currency).toLowerCase() : "usd",
          cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
          livemode: Boolean(subscription.livemode ?? event.livemode),
          currentPeriodEnd: subscription.current_period_end
            ? new Date(subscription.current_period_end * 1000).toISOString()
            : null,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      await syncUserActivePlansSummary(db, userId);
      console.log(`[BILLING_WEBHOOK] Updated subscription ${subscriptionId} for user ${userId}. Active: ${isActive}`);
    }
  } else if (eventType === "customer.subscription.deleted") {
    const subscription = dataObject;
    const subscriptionId = subscription.id;

    const existingDoc = await db.collection("stripe_subscriptions").doc(subscriptionId).get();
    const data = existingDoc.exists ? existingDoc.data() : undefined;
    const userId = data?.userId || subscription.metadata?.userId;
    const planId = data?.planId || subscription.metadata?.planId;

    if (existingDoc.exists || userId) {
      await db.collection("stripe_subscriptions").doc(subscriptionId).set(
        {
          active: false,
          status: "canceled",
          cancelAtPeriodEnd: false,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      if (userId) {
        await syncUserActivePlansSummary(db, userId);
        console.log(`[BILLING_WEBHOOK] Canceled plan ${planId} for user ${userId}`);
      }
    }
  } else if (eventType === "invoice.paid" || eventType === "invoice.payment_failed") {
    const invoice = dataObject;
    const subscriptionId = typeof invoice.subscription === "string" ? invoice.subscription : invoice.subscription?.id;
    let userId = invoice.subscription_details?.metadata?.userId || invoice.metadata?.userId;
    let planId = invoice.subscription_details?.metadata?.planId || invoice.metadata?.planId;
    let appId = invoice.subscription_details?.metadata?.appId || invoice.metadata?.appId || null;

    if (subscriptionId && (!userId || !planId)) {
      const subDoc = await db.collection("stripe_subscriptions").doc(subscriptionId).get();
      if (subDoc.exists) {
        const subData = subDoc.data();
        userId = userId || subData?.userId;
        planId = planId || subData?.planId;
        appId = appId || subData?.appId || null;
      }
    }

    if (subscriptionId && userId) {
      const paid = eventType === "invoice.paid";
      await db.collection("stripe_subscriptions").doc(subscriptionId).set(
        {
          active: paid,
          status: paid ? "active" : "past_due",
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    if (userId && invoice.id) {
      const paid = eventType === "invoice.paid";
      const amountPaidCents = paid ? Number(invoice.amount_paid ?? 0) : 0;
      const resolvedPlanId = planId || "threadsworks-pro";
      await recordVerifiedPurchase(db, {
        id: invoice.id,
        userId,
        planId: resolvedPlanId,
        appId,
        amountPaidCents,
        currency: invoice.currency || "usd",
        status: paid ? "paid" : "failed",
        receiptUrl: invoice.hosted_invoice_url || invoice.invoice_pdf || null,
        billingType: "recurring",
        invoiceId: invoice.id,
        livemode: Boolean(invoice.livemode ?? event.livemode),
        purchaseDate: normalizeTimestamp(invoice.status_transitions?.paid_at || invoice.created || event.created),
      });
      await syncUserActivePlansSummary(db, userId);

      if (paid && amountPaidCents > 0) {
        const recoveryOutcome = await recordCheckoutRecoveryConversionAndSuppress(db, {
          userId,
          planId: resolvedPlanId,
          amountPaidCents,
          currency: invoice.currency || "usd",
        }).catch(() => ({ recovered: false, recoveredFromSessionId: null, suppressedCount: 0 }));

        await notifyAdminOfConfirmedSale(
          db,
          {
            transactionRef: invoice.id,
            eventType,
            planId: resolvedPlanId,
            amountPaidCents,
            currency: invoice.currency || "usd",
            livemode: Boolean(invoice.livemode ?? event.livemode),
            isRecoveredConversion: recoveryOutcome.recovered,
          },
          options
        ).catch(err => {
          console.error("[BILLING_WEBHOOK] Admin sale notification failed on invoice.paid (non-fatal):", err?.message || err);
        });
      }
    }
  } else if (eventType === "charge.refunded") {
    const charge = dataObject;
    const invoiceId = typeof charge.invoice === "string" ? charge.invoice : charge.invoice?.id;
    let userId = charge.metadata?.userId;
    let planId = charge.metadata?.planId;

    if (invoiceId) {
      const existingPurchase = await db.collection("stripe_purchases").doc(invoiceId).get();
      if (existingPurchase.exists) {
        const pData = existingPurchase.data()!;
        userId = userId || pData.userId;
        planId = planId || pData.planId;
      }
    }

    if (userId) {
      const docId = invoiceId || charge.id;
      await recordVerifiedPurchase(db, {
        id: docId,
        userId,
        planId: planId || "threadsworks-pro",
        amountPaidCents: Number(charge.amount_refunded ?? charge.amount ?? 0),
        currency: charge.currency || "usd",
        status: "refunded",
        receiptUrl: charge.receipt_url || null,
        invoiceId: invoiceId || null,
        livemode: Boolean(charge.livemode ?? event.livemode),
        purchaseDate: normalizeTimestamp(charge.created || event.created),
      });
    }
  }
}

/** Scoped ProductWorks reconciliation, called after Stripe signature verification. */
export async function handleProductWorksBillingEvent(db: Firestore, stripe: any, event: any): Promise<boolean> {
  const obj = event.data?.object;
  const checkout = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
  ].includes(event.type);
  const lifecycle = [
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
  ].includes(event.type);
  if (!checkout && !lifecycle) return false;
  const id = event.type.startsWith("customer.subscription.") ? obj?.id : obj?.subscription;
  if (typeof id !== "string" || !/^sub_[a-zA-Z0-9_]+$/.test(id)) return false;
  const ref = db.collection("stripe_subscriptions").doc(id);
  const existing = (await ref.get()).data();
  const sub = await stripe.subscriptions.retrieve(id);
  const scoped =
    existing?.planId === "app-productworks" ||
    sub.metadata?.planId === "app-productworks" ||
    obj.metadata?.planId === "app-productworks";
  if (!scoped) return false;
  const mode = process.env.MEMBERSHIP_STRIPE_MODE;
  if ((mode !== "live" && mode !== "test") || event.livemode !== (mode === "live") || sub.livemode !== event.livemode)
    return true;
  const price = process.env.STRIPE_APP_PRODUCTWORKS_PRICE_ID?.trim();
  const items = sub.items?.data || [];
  const validPrice = !!price && items.length === 1 && items[0]?.price?.id === price && items[0]?.quantity === 1;
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  const intentRef = checkout ? db.collection("stripe_checkout_intents").doc(obj.id) : null;

  let resolvedUserId: string | null = null;
  let becameActive = false;

  await db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const intent = intentRef ? (await tx.get(intentRef)).data() : undefined;
    const userId = record?.planId === "app-productworks" ? record.userId : intent?.userId;
    if (!userId || typeof userId !== "string" || userId.includes("/") || !customerId) return;
    if (record && (record.userId !== userId || record.customerId !== customerId || record.livemode !== event.livemode))
      return;
    if (
      !record &&
      (!checkout ||
        intent?.planId !== "app-productworks" ||
        intent?.livemode !== event.livemode ||
        obj.client_reference_id !== userId ||
        obj.customer !== customerId ||
        obj.payment_status !== "paid" ||
        sub.metadata?.userId !== userId ||
        !validPrice)
    )
      return;
    if (record?.eventCreated > event.created) return;
    const active = validPrice && sub.status === "active" && event.type !== "customer.subscription.deleted";
    const customerRef = db.collection("stripe_customers_by_user").doc(userId);
    const customerRecord = (await tx.get(customerRef)).data();
    if (customerRecord?.customerId && customerRecord.customerId !== customerId)
      throw new Error("Stripe customer association conflict.");
    tx.set(
      ref,
      {
        subscriptionId: id,
        userId,
        customerId,
        planId: "app-productworks",
        appId: "productworks",
        active,
        status: sub.status,
        billingInterval: "monthly",
        priceCents: 900,
        currency: "usd",
        currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null,
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
        livemode: event.livemode,
        eventCreated: event.created,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    tx.set(customerRef, { customerId, userId, livemode: event.livemode }, { merge: true });
    if (intentRef && intent) tx.set(intentRef, { status: "consumed", subscriptionId: id }, { merge: true });
    resolvedUserId = userId;
    becameActive = active;
  });

  // Record verified purchase & sync non-sensitive Shared Brain state outside transaction
  if (resolvedUserId) {
    if (
      (event.type === "checkout.session.completed" && obj.payment_status === "paid") ||
      event.type === "checkout.session.async_payment_succeeded" ||
      event.type === "invoice.paid" ||
      event.type === "invoice.payment_failed"
    ) {
      const paid = event.type !== "invoice.payment_failed";
      const purchaseDocId =
        event.type.startsWith("invoice.")
          ? obj.id
          : typeof obj.invoice === "string" && obj.invoice
          ? obj.invoice
          : obj.id;
      if (purchaseDocId) {
        await recordVerifiedPurchase(db, {
          id: purchaseDocId,
          userId: resolvedUserId,
          planId: "app-productworks",
          appId: "productworks",
          amountPaidCents: paid ? Number(obj.amount_paid ?? obj.amount_total ?? 900) : 0,
          currency: obj.currency || "usd",
          status: paid ? "paid" : "failed",
          receiptUrl: obj.hosted_invoice_url || obj.invoice_pdf || obj.receipt_url || null,
          billingType: "recurring",
          invoiceId: event.type.startsWith("invoice.") ? obj.id : typeof obj.invoice === "string" ? obj.invoice : null,
          sessionId: checkout ? obj.id : null,
          livemode: Boolean(event.livemode),
          purchaseDate: normalizeTimestamp(obj.created || event.created),
        });
      }
    }
    if (becameActive || event.type === "customer.subscription.deleted" || event.type === "invoice.payment_failed") {
      await syncMembershipToSharedBrain(db, resolvedUserId).catch(() => {});
    }
  }

  return true;
}
