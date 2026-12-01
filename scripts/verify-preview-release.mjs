#!/usr/bin/env node
/**
 * Non-destructive preview & production smoke verification script.
 * Zero external dependencies (Node 22+ built-in fetch).
 * Never mutates Firestore, never triggers AI generation, never initiates payments,
 * and never prints secret values.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SECRET_LEAK_REGEX =
  /(AIza[0-9A-Za-z\-_]{20,}|(?:sk|rk)_(?:live|test)_[0-9A-Za-z_]{10,}|whsec_[0-9A-Za-z_]{10,}|BEGIN [A-Z ]+PRIVATE KEY)/;

export function containsPotentialSecret(text) {
  return SECRET_LEAK_REGEX.test(String(text || ""));
}

export function normalizeBaseUrl(rawUrl) {
  const parsed = new URL(String(rawUrl || "").trim());
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }
  return parsed.origin;
}

export function evaluateHealthCheck(
  res,
  body,
  { expectedRevision = "", expectedCommit = "", expectedService = "threadsworks" } = {}
) {
  const requestId = res.headers.get("x-request-id") || "";
  if (res.status !== 200) {
    return { ok: false, detail: `HTTP ${res.status} (expected 200)` };
  }
  if (!body || typeof body !== "object" || body.status !== "ok") {
    return { ok: false, detail: `Unexpected health JSON status: ${JSON.stringify(body?.status)}` };
  }
  if (expectedService && body.service !== expectedService) {
    return { ok: false, detail: `service=${body.service} (expected ${expectedService})` };
  }
  if (expectedRevision && body.revision !== expectedRevision) {
    return { ok: false, detail: `revision=${body.revision} (expected ${expectedRevision})` };
  }
  if (expectedCommit && body.commitSha !== expectedCommit) {
    return { ok: false, detail: `commitSha=${body.commitSha} (expected ${expectedCommit})` };
  }
  if (!requestId) {
    return { ok: false, detail: "Missing X-Request-Id header on /api/health" };
  }
  return {
    ok: true,
    detail: `HTTP 200; service=${body.service}; revision=${body.revision}; commitSha=${body.commitSha || "unset"}; region=${body.region || "unset"}; X-Request-Id=${requestId}`,
  };
}

export function evaluateStructuredErrorResponse(res, rawText, body) {
  const requestId = res.headers.get("x-request-id") || "";
  if (res.status !== 400) {
    return { ok: false, detail: `HTTP ${res.status} (expected 400 for malformed JSON)` };
  }
  if (!requestId) {
    return { ok: false, detail: "Missing X-Request-Id header on structured error response" };
  }
  if (!body || typeof body !== "object" || !body.requestId) {
    return { ok: false, detail: "Missing JSON requestId in structured error response" };
  }
  if (/at\s+\S+\s+\(|node_modules|dist\/server\.cjs/i.test(rawText)) {
    return { ok: false, detail: "Stack trace leaked in error response" };
  }
  if (containsPotentialSecret(rawText)) {
    return { ok: false, detail: "Potential secret pattern detected in error response" };
  }
  return {
    ok: true,
    detail: `HTTP 400; JSON requestId=${body.requestId}; X-Request-Id=${requestId}; no stack trace`,
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: "follow",
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readJsonSafe(res) {
  const rawText = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawText);
  } catch {
    json = null;
  }
  return { rawText, json };
}

export async function runPreviewVerification({
  previewUrl = "",
  productionUrl = "https://threadsworks.com",
  expectedRevision = "",
  expectedCommit = "",
  productionRevision = "",
  expectedService = "threadsworks",
  fetchImpl = fetchWithTimeout,
} = {}) {
  const basePreview = normalizeBaseUrl(previewUrl);
  const baseProd = productionUrl ? normalizeBaseUrl(productionUrl) : "";
  const results = [];

  const record = (name, category, ok, detail) => {
    results.push({ name, category, ok, detail });
  };

  // 1. Preview /api/health & runtime identity (retry once on cold start)
  try {
    let res = await fetchImpl(`${basePreview}/api/health`);
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 3000));
      res = await fetchImpl(`${basePreview}/api/health`);
    }
    const { rawText, json } = await readJsonSafe(res);
    if (containsPotentialSecret(rawText)) {
      record("API health & runtime identity", "Health", false, "Potential secret detected in /api/health");
    } else {
      const evalRes = evaluateHealthCheck(res, json, { expectedRevision, expectedCommit, expectedService });
      record("API health & runtime identity", "Health", evalRes.ok, evalRes.detail);
    }
  } catch (err) {
    record("API health & runtime identity", "Health", false, `Request failed: ${err.message}`);
  }

  // 2. Frontend HTML & prerendered routes
  for (const route of ["/", "/pricing", "/marketplace", "/about"]) {
    try {
      const res = await fetchImpl(`${basePreview}${route}`);
      const contentType = res.headers.get("content-type") || "";
      const text = await res.text();
      const ok = res.status === 200 && contentType.includes("text/html") && text.length > 500 && !containsPotentialSecret(text);
      record(
        `Frontend route ${route}`,
        "Frontend",
        ok,
        `HTTP ${res.status}; content-type=${contentType.split(";")[0]}; bytes=${text.length}`
      );
    } catch (err) {
      record(`Frontend route ${route}`, "Frontend", false, `Request failed: ${err.message}`);
    }
  }

  // 3. Authentication & Billing Configuration (read-only + fail-closed 401)
  try {
    const res = await fetchImpl(`${basePreview}/api/billing/entitlements`);
    const { rawText, json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok =
      res.status === 401 &&
      Boolean(reqId) &&
      json?.code === "AUTH_REQUIRED" &&
      !containsPotentialSecret(rawText);
    record(
      "Auth guard (/api/billing/entitlements)",
      "Auth",
      ok,
      `HTTP ${res.status}; code=${json?.code || "none"}; X-Request-Id=${reqId || "missing"}`
    );
  } catch (err) {
    record("Auth guard (/api/billing/entitlements)", "Auth", false, `Request failed: ${err.message}`);
  }

  try {
    const res = await fetchImpl(`${basePreview}/api/billing/config`);
    const { rawText, json } = await readJsonSafe(res);
    const ok =
      res.status === 200 &&
      json?.success === true &&
      Array.isArray(json?.plans) &&
      json.plans.length > 0 &&
      !containsPotentialSecret(rawText);
    record(
      "Public billing catalog (/api/billing/config)",
      "Billing",
      ok,
      `HTTP ${res.status}; plans=${Array.isArray(json?.plans) ? json.plans.length : 0}; mode=${json?.mode || "unknown"}`
    );
  } catch (err) {
    record("Public billing catalog (/api/billing/config)", "Billing", false, `Request failed: ${err.message}`);
  }

  // 4. Structured error logging middleware (malformed JSON -> clean 400 + requestId)
  try {
    const res = await fetchImpl(`${basePreview}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{malformed-json-smoke-test",
    });
    const { rawText, json } = await readJsonSafe(res);
    const evalRes = evaluateStructuredErrorResponse(res, rawText, json);
    record("Structured error handler (malformed JSON)", "Logging", evalRes.ok, evalRes.detail);
  } catch (err) {
    record("Structured error handler (malformed JSON)", "Logging", false, `Request failed: ${err.message}`);
  }

  // 5. Scheduling endpoint availability (Task #331 route — fail-closed 401, zero DB writes)
  try {
    const res = await fetchImpl(`${basePreview}/api/posts/bulk-schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const { json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok = res.status === 401 && Boolean(reqId) && typeof json?.error === "string";
    record(
      "Scheduling endpoint (/api/posts/bulk-schedule)",
      "Scheduling",
      ok,
      `HTTP ${res.status}; X-Request-Id=${reqId || "missing"}; auth-enforced`
    );
  } catch (err) {
    record("Scheduling endpoint (/api/posts/bulk-schedule)", "Scheduling", false, `Request failed: ${err.message}`);
  }

  // 6. Content generation endpoints (Task #332 routes — fail before quota/AI)
  try {
    const res = await fetchImpl(`${basePreview}/api/generate-posts-jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const { json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok =
      res.status === 400 &&
      Boolean(reqId) &&
      json?.errorCode === "REQUEST_ERROR" &&
      Boolean(json?.requestId);
    record(
      "Generation job validation (/api/generate-posts-jobs)",
      "Generation",
      ok,
      `HTTP ${res.status}; errorCode=${json?.errorCode || "none"}; X-Request-Id=${reqId || "missing"}; zero AI/quota used`
    );
  } catch (err) {
    record("Generation job validation (/api/generate-posts-jobs)", "Generation", false, `Request failed: ${err.message}`);
  }

  try {
    const res = await fetchImpl(`${basePreview}/api/generate-posts-jobs/latest`);
    const { json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok = res.status === 401 && Boolean(reqId) && typeof json?.error === "string";
    record(
      "Generation job recovery (/api/generate-posts-jobs/latest)",
      "Generation",
      ok,
      `HTTP ${res.status}; X-Request-Id=${reqId || "missing"}; auth-enforced`
    );
  } catch (err) {
    record("Generation job recovery (/api/generate-posts-jobs/latest)", "Generation", false, `Request failed: ${err.message}`);
  }

  // 7. ProductWorks API & Durable Worker auth guards (zero execution)
  try {
    const res = await fetchImpl(`${basePreview}/api/productworks/status`);
    const { json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok = res.status === 401 && Boolean(reqId) && typeof json?.error === "string";
    record(
      "ProductWorks status auth (/api/productworks/status)",
      "ProductWorks",
      ok,
      `HTTP ${res.status}; X-Request-Id=${reqId || "missing"}; auth-enforced`
    );
  } catch (err) {
    record("ProductWorks status auth (/api/productworks/status)", "ProductWorks", false, `Request failed: ${err.message}`);
  }

  try {
    const res = await fetchImpl(`${basePreview}/api/productworks/worker/sweep`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxJobs: 1 }),
    });
    const { json } = await readJsonSafe(res);
    const reqId = res.headers.get("x-request-id") || "";
    const ok = res.status === 401 && Boolean(reqId) && typeof json?.error === "string";
    record(
      "ProductWorks worker auth (/api/productworks/worker/sweep)",
      "ProductWorks",
      ok,
      `HTTP ${res.status}; X-Request-Id=${reqId || "missing"}; OIDC/secret auth enforced`
    );
  } catch (err) {
    record("ProductWorks worker auth (/api/productworks/worker/sweep)", "ProductWorks", false, `Request failed: ${err.message}`);
  }

  // 8. StoreWorks Free Marketplace (PR #95 — public read-only Firestore check + creator auth guard)
  try {
    const res = await fetchImpl(`${basePreview}/api/ecosystem/marketplace/listings`);
    const { rawText, json } = await readJsonSafe(res);
    const ok =
      res.status === 200 &&
      Array.isArray(json?.items) &&
      !containsPotentialSecret(rawText);
    record(
      "StoreWorks marketplace listings (/api/ecosystem/marketplace/listings)",
      "StoreWorks",
      ok,
      `HTTP ${res.status}; items=${Array.isArray(json?.items) ? json.items.length : "invalid"}; Firestore read OK`
    );
  } catch (err) {
    record("StoreWorks marketplace listings (/api/ecosystem/marketplace/listings)", "StoreWorks", false, `Request failed: ${err.message}`);
  }

  try {
    const res = await fetchImpl(`${basePreview}/api/ecosystem/marketplace/me/profile`);
    const reqId = res.headers.get("x-request-id") || "";
    const ok = res.status === 401 && Boolean(reqId);
    record(
      "StoreWorks creator auth (/api/ecosystem/marketplace/me/profile)",
      "StoreWorks",
      ok,
      `HTTP ${res.status}; X-Request-Id=${reqId || "missing"}; auth-enforced`
    );
  } catch (err) {
    record("StoreWorks creator auth (/api/ecosystem/marketplace/me/profile)", "StoreWorks", false, `Request failed: ${err.message}`);
  }

  // 9. Existing Production Health Unchanged Check
  if (baseProd) {
    try {
      const res = await fetchImpl(`${baseProd}/api/health`);
      const { rawText, json } = await readJsonSafe(res);
      const leakedPreviewRev = Boolean(expectedRevision && expectedRevision !== productionRevision && json?.revision === expectedRevision);
      const ok = res.status === 200 && json?.status === "ok" && !leakedPreviewRev && !containsPotentialSecret(rawText);
      record(
        `Production unchanged (${baseProd}/api/health)`,
        "Production",
        ok,
        `HTTP ${res.status}; status=${json?.status}; revision=${json?.revision || "legacy-pre-PR97"}; previewLeaked=${leakedPreviewRev}`
      );
    } catch (err) {
      record(`Production unchanged (${baseProd}/api/health)`, "Production", false, `Request failed: ${err.message}`);
    }
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  return { ok: failed === 0, passed, failed, total: results.length, results };
}

export function formatMarkdownSummary(report, meta = {}) {
  const lines = [
    "### Preview Smoke Verification Results",
    ...(meta.previewUrl ? [`- **Preview URL:** ${meta.previewUrl}`] : []),
    ...(meta.expectedRevision ? [`- **Preview Revision:** \`${meta.expectedRevision}\``] : []),
    ...(meta.expectedCommit ? [`- **Expected Commit:** \`${meta.expectedCommit}\``] : []),
    `- **Summary:** ${report.passed}/${report.total} passed (${report.failed} failed)`,
    "",
    "| Check | Category | Result | Details |",
    "| --- | --- | --- | --- |",
    ...report.results.map(
      (r) => `| ${r.name} | ${r.category} | ${r.ok ? "PASS" : "FAIL"} | ${String(r.detail).replace(/\|/g, "\\|")} |`
    ),
    "",
  ];
  return lines.join("\n");
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--preview-url") opts.previewUrl = argv[++i];
    else if (arg === "--production-url") opts.productionUrl = argv[++i];
    else if (arg === "--expected-revision") opts.expectedRevision = argv[++i];
    else if (arg === "--expected-commit") opts.expectedCommit = argv[++i];
    else if (arg === "--production-revision") opts.productionRevision = argv[++i];
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2));
  const previewUrl = cli.previewUrl || process.env.PREVIEW_URL;
  if (!previewUrl) {
    console.error("Usage: node scripts/verify-preview-release.mjs --preview-url <https://...> [--production-url https://threadsworks.com] [--expected-revision <rev>] [--expected-commit <sha>]");
    process.exit(2);
  }
  const report = await runPreviewVerification({
    previewUrl,
    productionUrl: cli.productionUrl ?? process.env.PRODUCTION_URL ?? "https://threadsworks.com",
    expectedRevision: cli.expectedRevision || process.env.EXPECTED_REVISION || "",
    expectedCommit: cli.expectedCommit || process.env.EXPECTED_COMMIT || "",
    productionRevision: cli.productionRevision || process.env.PRODUCTION_REVISION || "",
  });
  const md = formatMarkdownSummary(report, {
    previewUrl,
    expectedRevision: cli.expectedRevision || process.env.EXPECTED_REVISION || "",
    expectedCommit: cli.expectedCommit || process.env.EXPECTED_COMMIT || "",
  });
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`, "utf8");
  }
  if (!report.ok) {
    process.exit(1);
  }
}
