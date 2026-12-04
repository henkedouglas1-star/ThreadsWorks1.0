import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  containsPotentialSecret,
  evaluateHealthCheck,
  evaluateStructuredErrorResponse,
  formatMarkdownSummary,
  runPreviewVerification,
} from "../scripts/verify-preview-release.mjs";

function makeMockResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(raw, {
    status,
    headers: {
      "content-type": typeof body === "string" ? "text/html; charset=utf-8" : "application/json",
      ...headers,
    },
  });
}

describe("Preview release verification script & workflow safety invariants", () => {
  it("validates /api/health runtime identity and rejects mismatches", () => {
    const okRes = makeMockResponse(
      200,
      { status: "ok", service: "threadsworks", revision: "threadsworks-00291-abc", commitSha: "a".repeat(40), region: "us-west1" },
      { "x-request-id": "req_123" }
    );
    const pass = evaluateHealthCheck(
      okRes,
      { status: "ok", service: "threadsworks", revision: "threadsworks-00291-abc", commitSha: "a".repeat(40), region: "us-west1" },
      { expectedRevision: "threadsworks-00291-abc", expectedCommit: "a".repeat(40) }
    );
    assert.equal(pass.ok, true);

    const badRev = evaluateHealthCheck(
      okRes,
      { status: "ok", service: "threadsworks", revision: "threadsworks-00290-rl4", commitSha: "a".repeat(40) },
      { expectedRevision: "threadsworks-00291-abc", expectedCommit: "a".repeat(40) }
    );
    assert.equal(badRev.ok, false);
    assert.match(badRev.detail, /revision=/);
  });

  it("validates structured error response without stack trace or secret leakage", () => {
    const cleanRes = makeMockResponse(
      400,
      { error: "Invalid request.", requestId: "req_err_1" },
      { "x-request-id": "req_err_1" }
    );
    assert.equal(
      evaluateStructuredErrorResponse(cleanRes, JSON.stringify({ error: "Invalid request.", requestId: "req_err_1" }), {
        error: "Invalid request.",
        requestId: "req_err_1",
      }).ok,
      true
    );

    const leakedStack = evaluateStructuredErrorResponse(
      cleanRes,
      "Error at Object.<anonymous> (dist/server.cjs:12:4)",
      { error: "Invalid request.", requestId: "req_err_1" }
    );
    assert.equal(leakedStack.ok, false);
    assert.match(leakedStack.detail, /Stack trace/i);

    assert.equal(containsPotentialSecret("sk_live_" + "1234567890abcdef"), true);
    assert.equal(containsPotentialSecret("clean non-secret payload"), false);
  });

  it("runs complete non-destructive verification suite against mocked preview + production responses", async () => {
    const commit = "bd92cb0a684e14757307e92d127343d9aaa83815";
    const previewRev = "threadsworks-00291-xyz";
    const prodRev = "threadsworks-00290-rl4";

    const mockFetch = async (url: string, init?: { method?: string; body?: string }) => {
      const parsed = new URL(url);
      if (parsed.origin === "https://threadsworks.com" && parsed.pathname === "/api/health") {
        return makeMockResponse(200, { status: "ok", timestamp: "2026-12-01T00:00:00Z" });
      }
      if (parsed.pathname === "/api/health") {
        return makeMockResponse(
          200,
          { status: "ok", service: "threadsworks", revision: previewRev, commitSha: commit, region: "us-west1" },
          { "x-request-id": "req_health" }
        );
      }
      if (["/", "/pricing", "/marketplace", "/about"].includes(parsed.pathname)) {
        return makeMockResponse(200, `<!doctype html><html><body>${"x".repeat(600)}</body></html>`);
      }
      if (parsed.pathname === "/api/billing/entitlements") {
        return makeMockResponse(401, { success: false, code: "AUTH_REQUIRED" }, { "x-request-id": "req_auth" });
      }
      if (parsed.pathname === "/api/billing/config") {
        return makeMockResponse(200, { success: true, plans: [{ id: "pro" }], mode: "live" }, { "x-request-id": "req_cfg" });
      }
      if (parsed.pathname === "/api/posts/bulk-schedule" && String(init?.body || "").includes("malformed")) {
        return makeMockResponse(400, { error: "Invalid request.", requestId: "req_badjson" }, { "x-request-id": "req_badjson" });
      }
      if (parsed.pathname === "/api/posts/bulk-schedule") {
        return makeMockResponse(401, { error: "Sign in again before scheduling." }, { "x-request-id": "req_sched" });
      }
      if (parsed.pathname === "/api/generate-posts-jobs") {
        return makeMockResponse(
          400,
          { error: "Invalid generation request", errorCode: "REQUEST_ERROR", requestId: "req_gen" },
          { "x-request-id": "req_gen" }
        );
      }
      if (parsed.pathname === "/api/generate-posts-jobs/latest") {
        return makeMockResponse(401, { error: "Authentication required" }, { "x-request-id": "req_latest" });
      }
      if (parsed.pathname === "/api/productworks/status") {
        return makeMockResponse(401, { error: "Authentication required" }, { "x-request-id": "req_pw" });
      }
      if (parsed.pathname === "/api/productworks/worker/sweep") {
        return makeMockResponse(401, { error: "Unauthorized worker invocation." }, { "x-request-id": "req_sweep" });
      }
      if (parsed.pathname === "/api/ecosystem/marketplace/listings") {
        return makeMockResponse(200, { items: [], next: null }, { "x-request-id": "req_mkt" });
      }
      if (parsed.pathname === "/api/ecosystem/marketplace/me/profile") {
        return makeMockResponse(401, { error: "Sign in required" }, { "x-request-id": "req_mkt_me" });
      }
      return makeMockResponse(404, { error: "Not found" });
    };

    const report = await runPreviewVerification({
      previewUrl: "https://preview---threadsworks-w6rbim5tsa-uw.a.run.app",
      productionUrl: "https://threadsworks.com",
      expectedRevision: previewRev,
      expectedCommit: commit,
      productionRevision: prodRev,
      fetchImpl: mockFetch,
    });

    assert.equal(report.ok, true, `Expected all checks to pass: ${JSON.stringify(report.results.filter((r) => !r.ok))}`);
    assert.equal(report.failed, 0);
    assert.ok(report.total >= 14);
    const md = formatMarkdownSummary(report, { previewUrl: "https://preview---threadsworks-w6rbim5tsa-uw.a.run.app", expectedRevision: previewRev, expectedCommit: commit });
    assert.match(md, /Preview Smoke Verification Results/);
  });

  it("enforces preview safety & production promotion invariants in GitHub Actions workflows", () => {
    const founderGuard =
      /github\.ref == 'refs\/heads\/main' && github\.actor == 'henkedouglas1-star' && github\.triggering_actor == 'henkedouglas1-star'/;

    const previewWf = readFileSync(".github/workflows/cloud-run-preview-deploy.yml", "utf8");
    assert.match(previewWf, /--no-traffic/);
    assert.match(previewWf, /--tag="\$PREVIEW_TAG"/);
    assert.match(previewWf, /--timeout=1800/);
    assert.match(previewWf, /THREADSWORKS_DISABLE_BACKGROUND_WORKERS=1/);
    assert.match(previewWf, /environment:\s*preview/);
    const manualFounderGuard =
      /github\.ref == 'refs\/heads\/main' &&\s*\(\(github\.event_name == 'workflow_dispatch' && github\.actor == 'henkedouglas1-star' && github\.triggering_actor == 'henkedouglas1-star'/;
    assert.match(previewWf, manualFounderGuard);
    assert.doesNotMatch(previewWf, /workflow_call:/);
    assert.match(previewWf, /GCP_REGION: us-west1/);
    assert.match(previewWf, /workflow_run:\s*workflows: \[ThreadsWorks validation\]/);
    assert.match(previewWf, /vars\.CLOUD_RUN_AUTOMATION_ENABLED == 'true'/);
    assert.match(previewWf, /require-founder-approval\.sh preview/);
    assert.match(previewWf, /needs: deploy-preview/);
    assert.match(previewWf, /threadsworks-validation\.yml/);
    assert.match(previewWf, /::add-mask::/);
    assert.doesNotMatch(previewWf, /PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true/);
    assert.doesNotMatch(previewWf, /--allow-unauthenticated/);

    for (const wfPath of [
      ".github/workflows/cloud-run-build.yml",
      ".github/workflows/cloud-run-connection.yml",
      ".github/workflows/cloud-run-release-inspection.yml",
    ]) {
      const wf = readFileSync(wfPath, "utf8");
      assert.match(wf, /environment:\s*preview/, `${wfPath} must require preview environment approval`);
      assert.match(wf, founderGuard, `${wfPath} must restrict WIF execution to main and founder actor`);
    }

    const promoteWf = readFileSync(".github/workflows/cloud-run-production-promote.yml", "utf8");
    assert.match(promoteWf, /environment:\s*production/);
    assert.match(promoteWf, manualFounderGuard);
    assert.match(promoteWf, /workflow_call:/);
    assert.match(promoteWf, /require-founder-approval\.sh production/);
    assert.match(promoteWf, /production-traffic\.sh rollback/);
    assert.match(promoteWf, /inputs\.source_commit == github\.event\.workflow_run\.head_sha/);
    assert.match(promoteWf, /PROMOTE_TO_PRODUCTION/);
    assert.match(promoteWf, /ROLLBACK_PRODUCTION/);
    assert.match(promoteWf, /--remove-env-vars=THREADSWORKS_DISABLE_BACKGROUND_WORKERS/);
    assert.match(promoteWf, /gcloud run services update-traffic/);
    assert.doesNotMatch(promoteWf, /docker build/);

    const lockfileWf = readFileSync(".github/workflows/repair-lockfile.yml", "utf8");
    assert.match(
      lockfileWf,
      /github\.actor == 'henkedouglas1-star' && github\.triggering_actor == 'henkedouglas1-star'/
    );
  });
});
