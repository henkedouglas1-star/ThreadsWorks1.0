import { normalizeThreadsScopes, requestedThreadsScopes, DEFAULT_THREADS_SCOPES } from "../lib/threadsScopes";
export { DEFAULT_THREADS_SCOPES } from "../lib/threadsScopes";
/**
 * Threads API Client Handler Utilities
 * Expert Senior Refactoring for Resolving Meta Authorization Error 4476002
 */

import { db, auth, withTimeout } from "../firebase";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { safeSetLocalStorage, safeRemoveLocalStorage } from "../lib/safeStorage";

export interface ThreadsPublishPayload {
  media_type: "TEXT";
  text: string;
  client_id: string; // explicitly mapped lowercase underscored expected field
  access_token: string;
}

export interface ThreadsConnectionInfo {
  connected: boolean;
  threadsUserId?: string;
  threadsUsername?: string;
  threadsProfilePictureUrl?: string;
  threadsBiography?: string;
  isSandbox?: boolean;
  accessToken?: string;
  grantedScopes?: string[];
  hasInsightsPermission?: boolean;
  hasPublishPermission?: boolean;
  verificationStatus?: "verified" | "unverified" | "failed";
  error?: string;
}

/**
 * Standard production Meta Threads OAuth Scopes requested by ThreadsWorks.
 * Includes basic profile, content publishing, and analytics insights capabilities.
 */


// Memory cache for connection status to minimize Firestore read units and respect quota limits
const connectionCache = new Map<string, { data: ThreadsConnectionInfo; timestamp: number }>();
const CACHE_TTL_MS = 60000; // 1 minute cache for Firestore and verification efficiency

export function invalidateThreadsConnectionCache(userId?: string) {
  if (userId) {
    connectionCache.delete(userId);
  } else {
    connectionCache.clear();
  }
}

function isQuotaOrNetworkError(err: any): boolean {
  const msg = (err?.message || String(err) || "").toLowerCase();
  const code = (err?.code || "").toLowerCase();
  return msg.includes("quota") || 
         msg.includes("resource-exhausted") || 
         msg.includes("resource_exhausted") || 
         msg.includes("limit exceeded") || 
         msg.includes("rate limit") ||
         code.includes("resource-exhausted") ||
         code.includes("unavailable");
}

export function clearThreadsLocalConnection(userId?: string) {
  try {
    if (userId) {
      localStorage.removeItem(`threads_is_connected_${userId}`);
      localStorage.removeItem(`threads_connected_username_${userId}`);
      sessionStorage.removeItem(`threads_oauth_pending_${userId}`);
    }
    // Clean legacy non-namespaced keys
    localStorage.removeItem("is_connected");
    localStorage.removeItem("threads_connected_username");
    localStorage.removeItem("threads_oauth_payload");
    sessionStorage.removeItem("threads_oauth_pending");
  } catch (_) {}
}

/**
 * Clears only pending client-side OAuth session/cache state before starting a fresh
 * authorization attempt. Never deletes persisted server connections or user content.
 */
export function clearPendingThreadsOAuthState(userId?: string) {
  invalidateThreadsConnectionCache(userId);
  try {
    if (userId) {
      sessionStorage.removeItem(`threads_oauth_pending_${userId}`);
    }
    sessionStorage.removeItem("threads_oauth_pending");
    localStorage.removeItem("threads_oauth_payload");
    localStorage.removeItem("is_connected");
    localStorage.removeItem("threads_connected_username");
  } catch (_) {}
}

/**
 * Unified single source of truth for verifying Threads connection status.
 * Performs server-side verification and reads Firestore credentials.
 * Never resurrects stale/unrelated accounts from localStorage.
 */
