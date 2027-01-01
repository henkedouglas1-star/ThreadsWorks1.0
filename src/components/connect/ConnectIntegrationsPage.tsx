import React, { useEffect, useState } from "react";
import {
  Plug,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sparkles,
  Lock,
  Copy,
  Check,
  AlertTriangle,
} from "lucide-react";
import {
  MCP_SCOPE_DESCRIPTIONS,
  type McpActivityLogEntry,
  type McpConnectionSummary,
  type McpScope,
} from "../../../shared/mcpTypes";
import { auth } from "../../firebase";
import AuthScreen from "../AuthScreen";
import type { User } from "firebase/auth";

interface ConnectIntegrationsPageProps {
  onNavigate: (path: string) => void;
}

interface ApprovalPost {
  scheduledFor: string;
  threadParts: string[];
}

interface SchedulePreview extends Partial<ApprovalPost> {
  posts?: ApprovalPost[];
  timeZone?: string;
  destination?: { threadsUsername: string };
  conflicts?: string[];
}

function ScheduleReview({ payload }: { payload: SchedulePreview }) {
  const posts = payload.posts ?? [payload as ApprovalPost];
  const zone = payload.timeZone || "UTC";
  const formatter = new Intl.DateTimeFormat(undefined, {
    timeZone: zone, weekday: "short", year: "numeric", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "shortOffset",
  });
  return (
    <div className="min-w-0 space-y-3 text-sm text-text-primary">
      <p className="font-bold break-words">
        {posts.length} {posts.length === 1 ? "post" : "posts"} · {zone}
        {payload.destination && ` · @${payload.destination.threadsUsername}`}
      </p>
      {payload.conflicts?.length ? (
        <div role="alert" className="rounded-xl border border-amber-500/40 p-3 text-amber-200">
          <p className="font-bold">Resolve these conflicts in ChatGPT and request a new preview.</p>
          <ul>{payload.conflicts.map(message => <li key={message}>{message}</li>)}</ul>
        </div>
      ) : payload.posts && <p>No conflicts found at preview. Times are checked again when scheduling.</p>}
      <ol aria-label="Posts for review" tabIndex={0} className="max-h-[50dvh] overflow-y-auto divide-y divide-border-primary rounded-xl border border-border-primary px-3">
        {posts.map((post, index) => (
          <li key={post.scheduledFor} className="space-y-2 py-3">
            <time dateTime={post.scheduledFor} className="block text-xs font-bold">
              {index + 1}. {formatter.format(new Date(post.scheduledFor))}
            </time>
            {post.threadParts.map((part, i) => (
              <p key={i} dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{part}</p>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

const EXAMPLE_PROMPTS = [
  "Check my ThreadsWorks profile and remaining monthly post allowance.",
  "Generate 3 Meta Threads posts about staying consistent without burnout and save the best one as a draft.",
  "Find 3 open scheduling slots for tomorrow and preview a schedule for my latest draft.",
  "Show my publishing calendar for this week and summarize my recent analytics.",
];

export const ConnectIntegrationsPage: React.FC<ConnectIntegrationsPageProps> = ({
  onNavigate,
}) => {
  // The founder gate withholds pending requests until Firebase restores the session.
  // Keep the original tab and URL through sign-in. Never reconstruct an OAuth callback.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [search, setSearch] = useState(() => window.location.search);
  useEffect(() => {
    const sync = () => setSearch(window.location.search);
    window.addEventListener("popstate", sync);
    const unsubscribe = auth.onAuthStateChanged(setUser, () => setUser(null));
    return () => {
      unsubscribe();
      window.removeEventListener("popstate", sync);
    };
  }, []);
  if (user === undefined) return <p role="status">Checking your ThreadsWorks sign-in…</p>;
  return <ConnectionReview key={JSON.stringify([user?.uid, search])}
    user={user} search={search} onNavigate={onNavigate} />;
};

function ConnectionReview({ user, search, onNavigate }: ConnectIntegrationsPageProps & {
  user: User | null;
  search: string;
}) {
  const [signingIn, setSigningIn] = useState(false);
  const [status, setStatus] = useState<{
    enabled: boolean;
    endpoint: string;
    authenticated: boolean;
    pendingRequest: any;
    pendingApproval?: any;
    connections: McpConnectionSummary[];
    activity: McpActivityLogEntry[];
  } | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<McpScope[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [approving, setApproving] = useState(false);
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [confirmedBanner, setConfirmedBanner] = useState("");

  const params = new URLSearchParams(search);
  const oauthRequestId = params.get("oauth_request") || "";
  const approveActionToken = params.get("approve_action") || "";
  const reviewing = Boolean(oauthRequestId || approveActionToken);

  const authHeaders = async () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (user) headers.Authorization = "Bearer " + await user.getIdToken();
    if (auth.currentUser?.uid !== user?.uid) throw new Error("Account changed. Review the request again.");
    return headers;
  };

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams();
      if (oauthRequestId) q.set("oauth_request", oauthRequestId);
      if (approveActionToken) q.set("approve_action", approveActionToken);
      const qs = q.toString() ? `?${q.toString()}` : "";
      const res = await fetch(`/api/mcp/status${qs}`, { headers: await authHeaders(), signal, cache: "no-store" });
      if (!res.ok) throw new Error("Could not check this connection. Please retry.");
      const data = await res.json();
      if (signal?.aborted) return;
      setStatus(data);
      if (data?.pendingRequest?.scopes) {
        setSelectedScopes(data.pendingRequest.scopes.filter((scope: McpScope) => scope !== "schedule:native"));
      }
    } catch (err: any) {
      if (!signal?.aborted) setError(err?.message || "Could not load connection status.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [user, oauthRequestId, approveActionToken]);

  const handleConfirmApproval = async () => {
    if (!approveActionToken || status?.pendingApproval?.approvalPayload === undefined) return;
    setConfirmingAction(true);
    setError("");
    try {
      const res = await fetch(`/api/mcp/approvals/${encodeURIComponent(approveActionToken)}/confirm`, {
        method: "POST",
        headers: await authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not confirm action.");
      setConfirmedBanner("Action confirmed! Return to ChatGPT to complete execution.");
      await load();
    } catch (err: any) {
      setError(err?.message || "Confirmation failed.");
    } finally {
      setConfirmingAction(false);
    }
  };

  const handleApproveOAuth = async () => {
    if (!oauthRequestId || status?.pendingRequest?.requestId !== oauthRequestId) return;
    setApproving(true);
    setError("");
    try {
      const res = await fetch("/api/mcp/oauth/approve", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({
          requestId: status.pendingRequest.requestId,
          approvedScopes: selectedScopes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not authorize connection.");
      if (!data.redirectUrl) throw new Error("No return address received. Start a new connection in ChatGPT.");
      window.location.href = data.redirectUrl;
    } catch (err: any) {
      setError(err?.message || "Authorization failed.");
    } finally {
      setApproving(false);
    }
  };

  const handleDisconnect = async (connectionId: string) => {
    setError("");
    const res = await fetch(`/api/mcp/connections/${encodeURIComponent(connectionId)}/disconnect`, {
      method: "POST",
      headers: await authHeaders(),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data?.error || "Could not disconnect.");
      return;
    }
    await load();
  };

  const copyEndpoint = async () => {
    if (!status?.endpoint) return;
    await navigator.clipboard?.writeText(status.endpoint);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (signingIn) {
    return <AuthScreen initialMode="signin" onSuccess={() => setSigningIn(false)}
      onBackToMarketing={() => setSigningIn(false)} />;
  }
  const activeConnections = (status?.connections || []).filter((c) => c.status === "active");

  return (
    <div className="min-h-screen bg-bg-app text-text-primary py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Plug className="w-6 h-6 text-brand-primary" />
            <div>
              <h1 className="text-2xl font-extrabold text-text-primary">
                Connect ThreadsWorks to AI Assistants
              </h1>
              <p className="text-xs text-text-secondary">
                Remote MCP server with scoped OAuth 2.1 + PKCE and explicit approval before scheduling or cancellation.
              </p>
            </div>
          </div>
          {!reviewing && user && <button
            type="button"
            onClick={() => onNavigate("/workspace")}
            className="px-3.5 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold"
          >
            Back to Workspace
          </button>}
        </div>

        {loading && <p role="status">Checking connection permissions…</p>}
        {!loading && status?.enabled && !status.authenticated && (
          <section className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
            <h2 className="font-bold">{user ? "This account doesn’t have access" : "Sign in to ThreadsWorks"}</h2>
            <p>{reviewing ? "Sign in with the account you want to connect. You’ll review the request here before anything is approved."
              : "After signing in, open ThreadsWorks Beta in ChatGPT and select Connect to request permissions."}</p>
            <button type="button" onClick={() => setSigningIn(true)}
              className="bg-brand-primary text-white rounded-xl px-4 py-3 font-bold">
              {user ? "Sign in with another account" : "Sign in to continue"}
            </button>
          </section>
        )}
        {!loading && status?.enabled && status.authenticated && !confirmedBanner &&
          ((oauthRequestId && !status.pendingRequest) ||
            (approveActionToken && (!status.pendingApproval || status.pendingApproval.consumed))) && (
          <p role="alert">{oauthRequestId
            ? "This connection request expired or is unavailable. Return to ChatGPT and select Connect again."
            : "This approval is unavailable or already used. Request a new preview in ChatGPT."}</p>
        )}
        {!reviewing && status?.authenticated && (
          <p>To review new permissions, open ThreadsWorks Beta in ChatGPT and select Connect.</p>
        )}
        {/* Feature Flag Disclosure Banner */}
        {!loading && status && !status.enabled && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold text-amber-100">Gated Preview (Not Yet Live in Production):</strong>{" "}
              The ThreadsWorks remote MCP server is disabled in production by feature flag (<code>MCP_SERVER_ENABLED=false</code>) until live Preview and MCP Inspector verification completes.
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
            {error}
            {!status && <button type="button" className="ml-3 underline" onClick={() => void load()}>Retry</button>}
          </div>
        )}

        {confirmedBanner && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-300 font-semibold">
            {confirmedBanner}
          </div>
        )}

        {/* Independent User Action Confirmation Card (Scheduling / Cancellation) */}
        {status?.pendingApproval && !status.pendingApproval.consumed && (
          <section className="rounded-2xl border-2 border-brand-primary bg-bg-card p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-brand-primary" />
              <h2 className="text-base font-bold text-text-primary">
                Confirm Proposed {status.pendingApproval.action === "cancel_schedule" ? "Cancellation" : "Schedule"}
              </h2>
            </div>
            {status.pendingApproval.approvalPayload ? (
              <ScheduleReview payload={status.pendingApproval.approvalPayload} />
            ) : <p role="alert">Full details unavailable. Request a fresh preview.</p>}
            {Date.now() >= status.pendingApproval.expiresAtMs && <p role="alert">Approval expired. Request a new preview in ChatGPT.</p>}
            {status.pendingApproval.userConfirmed ? (
              <div className="text-xs font-bold text-emerald-400">
                Confirmed at {status.pendingApproval.confirmedAt}. You may return to ChatGPT to complete execution.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={confirmingAction || !status.pendingApproval.approvalPayload ||
                    Boolean(status.pendingApproval.approvalPayload?.conflicts?.length) || Date.now() >= status.pendingApproval.expiresAtMs}
                  onClick={handleConfirmApproval}
                  className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold disabled:opacity-50"
                >
                  {confirmingAction ? "Confirming..." : status.pendingApproval.action === "cancel_schedule"
                    ? "Confirm cancellation"
                    : `Approve schedule (${status.pendingApproval.approvalPayload?.posts?.length ?? 0})`}
                </button>
                <button
                  type="button"
                  onClick={() => window.location.replace("/connect")}
                  className="px-4 py-2 rounded-xl border border-border-primary text-xs font-semibold text-text-secondary"
                >
                  Reject / Cancel
                </button>
              </div>
            )}
          </section>
        )}

        {/* OAuth Explicit User Consent Card */}
        {status?.authenticated && status.pendingRequest && (
          <section className="rounded-2xl border-2 border-brand-primary bg-bg-card p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-brand-primary" />
              <h2 className="text-base font-bold text-text-primary">
                Authorize {status.pendingRequest.clientName} to Access Your ThreadsWorks Account
              </h2>
            </div>
            <p className="text-xs text-text-secondary">
              Review the permissions for {user?.email || "your signed-in account"}. To confirm scheduling inside ChatGPT, select schedule:native if offered. Leave it unchecked to confirm on ThreadsWorks. ChatGPT handles confirmation for native scheduling and cancellation. ThreadsWorks cannot verify each click.
            </p>
            {status.pendingRequest.scopes.includes("schedule:write") &&
              !status.pendingRequest.scopes.includes("schedule:native") && (
                <p role="status">This request only supports website confirmation. To approve in ChatGPT, refresh the app permissions in ChatGPT and reconnect.</p>
              )}
            <div className="space-y-2">
              {(status.pendingRequest.scopes as McpScope[]).map((scope) => (
                <label
                  key={scope}
                  className="flex items-start gap-2.5 rounded-xl border border-border-primary bg-bg-secondary/40 p-3 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(scope)}
                    disabled={scope === "schedule:native" && !selectedScopes.includes("schedule:write")}
                    onChange={(e) =>
                      setSelectedScopes((prev) =>
                        e.target.checked ? [...prev, scope] : prev.filter((s) => s !== scope && !(scope === "schedule:write" && s === "schedule:native"))
                      )
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-mono font-bold text-text-primary">{scope}</div>
                    <div className="text-text-secondary">{MCP_SCOPE_DESCRIPTIONS[scope]}</div>
                  </div>
                </label>
              ))}
            </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={approving || selectedScopes.length === 0}
                  onClick={handleApproveOAuth}
                  className="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold disabled:opacity-50"
                >
                  {approving ? "Authorizing..." : `Approve & Connect ${status.pendingRequest.clientName}`}
                </button>
                <button
                  type="button"
                  onClick={() => window.location.replace("/connect")}
                  className="px-4 py-2 rounded-xl border border-border-primary text-xs font-semibold text-text-secondary"
                >
                  Cancel
                </button>
              </div>
          </section>
        )}

        {!reviewing && <>
        {/* ChatGPT & Claude Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-brand-primary" />
                <h2 className="text-base font-bold text-text-primary">ChatGPT (Remote MCP)</h2>
              </div>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  activeConnections.length > 0
                    ? "bg-emerald-500/15 text-emerald-400"
                    : status?.enabled
                      ? "bg-brand-primary/15 text-brand-primary"
                      : "bg-bg-secondary text-text-muted"
                }`}
              >
                {activeConnections.length > 0
                  ? "Connected"
                  : status?.enabled
                    ? "Ready to Connect"
                    : "Gated Preview"}
              </span>
            </div>

            <div className="space-y-2 text-xs text-text-secondary">
              <div className="font-bold text-text-primary">MCP Server Endpoint</div>
              <div className="flex items-center gap-2 rounded-xl border border-border-primary bg-bg-secondary/50 px-3 py-2">
                <code className="flex-1 font-mono text-text-primary truncate">
                  {status?.endpoint || "https://threadsworks.com/mcp"}
                </code>
                <button
                  type="button"
                  onClick={copyEndpoint}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-primary"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <ol className="list-decimal pl-5 space-y-1 pt-1">
                <li>Open ChatGPT Settings → Connectors / Apps → Add Custom MCP Server.</li>
                <li>Enter <code>https://threadsworks.com/mcp</code> with OAuth authentication.</li>
                <li>Sign into ThreadsWorks and approve the scoped permissions.</li>
              </ol>
            </div>
          </section>

          <section className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-4 opacity-90">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-text-muted" />
                <h2 className="text-base font-bold text-text-primary">Claude (MCP)</h2>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-bg-secondary border border-border-primary text-text-muted">
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-text-secondary leading-relaxed">
              Built on the same standards-compliant Streamable HTTP MCP and OAuth 2.1 + PKCE architecture. Dedicated Claude connector onboarding and verification will follow Phase 1 ChatGPT rollout.
            </p>
          </section>
        </div>

        {/* Connected Accounts & Permissions Management */}
        <section className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-text-primary">Connected AI Assistants & Permissions</h2>
          {activeConnections.length === 0 ? (
            <p className="text-xs text-text-secondary">
              No active AI assistant connections yet. When connected, you can inspect granted scopes or disconnect instantly here.
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeConnections.map((conn) => (
                <div
                  key={conn.id}
                  className="rounded-xl border border-border-primary bg-bg-secondary/40 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      <span>{conn.clientName}</span>
                      <span className="text-text-muted font-mono">({conn.platform})</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {conn.scopes.map((s) => (
                        <span
                          key={s}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-bg-card border border-border-primary text-text-secondary"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDisconnect(conn.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 text-xs font-bold hover:bg-red-500/20"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Example Prompts */}
        <section className="rounded-2xl border border-border-primary bg-bg-card p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-text-primary">Example Prompts for ChatGPT</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {EXAMPLE_PROMPTS.map((p, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border-primary bg-bg-secondary/40 p-3 text-xs text-text-secondary"
              >
                "{p}"
              </div>
            ))}
          </div>
        </section>
        </>}
      </div>
    </div>
  );
}

export default ConnectIntegrationsPage;
