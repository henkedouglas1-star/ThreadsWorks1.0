"""Read-only by default. Claim creates one remote task branch exclusively."""
import argparse
import hashlib
import json
import re
import subprocess
from uuid import uuid4
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUEUE = "docs/DEVELOPMENT_QUEUE.json"
RELEASE_ENDS = (13, 15, 17, 23, 28, 31)
REPO = "henkedouglas1-star/ThreadsWorks1.0"
GATES = {"typescript", "authentication", "regression", "production_build", "server_syntax",
         "responsive", "feature_tests", "authorization", "ci", "documentation"}


def validate(root, q):
    if q["roadmap"] != "V2.1" or q["repository"] != REPO or q["schema_version"] != 1 or type(q["enabled"]) is not bool:
        raise ValueError("Unsupported queue")
    manifest = dict(line.split(None, 1)[::-1] for line in
                    (root / "docs/roadmap-v2.1/specifications.sha256").read_text().splitlines())
    if [t["id"] for t in q["tasks"]] != list(range(13, 32)):
        raise ValueError("Invalid roadmap order")
    for t in q["tasks"]:
        i, path = t["id"], t["path"]
        if not re.fullmatch(rf"docs/prompts/{i}-[a-z0-9-]+\.md", path) or t["depends_on"] != [i-1]:
            raise ValueError(f"Invalid dependency or path for {i}")
        raw = (root / path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != manifest.get(path):
            raise ValueError(f"Specification digest mismatch: {i}")
        content = raw.decode()
        if content.splitlines()[0] != f"# Prompt {i} — {t['title']}" or not all(
                label in content for label in ("## Objective", "## Implementation scope", "## Acceptance criteria", "## Required validation")):
            raise ValueError(f"Incomplete specification: {i}")
    if set(manifest) != {t["path"] for t in q["tasks"]}:
        raise ValueError("Manifest does not match queue")


def select(q):
    if not q["enabled"]:
        return "disabled", None
    if q["baseline"].get("authenticated_qa") != "verified":
        return "baseline_review", 12
    unfinished = False
    for t in q["tasks"]:
        if unfinished and t["status"] != "pending":
            return "out_of_order", t["id"]
        unfinished |= t["status"] != "engineering_complete"
    for t in q["tasks"]:
        i = t["id"]
        if t["status"] == "engineering_complete":
            if not (t.get("pr") and re.fullmatch(r"[a-f0-9]{40}", t.get("commit") or "")
                    and isinstance(t.get("tests"), dict) and all(t["tests"].get(g) for g in GATES)):
                return "missing_evidence", i
            if i in RELEASE_ENDS and t["release_status"] != "verified":
                return "release_review", i
            continue
        if t["status"] != "pending" or t["blockers"] or t["attempts"] >= 3:
            return "reconcile", i
        return "eligible", i
    return "finished", None


def run(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def claim(q, i, owner):
    if not re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", owner):
        raise ValueError("Supply a unique runner identity")
    remote = run("git", "remote", "get-url", "--push", "origin").removesuffix(".git")
    if remote not in {f"https://github.com/{REPO}", f"git@github.com:{REPO}"}:
        raise ValueError("Expected the ThreadsWorks GitHub origin")
    run("git", "fetch", "origin", "main")
    if run("git", "rev-parse", "HEAD") != run("git", "rev-parse", "FETCH_HEAD") or run("git", "status", "--porcelain"):
        raise ValueError("Start from a clean checkout of current main")
    for t in q["tasks"][:i-13]:
        record = json.loads(run("gh", "pr", "view", str(t["pr"]), "--repo", REPO, "--json", "state,mergeCommit"))
        if record["state"] != "MERGED" or record["mergeCommit"]["oid"] != t["commit"]:
            raise ValueError("Prior merge evidence mismatch")
        run("gh", "pr", "checks", str(t["pr"]), "--repo", REPO, "--required")
    branch = f"roadmap/v2.1-{i}"
    ref = "refs/heads/" + branch
    base = run("git", "rev-parse", "HEAD")
    tree = run("git", "rev-parse", "HEAD^{tree}")
    lock = run("git", "commit-tree", tree, "-p", base, "-m", f"Claim Prompt {i} for {owner} ({uuid4()})")
    # Empty expected SHA means create only. Never replace a previous claim, even after a crash.
    run("git", "push", "--force-with-lease=" + ref + ":", "origin", lock + ":" + ref)
    run("git", "switch", "-c", branch, lock)
    return {"branch": branch, "claim": lock, "owner": owner, "specification": q["tasks"][i-13]["path"]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--claim", metavar="OWNER")
    args = parser.parse_args()
    q = json.loads((ROOT / QUEUE).read_text())
    validate(ROOT, q)
    state, number = select(q)
    result = {"specifications": 19, "state": state, "prompt": number}
    if args.claim:
        if state != "eligible":
            raise SystemExit(f"Claim refused: {state}")
        result.update(claim(q, number, args.claim))
    print(json.dumps(result))


if __name__ == "__main__":
    main()
