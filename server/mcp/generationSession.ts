import { createHash, randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { getCurrentMonthPeriodKey, isUserPro, reserveGenerationInTransaction, writeGenerationUsage } from "../generationLimitService";
import type { McpGeneratedPostItem } from "./mcpDataAdapter";

export class WritingError extends Error {}
export const GENERATION_LIMIT = 50;
const PAGE = 7;
const LEASE_MS = 120_000; // Match shared generation_usage orphan expiry.
export interface WritingRequest {
  campaign?: boolean;
  reply?: boolean;
  topic: string;
  count: number;
  tone?: string;
  email?: string;
  idempotencyKey?: string;
  offset?: number;
  source?: { id: string; parts: string[]; goal: string };
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fingerprint = (s: string) => digest(s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase());

/** Each call does at most one page. A lost response can be replayed even after
 * later pages finish. Never run the provider in a Firestore transaction. */
export async function generatePage(
  db: Firestore, namespace: string, uid: string, input: WritingRequest,
  write: (size: number, avoid: string[], partition: string) => Promise<{
    posts: McpGeneratedPostItem[]; creatorContextApplied: boolean;
  }>
) {
  const { topic, tone, count, source, email, offset = 0 } = input;
  if (!uid || uid === "anonymous" || !Number.isInteger(count) || count < 1 || count > GENERATION_LIMIT ||
      !Number.isInteger(offset) || offset < 0 || offset >= count || offset % PAGE !== 0) {
    throw new WritingError("Use 1–50 posts and the returned nextOffset.");
  }
  const payload = digest([topic, tone || "", count, source || null]);
  const key = digest([uid, input.idempotencyKey || payload]);
  const sessions = db.collection(namespace + "_generation");
  const ref = sessions.doc(key);
  const page = sessions.doc(key + "_" + offset);
  const size = Math.min(PAGE, count - offset);
  const lease = randomUUID();
  const pro = await isUserPro(db, uid, email, true, true);
  const period = getCurrentMonthPeriodKey();
  const start = await db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data();
    if (state && (state.uid !== uid || state.payload !== payload)) {
      throw new WritingError("Request or source changed. Review it and use a new idempotencyKey.");
    }
    if (offset < (state?.completed || 0)) {
      const saved = (await tx.get(page)).data();
      if (!saved || saved.uid !== uid) throw new WritingError("Generation receipt unavailable.");
      return { saved: saved.result };
    }
    if (offset !== (state?.completed || 0)) throw new WritingError("Resume at the last returned nextOffset.");
    if (state?.expires > Date.now()) throw new WritingError("Page in progress. Retry the same request in 15 seconds.");
    if (!pro) {
      const grant = await reserveGenerationInTransaction(db, tx, uid, period, size, lease, count - offset);
      if (!grant.allowed) throw new WritingError("Monthly allowance insufficient. " + grant.remaining + " available. Request fewer posts or import your own drafts.");
    }
    const avoid: string[] = state?.avoid || [];
    const seen: string[] = state?.seen || [];
    tx.set(ref, { uid, payload, completed: offset, lease, expires: Date.now() + LEASE_MS, avoid, seen });
    return { avoid, seen };
  });
  if ("saved" in start) return { ...start.saved, deduplicated: true, chargedThisCall: 0 };

  const settle = async (output?: Awaited<ReturnType<typeof write>>) => db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data();
    if (state?.lease !== lease || state.uid !== uid) throw new WritingError("Page changed. Replay the same request.");
    let remaining: number | null = null;
    if (!pro) {
      const usage = db.collection("generation_usage").doc(uid);
      const row = (await tx.get(usage)).data();
      if (row?.period !== period || row.inFlight < size || Date.now() >= state.expires) {
        throw new WritingError("Allowance reservation expired. Retry the same page in two minutes.");
      }
      if (output) {
        remaining = writeGenerationUsage(db, tx, uid, period, row.count, row.inFlight, size).remaining;
      } else {
        tx.update(usage, { inFlight: row.inFlight - size });
      }
    }
    if (!output) {
      tx.update(ref, { lease: null, expires: 0 });
      return;
    }
    const completed = offset + size;
    const result = {
      ...output, remainingGenerations: remaining, completed, requested: count,
      status: completed === count ? "complete" : "continue",
      nextOffset: completed === count ? null : completed,
      origin: source ? "hybrid" : "threadsworks", sourceDraftId: source?.id || null,
      chargedThisCall: pro ? 0 : size, deduplicated: false
    };
    tx.set(page, { uid, result, createdAt: new Date().toISOString() });
    tx.set(ref, {
      uid, payload, completed,
      seen: [...start.seen, ...output.posts.map(p => fingerprint(p.text))],
      avoid: [...start.avoid, ...output.posts.map(p => p.text.slice(0, 70))]
    });
    return result;
  });

  let output: Awaited<ReturnType<typeof write>>;
  const started = Date.now();
  try {
    output = await write(size, start.avoid, key + "_" + offset);
    const seen = new Set(start.seen);
    if (source) seen.add(fingerprint(source.parts[0]));
    if (output.posts.length !== size || output.posts.some(p => {
      const hash = fingerprint(p.text);
      if (!p.text.trim() || seen.has(hash)) return true;
      seen.add(hash);
      return false;
    })) throw new WritingError("Incomplete or repeated output. Retry the same page.");
  } catch (error: any) {
    await settle();
    const timedOut = ["ETIMEDOUT", "DEADLINE_EXCEEDED"].includes(error?.code);
    console.warn("[MCP_GENERATION]", { trace: lease, offset, size, elapsedMs: Date.now() - started, timedOut });
    if (error instanceof WritingError) throw error;
    throw new WritingError((timedOut ? "Generation timed out." : "Generation failed.") +
      " Retry offset " + offset + " with the same inputs. This page was not charged. Reference " + lease);
  }
  // An ambiguous commit must be replayed, never compensated a second time.
  return settle(output);
}
