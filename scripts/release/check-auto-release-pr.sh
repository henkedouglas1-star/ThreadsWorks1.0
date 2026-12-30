#!/usr/bin/env bash
set -euo pipefail

# Guarded eligibility check for autonomous PR auto-merge.
# Never bypasses GitHub branch protection, required CI checks, or required reviews.
# Inputs via env:
#   AUTO_RELEASE_EMERGENCY_STOP (optional, "true" halts immediately)
#   PR_NUMBER (required)
#   GITHUB_REPOSITORY (required)

if [[ "${AUTO_RELEASE_EMERGENCY_STOP:-false}" == "true" ]]; then
  echo "BLOCKED: AUTO_RELEASE_EMERGENCY_STOP is active. Autonomous merge is halted." >&2
  exit 1
fi

: "${PR_NUMBER:?PR_NUMBER is required}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"

pr_json="$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" \
  --json number,state,isDraft,baseRefName,headRepository,headRepositoryOwner,mergeable,mergeStateStatus,labels,statusCheckRollup)"

PR_JSON="$pr_json" GITHUB_REPOSITORY="$GITHUB_REPOSITORY" python3 - <<'PY'
import json, os, sys

pr = json.loads(os.environ["PR_JSON"])
repo_owner = os.environ["GITHUB_REPOSITORY"].split("/", 1)[0]

if pr.get("state") != "OPEN":
    print(f"BLOCKED: PR #{pr.get('number')} is not OPEN (state={pr.get('state')}).", file=sys.stderr)
    sys.exit(1)

if pr.get("isDraft"):
    print(f"BLOCKED: PR #{pr.get('number')} is still a draft.", file=sys.stderr)
    sys.exit(1)

if pr.get("baseRefName") != "main":
    print(f"BLOCKED: PR #{pr.get('number')} targets {pr.get('baseRefName')}, not main.", file=sys.stderr)
    sys.exit(1)

head_owner = (pr.get("headRepositoryOwner") or {}).get("login", "")
if head_owner and head_owner != repo_owner:
    print(f"BLOCKED: PR #{pr.get('number')} originates from external fork '{head_owner}'.", file=sys.stderr)
    sys.exit(1)

labels = {lbl.get("name", "") for lbl in (pr.get("labels") or [])}
if "auto-release" not in labels:
    print(f"BLOCKED: PR #{pr.get('number')} does not carry the 'auto-release' label.", file=sys.stderr)
    sys.exit(1)

mergeable = pr.get("mergeable", "")
merge_state = pr.get("mergeStateStatus", "")
if mergeable == "CONFLICTING" or merge_state == "DIRTY":
    print(f"BLOCKED: PR #{pr.get('number')} has merge conflicts (mergeable={mergeable}, state={merge_state}).", file=sys.stderr)
    sys.exit(1)

# Reject if any completed check has already failed
for check in (pr.get("statusCheckRollup") or []):
    conclusion = (check.get("conclusion") or "").upper()
    if conclusion in {"FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED"}:
        name = check.get("name") or check.get("context") or "unknown"
        print(f"BLOCKED: Required CI check '{name}' failed (conclusion={conclusion}).", file=sys.stderr)
        sys.exit(1)

print(f"ELIGIBLE: PR #{pr.get('number')} passed all auto-release preflight guards.")
PY
