/**
 * ThreadsWorks MCP Rate Limiting & Sanitized Activity Audit Logger (Phase 2)
 *
 * Production implementations persist atomically to Firestore (`mcp_rate_limits`
 * and `mcp_activity_logs`) so limits and audit logs stay consistent across
 * multiple Cloud Run instances and survive restarts.
 */

import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { McpActivityLogEntry } from "../../shared/mcpTypes";

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface McpRateLimiter {
  check(key: string): Promise<RateLimitCheckResult>;
}

export interface McpActivityLogger {
  record(input: Omit<McpActivityLogEntry, "id" | "timestamp">): Promise<McpActivityLogEntry>;
  listForUser(uid: string, limit?: number): Promise<McpActivityLogEntry[]>;
}

function hashKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export class FirestoreMcpRateLimiter implements McpRateLimiter {
  constructor(
    private db: Firestore,
    private maxRequestsPerMinute = 60,
    private windowMs = 60_000,
    private namespace = "mcp"
  ) {}

  async check(key: string): Promise<RateLimitCheckResult> {
    const ref = this.db.collection(`${this.namespace}_rate_limits`).doc(hashKey(key));
    const now = Date.now();
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? (snap.data() as { timestamps?: number[] }) : {};
      const recent = (Array.isArray(data.timestamps) ? data.timestamps : []).filter(
        (ts) => typeof ts === "number" && now - ts < this.windowMs
      );
      if (recent.length >= this.maxRequestsPerMinute) {
        const oldest = recent[0] || now;
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000)),
        };
      }
      recent.push(now);
      tx.set(ref, {
        timestamps: recent,
        expiresAtMs: now + this.windowMs,
        updatedAt: new Date(now).toISOString(),
      });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequestsPerMinute - recent.length),
        retryAfterSeconds: 0,
      };
    });
  }
}

export class FirestoreMcpActivityLogger implements McpActivityLogger {
  constructor(private db: Firestore, private namespace = "mcp") {}

  async record(input: Omit<McpActivityLogEntry, "id" | "timestamp">): Promise<McpActivityLogEntry> {
    const entry: McpActivityLogEntry = {
      id: `act_${crypto.randomBytes(6).toString("hex")}`,
      uid: input.uid,
      clientId: input.clientId,
      toolName: input.toolName,
      status: input.status,
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      summary: String(input.summary || "").slice(0, 180),
      timestamp: new Date().toISOString(),
    };
    await this.db.collection(`${this.namespace}_activity_logs`).doc(entry.id).set(entry);
    return entry;
  }

  async listForUser(uid: string, limit = 30): Promise<McpActivityLogEntry[]> {
    const snap = await this.db
      .collection(`${this.namespace}_activity_logs`)
      .where("uid", "==", uid)
      .limit(Math.min(100, Math.max(1, limit)))
      .get();
    return snap.docs
      .map((d) => d.data() as McpActivityLogEntry)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, limit);
  }
}

/**
 * In-memory implementations strictly for isolated unit tests.
 */
export class InMemoryMcpRateLimiter implements McpRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private maxRequestsPerMinute = 60,
    private windowMs = 60_000
  ) {}

  async check(key: string): Promise<RateLimitCheckResult> {
    const now = Date.now();
    const recent = (this.buckets.get(key) || []).filter((ts) => now - ts < this.windowMs);
    if (recent.length >= this.maxRequestsPerMinute) {
      const oldest = recent[0] || now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((this.windowMs - (now - oldest)) / 1000)),
      };
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequestsPerMinute - recent.length),
      retryAfterSeconds: 0,
    };
  }
}

export class InMemoryMcpActivityLogger implements McpActivityLogger {
  private entries: McpActivityLogEntry[] = [];

  async record(input: Omit<McpActivityLogEntry, "id" | "timestamp">): Promise<McpActivityLogEntry> {
    const entry: McpActivityLogEntry = {
      id: `act_${crypto.randomBytes(6).toString("hex")}`,
      uid: input.uid,
      clientId: input.clientId,
      toolName: input.toolName,
      status: input.status,
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
      summary: String(input.summary || "").slice(0, 180),
      timestamp: new Date().toISOString(),
    };
    this.entries.unshift(entry);
    if (this.entries.length > 500) this.entries.length = 500;
    return entry;
  }

  async listForUser(uid: string, limit = 30): Promise<McpActivityLogEntry[]> {
    return this.entries.filter((e) => e.uid === uid).slice(0, limit);
  }
}
