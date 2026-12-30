import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export type StructuredSeverity = "INFO" | "WARNING" | "ERROR";

export interface StructuredLogEntry {
  severity: StructuredSeverity;
  event: string;
  requestId?: string | null;
  app?: string;
  route?: string;
  method?: string;
  statusCode?: number;
  durationMs?: number;
  jobId?: string | null;
  failureReason?: string | null;
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /(secret|token|password|passwd|apikey|api_key|authorization|cookie|private[_-]?key|credential|stripe[_-]?sig|webhook|session[_-]?secret)/i;

const SECRET_VALUE_PATTERNS: ReadonlyArray<RegExp> = [
  /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g,
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /(?:sk|rk|pk)_(?:live|test)_[0-9A-Za-z_]{10,}/g,
  /whsec_[0-9A-Za-z_]{10,}/g,
  /gh[pousr]_[0-9A-Za-z_]{10,}/g,
  /Bearer\s+[A-Za-z0-9._\-+/=]+/gi,
  /eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/g,
];

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g;

export function redactSensitiveString(raw: string, maxLength = 400): string {
  let cleaned = String(raw || "");
  for (const pattern of SECRET_VALUE_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[redacted]");
  }
  cleaned = cleaned.replace(EMAIL_PATTERN, "[redacted_email]");
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  return cleaned.slice(0, maxLength);
}

export function redactSensitiveValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 4) return "[truncated]";
  if (typeof value === "string") return redactSensitiveString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: redactSensitiveString(value.name, 80),
      message: redactSensitiveString(value.message, 300),
      ...(typeof (value as { code?: unknown }).code === "string" || typeof (value as { code?: unknown }).code === "number"
        ? { code: (value as { code?: string | number }).code }
        : {}),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitiveValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[redacted]";
      } else {
        out[key] = redactSensitiveValue(val, depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 120);
}

export function inferAppFromPath(routePath: string): string {
  const path = String(routePath || "").toLowerCase();
  if (path.startsWith("/api/productworks/worker")) return "productworks_worker";
  if (path.startsWith("/api/productworks")) return "productworks";
  if (path.startsWith("/api/funnelworks")) return "funnelworks";
  if (path.startsWith("/api/billing") || path.startsWith("/api/stripe")) return "billing";
  if (path.startsWith("/api/post-art")) return "postart";
  if (path.startsWith("/api/posts/bulk-schedule") || path.startsWith("/api/cron/publish")) return "calendar";
  if (path.startsWith("/api/business-discovery")) return "business_discovery";
  if (path.startsWith("/api/ecosystem")) return "ecosystem";
  if (path.startsWith("/api/partner")) return "partner";
  if (path.startsWith("/api/influencer")) return "influencer";
  if (path.startsWith("/api/auth/preview-handoff")) return "auth";
  if (path.startsWith("/api/health")) return "platform";
  if (path.startsWith("/api/")) return "threadsworks";
  return "web";
}

function sanitizeIncomingRequestId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 96) return null;
  if (!/^[A-Za-z0-9._\-:/]+$/.test(trimmed)) return null;
  return trimmed;
}

