import type { Firestore } from "firebase-admin/firestore";
import { findPlanDisplayMeta } from "./billingRegistry";
import {
  sendTransactionalEmail,
  type EmailSenderOptions,
} from "./billingRecoveryService";

export interface ConfirmedSaleNotificationInput {
  transactionRef: string;
  eventType: string;
  planId: string;
  amountPaidCents: number;
  currency: string;
  billingInterval?: string | null;
  livemode?: boolean;
  isRecoveredConversion?: boolean;
}

export interface AdminSaleNotificationResult {
  action:
    | "sent"
    | "provider_unconfigured"
    | "send_failed"
    | "duplicate_skipped"
    | "skipped_non_paid";
  transactionRef: string;
  recipient?: string;
  formattedAmount?: string;
}

const DEFAULT_ADMIN_SALES_EMAIL = "henkedouglas1@gmail.com";

export function formatCurrencyAmount(amountCents: number, currency: string): string {
  const normalizedCurrency = (currency || "usd").trim().toUpperCase();
  const major = (Number(amountCents || 0) / 100).toFixed(2);
  if (normalizedCurrency === "USD") {
    return `$${major} USD`;
  }
  return `${major} ${normalizedCurrency}`;
}

/**
 * Sends an idempotent sale confirmation notification to the business administrator
 * ONLY after confirmed paid transactions (`amountPaidCents > 0`).
 *
 * Security contract:
 * - Includes ONLY product name, amount, currency, billing interval/event type,
 *   mode (live/test), and transaction reference.
 * - NEVER includes card numbers, last4, CVC, payment method tokens, customer PII,
 *   or raw Stripe payloads.
 */
export async function notifyAdminOfConfirmedSale(
  db: Firestore,
  input: ConfirmedSaleNotificationInput,
  options: EmailSenderOptions = {}
): Promise<AdminSaleNotificationResult> {
  const transactionRef = String(input.transactionRef || "").trim();
  const amountPaidCents = Math.round(Number(input.amountPaidCents || 0));

  if (!transactionRef || transactionRef.includes("/") || amountPaidCents <= 0) {
    return {
      action: "skipped_non_paid",
      transactionRef,
    };
  }

  const env = options.env ?? process.env;
  const recipient = (
    env.ADMIN_SALES_NOTIFY_EMAIL ||
    env.RELEASE_NOTIFY_EMAIL ||
    DEFAULT_ADMIN_SALES_EMAIL
  ).trim();

  const currency = (input.currency || "usd").trim().toUpperCase();
  const formattedAmount = formatCurrencyAmount(amountPaidCents, currency);
  const planMeta = findPlanDisplayMeta(input.planId);
  const nowIso = new Date().toISOString();

  const notifRef = db.collection("stripe_sales_notifications").doc(transactionRef);

  // Atomic idempotency claim so duplicate webhooks or paired checkout+invoice events never double-notify
  let claimed = false;
  await db.runTransaction(async tx => {
    const snap = await tx.get(notifRef);
    const existing = snap.exists ? snap.data() : undefined;
    if (existing?.status === "sent" || existing?.status === "sending" || existing?.notifiedAt) {
      claimed = false;
      return;
    }

    claimed = true;
    tx.set(
      notifRef,
      {
        transactionRef,
        eventType: input.eventType,
        planId: input.planId,
        productName: planMeta.name,
        amountPaidCents,
        currency,
        billingInterval: input.billingInterval || null,
        livemode: Boolean(input.livemode),
        isRecoveredConversion: Boolean(input.isRecoveredConversion),
        status: "sending",
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  });

  if (!claimed) {
    return {
      action: "duplicate_skipped",
      transactionRef,
      recipient,
      formattedAmount,
    };
  }

  const modeLabel = input.livemode ? "Live" : "Sandbox/Test";
  const recoveredLine = input.isRecoveredConversion
    ? "Checkout Recovery: Recovered from an expired checkout session"
    : "Checkout Recovery: Direct checkout";

  const subject = `[ThreadsWorks ${modeLabel} Sale] ${planMeta.name} — ${formattedAmount}`;
  const text = [
    `A confirmed payment has been processed on ThreadsWorks.`,
    ``,
    `Product: ${planMeta.name}`,
    `Amount: ${formattedAmount}`,
    `Currency: ${currency}`,
    `Transaction Reference: ${transactionRef}`,
    `Event: ${input.eventType}`,
    ...(input.billingInterval ? [`Billing Interval: ${input.billingInterval}`] : []),
    `Environment: ${modeLabel}`,
    recoveredLine,
    `Recorded At: ${nowIso}`,
  ].join("\n");

  const html = [
    `<h3>Confirmed ThreadsWorks Payment</h3>`,
    `<ul>`,
    `<li><strong>Product:</strong> ${planMeta.name}</li>`,
    `<li><strong>Amount:</strong> ${formattedAmount}</li>`,
    `<li><strong>Currency:</strong> ${currency}</li>`,
    `<li><strong>Transaction Reference:</strong> <code>${transactionRef}</code></li>`,
    `<li><strong>Event:</strong> ${input.eventType}</li>`,
    ...(input.billingInterval ? [`<li><strong>Billing Interval:</strong> ${input.billingInterval}</li>`] : []),
    `<li><strong>Environment:</strong> ${modeLabel}</li>`,
    `<li><strong>Attribution:</strong> ${input.isRecoveredConversion ? "Recovered checkout" : "Direct checkout"}</li>`,
    `</ul>`,
  ].join("");

  const sendResult = await sendTransactionalEmail(
    {
      to: recipient,
      subject,
      text,
      html,
      tags: [
        { name: "category", value: "admin_sale_notification" },
        { name: "plan_id", value: input.planId },
      ],
    },
    options
  );

  await notifRef.set(
    {
      status: sendResult.status,
      provider: sendResult.provider,
      messageId: sendResult.messageId || null,
      lastError: sendResult.error || null,
      notifiedAt: sendResult.sent ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return {
    action: sendResult.status,
    transactionRef,
    recipient,
    formattedAmount,
  };
}
