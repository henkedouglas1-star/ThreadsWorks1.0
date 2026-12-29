import type { Firestore } from "firebase-admin/firestore";
import { findPlanDisplayMeta } from "./billingRegistry";

export interface TransactionalEmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
  tags?: Array<{ name: string; value: string }>;
}

export interface TransactionalEmailResult {
  sent: boolean;
  provider: "resend" | "none";
  status: "sent" | "provider_unconfigured" | "send_failed";
  messageId?: string;
  error?: string;
}

export interface EmailSenderOptions {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  emailSender?: (payload: TransactionalEmailPayload) => Promise<TransactionalEmailResult>;
}

export interface CheckoutRecoveryResult {
  action:
    | "sent"
    | "provider_unconfigured"
    | "send_failed"
    | "duplicate_skipped"
    | "suppressed_already_paid"
    | "skipped_no_consent"
    | "skipped_no_recovery_url"
    | "skipped_no_recipient"
    | "ignored_invalid_session";
  sessionId: string;
  userId?: string;
  planId?: string;
  recoveryUrl?: string | null;
  consentSource?: string;
}

const DEFAULT_FROM_EMAIL = "ThreadsWorks <billing@threadsworks.com>";

/**
 * Strictly validates that a recovery link is an HTTPS Stripe Checkout URL
 * with no embedded credentials. Never allows arbitrary redirect hosts.
 */
export function isValidStripeRecoveryUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "checkout.stripe.com") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Evaluates explicit consent for sending a checkout recovery email.
 * Honors Stripe's consent_collection.promotions ("opt_in" / "opt_out") first,
 * then falls back to explicit user-level consent flags while strictly honoring opt-out.
 */
export function hasRecoveryEmailConsent(
  session: any,
  userDoc?: Record<string, any> | null
): { consented: boolean; source: string } {
  const stripePromotions = session?.consent?.promotions;
  if (stripePromotions === "opt_out") {
    return { consented: false, source: "stripe_promotions_opt_out" };
  }
  if (userDoc?.checkoutRecoveryOptOut === true || userDoc?.marketingEmailOptOut === true) {
    return { consented: false, source: "user_opt_out" };
  }
  if (stripePromotions === "opt_in") {
    return { consented: true, source: "stripe_promotions_opt_in" };
  }
  if (userDoc?.checkoutRecoveryConsent === true) {
    return { consented: true, source: "user_checkout_recovery_consent" };
  }
  if (userDoc?.marketingEmailConsent === true) {
    return { consented: true, source: "user_marketing_email_consent" };
  }
  return { consented: false, source: "no_explicit_consent" };
}

/**
 * Sends a transactional email via Resend when RESEND_API_KEY is configured.
 * Never fabricates delivery when email credentials are not configured.
 */
export async function sendTransactionalEmail(
  payload: TransactionalEmailPayload,
  options: EmailSenderOptions = {}
): Promise<TransactionalEmailResult> {
  if (options.emailSender) {
    return options.emailSender(payload);
  }

  const env = options.env ?? process.env;
  const resendKey = (env.RESEND_API_KEY || "").trim();
  if (!resendKey) {
    return {
      sent: false,
      provider: "none",
      status: "provider_unconfigured",
      error: "RESEND_API_KEY is not configured.",
    };
  }

  const from = (env.BILLING_EMAIL_FROM || env.RESEND_FROM_EMAIL || DEFAULT_FROM_EMAIL).trim();
  const fetchImpl = options.fetchFn ?? fetch;

  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        ...(payload.tags?.length ? { tags: payload.tags } : {}),
      }),
    });

    const data: any = await response.json().catch(() => null);
    if (!response.ok) {
      return {
        sent: false,
        provider: "resend",
        status: "send_failed",
        error: data?.message || `Resend returned HTTP ${response.status}`,
      };
    }

    return {
      sent: true,
      provider: "resend",
      status: "sent",
      messageId: typeof data?.id === "string" ? data.id : undefined,
    };
  } catch (err: any) {
    return {
      sent: false,
      provider: "resend",
      status: "send_failed",
      error: err?.message || "Unexpected email delivery error.",
    };
  }
}

