/**
 * ThreadsWorks MCP Rate Limiting & Sanitized Activity Audit Logger
 */

import crypto from "node:crypto";
import type { McpActivityLogEntry } from "../../shared/mcpTypes";

export class McpRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private maxRequestsPerMinute = 60,
    private windowMs = 60_000
  ) {}

  check(key: string): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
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

export class McpActivityLogger {
  private entries: McpActivityLogEntry[] = [];

  record(input: Omit<McpActivityLogEntry, "id" | "timestamp">): McpActivityLogEntry {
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

  listForUser(uid: string, limit = 30): McpActivityLogEntry[] {
    return this.entries.filter((e) => e.uid === uid).slice(0, limit);
  }
}