export function getRequestId(req?: Request, res?: Response): string {
  const fromLocals = typeof res?.locals?.requestId === "string" ? res.locals.requestId : null;
  if (fromLocals) return fromLocals;
  const fromHeader = sanitizeIncomingRequestId(req?.headers?.["x-request-id"]);
  if (fromHeader) return fromHeader;
  return `req_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

export function buildStructuredLogPayload(entry: StructuredLogEntry): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    severity: entry.severity,
    event: entry.event,
    timestamp: new Date().toISOString(),
    app: entry.app || "threadsworks",
    ...(entry.requestId ? { requestId: entry.requestId } : {}),
    ...(entry.method ? { method: entry.method } : {}),
    ...(entry.route ? { route: redactSensitiveString(entry.route, 200) } : {}),
    ...(typeof entry.statusCode === "number" ? { statusCode: entry.statusCode } : {}),
    ...(typeof entry.durationMs === "number" ? { durationMs: entry.durationMs } : {}),
    ...(entry.jobId ? { jobId: redactSensitiveString(entry.jobId, 120) } : {}),
    ...(entry.failureReason ? { failureReason: redactSensitiveString(entry.failureReason, 300) } : {}),
  };

  if (entry.details && Object.keys(entry.details).length > 0) {
    payload.details = redactSensitiveValue(entry.details);
  }
  return payload;
}

export function logStructuredEvent(
  entry: StructuredLogEntry,
  sink: {
    info?: (line: string) => void;
    warn?: (line: string) => void;
    error?: (line: string) => void;
  } = console
): Record<string, unknown> {
  const payload = buildStructuredLogPayload(entry);
  const line = JSON.stringify(payload);
  if (entry.severity === "ERROR") {
    (sink.error || console.error)(line);
  } else if (entry.severity === "WARNING") {
    (sink.warn || console.warn)(line);
  } else {
    (sink.info || console.log)(line);
  }
  return payload;
}

export function logStructuredError(
  params: Omit<StructuredLogEntry, "severity"> & { error?: unknown },
  sink?: { error?: (line: string) => void }
): Record<string, unknown> {
  const errObj = params.error instanceof Error ? params.error : undefined;
  const derivedReason =
    params.failureReason ||
    errObj?.message ||
    (typeof params.error === "string" ? params.error : "unexpected_error");
  return logStructuredEvent(
    {
      ...params,
      severity: "ERROR",
      failureReason: derivedReason,
      details: {
        ...(params.details || {}),
        ...(errObj?.name ? { errorName: errObj.name } : {}),
        ...(typeof (params.error as { code?: unknown })?.code === "string" ||
        typeof (params.error as { code?: unknown })?.code === "number"
          ? { errorCode: (params.error as { code?: string | number }).code }
          : {}),
      },
    },
    sink
  );
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = getRequestId(req, res);
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const startedAt = Date.now();
  const routePath = String(req.originalUrl || req.path || "/").split("?")[0];
  const app = inferAppFromPath(routePath);

  res.on("finish", () => {
    const statusCode = res.statusCode;
    const isWorkerAuthFailure =
      (app === "productworks_worker" || routePath.startsWith("/api/cron/")) &&
      (statusCode === 401 || statusCode === 403);
    if (statusCode >= 500 || isWorkerAuthFailure) {
      const jobId =
        typeof req.params?.jobId === "string"
          ? req.params.jobId
          : typeof res.locals.jobId === "string"
          ? res.locals.jobId
          : null;
      logStructuredEvent({
        severity: statusCode >= 500 ? "ERROR" : "WARNING",
        event: statusCode >= 500 ? "http_server_error" : "worker_auth_rejected",
        requestId,
        app,
        method: req.method,
        route: routePath,
        statusCode,
        durationMs: Date.now() - startedAt,
        jobId,
        failureReason:
          typeof res.locals.failureReason === "string" ? res.locals.failureReason : `http_${statusCode}`,
      });
    }
  });

  next();
}

export function globalErrorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = getRequestId(req, res);
  const routePath = String(req.originalUrl || req.path || "/").split("?")[0];
  const statusCode =
    typeof (err as { status?: unknown })?.status === "number" && (err as { status: number }).status >= 400
      ? (err as { status: number }).status
      : typeof (err as { statusCode?: unknown })?.statusCode === "number" &&
        (err as { statusCode: number }).statusCode >= 400
      ? (err as { statusCode: number }).statusCode
      : 500;

  res.locals.failureReason = err instanceof Error ? err.message : "unhandled_exception";
  logStructuredError({
    event: "unhandled_express_error",
    requestId,
    app: inferAppFromPath(routePath),
    method: req.method,
    route: routePath,
    statusCode,
    jobId: typeof req.params?.jobId === "string" ? req.params.jobId : null,
    error: err,
  });

  if (res.headersSent) return;
  res.status(statusCode).json({
    error: statusCode >= 500 ? "An unexpected server error occurred." : "Invalid request.",
    requestId,
  });
}

// This root-owned file lives outside the writable app directory and public assets.
function readImageSource(): unknown {
  try {
    return JSON.parse(readFileSync("/opt/threadsworks-source.json", "utf8"));
  } catch {
    return null;
  }
}
const imageSource = readImageSource();

export function buildRuntimeHealthPayload(
  env: NodeJS.ProcessEnv = process.env,
  source: unknown = imageSource
): Record<string, unknown> {
  const repository = "henkedouglas1-star/ThreadsWorks1.0";
  const metadata = source as {repository?: unknown, commit?: unknown} | null;
  const buildCommitSha = metadata?.repository === repository &&
    typeof metadata.commit === "string" && /^[a-f0-9]{40}$/.test(metadata.commit) ? metadata.commit : null;
  const runtimeCommitSha = env.THREADSWORKS_COMMIT_SHA || null;
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
    service: env.K_SERVICE || "local",
    revision: env.K_REVISION || "local",
    region: env.CLOUD_RUN_REGION || env.PRODUCTWORKS_TASKS_REGION || null,
    commitSha: buildCommitSha || runtimeCommitSha,
    buildCommitSha,
    buildRepository: buildCommitSha ? repository : null,
    runtimeCommitSha,
    commitMetadataMismatch: Boolean(buildCommitSha && runtimeCommitSha && buildCommitSha !== runtimeCommitSha),
  };
}