async function hasUserAlreadyPaidOrActivatedPlan(
  db: Firestore,
  userId: string,
  planId: string
): Promise<boolean> {
  if (!userId || userId.includes("/")) return false;

  try {
    const activeSubs = await db
      .collection("stripe_subscriptions")
      .where("userId", "==", userId)
      .where("active", "==", true)
      .get();

    for (const doc of activeSubs.docs) {
      const data = doc.data();
      if (data.planId === planId || data.planId === "contentpaysbundle") {
        return true;
      }
    }
  } catch {
    // Continue to purchases check
  }

  try {
    const purchases = await db
      .collection("stripe_purchases")
      .where("userId", "==", userId)
      .where("status", "==", "paid")
      .get();

    for (const doc of purchases.docs) {
      const data = doc.data();
      if (data.planId === planId || data.planId === "contentpaysbundle") {
        return true;
      }
    }
  } catch {
    // Non-blocking
  }

  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Handles `checkout.session.expired` webhooks:
 * - Marks the checkout intent expired
 * - Suppresses recovery if the user already paid / activated
 * - Verifies explicit email consent before sending
 * - Validates the Stripe recovery URL
 * - Atomically prevents duplicate recovery notifications
 * - Records recovery attempt telemetry
 */
export async function handleCheckoutSessionExpired(
  db: Firestore,
  event: any,
  options: EmailSenderOptions = {}
): Promise<CheckoutRecoveryResult> {
  const session = event?.data?.object;
  const sessionId = typeof session?.id === "string" ? session.id.trim() : "";
  if (!sessionId || sessionId.includes("/")) {
    return { action: "ignored_invalid_session", sessionId: "" };
  }

  const nowIso = new Date().toISOString();
  const intentRef = db.collection("stripe_checkout_intents").doc(sessionId);
  const intentSnap = await intentRef.get();
  const intentData = intentSnap.exists ? intentSnap.data() : undefined;

  const userId = String(
    session.client_reference_id || session.metadata?.userId || intentData?.userId || ""
  ).trim();
  const planId = String(session.metadata?.planId || intentData?.planId || "threadsworks-pro").trim();
  const recoveryUrl = isValidStripeRecoveryUrl(session.after_expiration?.recovery?.url);
  const recoveryExpiresAt =
    typeof session.after_expiration?.recovery?.expires_at === "number"
      ? new Date(session.after_expiration.recovery.expires_at * 1000).toISOString()
      : null;

  await intentRef.set(
    {
      status: "expired",
      expiredAt: nowIso,
      recoveryUrlAvailable: Boolean(recoveryUrl),
      recoveryExpiresAt,
      updatedAt: nowIso,
    },
    { merge: true }
  );

  let userDoc: Record<string, any> | null = null;
  if (userId && !userId.includes("/")) {
    const snap = await db.collection("users").doc(userId).get();
    userDoc = snap.exists ? snap.data() || null : null;
  }

  const recipientEmail = String(
    session.customer_details?.email || session.customer_email || userDoc?.email || ""
  ).trim();

  const recoveryRef = db.collection("stripe_checkout_recoveries").doc(sessionId);

  // 1. Suppress recovery if user already completed payment or activated the plan
  if (userId && (await hasUserAlreadyPaidOrActivatedPlan(db, userId, planId))) {
    await recoveryRef.set(
      {
        sessionId,
        userId,
        planId,
        status: "suppressed_already_paid",
        suppressedAt: nowIso,
        recoveryUrlAvailable: Boolean(recoveryUrl),
        recovered: false,
        livemode: Boolean(session.livemode ?? event?.livemode),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return { action: "suppressed_already_paid", sessionId, userId, planId };
  }

  // 2. Enforce explicit consent
  const consent = hasRecoveryEmailConsent(session, userDoc);
  if (!consent.consented) {
    await recoveryRef.set(
      {
        sessionId,
        userId: userId || null,
        planId,
        status: "skipped_no_consent",
        consentSource: consent.source,
        recoveryUrlAvailable: Boolean(recoveryUrl),
        recovered: false,
        livemode: Boolean(session.livemode ?? event?.livemode),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return {
      action: "skipped_no_consent",
      sessionId,
      userId: userId || undefined,
      planId,
      consentSource: consent.source,
    };
  }

  // 3. Require a valid Stripe recovery URL
  if (!recoveryUrl) {
    await recoveryRef.set(
      {
        sessionId,
        userId: userId || null,
        planId,
        status: "skipped_no_recovery_url",
        consentSource: consent.source,
        recoveryUrlAvailable: false,
        recovered: false,
        livemode: Boolean(session.livemode ?? event?.livemode),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return {
      action: "skipped_no_recovery_url",
      sessionId,
      userId: userId || undefined,
      planId,
      consentSource: consent.source,
    };
  }

  // 4. Require a recipient email
  if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    await recoveryRef.set(
      {
        sessionId,
        userId: userId || null,
        planId,
        status: "skipped_no_recipient",
        consentSource: consent.source,
        recoveryUrlAvailable: true,
        recovered: false,
        livemode: Boolean(session.livemode ?? event?.livemode),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    return {
      action: "skipped_no_recipient",
      sessionId,
      userId: userId || undefined,
      planId,
      consentSource: consent.source,
    };
  }

  // 5. Atomic duplicate notification lock via Firestore transaction
  let claimStatus: "claimed" | "duplicate" | "already_resolved" = "claimed";
  await db.runTransaction(async tx => {
    const existingSnap = await tx.get(recoveryRef);
    const existing = existingSnap.exists ? existingSnap.data() : undefined;
    if (
      existing?.status === "sent" ||
      existing?.status === "sending" ||
      existing?.notificationSentAt
    ) {
      claimStatus = "duplicate";
      return;
    }
    if (existing?.status === "recovered" || existing?.status === "suppressed_already_paid") {
      claimStatus = "already_resolved";
      return;
    }

    tx.set(
      recoveryRef,
      {
        sessionId,
        userId: userId || null,
        planId,
        status: "sending",
        consentSource: consent.source,
        recoveryUrl,
        recoveryExpiresAt,
        recoveryUrlAvailable: true,
        attemptCount: Number(existing?.attemptCount || 0) + 1,
        recovered: false,
        livemode: Boolean(session.livemode ?? event?.livemode),
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  });

  if (claimStatus === "duplicate") {
    return { action: "duplicate_skipped", sessionId, userId: userId || undefined, planId, recoveryUrl };
  }
  if (claimStatus === "already_resolved") {
    return {
      action: "suppressed_already_paid",
      sessionId,
      userId: userId || undefined,
      planId,
      recoveryUrl,
    };
  }

  const planMeta = findPlanDisplayMeta(planId);
  const subject = `Complete your ${planMeta.name} checkout`;
  const text = [
    `Hi there,`,
    ``,
    `Your ${planMeta.name} checkout session expired before it was completed.`,
    `If you still want to finish activating your plan, you can pick up right where you left off using your secure Stripe checkout link:`,
    ``,
    recoveryUrl,
    ``,
    `If you already completed checkout or no longer need this, you can safely ignore this message.`,
    `— ThreadsWorks`,
  ].join("\n");

  const html = [
    `<p>Hi there,</p>`,
    `<p>Your <strong>${escapeHtml(planMeta.name)}</strong> checkout session expired before it was completed.</p>`,
    `<p>If you still want to finish activating your plan, you can pick up right where you left off using your secure Stripe link:</p>`,
    `<p><a href="${escapeHtml(recoveryUrl)}">Resume your ${escapeHtml(planMeta.name)} checkout</a></p>`,
    `<p style="color:#64748b;font-size:13px;">If you already completed checkout or changed your mind, you can safely ignore this email.</p>`,
  ].join("");

  const sendResult = await sendTransactionalEmail(
    {
      to: recipientEmail,
      subject,
      text,
      html,
      tags: [
        { name: "category", value: "checkout_recovery" },
        { name: "plan_id", value: planId },
      ],
    },
    options
  );

  await recoveryRef.set(
    {
      status: sendResult.status,
      provider: sendResult.provider,
      messageId: sendResult.messageId || null,
      lastError: sendResult.error || null,
      notificationSentAt: sendResult.sent ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return {
    action: sendResult.status,
    sessionId,
    userId: userId || undefined,
    planId,
    recoveryUrl,
    consentSource: consent.source,
  };
}

/**
 * Called after a confirmed checkout/payment completes:
 * - Tracks recovered conversions (either directly via Stripe's `recovered_from` session ID
 *   or via a prior recovery attempt for the same user + plan)
 * - Suppresses any remaining open/unsent recovery records for that user + plan
 */
export async function recordCheckoutRecoveryConversionAndSuppress(
  db: Firestore,
  params: {
    sessionId?: string | null;
    recoveredFromSessionId?: string | null;
    userId: string;
    planId: string;
    amountPaidCents?: number;
    currency?: string;
  }
): Promise<{ recovered: boolean; recoveredFromSessionId: string | null; suppressedCount: number }> {
  const nowIso = new Date().toISOString();
  let recovered = false;
  let matchedOriginalSessionId: string | null = null;
  let suppressedCount = 0;

  // 1. Direct Stripe recovery link attribution (`session.recovered_from`)
  if (params.recoveredFromSessionId && !params.recoveredFromSessionId.includes("/")) {
    const directRef = db.collection("stripe_checkout_recoveries").doc(params.recoveredFromSessionId);
    const directSnap = await directRef.get();
    if (directSnap.exists) {
      await directRef.set(
        {
          status: "recovered",
          recovered: true,
          recoveredAt: nowIso,
          recoveredSessionId: params.sessionId || null,
          recoveredVia: "stripe_recovery_link",
          recoveredAmountCents: Number(params.amountPaidCents || 0),
          recoveredCurrency: (params.currency || "usd").toLowerCase(),
          updatedAt: nowIso,
        },
        { merge: true }
      );
      recovered = true;
      matchedOriginalSessionId = params.recoveredFromSessionId;
    }
  }

  // 2. Suppress any other pending/sent recovery records for the same user + plan
  if (params.userId && !params.userId.includes("/")) {
    try {
      const userRecoveries = await db
        .collection("stripe_checkout_recoveries")
        .where("userId", "==", params.userId)
        .get();

      for (const doc of userRecoveries.docs) {
        if (doc.id === matchedOriginalSessionId) continue;
        const data = doc.data();
        const planMatches =
          data.planId === params.planId || params.planId === "contentpaysbundle";
        if (!planMatches || data.recovered === true) continue;

        if (data.status === "sent" && !recovered) {
          await doc.ref.set(
            {
              status: "recovered",
              recovered: true,
              recoveredAt: nowIso,
              recoveredSessionId: params.sessionId || null,
              recoveredVia: "subsequent_checkout",
              recoveredAmountCents: Number(params.amountPaidCents || 0),
              recoveredCurrency: (params.currency || "usd").toLowerCase(),
              updatedAt: nowIso,
            },
            { merge: true }
          );
          recovered = true;
          matchedOriginalSessionId = doc.id;
        } else if (data.status !== "suppressed_already_paid") {
          await doc.ref.set(
            {
              status: "suppressed_already_paid",
              suppressedAt: nowIso,
              recoveredSessionId: params.sessionId || null,
              updatedAt: nowIso,
            },
            { merge: true }
          );
          suppressedCount += 1;
        }
      }
    } catch {
      // Non-blocking suppression scan
    }
  }

  return {
    recovered,
    recoveredFromSessionId: matchedOriginalSessionId,
    suppressedCount,
  };
}
