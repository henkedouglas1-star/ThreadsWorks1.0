import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { auth } from "../firebase";
import { 
  checkThreadsConnection, 
  initiateThreadsOAuthFlow, 
  invalidateThreadsConnectionCache,
  clearThreadsLocalConnection,
  ThreadsConnectionInfo
} from "../utils/threadsApi";

interface ThreadsConnectionState {
  loading: boolean;
  connected: boolean;
  username?: string;
  profilePictureUrl?: string;
  biography?: string;
  isSandbox?: boolean;
  hasInsightsPermission?: boolean;
  hasPublishPermission?: boolean;
  connectionDetails: ThreadsConnectionInfo | null;
  connectThreads: (returnTo?: string, enableReplies?: boolean) => Promise<{ success: boolean; error?: string }>;
  disconnectThreads: () => Promise<{ success: boolean; error?: string }>;
  refreshConnection: (forceServer?: boolean) => Promise<ThreadsConnectionInfo | null>;
}

const ThreadsConnectionContext = createContext<ThreadsConnectionState | undefined>(undefined);

export const ThreadsConnectionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [connectionDetails, setConnectionDetails] = useState<ThreadsConnectionInfo | null>(null);
  const activeUidRef = useRef<string | null>(auth.currentUser?.uid || null);
  const requestIdRef = useRef(0);

  const refreshConnection = useCallback(async (forceServer = false) => {
    const uid = auth.currentUser?.uid || null;
    const reqId = ++requestIdRef.current;
    if (!uid) {
      setConnectionDetails(null);
      setLoading(false);
      return null;
    }
    setLoading(true);
    try {
      const info = await checkThreadsConnection(uid, forceServer);
      if (requestIdRef.current !== reqId || activeUidRef.current !== uid) {
        return null;
      }
      setConnectionDetails(info);
      return info;
    } catch (err) {
      if (requestIdRef.current !== reqId || activeUidRef.current !== uid) {
        return null;
      }
      console.warn("Could not load Threads connection info:", err);
      setConnectionDetails({ connected: false });
      return null;
    } finally {
      if (requestIdRef.current === reqId && activeUidRef.current === uid) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      const nextUid = user?.uid || null;
      const uidChanged = activeUidRef.current !== nextUid;
      activeUidRef.current = nextUid;
      if (uidChanged) {
        requestIdRef.current += 1;
        setConnectionDetails(null);
      }
      if (user) {
        refreshConnection();
      } else {
        setConnectionDetails(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [refreshConnection]);

  useEffect(() => {
    const handleUpdate = () => refreshConnection(true);
    window.addEventListener("threads-connection-updated", handleUpdate);
    return () => window.removeEventListener("threads-connection-updated", handleUpdate);
  }, [refreshConnection]);

  const connectThreads = async (returnTo = window.location.pathname, enableReplies = false) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return { success: false, error: "Not signed in" };
    setLoading(true);
    try {
      const result = await initiateThreadsOAuthFlow({
        userId: uid,
        enableReplies,
        returnTo
      });
      if (result.success) {
        invalidateThreadsConnectionCache(uid);
        await refreshConnection(true);
        window.dispatchEvent(new CustomEvent("threads-connection-updated"));
        return { success: true };
      }
      return { success: false, error: result.error || "Cancelled" };
    } catch (err: any) {
      return { success: false, error: err.message };
    } finally {
      setLoading(false);
    }
  };

  const disconnectThreads = async () => {
    const user = auth.currentUser;
    if (!user) return { success: false, error: "Sign in to disconnect Threads." };
    const uid = user.uid;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const response = await fetch("/api/threads/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ userId: uid })
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.success !== true) {
        return { success: false, error: response.status === 401
          ? "Sign in again to disconnect Threads."
          : "Could not disconnect Threads. Please try again." };
      }
      clearThreadsLocalConnection(uid);
      invalidateThreadsConnectionCache(uid);
      if (auth.currentUser?.uid === uid) {
        setConnectionDetails({ connected: false });
        window.dispatchEvent(new CustomEvent("threads-connection-updated"));
      }
      return { success: true };
    } catch {
      return { success: false, error: "Could not disconnect Threads. Please try again." };
    } finally {
      if (requestIdRef.current === requestId && auth.currentUser?.uid === uid) setLoading(false);
    }
  };

  const value: ThreadsConnectionState = {
    loading,
    connected: connectionDetails?.connected || false,
    username: connectionDetails?.threadsUsername,
    profilePictureUrl: connectionDetails?.threadsProfilePictureUrl,
    biography: connectionDetails?.threadsBiography,
    isSandbox: connectionDetails?.isSandbox,
    hasInsightsPermission: connectionDetails?.hasInsightsPermission,
    hasPublishPermission: connectionDetails?.hasPublishPermission,
    connectionDetails,
    connectThreads,
    disconnectThreads,
    refreshConnection
  };

  return (
    <ThreadsConnectionContext.Provider value={value}>
      {children}
    </ThreadsConnectionContext.Provider>
  );
};

export const useThreadsConnection = () => {
  const context = useContext(ThreadsConnectionContext);
  if (context === undefined) {
    throw new Error("useThreadsConnection must be used within a ThreadsConnectionProvider");
  }
  return context;
};

export const useOptionalThreadsConnection = (): ThreadsConnectionState => {
  const context = useContext(ThreadsConnectionContext);
  if (context) return context;
  return {
    loading: false,
    connected: false,
    connectionDetails: null,
    connectThreads: async () => ({ success: false }),
    disconnectThreads: async () => ({ success: false, error: "Threads connection is unavailable." }),
    refreshConnection: async () => null
  };
};