export async function checkThreadsConnection(userId?: string, verifyWithServer = false): Promise<ThreadsConnectionInfo> {
  const effectiveUserId = userId || auth.currentUser?.uid || "";
  if (!effectiveUserId) {
    return { connected: false };
  }

  // Check memory cache unless fresh server verification is requested
  const cached = connectionCache.get(effectiveUserId);
  const now = Date.now();
  if (!verifyWithServer && cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  const userKeyConnected = `threads_is_connected_${effectiveUserId}`;
  const userKeyUsername = `threads_connected_username_${effectiveUserId}`;

  // 1. Try server-authoritative verification endpoint
  try {
    const idToken = await auth.currentUser?.getIdToken();
    const headers: Record<string, string> = {};
    if (idToken) {
      headers["Authorization"] = `Bearer ${idToken}`;
    }

    const serverRes = await fetch(`/api/threads/verify-connection?userId=${encodeURIComponent(effectiveUserId)}`, {
      headers,
      cache: "no-store"
    });
    if (serverRes.ok) {
      const sData = await serverRes.json();
      if (sData.connected && sData.threadsUserId && sData.threadsUsername && sData.threadsUsername !== "threads_user") {
        safeSetLocalStorage(userKeyConnected, "true");
        safeSetLocalStorage(userKeyUsername, sData.threadsUsername);
        safeRemoveLocalStorage("is_connected");
        safeRemoveLocalStorage("threads_connected_username");
        const info: ThreadsConnectionInfo = {
          connected: true,
          threadsUserId: String(sData.threadsUserId),
          threadsUsername: sData.threadsUsername,
          grantedScopes: normalizeThreadsScopes(sData.grantedScopes),
          hasInsightsPermission: normalizeThreadsScopes(sData.grantedScopes).includes("threads_manage_insights"),
          hasPublishPermission: normalizeThreadsScopes(sData.grantedScopes).includes("threads_content_publish"),
          verificationStatus: "verified"
        };
        connectionCache.set(effectiveUserId, { data: info, timestamp: now });
        return info;
      } else if (sData.status === "reauthorization_required" || sData.status === "not_connected") {
        clearThreadsLocalConnection(effectiveUserId);
        const reauthInfo: ThreadsConnectionInfo = {
          connected: false,
          error: sData.status === "reauthorization_required" ? sData.error || "Re-authorization required." : undefined
        };
        connectionCache.set(effectiveUserId, { data: reauthInfo, timestamp: now });
        return reauthInfo;
      }
    }
  } catch (serverErr) {
    console.warn("Server connection verification check failed, falling back to Firestore read:", serverErr);
  }

  // 2. Direct Firestore connection check (strictly scoped to effectiveUserId)
  try {
    const [connSnap, secureSnap] = await Promise.all([
      withTimeout(getDoc(doc(db, "connections", effectiveUserId)), 6000, true),
      withTimeout(getDoc(doc(db, "connections_secure", effectiveUserId)), 6000, true)
    ]);

    if (connSnap && connSnap.exists()) {
      const connData = connSnap.data() || {};
      const secureData = (secureSnap && secureSnap.exists()) ? (secureSnap.data() || {}) : {};
      
      const token = secureData.threadsAccessToken || connData.threadsAccessToken || "";
      const threadsUserId = connData.threadsUserId || "";
      const threadsUsername = connData.threadsUsername || "";
      const isConnected = (connData.connectionStatus === "connected" || Boolean(threadsUserId)) && 
                          Boolean(token) &&
                          Boolean(threadsUserId) &&
                          Boolean(threadsUsername) &&
                          threadsUsername !== "threads_user";

      if (isConnected) {
        safeSetLocalStorage(userKeyConnected, "true");
        safeSetLocalStorage(userKeyUsername, threadsUsername);
        safeRemoveLocalStorage("is_connected");
        safeRemoveLocalStorage("threads_connected_username");
        const rawScopes = normalizeThreadsScopes(connData.tokenMetadata?.grantedScopes ?? connData.grantedScopes);
        const hasInsights = rawScopes.includes("threads_manage_insights");
        const hasPublish = rawScopes.includes("threads_content_publish");

        const info: ThreadsConnectionInfo = {
          connected: true,
          threadsUserId: String(threadsUserId),
          threadsUsername,
          threadsProfilePictureUrl: connData.threadsProfilePictureUrl || "",
          threadsBiography: connData.threadsBiography || "",
          isSandbox: connData.tokenMetadata?.sandbox || false,
          accessToken: token,
          grantedScopes: rawScopes,
          hasInsightsPermission: hasInsights,
          hasPublishPermission: hasPublish,
          verificationStatus: "verified"
        };
        connectionCache.set(effectiveUserId, { data: info, timestamp: now });
        return info;
      }
    }

    // Never resurrect a stale connection from localStorage when Firestore/server has no active connection.
    clearThreadsLocalConnection(effectiveUserId);
    const disconnectedInfo: ThreadsConnectionInfo = { connected: false };
    connectionCache.set(effectiveUserId, { data: disconnectedInfo, timestamp: now });
    return disconnectedInfo;
  } catch (err: any) {
    if (isQuotaOrNetworkError(err)) {
      console.warn("Firestore quota limit active while checking Threads connection.");
    } else {
      console.warn("Non-fatal note verifying Threads connection in Firestore:", err?.message || err);
    }

    // Fail closed rather than fabricating a cached/stale Threads handle from localStorage.
    const failedInfo: ThreadsConnectionInfo = { connected: false, verificationStatus: "unverified" };
    connectionCache.set(effectiveUserId, { data: failedInfo, timestamp: now - 45000 });
    return failedInfo;
  }
}

/**
 * Validates the retrieved Threads access token to ensure it isn't empty,
 * missing, or corrupted before appending it to the payload or headers.
 */
export function validateAccessToken(token: string | null | undefined): string {
  if (!token) {
    throw new Error("Validation Failed: Access token is missing or null.");
  }
  const trimmed = token.trim();
  if (trimmed === "" || trimmed === "undefined" || trimmed === "null") {
    throw new Error("Validation Failed: Access token is empty or invalid placeholder.");
  }
  if (trimmed.length < 10) {
    throw new Error("Validation Failed: Access token appears to be corrupted or too short.");
  }
  return trimmed;
}

/**
 * Safe client-side retrieval of the Meta App ID
 */
export function getThreadsAppId(): string {
  return "2270750866796278";
}

/**
 * Generates the canonical Meta Threads OAuth authorization URL with structured state.
 */
export function generateThreadsAuthUrl(
  userId: string, 
  scopes: string = DEFAULT_THREADS_SCOPES,
  returnTo: string = "/analytics"
): string {
  const clientId = "2270750866796278";
  const redirectUri = "https://ThreadsWorks.com/auth/threads/callback";

  // Build structured state payload including window.location.origin
  const statePayload = {
    userId: String(userId),
    returnTo: returnTo.startsWith("/") ? returnTo : "/analytics",
    origin: typeof window !== "undefined" ? window.location.origin : "",
    nonce: Math.random().toString(36).substring(2, 10),
    ts: Date.now()
  };

  let stateStr = userId;
  try {
    stateStr = btoa(JSON.stringify(statePayload));
  } catch (e) {
    stateStr = `analytics_${userId}_${Date.now()}`;
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes,
    state: stateStr
  });

  return `https://threads.com/oauth/authorize?${params.toString()}`;
}

