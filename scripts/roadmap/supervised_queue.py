"""Read GitHub triage and explicitly claim one approved issue for isolated work."""

from __future__ import annotations

import argparse
from collections import Counter
import json
import re
import subprocess
from uuid import uuid4

from controller import (
    QUEUE, REPO, SHA_PATTERN, _remote_ref_sha, _run_out, _verify_origin,
    check_remote_stop_controls, lock_branch_name, run, select, stop_branch_name,
)

BOT = "threadsworks-dev-bot"
LIMIT = 100
BRANCH_PREFIX = "work/issue-"
CATEGORIES = {"security": 0, "bug": 1, "dependencies": 2, "spec-approved": 3}
BLOCKING = {"blocked", "duplicate", "wontfix", "needs-founder-approval"}
CHECKLIST = re.compile(r"(?m)^[-*]\s+(?:\[[ xX]\]\s+)?\S")
PULL_REQUEST_QUERY = """
query($owner: String!, $name: String!, $limit: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: $limit, states: OPEN) {
      pageInfo { hasNextPage }
      nodes {
        number title url headRefName isCrossRepository isDraft reviewDecision
        commits(last: 1) { nodes { commit { oid statusCheckRollup { state } } } }
        closingIssuesReferences(first: 20) {
          pageInfo { hasNextPage }
          nodes { number repository { nameWithOwner } }
        }
      }
    }
  }
}
"""


def read_issues() -> list[dict]:
    records = json.loads(_run_out(
        "gh", "issue", "list", "--repo", REPO, "--state", "open",
        "--limit", str(LIMIT), "--json", "number,title,url,body,labels",
    ))
    if not isinstance(records, list) or len(records) >= LIMIT:
        raise RuntimeError("Incomplete GitHub issue listing. Refine intake before claiming work.")
    return records


def read_pull_requests() -> list[dict]:
    owner, name = REPO.split("/")
    result = json.loads(_run_out(
        "gh", "api", "graphql", "-f", f"query={PULL_REQUEST_QUERY}",
        "-f", f"owner={owner}", "-f", f"name={name}", "-F", f"limit={LIMIT}",
    ))
    listing = result["data"]["repository"]["pullRequests"]
    if listing["pageInfo"]["hasNextPage"] or any(
        pr["closingIssuesReferences"]["pageInfo"]["hasNextPage"] for pr in listing["nodes"]
    ):
        raise RuntimeError("Incomplete GitHub pull request links. Refine intake before claiming work.")
    return listing["nodes"]


def issue_queue(issues: list[dict], prs: list[dict], claimed: set[int]) -> list[dict]:
    links: dict[int, list[int]] = {}
    for pr in prs:
        ids = {item["number"] for item in pr["closingIssuesReferences"]["nodes"]
               if item["repository"]["nameWithOwner"].lower() == REPO.lower()}
        head = re.fullmatch(rf"{BRANCH_PREFIX}(\d+)", pr.get("headRefName") or "")
        if head and not pr.get("isCrossRepository"):
            ids.add(int(head[1]))
        for issue_id in ids:
            links.setdefault(issue_id, []).append(pr["number"])

    queue = []
    for issue in issues:
        number = issue["number"]
        labels = {label["name"].lower() for label in issue["labels"]}
        priority = min((rank for name, rank in CATEGORIES.items() if name in labels), default=None)
        sections = re.split(r"(?m)^#{1,6}\s+", issue.get("body") or "")
        criteria = any(part.split("\n", 1)[0].strip().lower() == "acceptance criteria"
                       and CHECKLIST.search(part.partition("\n")[2]) for part in sections)
        if number in links:
            state = "in_review"
        elif number in claimed:
            state = "claimed"
        elif labels & BLOCKING:
            state = "blocked"
        elif "dev-ready" in labels and priority is not None and criteria:
            state = "ready"
        else:
            state = "needs_triage"
        queue.append({
            "number": number, "title": issue["title"], "url": issue["url"],
            "state": state, "priority": priority, "acceptance_criteria": criteria,
            "pull_requests": sorted(links.get(number, [])),
        })
    return sorted(queue, key=lambda item: (
        item["state"] != "ready", item["priority"] if item["priority"] is not None else len(CATEGORIES),
        item["number"],
    ))


