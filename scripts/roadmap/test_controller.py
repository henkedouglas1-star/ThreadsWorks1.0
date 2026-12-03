import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from controller import GATES, ROOT, QUEUE, select, validate


class RoadmapTests(unittest.TestCase):
    def setUp(self):
        self.q = json.loads((ROOT / QUEUE).read_text())
        for task in self.q["tasks"]:
            task.update(status="pending", blockers=[], attempts=0, tests=None, commit=None, pr=None, release_status="not_built")
        self.q.update(enabled=True)
        self.q["baseline"]["authenticated_qa"] = "verified"

    def test_integrity(self):
        validate(ROOT, self.q)
        broken = copy.deepcopy(self.q)
        broken["tasks"][1]["depends_on"] = [12]
        with self.assertRaises(ValueError):
            validate(ROOT, broken)

    def test_pause_restart_and_order(self):
        self.assertEqual(select(self.q), ("eligible", 13))
        for state in ("blocked", "paused", "in_progress", "awaiting_review", "failed"):
            self.q["tasks"][0]["status"] = state
            self.assertEqual(select(json.loads(json.dumps(self.q))), ("reconcile", 13))
        self.q["tasks"][1]["status"] = "in_progress"
        self.assertEqual(select(self.q), ("out_of_order", 14))
        self.q["enabled"] = False
        self.assertEqual(select(self.q), ("disabled", None))

    def test_evidence_release_and_budget(self):
        first = self.q["tasks"][0]
        first.update(attempts=3)
        self.assertEqual(select(self.q), ("reconcile", 13))
        first.update(status="engineering_complete")
        self.assertEqual(select(self.q), ("missing_evidence", 13))
        first.update(commit="a"*40, pr=101, tests={g:"recorded evidence" for g in GATES})
        self.assertEqual(select(self.q), ("release_review", 13))
        first.update(release_status="verified")
        self.assertEqual(select(self.q), ("eligible", 14))

    def test_git_claim_survives_process_restart(self):
        with tempfile.TemporaryDirectory() as path:
            def git(*args, check=True):
                return subprocess.run(["git", *args], cwd=path, capture_output=True, text=True, check=check)
            git("init", "--bare", "origin")
            git("init", "agent")
            git("-C", "agent", "-c", "user.name=test", "-c", "user.email=test@example.test",
                "commit", "--allow-empty", "-m", "checkpoint")
            ref = "refs/heads/roadmap/v2.1-13"
            def acquire():
                return git("-C", "agent", "push", "--force-with-lease="+ref+":", "../origin", "HEAD:"+ref, check=False)
            self.assertEqual(acquire().returncode, 0)
            git("-C", "agent", "-c", "user.name=test", "-c", "user.email=test@example.test",
                "commit", "--allow-empty", "-m", "second owner")
            self.assertNotEqual(acquire().returncode, 0)
            self.assertEqual(git("--git-dir=origin", "log", "-1", "--format=%s", ref).stdout.strip(), "checkpoint")