export interface InitiateThreadsOAuthResult {
  success: boolean;
  data?: ThreadsConnectionInfo;
  error?: string;
  code?: string;
  cancelled?: boolean;
  returnedUsername?: string;
  existingUsername?: string;
}

/**
 * Initiates a fresh Threads OAuth flow preserving the caller's return destination.
 */
export async function initiateThreadsOAuthFlow(options: {
  userId: string;
  returnTo?: string;
  scope?: string;
  enableReplies?: boolean;
  replaceConnection?: boolean;
  expectedUsername?: string;
}): Promise<InitiateThreadsOAuthResult> {
  const {
    userId,
    returnTo = "/analytics",
    enableReplies = false,
    replaceConnection = false,
    expectedUsername = ""
  } = options;
  const scope = requestedThreadsScopes(enableReplies);
  if (!userId) {
    return { success: false, error: "User is not authenticated." };
  }

  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken || auth.currentUser?.uid !== userId) return { success: false, error: "Please sign in again." };

  // Clear only pending client OAuth/cache state so no stale URL, state, or handle leaks into this attempt.
  clearPendingThreadsOAuthState(userId);

  const currentOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const normalizedExpected = expectedUsername.trim().replace(/^@+/, "").toLowerCase();
  let authUrl = "";
  try {
    const res = await fetch("/api/threads/auth-url", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({
        userId,
        returnTo,
        scope,
        enableReplies,
        origin: currentOrigin,
        replaceConnection,
        ...(normalizedExpected ? { expectedUsername: normalizedExpected } : {})
      })
    });
    if (res.ok) {
      const data = await res.json();
      authUrl = data.authUrl || data.url || "";
    }
  } catch (err) {
    console.warn("Failed to obtain fresh auth URL from backend:", err);
  }

  if (!authUrl) {
    return { success: false, error: "Unable to start secure Threads authorization. Please try again." };
  }

  try {
    sessionStorage.setItem(
      `threads_oauth_pending_${userId}`,
      JSON.stringify({ startedAt: Date.now(), replaceConnection, expectedUsername: normalizedExpected || undefined })
    );
  } catch (_) {}

  return new Promise((resolve) => {
    const width = 600;
    const height = 750;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const uniquePopupName = `ThreadsAuthorization_${Date.now()}`;

    let popup: Window | null = null;
    try {
      popup = window.open(
        authUrl,
        uniquePopupName,
        `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no,location=no,status=no`
      );
    } catch (e) {
      console.warn("Popup blocked, executing whole-window navigation redirect:", e);
    }

    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.location.href = authUrl;
      return;
    }

    let resolved = false;

    const handleOAuthMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== popup || auth.currentUser?.uid !== userId) return;
      if (
        event.data?.type === "OAUTH_AUTH_SUCCESS" || 
        event.data?.type === "THREADS_AUTH_SUCCESS"
      ) {
        cleanup();
        clearPendingThreadsOAuthState(userId);
        try {
          const info = await checkThreadsConnection(userId, true);
          if (!info.connected || !info.grantedScopes?.includes("threads_basic")) {
            resolve({ success: false, error: "Connection could not be verified. Please reconnect." });
            return;
          }
          resolve({ success: true, data: info });
        } catch {
          resolve({ success: false, error: "Unable to verify Threads connection." });
        }

      } else if (
        event.data?.type === "OAUTH_AUTH_CANCELLED" || 
        event.data?.type === "THREADS_AUTH_CANCELLED"
      ) {
        cleanup();
        clearPendingThreadsOAuthState(userId);
        resolve({ success: false, cancelled: true, error: event.data.error || "Authorization cancelled" });
      } else if (
        event.data?.type === "OAUTH_AUTH_ERROR" || 
        event.data?.type === "THREADS_AUTH_ERROR"
      ) {
        cleanup();
        clearPendingThreadsOAuthState(userId);
        resolve({
          success: false,
          error: event.data.error || "Connection failed",
          code: event.data.code,
          returnedUsername: event.data.returnedUsername,
          existingUsername: event.data.existingUsername
        });
      }
    };

    const cleanup = () => {
      if (resolved) return;
      resolved = true;
      window.removeEventListener("message", handleOAuthMessage);
      clearInterval(pollTimer);
    };

    window.addEventListener("message", handleOAuthMessage);

    // Watch for user closing the popup window manually without completing OAuth.
    // Never treat a pre-existing connection in Firestore as a newly completed authorization.
    const pollTimer = setInterval(() => {
      if (popup && popup.closed) {
        cleanup();
        clearPendingThreadsOAuthState(userId);
        resolve({ success: false, cancelled: true, error: "Authorization was cancelled. Existing connections are unchanged." });
      }
    }, 800);
  });
}

