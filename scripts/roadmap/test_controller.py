import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from controller import (
    GATES,
    QUEUE,
    ROOT,
    acquire_lock,
    check_remote_stop_controls,
    complete_prompt,
    heartbeat_lock,
    record_attempt,
    release_lock,
    render_progress_markdown,
    select,
    start_prompt,
    sync_integration_branch,
    validate,
)


def _complete_tests() -> dict[str, str]:
    return {g: f"verified-{g}" for g in sorted(GATES)}


class RoadmapTests(unittest.TestCase):
    def setUp(self):
        self.live_q = json.loads((ROOT / QUEUE).read_text(encoding="utf-8"))
        self.q = copy.deepcopy(self.live_q)
        self.q["enabled"] = True
        for task in self.q["tasks"]:
            if task["id"] >= 14:
                task["status"] = "pending"
                task["attempts"] = 0
                task["branch"] = None
                task["pr"] = None
                task["milestone_pr"] = None
                task["commit"] = None
                task["tests"] = {}
                task["blockers"] = []
                task["release_status"] = "not_built"
                task["release_blockers"] = []
                task["checkpoint"] = None

    def test_integrity_and_branch_safety(self):
        validate(ROOT, self.live_q)
        validate(ROOT, self.q)

        broken_dep = copy.deepcopy(self.q)
        broken_dep["tasks"][1]["depends_on"] = [12]
        with self.assertRaises(ValueError):
            validate(ROOT, broken_dep)

        unsafe_branch = copy.deepcopy(self.q)
        unsafe_branch["integration_branch"] = "main"
        with self.assertRaises(ValueError):
            validate(ROOT, unsafe_branch)

        dup_branch = copy.deepcopy(self.q)
        dup_branch["lock_branch"] = dup_branch["integration_branch"]
        with self.assertRaises(ValueError):
            validate(ROOT, dup_branch)

    def test_continuous_mode_decouples_development_from_release_verification(self):
        # Baseline QA is still pending and Prompt 13 release_status is preview_ready,
        # yet Prompt 13 is engineering_complete -> Prompt 14 must be immediately eligible.
        self.assertEqual(self.q["baseline"]["authenticated_qa"], "pending")
        self.assertEqual(self.q["tasks"][0]["status"], "engineering_complete")
        self.assertEqual(self.q["tasks"][0]["release_status"], "preview_ready")
        self.assertEqual(select(self.q), ("eligible", 14))

        # Disabled queue or active emergency stop still halts immediately.
        self.assertEqual(select(self.q, emergency_stop=True), ("emergency_stop", None))
        disabled = copy.deepcopy(self.q)
        disabled["enabled"] = False
        self.assertEqual(select(disabled), ("disabled", None))

    def test_consecutive_progression_14_to_31_and_milestone_detection(self):
        milestones_hit = []
        for prompt_id in range(14, 32):
            state, selected = select(self.q)
            self.assertEqual((state, selected), ("eligible", prompt_id))
            start_prompt(self.q, prompt_id, "runner-1", f"Starting {prompt_id}", now=1700000000 + prompt_id)
            self.assertEqual(select(self.q), ("resume", prompt_id))
            sha = f"{prompt_id:040x}"
            res = complete_prompt(
                self.q, prompt_id, sha, _complete_tests(), f"Completed {prompt_id}", now=1700000100 + prompt_id
            )
            self.assertEqual(res["status"], "engineering_complete")
            if res["reached_milestone"]:
                milestones_hit.append(prompt_id)
            # Release status must remain independent (never auto-promoted to verified)
            task = [t for t in self.q["tasks"] if t["id"] == prompt_id][0]
            self.assertEqual(task["release_status"], "not_built")

        self.assertEqual(milestones_hit, [15, 17, 23, 28, 31])
        self.assertEqual(select(self.q), ("finished", None))

    def test_interruption_recovery_and_bounded_retries(self):
        start_prompt(self.q, 14, "runner-a", "Step 2 implemented", now=1700000000)
        # Simulated restart: in_progress with < 3 attempts resumes directly without resetting
        self.assertEqual(select(json.loads(json.dumps(self.q))), ("resume", 14))

        a1 = record_attempt(self.q, 14, "lint error", now=1700000010)
        self.assertFalse(a1["paused"])
        self.assertEqual(a1["backoff_seconds"], 30)
        self.assertEqual(select(self.q), ("resume", 14))

        a2 = record_attempt(self.q, 14, "test failure", now=1700000050)
        self.assertFalse(a2["paused"])
        self.assertEqual(a2["backoff_seconds"], 60)
        self.assertEqual(select(self.q), ("resume", 14))

        a3 = record_attempt(self.q, 14, "persistent regression", now=1700000120)
        self.assertTrue(a3["paused"])
        self.assertEqual(a3["status"], "blocked")
        # Must stop for reconciliation and never skip to Prompt 15
        self.assertEqual(select(self.q), ("reconcile", 14))

    def test_out_of_order_and_missing_evidence_guards(self):
        broken = copy.deepcopy(self.q)
        broken["tasks"][2]["status"] = "in_progress"  # Prompt 15 started while 14 is pending
        self.assertEqual(select(broken), ("out_of_order", 15))

        missing_ev = copy.deepcopy(self.q)
        missing_ev["tasks"][0]["tests"] = {"typescript": "ok"}  # Incomplete gates on 13
        self.assertEqual(select(missing_ev), ("missing_evidence", 13))

        with self.assertRaises(ValueError):
            complete_prompt(self.q, 14, "a" * 40, {"typescript": "only-one-gate"})

    def test_atomic_remote_lock_stale_recovery_and_dual_stop_controls(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            origin = base / "origin.git"
            repo = base / "agent"

            def git(cwd, *args, check=True):
                return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=check)

            git(base, "init", "--bare", str(origin))
            git(base, "init", "-b", "main", str(repo))
            git(repo, "config", "user.name", "threadsworks-dev-bot")
            git(repo, "config", "user.email", "bot@example.test")
            git(repo, "remote", "add", "origin", str(origin))

            (repo / "docs").mkdir(parents=True, exist_ok=True)
            q_disabled = copy.deepcopy(self.q)
            q_disabled["enabled"] = False
            (repo / QUEUE).write_text(json.dumps(q_disabled, indent=2), encoding="utf-8")
            git(repo, "add", QUEUE)
            git(repo, "commit", "-m", "initial disabled queue")
            git(repo, "push", "-u", "origin", "main")

            # 1. Stop control blocks lock when origin/main has enabled=false
            stop1 = check_remote_stop_controls(self.q, cwd=repo)
            self.assertFalse(stop1["ok"])
            self.assertFalse(stop1["main_enabled"])
            with self.assertRaises(RuntimeError):
                acquire_lock(self.q, "runner-1", now=1000, cwd=repo)

            # 2. Enable queue on origin/main -> stop control clears
            q_enabled = copy.deepcopy(self.q)
            q_enabled["enabled"] = True
            (repo / QUEUE).write_text(json.dumps(q_enabled, indent=2), encoding="utf-8")
            git(repo, "add", QUEUE)
            git(repo, "commit", "-m", "enable queue")
            git(repo, "push", "origin", "main")

            stop2 = check_remote_stop_controls(self.q, cwd=repo)
            self.assertTrue(stop2["ok"])

            # 3. Acquire exclusive lock as runner-1; runner-2 is blocked while lease is active
            lock1 = acquire_lock(self.q, "runner-1", ttl_seconds=600, now=1000, cwd=repo)
            self.assertEqual(lock1["owner"], "runner-1")
            with self.assertRaises(RuntimeError):
                acquire_lock(self.q, "runner-2", ttl_seconds=600, now=1200, cwd=repo)

            # 4. Heartbeat extends runner-1 lease; runner-2 still blocked at t=1700
            hb = heartbeat_lock(self.q, "runner-1", now=1500, cwd=repo)
            self.assertEqual(hb["heartbeat_epoch"], 1500)
            with self.assertRaises(RuntimeError):
                acquire_lock(self.q, "runner-2", ttl_seconds=600, now=1700, cwd=repo)

            # 5. After TTL expires (t=2200 > 1500+600), runner-2 conservatively recovers lock
            lock2 = acquire_lock(self.q, "runner-2", ttl_seconds=600, now=2200, cwd=repo)
            self.assertEqual(lock2["owner"], "runner-2")
            self.assertEqual(lock2["recovered_from"], "runner-1")

            # 6. Wrong owner cannot release lock; actual owner releases cleanly
            with self.assertRaises(RuntimeError):
                release_lock(self.q, "runner-1", cwd=repo)
            rel = release_lock(self.q, "runner-2", cwd=repo)
            self.assertTrue(rel["released"])

            # 7. Sync integration branch creates roadmap/v2.1-integration from origin/main
            synced = sync_integration_branch(self.q, cwd=repo)
            self.assertEqual(synced["branch"], "roadmap/v2.1-integration")
            self.assertEqual(synced["synced_from"], "origin/main")

            # 8. 2-tap mobile emergency stop branch immediately halts controller even while enabled=true
            git(repo, "push", "origin", "HEAD:refs/heads/roadmap/v2.1-stop")
            stop3 = check_remote_stop_controls(self.q, cwd=repo)
            self.assertFalse(stop3["ok"])
            self.assertTrue(stop3["stop_branch_present"])
            with self.assertRaises(RuntimeError):
                acquire_lock(self.q, "runner-3", now=2500, cwd=repo)

    def test_mobile_progress_dashboard_rendering(self):
        md = render_progress_markdown(self.q, emergency_stop=False, now=1700000000)
        self.assertIn("ThreadsWorks V2.1 — Live Development Progress", md)
        self.assertIn("roadmap/v2.1-integration", md)
        self.assertIn("roadmap/v2.1-stop", md)
        self.assertIn("| 13 | Marketplace Improvements | `engineering_complete` | `preview_ready`", md)
        self.assertIn("| 14 | Shared Intelligence & Memory | `pending` | `not_built`", md)

    def test_legacy_per_prompt_pr_mode_preserved(self):
        legacy = copy.deepcopy(self.q)
        legacy["execution_mode"] = "per_prompt_pr"
        self.assertEqual(select(legacy), ("baseline_review", 12))
        legacy["baseline"]["authenticated_qa"] = "verified"
        self.assertEqual(select(legacy), ("release_review", 13))
        legacy["tasks"][0]["release_status"] = "verified"
        self.assertEqual(select(legacy), ("eligible", 14))


if __name__ == "__main__":
    unittest.main()