def snapshot() -> tuple[dict, str]:
    _verify_origin()
    issues = read_issues()
    prs = read_pull_requests()
    claimed = set()
    for line in _run_out("git", "ls-remote", "--heads", "origin", f"refs/heads/{BRANCH_PREFIX}*").splitlines():
        match = re.fullmatch(rf"[a-f0-9]{{40}}\s+refs/heads/{BRANCH_PREFIX}(\d+)", line)
        if match:
            claimed.add(int(match[1]))

    run("git", "fetch", "origin", "main")
    base = _run_out("git", "rev-parse", "FETCH_HEAD")
    roadmap = json.loads(_run_out("git", "show", f"{base}:{QUEUE}"))
    state, prompt = select(roadmap)
    stop = _remote_ref_sha("refs/heads/" + stop_branch_name(roadmap)) is not None
    queue = issue_queue(issues, prs, claimed)
    review_queue = []
    for pr in prs:
        commits = pr["commits"]["nodes"]
        head = commits[0]["commit"] if commits else {}
        review_queue.append({
            **{k: pr[k] for k in ("number", "title", "url", "reviewDecision", "isDraft")},
            "commit": head.get("oid"),
            "checks": (head.get("statusCheckRollup") or {}).get("state"),
        })
    for pr in review_queue:
        if pr["checks"] in {"FAILURE", "ERROR"}:
            pr["next"] = "correction_required"
        elif pr["checks"] != "SUCCESS":
            pr["next"] = "wait_for_checks"
        elif pr["isDraft"]:
            pr["next"] = "draft"
        else:
            pr["next"] = "independent_review" if pr["reviewDecision"] != "APPROVED" else "check_merge_gates"
    return {
        "main": base,
        "roadmap": {
            "enabled": roadmap["enabled"], "state": "stopped" if stop else state,
            "prompt": None if stop else prompt,
            "engineering_complete": sum(task["status"] == "engineering_complete" for task in roadmap["tasks"]),
        },
        "issues": queue,
        "issue_counts": dict(Counter(item["state"] for item in queue)),
        "open_pull_requests": review_queue,
    }, base


def claim_issue(number: int, report: dict, base: str) -> dict:
    _verify_origin()
    if _run_out("gh", "api", "user", "--jq", ".login") != BOT:
        raise RuntimeError(f"Only {BOT} may claim a supervised issue.")
    if _run_out("gh", "api", f"repos/{REPO}/branches/main", "--jq", ".protected") != "true":
        raise RuntimeError("Claims require a protected main branch.")
    if not SHA_PATTERN.fullmatch(base) or _run_out("git", "status", "--porcelain"):
        raise RuntimeError("Claim requires a clean checkout and validated main SHA.")
    if _run_out("git", "rev-parse", "HEAD") != base:
        raise RuntimeError("Claim requires a checkout of current main.")
    issue = next((record for record in report["issues"] if record["number"] == number), None)
    if not issue or issue["state"] != "ready":
        raise RuntimeError("Issue is not ready or already has a claim or pull request.")

    roadmap = json.loads(_run_out("git", "show", f"{base}:{QUEUE}"))
    status = check_remote_stop_controls(roadmap)
    if not status["ok"]:
        raise RuntimeError(status["reason"])
    if _remote_ref_sha("refs/heads/" + lock_branch_name(roadmap)):
        raise RuntimeError("An existing roadmap lease must be resolved before claiming an issue.")
    if _remote_ref_sha("refs/heads/main") != base:
        raise RuntimeError("Main advanced. Review the current issue queue again.")
    current_issue = json.loads(_run_out(
        "gh", "issue", "view", str(number), "--repo", REPO,
        "--json", "state,number,title,url,body,labels,assignees",
    ))
    if current_issue["state"] != "OPEN" or issue_queue([current_issue], [], set())[0]["state"] != "ready":
        raise RuntimeError("Issue is no longer open and approved for development.")
    if not any(assignee["login"].lower() == BOT for assignee in current_issue["assignees"]):
        raise RuntimeError("A maintainer must assign the issue to the development bot before claiming.")
    ref = f"refs/heads/{BRANCH_PREFIX}{number}"
    tree = _run_out("git", "rev-parse", f"{base}^{{tree}}")
    commit = _run_out("git", "commit-tree", tree, "-p", base, "-m",
                      f"Supervised claim for issue #{number} by {BOT} ({uuid4()})")
    run("git", "push", f"--force-with-lease={ref}:", "origin", f"{commit}:{ref}")
    return {"issue": number, "branch": ref.removeprefix("refs/heads/"), "commit": commit}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--claim", type=int, metavar="ISSUE", help="Explicitly claim one ready GitHub issue.")
    args = parser.parse_args()
    try:
        report, base = snapshot()
        result = report if args.claim is None else claim_issue(args.claim, report, base)
    except subprocess.CalledProcessError as error:
        parser.exit(1, f"Preflight command {error.cmd[0]} failed with status {error.returncode}.\n")
    except (RuntimeError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