/**
 * Checks the live permission scopes granted by Meta for a connected Threads user.
 */
export async function checkThreadsPermissionsStatus(userId?: string): Promise<{
  connected: boolean;
  grantedScopes: string[];
  hasInsights: boolean;
  hasPublish: boolean;
  needsReauthForInsights: boolean;
}> {
  const effectiveUserId = userId || auth.currentUser?.uid || "";
  if (!effectiveUserId) {
    return {
      connected: false,
      grantedScopes: [],
      hasInsights: false,
      hasPublish: false,
      needsReauthForInsights: false
    };
  }

  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken || auth.currentUser?.uid !== effectiveUserId) throw new Error("Sign in again.");
    const res = await fetch(`/api/threads/permissions?userId=${encodeURIComponent(effectiveUserId)}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (res.ok) {
      const data = await res.json();
      const granted = data.grantedScopes || [];
      const hasInsights = Boolean(data.hasInsightsPermission || granted.includes("threads_manage_insights"));
      const hasPublish = Boolean(data.hasPublishPermission || granted.includes("threads_content_publish"));
      return {
        connected: Boolean(data.connected),
        grantedScopes: granted,
        hasInsights,
        hasPublish,
        needsReauthForInsights: Boolean(data.connected && !hasInsights)
      };
    }
  } catch (err) {
    console.warn("Could not query /api/threads/permissions directly:", err);
  }

  // Fallback to local cached connection check
  const conn = await checkThreadsConnection(effectiveUserId);
  const granted = conn.grantedScopes || [];
  const hasInsights = granted.includes("threads_manage_insights");
  const hasPublish = granted.includes("threads_content_publish");

  return {
    connected: conn.connected,
    grantedScopes: granted,
    hasInsights,
    hasPublish,
    needsReauthForInsights: Boolean(conn.connected && !hasInsights)
  };
}

/**
 * Publishes content directly to the Meta Threads API gateway or server layer
 * incorporating robust client-side validation, error handling, and parameter mapping.
 */
export async function publishToThreadsApi(options: {
  text: string;
  threadsUserId: string;
  tokenSource?: "firestore" | "localstorage";
  customToken?: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    // 1. Guard against empty text
    const cleanText = options.text?.trim() || "";
    if (!cleanText) {
      throw new Error("Publishing Blocked: Content text is empty.");
    }
    if (cleanText.length > 500) {
      throw new Error("Publishing Blocked: Threads posts have a maximum limit of 500 characters.");
    }

    // 2. Securely extract the App ID with defensive guard clause
    const clientId = getThreadsAppId();

    // 3. Extract and validate access token from specified source
    let tokenToUse = "";
    if (options.tokenSource === "localstorage") {
      const storedToken = localStorage.getItem("threads_access_token");
      tokenToUse = validateAccessToken(storedToken);
    } else {
      tokenToUse = validateAccessToken(options.customToken);
    }

    console.log("Client-side validation passed. Dispatching payload directly to backend gateway.");

    // 4. Construct mapped payload utilizing the lowercase, underscored 'client_id' key
    const payload: ThreadsPublishPayload = {
      media_type: "TEXT",
      text: cleanText,
      client_id: clientId,
      access_token: tokenToUse
    };

    // 5. Post to the integration layer endpoint
    const res = await fetch("/api/threads/publish", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        text: cleanText,
        accessToken: tokenToUse,
        threadsUserId: options.threadsUserId,
        client_id: clientId // Send client_id explicitly mapped to lowercase underscored key
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Meta API Gateway returned server or network error: ${res.status}`);
    }

    return { success: true, id: data.postId };
  } catch (err: any) {
    console.error("Threads API Publication Failure:", err.message || err);
    return { success: false, error: err.message || String(err) };
  }
}
