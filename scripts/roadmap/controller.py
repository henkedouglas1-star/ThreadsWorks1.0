"""
Roadmap V2.1 Development Controller.

Read-only by default (`python3 scripts/roadmap/controller.py`).
Supports continuous sequential development on an isolated integration branch
(`roadmap/v2.1-integration`) with:
- strict separation of development completion vs. production release verification,
- atomic remote lock with conservative stale-lease recovery (`roadmap/v2.1-lock`),
- dual emergency stop controls (`enabled: false` on `origin/main` and 2-tap mobile
  stop branch `roadmap/v2.1-stop`),
- bounded retries (max 3 attempts with 30/60/120s backoff before pausing),
- reviewable frozen milestone PRs into protected `main` at milestones 15, 17, 23, 28, 31,
- mobile progress dashboard generation (`docs/roadmap-v2.1/PROGRESS.md`).
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import subprocess
import time
from pathlib import Path
from typing import Any
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
QUEUE = "docs/DEVELOPMENT_QUEUE.json"
PROGRESS_DOC = "docs/roadmap-v2.1/PROGRESS.md"
RELEASE_ENDS = (13, 15, 17, 23, 28, 31)
DEFAULT_MILESTONES = [15, 17, 23, 28, 31]
DEFAULT_INTEGRATION_BRANCH = "roadmap/v2.1-integration"
DEFAULT_LOCK_BRANCH = "roadmap/v2.1-lock"
DEFAULT_STOP_BRANCH = "roadmap/v2.1-stop"
DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_BACKOFF_SECONDS = [30, 60, 120]
DEFAULT_LEASE_TTL_SECONDS = 5400
REPO = "henkedouglas1-star/ThreadsWorks1.0"
GATES = {
    "typescript",
    "authentication",
    "regression",
    "production_build",
    "server_syntax",
    "responsive",
    "feature_tests",
    "authorization",
    "ci",
    "documentation",
}
VALID_MODES = {"continuous_integration", "per_prompt_pr"}
BRANCH_PATTERN = re.compile(r"^roadmap/v2\.1-[a-z0-9-]+$")
OWNER_PATTERN = re.compile(r"^[a-zA-Z0-9._-]{1,80}$")
SHA_PATTERN = re.compile(r"^[a-f0-9]{40}$")


def utc_now_iso(now: float | None = None) -> str:
    ts = time.time() if now is None else float(now)
    return dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def execution_mode(q: dict[str, Any]) -> str:
    return str(q.get("execution_mode") or "per_prompt_pr")


def integration_branch_name(q: dict[str, Any]) -> str:
    return str(q.get("integration_branch") or DEFAULT_INTEGRATION_BRANCH)


def lock_branch_name(q: dict[str, Any]) -> str:
    return str(q.get("lock_branch") or DEFAULT_LOCK_BRANCH)


def stop_branch_name(q: dict[str, Any]) -> str:
    return str(q.get("stop_branch") or DEFAULT_STOP_BRANCH)


def milestones_list(q: dict[str, Any]) -> list[int]:
    raw = q.get("milestones")
    return list(raw) if isinstance(raw, list) else list(DEFAULT_MILESTONES)


def max_attempts(q: dict[str, Any]) -> int:
    return int(q.get("max_attempts_per_prompt", DEFAULT_MAX_ATTEMPTS))


def retry_backoff(q: dict[str, Any]) -> list[int]:
    raw = q.get("retry_backoff_seconds")
    return [int(x) for x in raw] if isinstance(raw, list) and raw else list(DEFAULT_BACKOFF_SECONDS)


def lease_ttl(q: dict[str, Any]) -> int:
    return int(q.get("lease_ttl_seconds", DEFAULT_LEASE_TTL_SECONDS))


def validate(root: Path, q: dict[str, Any]) -> None:
    if (
        q.get("roadmap") != "V2.1"
        or q.get("repository") != REPO
        or q.get("schema_version") != 1
        or type(q.get("enabled")) is not bool
    ):
        raise ValueError("Unsupported queue")

    mode = execution_mode(q)
    if mode not in VALID_MODES:
        raise ValueError(f"Unsupported execution_mode: {mode}")

    if mode == "continuous_integration":
        branches = [integration_branch_name(q), lock_branch_name(q), stop_branch_name(q)]
        if len(set(branches)) != 3:
            raise ValueError("Integration, lock, and stop branches must be distinct")
        for b in branches:
            if b == "main" or not BRANCH_PATTERN.fullmatch(b):
                raise ValueError(f"Unsafe roadmap branch name: {b}")
        ms = milestones_list(q)
        if not ms or ms != sorted(set(ms)) or any(not isinstance(m, int) or m < 13 or m > 31 for m in ms) or ms[-1] != 31:
            raise ValueError(f"Invalid milestones list: {ms}")
        if not (1 <= max_attempts(q) <= 5):
            raise ValueError("max_attempts_per_prompt must be between 1 and 5")
        if not (300 <= lease_ttl(q) <= 14400):
            raise ValueError("lease_ttl_seconds must be between 300 and 14400")

    manifest = dict(
        line.split(None, 1)[::-1]
        for line in (root / "docs/roadmap-v2.1/specifications.sha256").read_text().splitlines()
    )
    if [t["id"] for t in q["tasks"]] != list(range(13, 32)):
        raise ValueError("Invalid roadmap order")
    for t in q["tasks"]:
        i, path = t["id"], t["path"]
        if not re.fullmatch(rf"docs/prompts/{i}-[a-z0-9-]+\.md", path) or t["depends_on"] != [i - 1]:
            raise ValueError(f"Invalid dependency or path for {i}")
        raw = (root / path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != manifest.get(path):
            raise ValueError(f"Specification digest mismatch: {i}")
        content = raw.decode()
        if content.splitlines()[0] != f"# Prompt {i} — {t['title']}" or not all(
            label in content
            for label in (
                "## Objective",
                "## Implementation scope",
                "## Acceptance criteria",
                "## Required validation",
            )
        ):
            raise ValueError(f"Incomplete specification: {i}")
    if set(manifest) != {t["path"] for t in q["tasks"]}:
        raise ValueError("Manifest does not match queue")


def _has_engineering_evidence(task: dict[str, Any], *, require_pr: bool) -> bool:
    if require_pr and not task.get("pr"):
        return False
    if not SHA_PATTERN.fullmatch(str(task.get("commit") or "")):
        return False
    tests = task.get("tests")
    return isinstance(tests, dict) and all(bool(tests.get(g)) for g in GATES)


def select(q: dict[str, Any], *, emergency_stop: bool = False) -> tuple[str, int | None]:
    if emergency_stop:
        return "emergency_stop", None
    if not q["enabled"]:
        return "disabled", None

    mode = execution_mode(q)
    limit = max_attempts(q)

    if mode == "per_prompt_pr" and q["baseline"].get("authenticated_qa") != "verified":
        return "baseline_review", 12

    unfinished = False
    for t in q["tasks"]:
        if unfinished and t["status"] != "pending":
            return "out_of_order", t["id"]
        unfinished |= t["status"] != "engineering_complete"

    for t in q["tasks"]:
        i = t["id"]
        if t["status"] == "engineering_complete":
            if not _has_engineering_evidence(t, require_pr=(mode == "per_prompt_pr")):
                return "missing_evidence", i
            if mode == "per_prompt_pr" and i in RELEASE_ENDS and t["release_status"] != "verified":
                return "release_review", i
            continue

        if mode == "continuous_integration":
            if t["status"] == "in_progress":
                if t.get("blockers") or int(t.get("attempts", 0)) >= limit:
                    return "reconcile", i
                return "resume", i
            if t["status"] != "pending" or t.get("blockers") or int(t.get("attempts", 0)) >= limit:
                return "reconcile", i
            return "eligible", i

        if t["status"] != "pending" or t.get("blockers") or int(t.get("attempts", 0)) >= limit:
            return "reconcile", i
        return "eligible", i

    return "finished", None


def next_milestone_for(q: dict[str, Any], prompt_id: int | None) -> int | None:
    if prompt_id is None:
        return None
    for m in milestones_list(q):
        if m >= prompt_id:
            return m
    return None


def milestone_range(q: dict[str, Any], end_id: int) -> tuple[int, int]:
    ms = milestones_list(q)
    if end_id not in ms:
        raise ValueError(f"{end_id} is not a configured milestone boundary ({ms})")
    idx = ms.index(end_id)
    start_id = 14 if idx == 0 else ms[idx - 1] + 1
    return start_id, end_id


def _task_by_id(q: dict[str, Any], prompt_id: int) -> dict[str, Any]:
    for t in q["tasks"]:
        if t["id"] == prompt_id:
            return t
    raise ValueError(f"Unknown prompt ID: {prompt_id}")


def start_prompt(
    q: dict[str, Any],
    prompt_id: int,
    owner: str,
    checkpoint: str = "",
    *,
    now: float | None = None,
) -> dict[str, Any]:
    if not OWNER_PATTERN.fullmatch(owner):
        raise ValueError("Supply a valid runner owner identity")
    state, selected = select(q)
    if state not in {"eligible", "resume"} or selected != prompt_id:
        raise ValueError(f"Cannot start prompt {prompt_id}: controller state is {state} (prompt={selected})")
    task = _task_by_id(q, prompt_id)
    task["status"] = "in_progress"
    task["branch"] = integration_branch_name(q) if execution_mode(q) == "continuous_integration" else f"roadmap/v2.1-{prompt_id}"
    task["owner"] = owner
    task["updated_at"] = utc_now_iso(now)
    if checkpoint:
        task["checkpoint"] = checkpoint
    elif not task.get("checkpoint"):
        task["checkpoint"] = f"Started Prompt {prompt_id} on {task['branch']} by {owner}"
    return task


def record_attempt(
    q: dict[str, Any],
    prompt_id: int,
    reason: str,
    *,
    now: float | None = None,
) -> dict[str, Any]:
    task = _task_by_id(q, prompt_id)
    if task["status"] not in {"in_progress", "pending"}:
        raise ValueError(f"Cannot record attempt for prompt {prompt_id} in state {task['status']}")
    attempts = int(task.get("attempts", 0)) + 1
    limit = max_attempts(q)
    backoffs = retry_backoff(q)
    backoff_s = backoffs[min(attempts - 1, len(backoffs) - 1)]
    ts = utc_now_iso(now)

    task["attempts"] = attempts
    task["updated_at"] = ts
    task["last_error"] = reason.strip()
    paused = attempts >= limit
    if paused:
        task["status"] = "blocked"
        blockers = list(task.get("blockers") or [])
        blockers.append(f"Retry budget exhausted ({attempts}/{limit}) at {ts}: {reason.strip()}")
        task["blockers"] = blockers
        task["checkpoint"] = f"Paused after {attempts}/{limit} failed validation attempts"
    else:
        task["status"] = "in_progress"
        task["checkpoint"] = f"Attempt {attempts}/{limit} failed; retry after {backoff_s}s backoff"

    return {
        "prompt": prompt_id,
        "attempts": attempts,
        "max_attempts": limit,
        "backoff_seconds": 0 if paused else backoff_s,
        "paused": paused,
        "status": task["status"],
    }


def complete_prompt(
    q: dict[str, Any],
    prompt_id: int,
    commit: str,
    tests: dict[str, Any],
    checkpoint: str = "",
    *,
    now: float | None = None,
) -> dict[str, Any]:
    if not SHA_PATTERN.fullmatch(commit):
        raise ValueError("commit must be a 40-char lowercase hex SHA")
    missing = sorted(g for g in GATES if not isinstance(tests, dict) or not tests.get(g))
    if missing:
        raise ValueError(f"Missing required validation gates for Prompt {prompt_id}: {missing}")

    task = _task_by_id(q, prompt_id)
    if task["status"] not in {"in_progress", "pending"}:
        raise ValueError(f"Cannot complete prompt {prompt_id} from status {task['status']}")

    # Ensure all preceding tasks are already engineering_complete
    for prev in q["tasks"]:
        if prev["id"] < prompt_id and prev["status"] != "engineering_complete":
            raise ValueError(f"Prerequisite Prompt {prev['id']} is not engineering_complete")

    ts = utc_now_iso(now)
    task["status"] = "engineering_complete"
    task["branch"] = integration_branch_name(q) if execution_mode(q) == "continuous_integration" else task.get("branch")
    task["commit"] = commit
    task["tests"] = {g: str(tests[g]) for g in sorted(GATES)}
    task["blockers"] = []
    task["completed_at"] = ts
    task["updated_at"] = ts
    task["checkpoint"] = checkpoint or f"Engineering complete on {task['branch']} at {commit[:7]}"
    # Explicitly preserve release_status (never auto-verify production release!)
    if not task.get("release_status"):
        task["release_status"] = "not_built"

    reached_milestone = prompt_id in milestones_list(q)
    next_state, next_prompt = select(q)
    return {
        "prompt": prompt_id,
        "status": "engineering_complete",
        "commit": commit,
        "reached_milestone": reached_milestone,
        "milestone_end": prompt_id if reached_milestone else None,
        "next_state": next_state,
        "next_prompt": next_prompt,
    }


def render_progress_markdown(
    q: dict[str, Any],
    *,
    lock_info: dict[str, Any] | None = None,
    emergency_stop: bool = False,
    now: float | None = None,
) -> str:
    state, prompt_id = select(q, emergency_stop=emergency_stop)
    dev_done = sum(1 for t in q["tasks"] if t["status"] == "engineering_complete")
    total = len(q["tasks"])
    p14_31_done = sum(1 for t in q["tasks"] if t["id"] >= 14 and t["status"] == "engineering_complete")
    branch = integration_branch_name(q)
    stop_br = stop_branch_name(q)
    ms = milestones_list(q)

    lines = [
        "# ThreadsWorks V2.1 — Live Development Progress",
        "",
        f"**Updated:** `{utc_now_iso(now)}`  ",
        f"**Execution Mode:** `{execution_mode(q)}`  ",
        f"**Queue Enabled (`main`):** `{str(q['enabled']).lower()}`  ",
        f"**Controller State:** `{state}` (next prompt: `{prompt_id}`)  ",
        f"**Prompts 14–31 Completed:** **`{p14_31_done} / 18`** (overall 13–31: `{dev_done} / {total}`)  ",
        f"**Integration Branch:** `{branch}`  ",
        f"**Milestone PR Boundaries:** `{', '.join(str(m) for m in ms)}`  ",
        f"**Emergency Stop (`{stop_br}`):** `{'ACTIVE' if emergency_stop else 'clear'}`  ",
    ]
    if lock_info:
        lines.append(
            f"**Active Runner Lease:** `{lock_info.get('owner')}` "
            f"(heartbeat `{lock_info.get('heartbeat_at')}`, TTL `{lock_info.get('ttl_seconds')}s`)"
        )
    else:
        lines.append("**Active Runner Lease:** `none (idle)`")

    lines.extend(
        [
            "",
            "## Mobile Emergency Stop (2 Taps)",
            f"- **Instant pause (no PR needed):** In GitHub Mobile or web, create a branch named **`{stop_br}`** from `main`. The controller checks `origin` before every prompt, checkpoint, and milestone PR and halts cleanly.",
            "- **Permanent disable:** Set `\"enabled\": false` in `docs/DEVELOPMENT_QUEUE.json` on `main` (and turn off Antigravity Automation if enabled).",
            "",
            "## Sequential Roadmap Status (Prompts 13–31)",
            "",
            "| # | Specification | Dev Status | Release Status | Tries | Milestone PR | Commit | Checkpoint |",
            "| --- | --- | --- | --- | --- | --- | --- | --- |",
        ]
    )

    for t in q["tasks"]:
        short_sha = f"`{t['commit'][:7]}`" if t.get("commit") else "—"
        pr_num = t.get("milestone_pr") or t.get("pr")
        pr_str = f"#{pr_num}" if pr_num else "—"
        cp = str(t.get("checkpoint") or "—").replace("|", "/").replace("\n", " ")
        if len(cp) > 90:
            cp = cp[:87] + "..."
        lines.append(
            f"| {t['id']} | {t['title']} | `{t['status']}` | `{t['release_status']}` "
            f"| {t.get('attempts', 0)}/{max_attempts(q)} | {pr_str} | {short_sha} | {cp} |"
        )

    lines.append("")
    return "\n".join(lines)


def run(*args: str, cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, cwd=cwd, text=True, capture_output=True, check=check)


def _run_out(*args: str, cwd: Path = ROOT) -> str:
    return run(*args, cwd=cwd, check=True).stdout.strip()


def _verify_origin(cwd: Path = ROOT) -> None:
    remote = _run_out("git", "remote", "get-url", "--push", "origin", cwd=cwd).removesuffix(".git")
    if remote not in {f"https://github.com/{REPO}", f"git@github.com:{REPO}"}:
        raise ValueError(f"Expected ThreadsWorks GitHub origin, got {remote}")


def _remote_ref_sha(ref: str, *, cwd: Path = ROOT, remote: str = "origin") -> str | None:
    out = _run_out("git", "ls-remote", "--heads", remote, ref, cwd=cwd)
    if not out:
        return None
    return out.splitlines()[0].split()[0]


def check_remote_stop_controls(
    q: dict[str, Any], *, cwd: Path = ROOT, remote: str = "origin"
) -> dict[str, Any]:
    run("git", "fetch", remote, "main", cwd=cwd, check=True)
    main_q = json.loads(_run_out("git", "show", f"{remote}/main:{QUEUE}", cwd=cwd))
    main_enabled = bool(main_q.get("enabled", False))
    stop_ref = "refs/heads/" + stop_branch_name(q)
    stop_sha = _remote_ref_sha(stop_ref, cwd=cwd, remote=remote)
    stop_branch_present = stop_sha is not None

    if stop_branch_present:
        reason = f"Emergency stop branch {stop_branch_name(q)} exists on {remote}"
    elif not main_enabled:
        reason = f"Queue disabled on {remote}/main (enabled=false)"
    else:
        reason = "ok"

    return {
        "ok": main_enabled and not stop_branch_present,
        "reason": reason,
        "main_enabled": main_enabled,
        "stop_branch_present": stop_branch_present,
    }


def _read_lock_payload(lock_sha: str, *, cwd: Path = ROOT, remote: str = "origin") -> dict[str, Any]:
    run("git", "fetch", remote, lock_sha, cwd=cwd, check=True)
    msg = _run_out("git", "log", "-1", "--format=%B", lock_sha, cwd=cwd).strip()
    try:
        parsed = json.loads(msg)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass
    return {"owner": "unknown", "heartbeat_epoch": 0, "ttl_seconds": DEFAULT_LEASE_TTL_SECONDS}


def acquire_lock(
    q: dict[str, Any],
    owner: str,
    *,
    ttl_seconds: int | None = None,
    now: float | None = None,
    cwd: Path = ROOT,
    remote: str = "origin",
    check_stop: bool = True,
) -> dict[str, Any]:
    if not OWNER_PATTERN.fullmatch(owner):
        raise ValueError("Supply a unique runner owner identity")
    if check_stop:
        stop_state = check_remote_stop_controls(q, cwd=cwd, remote=remote)
        if not stop_state["ok"]:
            raise RuntimeError(f"Lock refused: {stop_state['reason']}")

    ts = time.time() if now is None else float(now)
    ttl = lease_ttl(q) if ttl_seconds is None else int(ttl_seconds)
    lock_ref = "refs/heads/" + lock_branch_name(q)
    existing_sha = _remote_ref_sha(lock_ref, cwd=cwd, remote=remote)
    expected_lease = ""
    recovered_from: str | None = None

    if existing_sha:
        existing = _read_lock_payload(existing_sha, cwd=cwd, remote=remote)
        existing_owner = str(existing.get("owner") or "unknown")
        hb_epoch = float(existing.get("heartbeat_epoch", 0))
        existing_ttl = int(existing.get("ttl_seconds", ttl))
        expired = ts > (hb_epoch + existing_ttl)
        if existing_owner != owner and not expired:
            remaining = int((hb_epoch + existing_ttl) - ts)
            raise RuntimeError(
                f"Active lock held by '{existing_owner}' (remaining ~{remaining}s, sha={existing_sha[:7]})"
            )
        expected_lease = existing_sha
        if existing_owner != owner:
            recovered_from = existing_owner

    base = _run_out("git", "rev-parse", "HEAD", cwd=cwd)
    tree = _run_out("git", "rev-parse", "HEAD^{tree}", cwd=cwd)
    payload = {
        "owner": owner,
        "session_id": str(uuid4()),
        "started_at": utc_now_iso(ts),
        "heartbeat_at": utc_now_iso(ts),
        "heartbeat_epoch": int(ts),
        "ttl_seconds": ttl,
        "integration_branch": integration_branch_name(q),
        "recovered_from": recovered_from,
    }
    lock_commit = _run_out(
        "git", "commit-tree", tree, "-p", base, "-m", json.dumps(payload, sort_keys=True), cwd=cwd
    )
    push = run(
        "git",
        "push",
        f"--force-with-lease={lock_ref}:{expected_lease}",
        remote,
        f"{lock_commit}:{lock_ref}",
        cwd=cwd,
        check=False,
    )
    if push.returncode != 0:
        raise RuntimeError(f"Atomic lock acquisition failed (concurrent runner?): {push.stderr.strip()}")
    return {**payload, "lock_sha": lock_commit, "lock_ref": lock_ref}


def heartbeat_lock(
    q: dict[str, Any],
    owner: str,
    *,
    now: float | None = None,
    cwd: Path = ROOT,
    remote: str = "origin",
) -> dict[str, Any]:
    lock_ref = "refs/heads/" + lock_branch_name(q)
    existing_sha = _remote_ref_sha(lock_ref, cwd=cwd, remote=remote)
    if not existing_sha:
        raise RuntimeError("Cannot heartbeat: no active remote lock found")
    existing = _read_lock_payload(existing_sha, cwd=cwd, remote=remote)
    if existing.get("owner") != owner:
        raise RuntimeError(f"Cannot heartbeat: lock owned by '{existing.get('owner')}', not '{owner}'")
    return acquire_lock(
        q,
        owner,
        ttl_seconds=int(existing.get("ttl_seconds", lease_ttl(q))),
        now=now,
        cwd=cwd,
        remote=remote,
        check_stop=False,
    )


def release_lock(
    q: dict[str, Any],
    owner: str,
    *,
    cwd: Path = ROOT,
    remote: str = "origin",
) -> dict[str, Any]:
    lock_ref = "refs/heads/" + lock_branch_name(q)
    existing_sha = _remote_ref_sha(lock_ref, cwd=cwd, remote=remote)
    if not existing_sha:
        return {"released": False, "reason": "no_active_lock"}
    existing = _read_lock_payload(existing_sha, cwd=cwd, remote=remote)
    if existing.get("owner") != owner:
        raise RuntimeError(f"Cannot release lock owned by '{existing.get('owner')}' as '{owner}'")
    push = run(
        "git",
        "push",
        f"--force-with-lease={lock_ref}:{existing_sha}",
        remote,
        f":{lock_ref}",
        cwd=cwd,
        check=False,
    )
    if push.returncode != 0:
        raise RuntimeError(f"Atomic lock release failed: {push.stderr.strip()}")
    return {"released": True, "previous_sha": existing_sha, "owner": owner}


def sync_integration_branch(q: dict[str, Any], *, cwd: Path = ROOT, remote: str = "origin") -> dict[str, Any]:
    if _run_out("git", "status", "--porcelain", cwd=cwd):
        raise RuntimeError("Working tree is dirty; commit or stash changes before syncing integration branch")
    branch = integration_branch_name(q)
    ref = "refs/heads/" + branch
    run("git", "fetch", remote, "main", cwd=cwd, check=True)
    remote_sha = _remote_ref_sha(ref, cwd=cwd, remote=remote)
    if remote_sha:
        run("git", "fetch", remote, branch, cwd=cwd, check=True)
        run("git", "checkout", "-B", branch, f"{remote}/{branch}", cwd=cwd, check=True)
        source = f"{remote}/{branch}"
    else:
        run("git", "checkout", "-B", branch, f"{remote}/main", cwd=cwd, check=True)
        source = f"{remote}/main"
    return {"branch": branch, "head": _run_out("git", "rev-parse", "HEAD", cwd=cwd), "synced_from": source}


def open_milestone_pr(q: dict[str, Any], end_id: int, *, cwd: Path = ROOT, remote: str = "origin") -> dict[str, Any]:
    start_id, end_id = milestone_range(q, end_id)
    for t in q["tasks"]:
        if t["id"] <= end_id and t["status"] != "engineering_complete":
            raise RuntimeError(f"Cannot open Milestone {start_id}-{end_id} PR: Prompt {t['id']} is {t['status']}")

    _verify_origin(cwd=cwd)
    milestone_branch = f"roadmap/v2.1-milestone-{end_id}"
    head_sha = _run_out("git", "rev-parse", "HEAD", cwd=cwd)
    run("git", "push", remote, f"{head_sha}:refs/heads/{milestone_branch}", cwd=cwd, check=True)

    titles = [f"- Prompt {t['id']}: {t['title']} (`{str(t.get('commit') or '')[:7]}`)" for t in q["tasks"] if start_id <= t["id"] <= end_id]
    title = f"feat(roadmap): Milestone {start_id}-{end_id} sequential development review"
    body = (
        f"## Roadmap V2.1 Milestone {start_id}–{end_id}\n\n"
        f"Frozen milestone snapshot `{milestone_branch}` (`{head_sha}`) from isolated integration branch "
        f"`{integration_branch_name(q)}`.\n\n"
        "### Included Specifications (Engineering Complete)\n"
        + "\n".join(titles)
        + "\n\n### Release Separation Notice\n"
        "- Merging this PR into `main` requires independent founder approval and passing CI checks (`validate`, `roadmap`, `engineering`).\n"
        "- Production promotion remains separately gated behind `environment: production` approval and immutable image verification.\n"
    )

    existing = json.loads(
        _run_out(
            "gh", "pr", "list", "--repo", REPO, "--head", milestone_branch, "--state", "open", "--json", "number,url",
            cwd=cwd,
        )
    )
    if existing:
        pr_num = int(existing[0]["number"])
        pr_url = str(existing[0]["url"])
        run("gh", "pr", "edit", str(pr_num), "--repo", REPO, "--title", title, "--body", body, cwd=cwd, check=True)
    else:
        pr_url = _run_out(
            "gh", "pr", "create", "--repo", REPO, "--base", "main", "--head", milestone_branch,
            "--title", title, "--body", body,
            cwd=cwd,
        )
        pr_num = int(pr_url.rstrip("/").split("/")[-1])

    for t in q["tasks"]:
        if start_id <= t["id"] <= end_id:
            t["milestone_pr"] = pr_num
    return {"milestone": f"{start_id}-{end_id}", "branch": milestone_branch, "commit": head_sha, "pr": pr_num, "url": pr_url}


def claim(q: dict[str, Any], i: int, owner: str) -> dict[str, Any]:
    if not OWNER_PATTERN.fullmatch(owner):
        raise ValueError("Supply a unique runner identity")
    _verify_origin()
    run("git", "fetch", "origin", "main")
    if _run_out("git", "rev-parse", "HEAD") != _run_out("git", "rev-parse", "FETCH_HEAD") or _run_out("git", "status", "--porcelain"):
        raise ValueError("Start from a clean checkout of current main")
    for t in q["tasks"][: i - 13]:
        if execution_mode(q) == "per_prompt_pr":
            record = json.loads(_run_out("gh", "pr", "view", str(t["pr"]), "--repo", REPO, "--json", "state,mergeCommit"))
            if record["state"] != "MERGED" or record["mergeCommit"]["oid"] != t["commit"]:
                raise ValueError("Prior merge evidence mismatch")
            run("gh", "pr", "checks", str(t["pr"]), "--repo", REPO, "--required")
    branch = f"roadmap/v2.1-{i}"
    ref = "refs/heads/" + branch
    base = _run_out("git", "rev-parse", "HEAD")
    tree = _run_out("git", "rev-parse", "HEAD^{tree}")
    lock = _run_out("git", "commit-tree", tree, "-p", base, "-m", f"Claim Prompt {i} for {owner} ({uuid4()})")
    run("git", "push", "--force-with-lease=" + ref + ":", "origin", lock + ":" + ref)
    run("git", "switch", "-c", branch, lock)
    return {"branch": branch, "claim": lock, "owner": owner, "specification": q["tasks"][i - 13]["path"]}


def _save_queue_and_progress(root: Path, q: dict[str, Any], *, emergency_stop: bool = False) -> None:
    (root / QUEUE).write_text(json.dumps(q, indent=2) + "\n", encoding="utf-8")
    (root / PROGRESS_DOC).write_text(
        render_progress_markdown(q, emergency_stop=emergency_stop), encoding="utf-8"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="ThreadsWorks Roadmap V2.1 development controller")
    parser.add_argument("--claim", metavar="OWNER")
    parser.add_argument("--check-stop", action="store_true")
    parser.add_argument("--acquire-lock", metavar="OWNER")
    parser.add_argument("--heartbeat", metavar="OWNER")
    parser.add_argument("--release-lock", metavar="OWNER")
    parser.add_argument("--ttl", type=int, default=None)
    parser.add_argument("--sync-integration", action="store_true")
    parser.add_argument("--start-prompt", type=int, metavar="ID")
    parser.add_argument("--owner", metavar="OWNER")
    parser.add_argument("--record-attempt", type=int, metavar="ID")
    parser.add_argument("--reason", default="")
    parser.add_argument("--complete-prompt", type=int, metavar="ID")
    parser.add_argument("--commit", default="")
    parser.add_argument("--tests-json", default="")
    parser.add_argument("--checkpoint", default="")
    parser.add_argument("--open-milestone-pr", type=int, metavar="END_ID")
    parser.add_argument("--render-progress", action="store_true")
    args = parser.parse_args()

    q = json.loads((ROOT / QUEUE).read_text(encoding="utf-8"))
    validate(ROOT, q)

    if args.check_stop:
        res = check_remote_stop_controls(q)
        print(json.dumps(res))
        if not res["ok"]:
            raise SystemExit(2)
        return

    if args.acquire_lock:
        _verify_origin()
        print(json.dumps(acquire_lock(q, args.acquire_lock, ttl_seconds=args.ttl)))
        return

    if args.heartbeat:
        _verify_origin()
        print(json.dumps(heartbeat_lock(q, args.heartbeat)))
        return

    if args.release_lock:
        _verify_origin()
        print(json.dumps(release_lock(q, args.release_lock)))
        return

    if args.sync_integration:
        _verify_origin()
        print(json.dumps(sync_integration_branch(q)))
        return

    if args.start_prompt is not None:
        if not args.owner:
            raise SystemExit("--owner is required with --start-prompt")
        task = start_prompt(q, args.start_prompt, args.owner, args.checkpoint)
        _save_queue_and_progress(ROOT, q)
        print(json.dumps({"started": args.start_prompt, "branch": task["branch"], "checkpoint": task["checkpoint"]}))
        return

    if args.record_attempt is not None:
        if not args.reason.strip():
            raise SystemExit("--reason is required with --record-attempt")
        res = record_attempt(q, args.record_attempt, args.reason)
        _save_queue_and_progress(ROOT, q)
        print(json.dumps(res))
        return

    if args.complete_prompt is not None:
        tests = json.loads(args.tests_json) if args.tests_json else {}
        res = complete_prompt(q, args.complete_prompt, args.commit, tests, args.checkpoint)
        _save_queue_and_progress(ROOT, q)
        print(json.dumps(res))
        return

    if args.open_milestone_pr is not None:
        res = open_milestone_pr(q, args.open_milestone_pr)
        _save_queue_and_progress(ROOT, q)
        print(json.dumps(res))
        return

    if args.render_progress:
        (ROOT / PROGRESS_DOC).write_text(render_progress_markdown(q), encoding="utf-8")
        print(json.dumps({"rendered": PROGRESS_DOC}))
        return

    state, number = select(q)
    completed_dev = sum(1 for t in q["tasks"] if t["status"] == "engineering_complete")
    result: dict[str, Any] = {
        "specifications": 19,
        "mode": execution_mode(q),
        "state": state,
        "prompt": number,
        "integration_branch": integration_branch_name(q),
        "completed_dev": completed_dev,
        "next_milestone": next_milestone_for(q, number),
    }
    if args.claim:
        if state != "eligible":
            raise SystemExit(f"Claim refused: {state}")
        result.update(claim(q, number, args.claim))
    print(json.dumps(result))


if __name__ == "__main__":
    main()
