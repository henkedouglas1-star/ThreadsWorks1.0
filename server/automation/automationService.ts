/**
 * ThreadsWorks Automation, Scoped API Keys & Signed Webhooks Service (Phase 2)
 *
 * Powers Zapier, Make, n8n, and custom REST integrations:
 * - Scoped API keys (SHA-256 hashed at rest; create, rotate, revoke)
 * - HMAC-SHA256 signed outbound webhooks (`X-ThreadsWorks-Signature`)
 * - Idempotency & duplicate prevention (`Idempotency-Key`)
 * - Execution history & bounded retry metadata
 * - Server-authoritative Pro / Bundle entitlement checks
 */

import crypto from "node:crypto";
import {
  type ApiKeyScope,
  type AutomationExecutionLog,
  type AutomationTriggerEvent,
  type ScopedApiKeyRecord,
  type WebhookSubscription,
  validateSafeExternalUrl,
} from "../../shared/automationSmartLinksCollabTypes";

export interface AutomationDraftOrScheduledPost {
  id: string;
  ownerUid: string;
  text: string;
  status: "draft" | "scheduled" | "published" | "canceled" | "failed";
  scheduledFor: string | null;
  smartLinkUrl?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export class AutomationStore {
  private keys = new Map<string, ScopedApiKeyRecord>();
  private webhooks = new Map<string, WebhookSubscription>();
  private logs: AutomationExecutionLog[] = [];
  private posts = new Map<string, AutomationDraftOrScheduledPost>();
  private idempotencyMap = new Map<string, any>();

  snapshot(uid: string) {
    return { keys: this.listKeys(uid), webhooks: this.listWebhooks(uid), logs: this.listLogs(uid) };
  }
  hydrate(data: ReturnType<AutomationStore["snapshot"]>) {
    for (const key of data.keys || []) this.saveKey(key);
    for (const wh of data.webhooks || []) this.saveWebhook(wh);
    this.logs = data.logs || [];
    return this;
  }

  saveKey(rec: ScopedApiKeyRecord) {
    this.keys.set(rec.id, rec);
    return rec;
  }
  getKey(id: string) {
    return this.keys.get(id) || null;
  }
  listKeys(uid: string) {
    return Array.from(this.keys.values()).filter((k) => k.ownerUid === uid);
  }
  findKeyByHash(hash: string) {
    for (const k of this.keys.values()) {
      if (k.keyHash === hash && !k.revoked) return k;
    }
    return null;
  }

  saveWebhook(wh: WebhookSubscription) {
    this.webhooks.set(wh.id, wh);
    return wh;
  }
  listWebhooks(uid: string) {
    return Array.from(this.webhooks.values()).filter((w) => w.ownerUid === uid);
  }
  deleteWebhook(uid: string, id: string) {
    const wh = this.webhooks.get(id);
    if (!wh || wh.ownerUid !== uid) return false;
    this.webhooks.delete(id);
    return true;
  }

  appendLog(log: AutomationExecutionLog) {
    this.logs.unshift(log);
    if (this.logs.length > 500) this.logs.length = 500;
    return log;
  }
  listLogs(uid: string) {
    return this.logs.filter((l) => l.ownerUid === uid).slice(0, 50);
  }

  savePost(p: AutomationDraftOrScheduledPost) {
    this.posts.set(p.id, p);
    return p;
  }
  getPost(id: string) {
    return this.posts.get(id) || null;
  }
  listPosts(uid: string) {
    return Array.from(this.posts.values()).filter((p) => p.ownerUid === uid);
  }

  getIdempotent(scopeKey: string) {
    return this.idempotencyMap.get(scopeKey);
  }
  setIdempotent(scopeKey: string, value: any) {
    this.idempotencyMap.set(scopeKey, value);
  }
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function createScopedApiKey(
  store: AutomationStore,
  ownerUid: string,
  name: string,
  scopes: ApiKeyScope[]
): { record: ScopedApiKeyRecord; plaintextKey: string } {
  if (store.listKeys(ownerUid).length >= 100) throw new Error("API key limit reached.");
  const allowed = new Set(["drafts:write", "posts:schedule", "posts:read", "smart_links:write"]);
  if (!Array.isArray(scopes) || scopes.some(scope => !allowed.has(scope))) throw new Error("Unsupported API key scope.");
  const rawSecret = `tw_live_${crypto.randomBytes(24).toString("base64url")}`;
  const record: ScopedApiKeyRecord = {
    id: `key_${crypto.randomBytes(6).toString("hex")}`,
    ownerUid,
    name: String(name || "Zapier / Automation Key").trim().slice(0, 80),
    keyPrefix: rawSecret.slice(0, 14),
    keyHash: hashApiKey(rawSecret),
    scopes: scopes.length > 0 ? scopes : ["drafts:write", "posts:schedule", "posts:read", "smart_links:write"],
    revoked: false,
    lastUsedAt: null,
    createdAt: new Date().toISOString(),
  };
  store.saveKey(record);
  return { record, plaintextKey: rawSecret };
}

export function rotateScopedApiKey(
  store: AutomationStore,
  ownerUid: string,
  keyId: string
): { record: ScopedApiKeyRecord; plaintextKey: string } | null {
  const existing = store.getKey(keyId);
  if (!existing || existing.ownerUid !== ownerUid || existing.revoked) return null;
  store.saveKey({ ...existing, revoked: true });
  return createScopedApiKey(store, ownerUid, existing.name, existing.scopes);
}

export function revokeScopedApiKey(
  store: AutomationStore,
  ownerUid: string,
  keyId: string
): boolean {
  const existing = store.getKey(keyId);
  if (!existing || existing.ownerUid !== ownerUid) return false;
  store.saveKey({ ...existing, revoked: true });
  return true;
}

export function verifyScopedApiKey(
  store: AutomationStore,
  rawKey: string,
  requiredScope?: ApiKeyScope
): { ok: boolean; record?: ScopedApiKeyRecord; statusCode?: number; error?: string } {
  const clean = String(rawKey || "").trim();
  if (!clean.startsWith("tw_live_")) {
    return { ok: false, statusCode: 401, error: "Invalid ThreadsWorks API key format." };
  }
  const found = store.findKeyByHash(hashApiKey(clean));
  if (!found) {
    return { ok: false, statusCode: 401, error: "API key is invalid or revoked." };
  }
  if (requiredScope && !found.scopes.includes(requiredScope)) {
    return { ok: false, statusCode: 403, error: `API key missing required scope: ${requiredScope}` };
  }
  found.lastUsedAt = new Date().toISOString();
  store.saveKey(found);
  return { ok: true, record: found };
}

/**
 * Computes HMAC-SHA256 webhook signature (`v1=<hex>`) over `${timestamp}.${payload}`.
 */
export function signWebhookPayload(
  signingSecret: string,
  timestamp: string,
  payloadJson: string
): string {
  const hmac = crypto
    .createHmac("sha256", signingSecret)
    .update(`${timestamp}.${payloadJson}`)
    .digest("hex");
  return `v1=${hmac}`;
}

export function verifyWebhookSignature(
  signingSecret: string,
  timestamp: string,
  payloadJson: string,
  signatureHeader: string
): boolean {
  const expected = signWebhookPayload(signingSecret, timestamp, payloadJson);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signatureHeader || ""));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function registerWebhookSubscription(
  store: AutomationStore,
  ownerUid: string,
  input: {
    targetUrl: string;
    events: AutomationTriggerEvent[];
    platformHint?: WebhookSubscription["platformHint"];
  }
): WebhookSubscription {
  if (store.listWebhooks(ownerUid).length >= 10) throw new Error("Webhook subscription limit reached.");
  const check = validateSafeExternalUrl(input.targetUrl);
  if (!check.ok) throw new Error(check.error);
  if (!isApprovedWebhookDestination(check.url)) throw new Error("Webhook destinations currently require an HTTPS Zapier or Make hook.");
  const events = Array.isArray(input.events) && input.events.length > 0 ? Array.from(new Set(input.events)) : ["post.scheduled" as const];
  if (events.some(e => !["draft.created", "post.scheduled", "smart_link.created"].includes(e))) throw new Error("Unsupported webhook event.");
  const wh: WebhookSubscription = {
    id: `wh_${crypto.randomBytes(6).toString("hex")}`,
    ownerUid,
    targetUrl: check.url,
    events,
    signingSecret: `whsec_tw_${crypto.randomBytes(20).toString("hex")}`,
    active: true,
    platformHint: input.platformHint || "zapier",
    createdAt: new Date().toISOString(),
  };
  return store.saveWebhook(wh);
}

/**
 * Prepares signed outbound webhook deliveries for all active subscriptions
 * listening to `event` and logs execution history.
 */
// Restrict initial outbound delivery to provider-controlled hook domains. Custom/n8n
// targets remain disabled until a DNS-pinned, public-address-only transport is available.
export function isApprovedWebhookDestination(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (url.hostname === "hooks.zapier.com" || /^hook(?:\.[a-z0-9-]+)?\.make\.com$/.test(url.hostname));
  } catch { return false; }
}
export async function emitAutomationTrigger(
  store: AutomationStore,
  ownerUid: string,
  event: AutomationTriggerEvent,
  data: Record<string, any>,
  options?: { deliverHttp?: boolean }
): Promise<Array<{ webhookId: string; signature: string; timestamp: string; status: string }>> {
  const subs = store
    .listWebhooks(ownerUid)
    .filter((w) => w.active && w.events.includes(event));

  const results: Array<{ webhookId: string; signature: string; timestamp: string; status: string }> = [];
  for (const wh of subs) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const payloadJson = JSON.stringify({ event, timestamp, data });
    const signature = signWebhookPayload(wh.signingSecret, timestamp, payloadJson);
    let status: "succeeded" | "failed" = "failed";
    let httpStatus = 0;

    if (options?.deliverHttp && isApprovedWebhookDestination(wh.targetUrl)) {
      try {
        const res = await fetch(wh.targetUrl, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            "X-ThreadsWorks-Event": event,
            "X-ThreadsWorks-Timestamp": timestamp,
            "X-ThreadsWorks-Signature": signature,
          },
          body: payloadJson,
          signal: AbortSignal.timeout(5000),
        });
        httpStatus = res.status;
        status = res.ok ? "succeeded" : "failed";
      } catch {
        status = "failed";
        httpStatus = 0;
      }
    }

    store.appendLog({
      id: `log_${crypto.randomBytes(6).toString("hex")}`,
      ownerUid,
      kind: "webhook_delivery",
      eventOrAction: event,
      status,
      httpStatus,
      attempts: 1,
      summary: `Webhook ${wh.id} (${wh.platformHint}) -> ${status}`,
      createdAt: new Date().toISOString(),
    });
    results.push({ webhookId: wh.id, signature, timestamp, status });
  }
  return results;
}
