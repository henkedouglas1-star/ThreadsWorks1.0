/**
 * ThreadsWorks Secure Account Diagnostics Service (Phase 7)
 *
 * Server-authorized, narrowly scoped, read-only diagnostics strictly isolated
 * to the authenticated user's own account (`uid`).
 *
 * Security invariants:
 * - Never exposes raw logs, OAuth access tokens, Stripe secrets, API keys, or
 *   other customers' records.
 * - Clearly separates verified facts from possible causes.
 */

import type { Firestore } from "firebase-admin/firestore";
import { THREADSWORKS_PLAN_CONFIG } from "../../src/config/threadsWorksPlans";
import type {
  AccountDiagnosticReport,
  AssistantActionLink,
} from "../../shared/customerExperienceTypes";

export interface DiagnosticsSnapshotOverride {
  tier?: string;
  status?: string;
  isPro?: boolean;
  isBundle?: boolean;
  trialActive?: boolean;
  generatedThisMonth?: number;
  threadsStatus?: "connected" | "expired" | "disconnected" | "unknown";
  threadsUsername?: string;
  scheduledCount?: number;
  failedCount?: number;
  latestFailureCategory?: string;
}

export async function runAuthorizedAccountDiagnostics(
  serverDb: Firestore | null,
  authenticatedUid: string | null,
  overrideForTest?: DiagnosticsSnapshotOverride
): Promise<AccountDiagnosticReport> {
  const checkedAt = new Date().toISOString();

  if (!authenticatedUid) {
    return {
      authenticated: false,
      checkedAt,
      subscription: {
        tier: "guest",
        status: "unauthenticated",
        isPro: false,
        isBundle: false,
        trialActive: false,
      },
      usage: {
        generatedThisMonth: 0,
        monthlyLimit: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
        remainingPosts: THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth,
      },
      threadsConnection: { status: "unknown" },
      publishing: { scheduledCount: 0, failedCount: 0 },
      verifiedFacts: ["You are currently browsing as a guest (not signed in)."],
      possibleCauses: ["Sign in to check your account subscription, Threads connection, and scheduled posts."],
      recommendedActions: [
        { label: "Sign in to ThreadsWorks", type: "navigate", route: "/?auth=signin" },
      ],
    };
  }

  let tier = overrideForTest?.tier || "free";
  let status = overrideForTest?.status || "active";
  let isPro = Boolean(overrideForTest?.isPro);
  let isBundle = Boolean(overrideForTest?.isBundle);
  let trialActive = Boolean(overrideForTest?.trialActive);
  let generatedThisMonth = overrideForTest?.generatedThisMonth ?? 0;
  let threadsStatus: "connected" | "expired" | "disconnected" | "unknown" =
    overrideForTest?.threadsStatus || "unknown";
  let threadsUsername = overrideForTest?.threadsUsername;
  let scheduledCount = overrideForTest?.scheduledCount ?? 0;
  let failedCount = overrideForTest?.failedCount ?? 0;
  let latestFailureCategory = overrideForTest?.latestFailureCategory;

  if (serverDb && !overrideForTest) {
    try {
      const userSnap = await serverDb.collection("users").doc(authenticatedUid).get();
      if (userSnap.exists) {
        const u = userSnap.data() || {};
        isPro = Boolean(u.isPro || u.subscriptionActive || u.hasBundle || u.isBundleSubscriber);
        isBundle = Boolean(u.hasBundle || u.isBundleSubscriber);
        tier = isBundle ? "ContentPaysBundle" : isPro ? "ThreadsWorks Pro" : "Free";
        status = String(u.subscriptionStatus || (isPro ? "active" : "free"));
        trialActive = status === "trialing";
      }

      const connSnap = await serverDb.collection("connections").doc(authenticatedUid).get();
      if (connSnap.exists) {
        const c = connSnap.data() || {};
        const expiresAt = c.tokenMetadata?.expiresAt ? Date.parse(String(c.tokenMetadata.expiresAt)) : null;
        if (c.connectionStatus === "connected") {
          threadsStatus = expiresAt && expiresAt < Date.now() ? "expired" : "connected";
        } else {
          threadsStatus = "disconnected";
        }
        if (typeof c.threadsUsername === "string" && c.threadsUsername.trim()) {
          threadsUsername = c.threadsUsername.trim();
        }
      } else {
        threadsStatus = "disconnected";
      }

      const postsSnap = await serverDb
        .collection("posts")
        .where("userId", "==", authenticatedUid)
        .limit(50)
        .get();
      for (const doc of postsSnap.docs) {
        const p = doc.data() || {};
        const st = String(p.status || p.stage || "").toLowerCase();
        if (st === "scheduled") scheduledCount++;
        if (st === "failed" || st === "publish_failed") {
          failedCount++;
          if (!latestFailureCategory && typeof p.errorCode === "string") {
            latestFailureCategory = p.errorCode.slice(0, 60);
          }
        }
      }
    } catch {
      // Safe degraded mode when Firestore is unreachable
    }
  }

  const monthlyLimit = isPro ? null : THREADSWORKS_PLAN_CONFIG.free.generatedPostsPerMonth;
  const remainingPosts =
    monthlyLimit === null ? null : Math.max(0, monthlyLimit - generatedThisMonth);

  const verifiedFacts: string[] = [
    `Current plan: ${tier} (${status}).`,
    monthlyLimit === null
      ? "Generation allowance: Unlimited (subject to operational usage safeguards)."
      : `Monthly Free generation allowance: ${remainingPosts} of ${monthlyLimit} posts remaining.`,
    threadsStatus === "connected"
      ? `Threads account connected${threadsUsername ? ` (@${threadsUsername})` : ""}.`
      : threadsStatus === "expired"
        ? `Threads connection has expired${threadsUsername ? ` (@${threadsUsername})` : ""}.`
        : threadsStatus === "disconnected"
          ? "No active Meta Threads account is currently connected."
          : "Threads connection status could not be confirmed right now.",
    `Scheduled posts: ${scheduledCount}. Failed publishing attempts detected: ${failedCount}.`,
  ];

  const possibleCauses: string[] = [];
  const recommendedActions: AssistantActionLink[] = [];

  if (threadsStatus === "expired") {
    possibleCauses.push(
      "Your scheduled post could not publish because your Meta Threads authorization expired. Your saved post is still intact."
    );
    recommendedActions.push(
      { label: "Reconnect Threads", type: "navigate", route: "/settings" },
      { label: "Open Content Calendar", type: "navigate", route: "/calendar" }
    );
  } else if (threadsStatus === "disconnected") {
    possibleCauses.push("Meta Threads is not connected yet, so automated publishing is paused.");
    recommendedActions.push({ label: "Connect Threads", type: "navigate", route: "/settings" });
  }

  if (failedCount > 0) {
    possibleCauses.push(
      latestFailureCategory
        ? `Recent publishing failure category: ${latestFailureCategory}.`
        : "One or more scheduled posts failed to publish. Review them in your Content Calendar to reschedule."
    );
    recommendedActions.push({ label: "View Calendar & Failed Posts", type: "navigate", route: "/calendar" });
  }

  if (remainingPosts === 0 && !isPro) {
    possibleCauses.push(
      `You have used all ${monthlyLimit} Free monthly generated posts. You can wait for your monthly reset or start a 7-day Pro trial.`
    );
    recommendedActions.push({
      label: "Start your 7-day Pro trial",
      type: "open_upgrade",
      route: "/pricing",
    });
  }

  recommendedActions.push({
    label: "Contact support",
    type: "create_ticket",
    requiresConfirmation: true,
  });

  return {
    authenticated: true,
    checkedAt,
    subscription: { tier, status, isPro, isBundle, trialActive },
    usage: { generatedThisMonth, monthlyLimit, remainingPosts },
    threadsConnection: { status: threadsStatus, username: threadsUsername },
    publishing: { scheduledCount, failedCount, latestFailureCategory },
    verifiedFacts,
    possibleCauses,
    recommendedActions,
  };
}
