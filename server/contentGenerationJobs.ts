import crypto from "crypto";
import type { Firestore } from "firebase-admin/firestore";

export type ContentGenerationJobStatus =
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface ContentGenerationJobProgress {
  stage: string;
  completedCount: number;
  requestedCount: number;
  currentChunk: number;
  totalChunks: number;
  updatedAt: number;
}

export interface ContentGenerationJobFailure {
  httpStatus: number;
  error: string;
  errorCode: string;
  retryable: boolean;
  message: string;
  failedDrafts?: unknown[];
  validDraftCount?: number;
  requestedCount?: number;
  diagnostics?: Record<string, unknown>;
}

export type ContentGenerationStepMode = "durable_chunked" | "background";

export interface ContentGenerationStageTimings {
  waveCount: number;
  parallelWaves: number;
  contextCacheHits: number;
  resolveContextMs: number;
  writerMs: number;
  reviewMs: number;
  repairMs: number;
  checkpointMs: number;
}

export interface ContentGenerationAutoSchedulePreference {
  enabled: boolean;
  timeZone: string;
  dateKey?: string;
  intervalMinutes?: number;
  startHour?: number;
  endHour?: number;
  allowAdditionalDays?: boolean;
}

export interface ContentGenerationExecutionState {
  stepMode: "durable_chunked";
  /** Server-selected provider pinned at job creation; legacy jobs default to Gemini. */
  writingProvider?: "gemini" | "openai";
  body: Record<string, unknown>;
  activeUserId: string;
  effectiveTabId?: string | null;
  limitGuardMs: number;
  limitHandle: string | null;
  postCount: number;
  chunkSize: number;
  chunkCount: number;
  nextOffset: number;
  randomSeed: number;
  acceptedDrafts: any[];
  failedSlots: Array<{ slotNumber: number; reasons: string[]; errorCode: string }>;
  modelCallCount: number;
  repairAttempts: number;
  replacementAttempts: number;
  completedChunks: number;
  leaseOwner: string | null;
  leaseExpiresAt: number;
  stageTimings?: ContentGenerationStageTimings;
  autoSchedule?: ContentGenerationAutoSchedulePreference | null;
  quotaCommitted?: boolean;
  autoScheduleAttempts?: number;
}

export interface ContentGenerationJobRecord {
  jobId: string;
  requestId: string;
  idempotencyKey: string | null;
  ownerUserId: string;
  accessToken: string | null;
  accessTokenHash: string;
  status: ContentGenerationJobStatus;
  stepMode: ContentGenerationStepMode;
  category: string;
  requestedCount: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  progress: ContentGenerationJobProgress;
  partialPosts: unknown[];
  result: Record<string, unknown> | null;
  failure: ContentGenerationJobFailure | null;
  abortController: AbortController;
  limitHandle: string | null;
  executionState: ContentGenerationExecutionState | null;
}

export interface ContentGenerationJobPublicResponse {
  jobId: string;
  requestId: string;
  idempotencyKey?: string;
  status: ContentGenerationJobStatus;
  stepMode?: ContentGenerationStepMode;
  category: string;
  requestedCount: number;
  progress: ContentGenerationJobProgress;
  partialPosts?: unknown[];
  elapsedMs: number;
  inProgress?: boolean;
  result?: Record<string, unknown>;
  httpStatus?: number;
  error?: string;
  errorCode?: string;
  retryable?: boolean;
  message?: string;
  failedDrafts?: unknown[];
  validDraftCount?: number;
  diagnostics?: Record<string, unknown>;
}

export interface CreateContentGenerationJobParams {
  requestId: string;
  ownerUserId: string;
  category: string;
  requestedCount: number;
  idempotencyKey?: string | null;
  limitHandle?: string | null;
  stepMode?: ContentGenerationStepMode;
  totalChunks?: number;
  executionState?: ContentGenerationExecutionState | null;
}

export type CreateContentGenerationJobResult =
  | { ok: true; job: ContentGenerationJobRecord; deduplicated: boolean }
  | { ok: false; reason: "TOO_MANY_CONCURRENT_JOBS" };

export type AcquireAdvanceLeaseResult =
  | { acquired: true; job: ContentGenerationJobRecord }
  | { acquired: false; reason: "not_found" | "not_running" | "already_leased" | "not_chunked"; job: ContentGenerationJobRecord | null };

export interface JobAccessAuthContext {
  jobToken?: string | null;
  verifiedUid?: string | null;
}

export interface ContentGenerationJobStoreOptions {
  finishedJobTtlMs?: number;
  runningJobMaxAgeMs?: number;
  maxActivePerUser?: number;
  maxTotalJobs?: number;
  enableCleanupTimer?: boolean;
  firestoreDb?: Firestore | null;
  onJobExpired?: (job: ContentGenerationJobRecord, limitHandle: string | null) => void;
}

