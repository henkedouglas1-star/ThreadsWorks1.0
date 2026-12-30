"""Owner-approved, immutable Growth provider acceptance wrapper.

Only fixed candidate files are read from git. The reviewed CLI itself makes the
read-only gcloud/provider calls. No npm install, application start, deployment,
IAM change, cloud credential output, or raw subprocess log publication.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import sys

FILES = (
    "scripts/growth-intelligence-live-smoke.ts",
    "server/growthIntelligenceLiveSmoke.ts",
    "server/growthIntelligenceService.ts",
    "server/growthIntelligenceAccess.ts",
    "server/growthIntelligenceProviders.ts",
    "server/growthIntelligenceBing.ts",
    "server/growthIntelligenceIndexing.ts",
)
PROVIDERS = ("search", "analytics", "youtube", "bing", "indexing")
STATUSES = {"ok", "unavailable", "not_configured", "partial"}
KEYS = {
    "GROWTH_GOOGLE_CLIENT_ID", "GROWTH_GOOGLE_CLIENT_SECRET",
    "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_GA4_PROPERTY_ID",
    "GROWTH_BING_API_KEY", "GROWTH_ARTICLE_URLS",
}


def candidate_sha():
    sha = os.environ.get("GROWTH_CANDIDATE_SHA", "")
    if not re.fullmatch(r"[a-f0-9]{40}", sha):
        raise ValueError("Invalid reviewed candidate SHA")
    return sha


def private_command(args, cwd=None, timeout=30):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True,
                          timeout=timeout, check=True).stdout


def candidate_path():
    return Path(os.environ["GITHUB_WORKSPACE"]) / "acceptance-candidate"


def source_dir():
    return Path(os.environ["RUNNER_TEMP"]) / "growth-provider-acceptance"


def verify_candidate():
    sha = candidate_sha()
    if private_command(["git", "rev-parse", "HEAD"], candidate_path()).strip() != sha:
        raise ValueError("Candidate checkout mismatch")
    if private_command(["git", "status", "--porcelain", "--untracked-files=no"], candidate_path()).strip():
        raise ValueError("Candidate checkout is dirty")
    return sha


def prepare():
    sha = verify_candidate()
    root = source_dir()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name in FILES:
        source = private_command(["git", "show", sha + ":" + name], candidate_path())
        # Node's native TypeScript runtime needs explicit relative extensions.
        # No other source transformation or dependency/module installation.
        source = re.sub(r'(from ["\']\.\.?/[^"\']+)(["\'])',
                        lambda match: match[1] + ("" if match[1].endswith(".ts") else ".ts") + match[2], source)
        out = root / name
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(source, encoding="utf-8")
    print("Prepared immutable read-only source files.")


def parse_sanitized(stdout, stderr, sha, returncode):
    """Never propagate arbitrary output, error text, provider data or credentials."""
    payload = None
    try:
        value = json.loads(stdout)
        if isinstance(value, dict):
            payload = value
    except (ValueError, TypeError):
        # CLI emits a single JSON line to stderr for configuration failure.
        for line in reversed(stderr.splitlines()):
            try:
                value = json.loads(line)
                if isinstance(value, dict):
                    payload = value
                    break
            except ValueError:
                continue
    summary = {"candidateCommit": sha, "providerReadPass": False}
    if not isinstance(payload, dict) or payload.get("commit") != sha:
        summary["reason"] = "No verified provider report. Check federation, secret access and setup."
        return summary, False
    revision = payload.get("sourceRevision")
    if isinstance(revision, str) and re.fullmatch(r"threadsworks-[a-z0-9-]+", revision):
        summary["sourceRevision"] = revision
    missing = payload.get("missing")
    if isinstance(missing, list):
        summary["missingConfigurationNames"] = sorted({v for v in missing if isinstance(v, str) and v in KEYS})
    raw_providers = payload.get("providers")
    statuses = {}
    if isinstance(raw_providers, dict):
        for key in PROVIDERS:
            item = raw_providers.get(key)
            value = item.get("status") if isinstance(item, dict) else None
            statuses[key] = value if isinstance(value, str) and value in STATUSES else "unavailable"
        summary["providers"] = statuses
    raw_counts = payload.get("articleInspections")
    counts = {}
    if isinstance(raw_counts, dict):
        for key in ("expected", "inspected", "indexed", "needsReview"):
            value = raw_counts.get(key)
            if isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 9:
                counts[key] = value
        summary["articleInspections"] = counts
    passed = (returncode == 0 and payload.get("providerReadPass") is True
              and len(statuses) == len(PROVIDERS) and all(v == "ok" for v in statuses.values())
              and counts.get("expected") == 9 and counts.get("inspected") == 9
              and "indexed" in counts and "needsReview" in counts
              and counts["indexed"] + counts["needsReview"] == 9)
    summary["providerReadPass"] = passed
    summary["scope"] = "provider reads only; not dashboard, Firebase authorization, or production release acceptance"
    return summary, passed


def run():
    sha = verify_candidate()
    # Only the fixed reviewed entry point. No arbitrary PR scripts or package lifecycle hooks.
    result = subprocess.run(
        ["node", "--experimental-transform-types",
         str(source_dir() / FILES[0]), "--cloud-run"],
        cwd=candidate_path(), capture_output=True, text=True,
        timeout=300, check=False
    )
    summary, passed = parse_sanitized(result.stdout, result.stderr, sha, result.returncode)
    print(json.dumps(summary, indent=2))
    return 0 if passed else 1


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["prepare"]:
            prepare()
        elif sys.argv[1:] == ["run"]:
            sys.exit(run())
        else:
            raise ValueError("Unknown command")
    except Exception:
        # Do not print subprocess exception details (may contain secret values).
        print(json.dumps({"providerReadPass": False, "reason": "Acceptance setup or execution failed."}))
        sys.exit(2)
