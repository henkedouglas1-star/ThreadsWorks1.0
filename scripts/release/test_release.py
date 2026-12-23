"""Exercise the production rollout guards against isolated command doubles."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SHA = "a" * 40

FAKE = r'''#!/usr/bin/env python3
import json, os, sys
from pathlib import Path

command = Path(sys.argv[0]).name
args = sys.argv[1:]
scenario = os.environ["SCENARIO"]
traffic = Path(os.environ["TRAFFIC"])
if command == "git":
    sha = "b" * 40 if scenario == "stale" else os.environ["SOURCE_COMMIT"]
    print(sha + "\trefs/heads/main")
elif command == "gh":
    if "/environments/" in args[-1]:
        print(json.dumps({"can_admins_bypass": scenario == "bypass", "protection_rules": [{
            "type": "required_reviewers", "reviewers": [{"reviewer": {"login": "henkedouglas1-star"}}]
        }]}))
    else:
        print(json.dumps([{
            "state": "approved", "user": {"login": "other" if scenario == "wrong_reviewer" else "henkedouglas1-star"},
            "environments": [{"name": "preview" if scenario == "wrong_environment" else "production"}]
        }]))
elif command == "curl":
    print(json.dumps({"status": "ok", "revision": traffic.read_text()}))
elif "update-traffic" in args:
    traffic.write_text(next(x.split("=")[1] for x in args if x.startswith("--to-revisions=")))
else:
    print(json.dumps({"status": {"traffic": [{"revisionName": traffic.read_text(), "percent": 100}]}}))
'''


class ReleaseGuardsTest(unittest.TestCase):
    def run_guard(self, script, args, scenario="", serving="threadsworks-new"):
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            fake = work / "fake"
            fake.write_text(FAKE)
            fake.chmod(0o755)
            for command in ("git", "gh", "curl", "gcloud"):
                (work / command).symlink_to(fake)
            traffic = work / "traffic"
            traffic.write_text(serving)
            result = subprocess.run(
                ["bash", f"scripts/release/{script}.sh", *args],
                cwd=ROOT, capture_output=True, text=True, timeout=5,
                env={
                    **os.environ, "PATH": f"{work}:{os.environ['PATH']}", "SCENARIO": scenario,
                    "GITHUB_REF": "refs/heads/main", "SOURCE_COMMIT": SHA, "GITHUB_RUN_ID": "1",
                    "GITHUB_REPOSITORY": "example/repo", "GITHUB_STEP_SUMMARY": str(work / "summary"),
                    "TRAFFIC": str(traffic), "CLOUD_RUN_SERVICE": "threadsworks",
                    "GCP_PROJECT": "test-project", "GCP_REGION": "us-west1",
                    "PRODUCTION_URL": "https://example.invalid",
                },
            )
            return result.returncode, traffic.read_text()

    def test_stale_releases_fail_closed(self):
        self.assertEqual(self.run_guard("require-main", [])[0], 0)
        self.assertNotEqual(self.run_guard("require-main", [], "stale")[0], 0)

    def test_founder_must_approve_the_correct_environment(self):
        self.assertEqual(self.run_guard("require-founder-approval", ["production"])[0], 0)
        for scenario in ("bypass", "wrong_reviewer", "wrong_environment"):
            with self.subTest(scenario=scenario):
                self.assertNotEqual(self.run_guard("require-founder-approval", ["production"], scenario)[0], 0)

    def test_rollback_only_moves_traffic_owned_by_the_failed_release(self):
        args = ["rollback", "threadsworks-old", "threadsworks-new"]
        self.assertEqual(self.run_guard("production-traffic", args), (0, "threadsworks-old"))
        self.assertEqual(self.run_guard("production-traffic", args, serving="threadsworks-old"), (0, "threadsworks-old"))
        self.assertEqual(self.run_guard("production-traffic", args, serving="threadsworks-external"), (1, "threadsworks-external"))

    def test_preview_workflow_invokes_replace_script_uncommented(self):
        workflow = (ROOT / ".github/workflows/cloud-run-preview-deploy.yml").read_text(encoding="utf-8")
        lines = [line.strip() for line in workflow.splitlines()]
        self.assertIn("bash scripts/release/replace-preview-service.sh", lines)
        self.assertTrue(any('ENV_UPDATES="$ENV_UPDATES"' in line for line in lines))
        self.assertTrue(any('PROD_REVISION="${{ steps.baseline.outputs.prod_revision }}"' in line for line in lines))

    def test_promote_workflow_accepts_verified_revision_image(self):
        workflow = (ROOT / ".github/workflows/cloud-run-production-promote.yml").read_text(encoding="utf-8")
        self.assertIn('"$candidate_image" != "$VERIFIED_REVISION_IMAGE"', workflow)
        self.assertIn('VERIFIED_REVISION_IMAGE="$VERIFIED_REVISION_IMAGE" python3', workflow)
        self.assertIn('if image not in allowed_images:', workflow)

    def test_preview_replace_script_strips_template_revision_name(self):
        script = (ROOT / "scripts/release/replace-preview-service.sh").read_text(encoding="utf-8")
        self.assertIn('template_meta.pop("name", None)', script)


if __name__ == "__main__":
    unittest.main()