const JOB_ID_PATTERN = /^job_[a-zA-Z0-9_-]{8,64}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_.:-]{6,128}$/;
const FIRESTORE_COLLECTION = "generation_jobs";
const FIRESTORE_OP_TIMEOUT_MS = 2500;

export function isValidJobId(jobId: unknown): jobId is string {
  return typeof jobId === "string" && JOB_ID_PATTERN.test(jobId);
}

export function normalizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !IDEMPOTENCY_KEY_PATTERN.test(trimmed)) return null;
  return trimmed;
}

function hashAccessToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function constantTimeHexMatch(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, "utf8");
  const b = Buffer.from(bHex, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined || value === null) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

async function withBoundedTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class ContentGenerationJobStore {
  private readonly jobs = new Map<string, ContentGenerationJobRecord>();
  private readonly idempotencyIndex = new Map<string, string>();
  private readonly localActiveLeases = new Set<string>();
  private readonly finishedJobTtlMs: number;
  private readonly runningJobMaxAgeMs: number;
  private readonly maxActivePerUser: number;
  private readonly maxTotalJobs: number;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private firestoreDb: Firestore | null = null;
  private onJobExpired: ((job: ContentGenerationJobRecord, limitHandle: string | null) => void) | null = null;

  constructor(options: ContentGenerationJobStoreOptions = {}) {
    this.finishedJobTtlMs = options.finishedJobTtlMs ?? 30 * 60 * 1000;
    this.runningJobMaxAgeMs = options.runningJobMaxAgeMs ?? 10 * 60 * 1000;
    this.maxActivePerUser = options.maxActivePerUser ?? 5;
    this.maxTotalJobs = options.maxTotalJobs ?? 500;
    this.firestoreDb = options.firestoreDb ?? null;
    this.onJobExpired = options.onJobExpired ?? null;

    if (options.enableCleanupTimer !== false) {
      this.cleanupTimer = setInterval(() => {
        this.pruneExpired();
      }, 2 * 60 * 1000);
      if (typeof this.cleanupTimer.unref === "function") {
        this.cleanupTimer.unref();
      }
    }
  }

  attachFirestore(db: Firestore | null): void {
    this.firestoreDb = db;
  }

  setOnJobExpired(handler: ((job: ContentGenerationJobRecord, limitHandle: string | null) => void) | null): void {
    this.onJobExpired = handler;
  }

  private getIdempotencyCompositeKey(ownerUserId: string, idempotencyKey: string): string {
    return `${ownerUserId}::${idempotencyKey}`;
  }

  private isJobReusableForIdempotency(job: ContentGenerationJobRecord, now: number): boolean {
    if (job.status === "running") {
      return now - job.createdAt <= this.runningJobMaxAgeMs;
    }
    if (job.status === "completed") {
      return job.completedAt === null || now - job.completedAt <= this.finishedJobTtlMs;
    }
    return false;
  }

  async findByIdempotencyKey(
    ownerUserId: string,
    rawIdempotencyKey?: string | null
  ): Promise<ContentGenerationJobRecord | null> {
    const idempotencyKey = normalizeIdempotencyKey(rawIdempotencyKey);
    if (!idempotencyKey) return null;
    const ownerKey = (ownerUserId || "anonymous").trim() || "anonymous";
    const now = Date.now();
    this.pruneExpired(now);

    const composite = this.getIdempotencyCompositeKey(ownerKey, idempotencyKey);
    const existingId = this.idempotencyIndex.get(composite);
    if (existingId) {
      const existing = this.jobs.get(existingId);
      if (existing && this.isJobReusableForIdempotency(existing, now)) {
        return existing;
      }
      this.idempotencyIndex.delete(composite);
    }

    // Check Firestore for cross-instance or post-restart deduplication
    if (this.firestoreDb && ownerKey !== "anonymous") {
      try {
        const snap = await withBoundedTimeout(
          this.firestoreDb
            .collection(FIRESTORE_COLLECTION)
            .where("userId", "==", ownerKey)
            .where("idempotencyKey", "==", idempotencyKey)
            .limit(3)
            .get(),
          FIRESTORE_OP_TIMEOUT_MS,
          null
        );
        if (snap && !snap.empty) {
          for (const doc of snap.docs) {
            const hydrated = this.hydrateFromFirestoreDoc(doc.id, doc.data());
            if (hydrated && this.isJobReusableForIdempotency(hydrated, now)) {
              this.jobs.set(hydrated.jobId, hydrated);
              this.idempotencyIndex.set(composite, hydrated.jobId);
              return hydrated;
            }
          }
        }
      } catch (err: any) {
        console.warn("[CONTENT_JOBS] Idempotency Firestore lookup warning:", err?.message || err);
      }
    }

    return null;
  }

  createJob(params: CreateContentGenerationJobParams): CreateContentGenerationJobResult {
    const now = Date.now();
    this.pruneExpired(now);

    const ownerKey = (params.ownerUserId || "anonymous").trim() || "anonymous";
    const idempotencyKey = normalizeIdempotencyKey(params.idempotencyKey);

    if (idempotencyKey) {
      const composite = this.getIdempotencyCompositeKey(ownerKey, idempotencyKey);
      const existingId = this.idempotencyIndex.get(composite);
      if (existingId) {
        const existing = this.jobs.get(existingId);
        if (existing && this.isJobReusableForIdempotency(existing, now)) {
          return { ok: true, job: existing, deduplicated: true };
        }
      }
    }

    let activeForUser = 0;
    for (const existing of this.jobs.values()) {
      if (existing.ownerUserId === ownerKey && existing.status === "running") {
        activeForUser++;
      }
    }
    if (activeForUser >= this.maxActivePerUser) {
      return { ok: false, reason: "TOO_MANY_CONCURRENT_JOBS" };
    }

    if (this.jobs.size >= this.maxTotalJobs) {
      this.evictOldestFinished();
    }

    const jobId = `job_${now}_${crypto.randomBytes(6).toString("hex")}`;
    const accessToken = crypto.randomBytes(24).toString("hex");
    const accessTokenHash = hashAccessToken(accessToken);
    const requestedCount = Math.max(1, Math.floor(params.requestedCount || 1));

    const stepMode: ContentGenerationStepMode =
      params.stepMode ?? (params.executionState ? "durable_chunked" : "background");
    const totalChunks = Math.max(
      1,
      Math.floor(params.totalChunks || params.executionState?.chunkCount || 1)
    );

    const job: ContentGenerationJobRecord = {
      jobId,
      requestId: params.requestId,
      idempotencyKey,
      ownerUserId: ownerKey,
      accessToken,
      accessTokenHash,
      status: "running",
      stepMode,
      category: params.category || "auto",
      requestedCount,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      progress: {
        stage: "queued",
        completedCount: 0,
        requestedCount,
        currentChunk: 0,
        totalChunks,
        updatedAt: now,
      },
      partialPosts: [],
      result: null,
      failure: null,
      abortController: new AbortController(),
      limitHandle: params.limitHandle || null,
      executionState: params.executionState ?? null,
    };

    this.jobs.set(jobId, job);
    if (idempotencyKey) {
      this.idempotencyIndex.set(
        this.getIdempotencyCompositeKey(ownerKey, idempotencyKey),
        jobId
      );
    }

    // Fire-and-forget initial persistence for sync callers; durable callers await persistJobNow(jobId).
    void this.persistJobSnapshot(job);

    return { ok: true, job, deduplicated: false };
  }

  async persistJobNow(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) return;
    await this.persistJobSnapshot(job);
  }

  getJob(jobId: string): ContentGenerationJobRecord | null {
    if (!isValidJobId(jobId)) return null;
    const job = this.jobs.get(jobId);
    if (!job) return null;

    const now = Date.now();
    if (job.completedAt !== null && now - job.completedAt > this.finishedJobTtlMs) {
      this.deleteJobFromMemory(jobId);
      return null;
    }
    return job;
  }

  async getJobAsync(
    jobId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<ContentGenerationJobRecord | null> {
    const inMem = this.getJob(jobId);
    // Fix multi-instance Cloud Run split-brain: if this instance is NOT actively executing
    // a lease for a running job (or caller asks for forceRefresh), read fresh state from Firestore
    // so polls/advances never get stuck on a stale in-memory "running" copy.
    const shouldRefreshFromFirestore =
      Boolean(this.firestoreDb) &&
      isValidJobId(jobId) &&
      (!inMem ||
        options?.forceRefresh === true ||
        (inMem.status === "running" &&
          inMem.ownerUserId !== "anonymous" &&
          !this.localActiveLeases.has(jobId)));

    if (!shouldRefreshFromFirestore) {
      return inMem;
    }

    try {
      const snap = await withBoundedTimeout(
        this.firestoreDb!.collection(FIRESTORE_COLLECTION).doc(jobId).get(),
        FIRESTORE_OP_TIMEOUT_MS,
        null
      );
      if (!snap || !snap.exists) {
        return inMem;
      }
      const hydrated = this.hydrateFromFirestoreDoc(snap.id, snap.data());
      if (!hydrated) return inMem;

      const now = Date.now();
      if (hydrated.completedAt !== null && now - hydrated.completedAt > this.finishedJobTtlMs) {
        this.deleteJobFromMemory(jobId);
        return null;
      }
      // Preserve plaintext accessToken & active abortController if already in memory on this instance
      if (inMem) {
        if (inMem.accessToken) hydrated.accessToken = inMem.accessToken;
        hydrated.abortController = inMem.abortController;
        if (!hydrated.limitHandle && inMem.limitHandle && hydrated.status === "running") {
          hydrated.limitHandle = inMem.limitHandle;
        }
      }
      this.jobs.set(hydrated.jobId, hydrated);
      if (hydrated.idempotencyKey) {
        this.idempotencyIndex.set(
          this.getIdempotencyCompositeKey(hydrated.ownerUserId, hydrated.idempotencyKey),
          hydrated.jobId
        );
      }
      return hydrated;
    } catch (err: any) {
      console.warn(`[CONTENT_JOBS] Firestore getJobAsync warning for ${jobId}:`, err?.message || err);
      return inMem;
    }
  }

  async acquireAdvanceLease(
    jobId: string,
    leaseOwner: string,
    leaseTtlMs: number = 90_000
  ): Promise<AcquireAdvanceLeaseResult> {
    if (!isValidJobId(jobId)) {
      return { acquired: false, reason: "not_found", job: null };
    }
    const now = Date.now();

    if (this.firestoreDb) {
      const existing = await this.getJobAsync(jobId, { forceRefresh: true });
      if (!existing) {
        return { acquired: false, reason: "not_found", job: null };
      }
      if (existing.ownerUserId !== "anonymous") {
        const docRef = this.firestoreDb.collection(FIRESTORE_COLLECTION).doc(jobId);
        try {
          const txResult = await withBoundedTimeout(
            this.firestoreDb.runTransaction(async (tx) => {
              const snap = await tx.get(docRef);
              if (!snap.exists) {
                return { acquired: false as const, reason: "not_found" as const, data: null };
              }
              const data = snap.data() as Record<string, any>;
              if (data.status !== "running") {
                return { acquired: false as const, reason: "not_running" as const, data };
              }
              const execState = data.executionState as ContentGenerationExecutionState | undefined;
              if (!execState || execState.stepMode !== "durable_chunked") {
                return { acquired: false as const, reason: "not_chunked" as const, data };
              }
              const activeLeaseOwner = execState.leaseOwner;
              const activeLeaseExpiresAt = Number(execState.leaseExpiresAt || 0);
              if (activeLeaseOwner && activeLeaseOwner !== leaseOwner && activeLeaseExpiresAt > now) {
                return { acquired: false as const, reason: "already_leased" as const, data };
              }
              const nextExecState: ContentGenerationExecutionState = {
                ...execState,
                leaseOwner,
                leaseExpiresAt: now + leaseTtlMs,
              };
              const nextDoc = stripUndefinedDeep({
                ...data,
                updatedAt: now,
                executionState: nextExecState,
              });
              tx.set(docRef, nextDoc, { merge: true });
              return { acquired: true as const, reason: null, data: nextDoc };
            }),
            FIRESTORE_OP_TIMEOUT_MS,
            null
          );

          if (txResult) {
            const hydrated = txResult.data ? this.hydrateFromFirestoreDoc(jobId, txResult.data) : null;
            if (hydrated) {
              if (existing.accessToken) hydrated.accessToken = existing.accessToken;
              hydrated.abortController = existing.abortController;
              this.jobs.set(jobId, hydrated);
            }
            if (!txResult.acquired) {
              return { acquired: false, reason: txResult.reason, job: hydrated || existing };
            }
            this.localActiveLeases.add(jobId);
            return { acquired: true, job: hydrated || existing };
          }
        } catch (err: any) {
          console.warn(`[CONTENT_JOBS] Transactional lease acquire fallback for ${jobId}:`, err?.message || err);
        }
      }
    }

    // In-memory / offline / anonymous fallback
    const job = this.getJob(jobId);
    if (!job) {
      return { acquired: false, reason: "not_found", job: null };
    }
    if (job.status !== "running") {
      return { acquired: false, reason: "not_running", job };
    }
    if (!job.executionState || job.executionState.stepMode !== "durable_chunked") {
      return { acquired: false, reason: "not_chunked", job };
    }
    if (
      job.executionState.leaseOwner &&
      job.executionState.leaseOwner !== leaseOwner &&
      job.executionState.leaseExpiresAt > now
    ) {
      return { acquired: false, reason: "already_leased", job };
    }
    job.executionState.leaseOwner = leaseOwner;
    job.executionState.leaseExpiresAt = now + leaseTtlMs;
    job.updatedAt = now;
    this.localActiveLeases.add(jobId);
    return { acquired: true, job };
  }

  async checkpointAdvanceStep(
    jobId: string,
    leaseOwner: string,
    update: {
      nextOffset: number;
      acceptedDrafts: any[];
      failedSlots: Array<{ slotNumber: number; reasons: string[]; errorCode: string }>;
      partialPosts: unknown[];
      completedChunks: number;
      modelCallCount: number;
      repairAttempts: number;
      replacementAttempts: number;
      stage: string;
      currentChunk: number;
      totalChunks: number;
      stageTimings?: ContentGenerationStageTimings;
    }
  ): Promise<ContentGenerationJobRecord | null> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running" || !job.executionState) {
      this.localActiveLeases.delete(jobId);
      return job || null;
    }
    const now = Date.now();
    job.updatedAt = now;
    job.partialPosts = [...update.partialPosts];
    job.progress = {
      stage: update.stage,
      completedCount: update.acceptedDrafts.length,
      requestedCount: job.requestedCount,
      currentChunk: update.currentChunk,
      totalChunks: update.totalChunks,
      updatedAt: now,
    };
    job.executionState = {
      ...job.executionState,
      nextOffset: update.nextOffset,
      acceptedDrafts: [...update.acceptedDrafts],
      failedSlots: [...update.failedSlots],
      completedChunks: update.completedChunks,
      modelCallCount: update.modelCallCount,
      repairAttempts: update.repairAttempts,
      replacementAttempts: update.replacementAttempts,
      ...(update.stageTimings ? { stageTimings: { ...update.stageTimings } } : {}),
      leaseOwner: job.executionState.leaseOwner === leaseOwner ? null : job.executionState.leaseOwner,
      leaseExpiresAt: job.executionState.leaseOwner === leaseOwner ? 0 : job.executionState.leaseExpiresAt,
    };
    this.localActiveLeases.delete(jobId);
    await this.persistJobSnapshot(job);
    return job;
  }

  /**
   * Durably persists finalization/scheduling checkpoints to Firestore while optionally
   * keeping the active lease held so interrupted finalization or scheduling resumes
   * directly at scheduling with zero repeated AI calls and zero duplicate quota charges.
   */
  async checkpointFinalizationProgress(
    jobId: string,
    leaseOwner: string,
    update: {
      nextOffset?: number;
      acceptedDrafts?: any[];
      failedSlots?: Array<{ slotNumber: number; reasons: string[]; errorCode: string }>;
      partialPosts?: unknown[];
      completedChunks?: number;
      modelCallCount?: number;
      repairAttempts?: number;
      replacementAttempts?: number;
      stage?: string;
      currentChunk?: number;
      totalChunks?: number;
      stageTimings?: ContentGenerationStageTimings;
      quotaCommitted?: boolean;
      autoScheduleAttempts?: number;
      releaseLease?: boolean;
    }
  ): Promise<ContentGenerationJobRecord | null> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running" || !job.executionState) {
      return job || null;
    }
    const now = Date.now();
    job.updatedAt = now;
    if (update.partialPosts) {
      job.partialPosts = [...update.partialPosts];
    }
    job.progress = {
      stage: update.stage ?? job.progress.stage,
      completedCount: update.acceptedDrafts ? update.acceptedDrafts.length : job.progress.completedCount,
      requestedCount: job.requestedCount,
      currentChunk: update.currentChunk ?? job.progress.currentChunk,
      totalChunks: update.totalChunks ?? job.progress.totalChunks,
      updatedAt: now,
    };
    job.executionState = {
      ...job.executionState,
      ...(update.nextOffset !== undefined ? { nextOffset: update.nextOffset } : {}),
      ...(update.acceptedDrafts ? { acceptedDrafts: [...update.acceptedDrafts] } : {}),
      ...(update.failedSlots ? { failedSlots: [...update.failedSlots] } : {}),
      ...(update.completedChunks !== undefined ? { completedChunks: update.completedChunks } : {}),
      ...(update.modelCallCount !== undefined ? { modelCallCount: update.modelCallCount } : {}),
      ...(update.repairAttempts !== undefined ? { repairAttempts: update.repairAttempts } : {}),
      ...(update.replacementAttempts !== undefined ? { replacementAttempts: update.replacementAttempts } : {}),
      ...(update.stageTimings ? { stageTimings: { ...update.stageTimings } } : {}),
      ...(update.quotaCommitted !== undefined ? { quotaCommitted: update.quotaCommitted } : {}),
      ...(update.autoScheduleAttempts !== undefined ? { autoScheduleAttempts: update.autoScheduleAttempts } : {}),
      ...(update.releaseLease && job.executionState.leaseOwner === leaseOwner
        ? { leaseOwner: null, leaseExpiresAt: 0 }
        : {}),
    };
    if (update.releaseLease) {
      this.localActiveLeases.delete(jobId);
    }
    await this.persistJobSnapshot(job);
    return job;
  }

  async releaseAdvanceLease(jobId: string, leaseOwner: string): Promise<void> {
    this.localActiveLeases.delete(jobId);
    const job = this.jobs.get(jobId);
    if (!job || !job.executionState) return;
    if (job.executionState.leaseOwner === leaseOwner) {
      job.executionState.leaseOwner = null;
      job.executionState.leaseExpiresAt = 0;
      job.updatedAt = Date.now();
      await this.persistJobSnapshot(job);
    }
  }

  async getLatestRecoverableJobForUser(
    ownerUserId: string,
    maxAgeMs: number = 10 * 60 * 1000
  ): Promise<ContentGenerationJobRecord | null> {
    const ownerKey = (ownerUserId || "").trim();
    if (!ownerKey || ownerKey === "anonymous") return null;

    const now = Date.now();
    this.pruneExpired(now);

    let best: ContentGenerationJobRecord | null = null;
    for (const job of this.jobs.values()) {
      if (job.ownerUserId !== ownerKey) continue;
      if (job.status !== "running" && job.status !== "completed") continue;
      if (now - job.updatedAt > maxAgeMs) continue;
      if (!best || job.updatedAt > best.updatedAt) {
        best = job;
      }
    }

    if (best) return best;

    if (this.firestoreDb) {
      try {
        const snap = await withBoundedTimeout(
          this.firestoreDb
            .collection(FIRESTORE_COLLECTION)
            .where("userId", "==", ownerKey)
            .limit(10)
            .get(),
          FIRESTORE_OP_TIMEOUT_MS,
          null
        );
        if (snap && !snap.empty) {
          for (const doc of snap.docs) {
            const hydrated = this.hydrateFromFirestoreDoc(doc.id, doc.data());
            if (!hydrated) continue;
            if (hydrated.status !== "running" && hydrated.status !== "completed") continue;
            if (now - hydrated.updatedAt > maxAgeMs) continue;
            if (!best || hydrated.updatedAt > best.updatedAt) {
              best = hydrated;
            }
          }
          if (best) {
            this.jobs.set(best.jobId, best);
          }
        }
      } catch (err: any) {
        console.warn("[CONTENT_JOBS] Firestore latest recoverable lookup warning:", err?.message || err);
      }
    }

    return best;
  }

  authorizeJobAccess(
    job: ContentGenerationJobRecord,
    authContext: JobAccessAuthContext
  ): boolean {
    const verifiedUid =
      typeof authContext.verifiedUid === "string" && authContext.verifiedUid.trim()
        ? authContext.verifiedUid.trim()
        : null;
    const jobToken =
      typeof authContext.jobToken === "string" && authContext.jobToken.trim()
        ? authContext.jobToken.trim()
        : null;

    // Never allow a verified caller to inspect or cancel another authenticated user's job.
    if (
      verifiedUid &&
      job.ownerUserId !== "anonymous" &&
      verifiedUid !== job.ownerUserId
    ) {
      return false;
    }

    if (jobToken && job.accessTokenHash) {
      const providedHash = hashAccessToken(jobToken);
      if (constantTimeHexMatch(providedHash, job.accessTokenHash)) {
        return true;
      }
    }

    if (verifiedUid && job.ownerUserId !== "anonymous" && verifiedUid === job.ownerUserId) {
      return true;
    }

    return false;
  }

  updateProgress(
    jobId: string,
    patch: Partial<Omit<ContentGenerationJobProgress, "updatedAt">> & {
      partialPosts?: unknown[];
    }
  ): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return;
    const now = Date.now();
    const { partialPosts, ...progressPatch } = patch;
    job.updatedAt = now;
    job.progress = {
      ...job.progress,
      ...progressPatch,
      updatedAt: now,
    };
    if (Array.isArray(partialPosts)) {
      job.partialPosts = [...partialPosts];
    }
    void this.persistJobSnapshot(job);
  }

  async completeJob(jobId: string, result: Record<string, unknown>): Promise<boolean> {
    this.localActiveLeases.delete(jobId);
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return false;
    const now = Date.now();
    job.status = "completed";
    job.result = result;
    job.failure = null;
    job.limitHandle = null;
    if (job.executionState) {
      job.executionState = {
        ...job.executionState,
        limitHandle: null,
        leaseOwner: null,
        leaseExpiresAt: 0,
      };
    }
    job.updatedAt = now;
    job.completedAt = now;
    const acceptedPosts = Array.isArray((result as any).posts) ? (result as any).posts : [];
    job.partialPosts = acceptedPosts;
    job.progress = {
      ...job.progress,
      stage: "completed",
      completedCount: acceptedPosts.length || job.progress.completedCount,
      updatedAt: now,
    };
    await this.persistJobSnapshot(job);
    return true;
  }

  async failJob(jobId: string, failure: ContentGenerationJobFailure): Promise<boolean> {
    this.localActiveLeases.delete(jobId);
    const job = this.jobs.get(jobId);
    if (!job || job.status !== "running") return false;
    const now = Date.now();
    job.status = "failed";
    job.failure = failure;
    job.result = null;
    job.limitHandle = null;
    if (job.executionState) {
      job.executionState = {
        ...job.executionState,
        limitHandle: null,
        leaseOwner: null,
        leaseExpiresAt: 0,
      };
    }
    job.updatedAt = now;
    job.completedAt = now;
    job.progress = {
      ...job.progress,
      stage: "failed",
      updatedAt: now,
    };
    await this.persistJobSnapshot(job);
    return true;
  }

  cancelJob(jobId: string): { cancelled: boolean; limitHandle: string | null } {
    this.localActiveLeases.delete(jobId);
    const job = this.jobs.get(jobId);
    if (!job) {
      return { cancelled: false, limitHandle: null };
    }
    if (job.status !== "running") {
      return { cancelled: job.status === "cancelled", limitHandle: null };
    }
    const now = Date.now();
    const limitHandle = job.limitHandle || job.executionState?.limitHandle || null;
    job.limitHandle = null;
    if (job.executionState) {
      job.executionState = {
        ...job.executionState,
        limitHandle: null,
        leaseOwner: null,
        leaseExpiresAt: 0,
      };
    }
    job.status = "cancelled";
    job.updatedAt = now;
    job.completedAt = now;
    job.progress = {
      ...job.progress,
      stage: "cancelled",
      updatedAt: now,
    };
    try {
      job.abortController.abort("Generation job cancelled by client");
    } catch {
      // no-op
    }
    void this.persistJobSnapshot(job);
    return { cancelled: true, limitHandle };
  }

  async cancelJobAsync(jobId: string): Promise<{ cancelled: boolean; limitHandle: string | null }> {
    const job = await this.getJobAsync(jobId, { forceRefresh: true });
    if (!job) {
      return { cancelled: false, limitHandle: null };
    }
    const result = this.cancelJob(jobId);
    if (result.cancelled) {
      await this.persistJobSnapshot(job);
    }
    return result;
  }

  consumeLimitHandle(jobId: string): string | null {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    const handle = job.limitHandle || job.executionState?.limitHandle || null;
    if (!handle) return null;
    job.limitHandle = null;
    if (job.executionState) {
      job.executionState.limitHandle = null;
    }
    return handle;
  }

  toPublicResponse(
    job: ContentGenerationJobRecord,
    extra?: { inProgress?: boolean }
  ): ContentGenerationJobPublicResponse {
    const endTime = job.completedAt ?? Date.now();
    const base: ContentGenerationJobPublicResponse = {
      jobId: job.jobId,
      requestId: job.requestId,
      ...(job.idempotencyKey ? { idempotencyKey: job.idempotencyKey } : {}),
      status: job.status,
      ...(job.stepMode === "durable_chunked" ? { stepMode: "durable_chunked" as const } : {}),
      category: job.category,
      requestedCount: job.requestedCount,
      progress: { ...job.progress },
      ...(job.partialPosts.length > 0 && job.status === "running"
        ? { partialPosts: job.partialPosts }
        : {}),
      ...(extra?.inProgress ? { inProgress: true } : {}),
      elapsedMs: Math.max(0, endTime - job.createdAt),
    };

    if (job.status === "completed" && job.result) {
      base.result = job.result;
    } else if (job.status === "failed" && job.failure) {
      base.httpStatus = job.failure.httpStatus;
      base.error = job.failure.error;
      base.errorCode = job.failure.errorCode;
      base.retryable = job.failure.retryable;
      base.message = job.failure.message;
      if (job.failure.failedDrafts) {
        base.failedDrafts = job.failure.failedDrafts;
      }
      if (typeof job.failure.validDraftCount === "number") {
        base.validDraftCount = job.failure.validDraftCount;
      }
      if (job.failure.diagnostics) {
        base.diagnostics = job.failure.diagnostics;
      }
    }

    return base;
  }

  pruneExpired(now: number = Date.now()): number {
    let removed = 0;
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.completedAt !== null && now - job.completedAt > this.finishedJobTtlMs) {
        this.deleteJobFromMemory(jobId);
        removed++;
      } else if (job.status === "running" && now - job.createdAt > this.runningJobMaxAgeMs) {
        this.localActiveLeases.delete(jobId);
        const unreleasedHandle = job.limitHandle || job.executionState?.limitHandle || null;
        job.limitHandle = null;
        if (job.executionState) {
          job.executionState = {
            ...job.executionState,
            limitHandle: null,
            leaseOwner: null,
            leaseExpiresAt: 0,
          };
        }
        try {
          job.abortController.abort("Generation job exceeded maximum lifetime");
        } catch {
          // no-op
        }
        job.status = "failed";
        job.completedAt = now;
        job.updatedAt = now;
        job.failure = {
          httpStatus: 504,
          error: "Network or timeout error",
          errorCode: "NETWORK_ERROR",
          retryable: true,
          message: "Generation exceeded the maximum server execution window. Please retry.",
          diagnostics: {
            stage: job.progress.stage || "running",
            timeoutSource: "job_max_lifetime",
            requestedCount: job.requestedCount,
            acceptedCount: job.partialPosts.length,
            completedChunks: job.progress.currentChunk,
            totalChunks: job.progress.totalChunks,
            elapsedMs: Math.max(0, now - job.createdAt),
            requestId: job.requestId,
            jobId: job.jobId,
          },
        };
        if (unreleasedHandle && this.onJobExpired) {
          try {
            this.onJobExpired(job, unreleasedHandle);
          } catch {
            // no-op
          }
        }
        void this.persistJobSnapshot(job);
      }
    }
    return removed;
  }

  size(): number {
    return this.jobs.size;
  }

  dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.localActiveLeases.clear();
    this.jobs.clear();
    this.idempotencyIndex.clear();
  }

  private deleteJobFromMemory(jobId: string): void {
    this.localActiveLeases.delete(jobId);
    const job = this.jobs.get(jobId);
    if (job?.idempotencyKey) {
      const composite = this.getIdempotencyCompositeKey(job.ownerUserId, job.idempotencyKey);
      if (this.idempotencyIndex.get(composite) === jobId) {
        this.idempotencyIndex.delete(composite);
      }
    }
    this.jobs.delete(jobId);
  }

  private evictOldestFinished(): void {
    let oldestId: string | null = null;
    let oldestTime = Infinity;
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.completedAt !== null && job.completedAt < oldestTime) {
        oldestTime = job.completedAt;
        oldestId = jobId;
      }
    }
    if (oldestId) {
      this.deleteJobFromMemory(oldestId);
    }
  }

  private async persistJobSnapshot(job: ContentGenerationJobRecord): Promise<void> {
    if (!this.firestoreDb || job.ownerUserId === "anonymous") {
      return;
    }
    try {
      const docPayload = stripUndefinedDeep({
        jobId: job.jobId,
        requestId: job.requestId,
        idempotencyKey: job.idempotencyKey,
        userId: job.ownerUserId,
        accessTokenHash: job.accessTokenHash,
        status: job.status,
        stepMode: job.stepMode,
        category: job.category,
        requestedCount: job.requestedCount,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        completedAt: job.completedAt,
        progress: job.progress,
        partialPosts: job.partialPosts,
        result: job.result,
        failure: job.failure,
        // Persist server-only executionState while job is running; drop body once terminal to keep Firestore docs lean
        executionState:
          job.status === "running" && job.executionState
            ? job.executionState
            : null,
      });
      await withBoundedTimeout(
        this.firestoreDb
          .collection(FIRESTORE_COLLECTION)
          .doc(job.jobId)
          .set(docPayload, { merge: true }),
        FIRESTORE_OP_TIMEOUT_MS,
        undefined
      );
    } catch (err: any) {
      console.warn(`[CONTENT_JOBS] Firestore persist warning for ${job.jobId}:`, err?.message || err);
    }
  }

  private hydrateFromFirestoreDoc(
    docId: string,
    data: Record<string, any> | undefined
  ): ContentGenerationJobRecord | null {
    if (!data || !isValidJobId(docId)) return null;
    const status = data.status as ContentGenerationJobStatus;
    if (
      status !== "running" &&
      status !== "completed" &&
      status !== "failed" &&
      status !== "cancelled"
    ) {
      return null;
    }
    const rawExec =
      data.executionState &&
      typeof data.executionState === "object" &&
      data.executionState.stepMode === "durable_chunked"
        ? (data.executionState as ContentGenerationExecutionState)
        : null;
    const stepMode: ContentGenerationStepMode =
      data.stepMode === "durable_chunked" || rawExec?.stepMode === "durable_chunked"
        ? "durable_chunked"
        : "background";

    return {
      jobId: docId,
      requestId: typeof data.requestId === "string" ? data.requestId : `req_hydrated_${docId}`,
      idempotencyKey: typeof data.idempotencyKey === "string" ? data.idempotencyKey : null,
      ownerUserId: typeof data.userId === "string" ? data.userId : "anonymous",
      accessToken: null,
      accessTokenHash: typeof data.accessTokenHash === "string" ? data.accessTokenHash : "",
      status,
      stepMode,
      category: typeof data.category === "string" ? data.category : "auto",
      requestedCount: typeof data.requestedCount === "number" ? data.requestedCount : 1,
      createdAt: typeof data.createdAt === "number" ? data.createdAt : Date.now(),
      updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : Date.now(),
      completedAt: typeof data.completedAt === "number" ? data.completedAt : null,
      progress: data.progress && typeof data.progress === "object"
        ? {
            stage: String(data.progress.stage || status),
            completedCount: Number(data.progress.completedCount || 0),
            requestedCount: Number(data.progress.requestedCount || data.requestedCount || 1),
            currentChunk: Number(data.progress.currentChunk || 0),
            totalChunks: Number(data.progress.totalChunks || rawExec?.chunkCount || 1),
            updatedAt: Number(data.progress.updatedAt || Date.now()),
          }
        : {
            stage: status,
            completedCount: 0,
            requestedCount: Number(data.requestedCount || 1),
            currentChunk: 0,
            totalChunks: rawExec?.chunkCount || 1,
            updatedAt: Date.now(),
          },
      partialPosts: Array.isArray(data.partialPosts) ? data.partialPosts : [],
      result: data.result && typeof data.result === "object" ? data.result : null,
      failure: data.failure && typeof data.failure === "object" ? data.failure : null,
      abortController: new AbortController(),
      limitHandle: status === "running" && rawExec?.limitHandle ? rawExec.limitHandle : null,
      executionState: status === "running" ? rawExec : null,
    };
  }
}

export const contentGenerationJobStore = new ContentGenerationJobStore();
