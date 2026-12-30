"""Exercise the production rollout guards against isolated command doubles."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
from verify_image_source import IMAGE, REPOSITORY, platform_image, check_health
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

    def test_auto_release_pr_guards_reject_draft_conflict_failed_ci_missing_label_and_emergency_stop(self):
        fake_gh = r'''#!/usr/bin/env python3
import json, os, sys
case = os.environ["PR_CASE"]
pr = {
    "number": 200,
    "state": "OPEN",
    "isDraft": case == "draft",
    "baseRefName": "main",
    "headRepositoryOwner": {"login": "fork-user" if case == "fork" else "example"},
    "mergeable": "CONFLICTING" if case == "conflict" else "MERGEABLE",
    "mergeStateStatus": "DIRTY" if case == "conflict" else "CLEAN",
    "labels": [] if case == "no_label" else [{"name": "auto-release"}],
    "statusCheckRollup": [{"name": "ThreadsWorks validation", "conclusion": "FAILURE" if case == "failed_ci" else "SUCCESS"}],
}
print(json.dumps(pr))
'''
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            gh_bin = work / "gh"
            gh_bin.write_text(fake_gh)
            gh_bin.chmod(0o755)
            base_env = {
                **os.environ,
                "PATH": f"{work}:{os.environ['PATH']}",
                "PR_NUMBER": "200",
                "GITHUB_REPOSITORY": "example/repo",
                "AUTO_RELEASE_EMERGENCY_STOP": "false",
            }
            # Eligible PR passes
            ok = subprocess.run(
                ["bash", "scripts/release/check-auto-release-pr.sh"],
                cwd=ROOT, capture_output=True, text=True, timeout=5,
                env={**base_env, "PR_CASE": "eligible"},
            )
            self.assertEqual(ok.returncode, 0)

            # Ineligible PRs fail closed
            for case in ("draft", "conflict", "failed_ci", "no_label", "fork"):
                with self.subTest(case=case):
                    res = subprocess.run(
                        ["bash", "scripts/release/check-auto-release-pr.sh"],
                        cwd=ROOT, capture_output=True, text=True, timeout=5,
                        env={**base_env, "PR_CASE": case},
                    )
                    self.assertNotEqual(res.returncode, 0)

            # Emergency stop halts even an eligible PR
            halted = subprocess.run(
                ["bash", "scripts/release/check-auto-release-pr.sh"],
                cwd=ROOT, capture_output=True, text=True, timeout=5,
                env={**base_env, "PR_CASE": "eligible", "AUTO_RELEASE_EMERGENCY_STOP": "true"},
            )
            self.assertNotEqual(halted.returncode, 0)

    def test_smoke_check_passes_healthy_and_fails_broken_release(self):
        fake_curl = r'''#!/usr/bin/env python3
import os, sys
out_idx = sys.argv.index("-o") + 1
out_path = sys.argv[out_idx]
url = sys.argv[-1]
fail_mode = os.environ.get("SMOKE_FAIL", "")
if fail_mode == "health" and url.endswith("/api/health"):
    open(out_path, "w").write("error")
    print("503", end="")
else:
    if url.endswith("/api/health"):
        status = "failed" if fail_mode == "reported" else "ok"
        rev = "rev-123-fake" if fail_mode == "substring" else "rev-123"
        open(out_path, "w").write('{"status":"%s","revision":"%s"}' % (status, rev))
    elif url.endswith("/robots.txt"):
        open(out_path, "w").write("User-agent: *\nSitemap: https://threadsworks.com/sitemap.xml\n")
    elif url.endswith("/sitemap.xml"):
        open(out_path, "w").write("<urlset></urlset>")
    else:
        open(out_path, "w").write("<html><title>ThreadsWorks</title></html>")
    print("200", end="")
'''
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            c = work / "curl"
            c.write_text(fake_curl)
            c.chmod(0o755)
            env = {**os.environ, "PATH": f"{work}:{os.environ['PATH']}"}
            ok = subprocess.run(
                ["bash", "scripts/release/smoke-check.sh", "https://example.invalid", "rev-123"],
                cwd=ROOT, capture_output=True, text=True, timeout=5, env=env,
            )
            self.assertEqual(ok.returncode, 0)
            bad = subprocess.run(
                ["bash", "scripts/release/smoke-check.sh", "https://example.invalid", "rev-123"],
                cwd=ROOT, capture_output=True, text=True, timeout=5,
                env={**env, "SMOKE_FAIL": "health"},
            )
            self.assertNotEqual(bad.returncode, 0)
            for mode in ("reported", "substring"):
                with self.subTest(mode=mode):
                    failed = subprocess.run(bad.args, cwd=ROOT, capture_output=True, text=True,
                                            timeout=5, env={**env, "SMOKE_FAIL": mode})
                    self.assertNotEqual(failed.returncode, 0)

    def test_notify_release_writes_audit_json_without_fabricating_delivery(self):
        with tempfile.TemporaryDirectory() as directory:
            audit_file = Path(directory) / "audit.json"
            res = subprocess.run(
                ["python3", "scripts/release/notify-release.py"],
                cwd=ROOT, capture_output=True, text=True, timeout=5,
                env={
                    **os.environ,
                    "RELEASE_STATUS": "success",
                    "RELEASE_STAGE": "production",
                    "SOURCE_COMMIT": SHA,
                    "RELEASE_NOTIFY_TO": "henkedouglas1@gmail.com",
                    "RESEND_API_KEY": "",
                    "RELEASE_SMTP_HOST": "",
                    "RELEASE_AUDIT_FILE": str(audit_file),
                },
            )
            self.assertEqual(res.returncode, 0)
            data = json.loads(audit_file.read_text(encoding="utf-8"))
            self.assertEqual(data["recipient"], "henkedouglas1@gmail.com")
            self.assertEqual(data["notificationDelivery"], "not_configured")

    def test_verified_provenance_is_attempt_scoped_and_single_line(self):
        import runpy
        collect = runpy.run_path(str(ROOT / "scripts/release/read-provenance.py"))["collect"]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            common = dict(commit="a"*40, imageDigest=IMAGE+"@sha256:"+"b"*64,
                          rollbackRevision="threadsworks-old")
            for stage in ("preview", "production"):
                folder = root / f"verified-{stage}-2"
                folder.mkdir()
                path = folder / f"{stage}.json"
                record = {**common, stage+"Revision": "threadsworks-"+stage}
                path.write_text(json.dumps(record))
                self.assertEqual(collect(root, 2)[stage+"Revision"], "threadsworks-"+stage)
            self.assertRaises(ValueError, collect, root, 1)
            for invalid in ({"commit": "c"*40}, {"imageDigest": "latest"},
                            {"imageDigest": "unrelated/app@sha256:"+"b"*64},
                            {"productionRevision": "threadsworks-live\nother=value"}):
                path.write_text(json.dumps({**record, **invalid}))
                self.assertRaises(ValueError, collect, root, 2)

    def test_health_requires_both_source_and_runtime_identity(self):
        rev = "threadsworks-live"
        good = dict(status="ok", service="threadsworks", revision=rev, buildRepository=REPOSITORY,
                    commitSha=SHA, runtimeCommitSha=SHA, buildCommitSha=SHA, commitMetadataMismatch=False)
        check_health(good, rev, SHA)
        for key, value in dict(status="failed", service="other", revision=rev+"-old",
                               buildRepository="other/app", commitSha="c"*40, runtimeCommitSha="b"*40,
                               buildCommitSha=None, commitMetadataMismatch=True).items():
            with self.subTest(key=key):
                self.assertRaises(ValueError, check_health, {**good, key: value}, rev, SHA)
                self.assertRaises(ValueError, check_health, {k:v for k,v in good.items() if k!=key}, rev, SHA)

    def test_exact_platform_digest_and_repository_only(self):
        index, child = ["sha256:" + c*64 for c in "ab"]
        selected = IMAGE+"@"+child
        platform = {"os":"linux","architecture":"amd64"}
        item = {"platform":platform, "digest":child}
        read = lambda _: {"manifests":[item]}
        self.assertEqual(platform_image(index, IMAGE+"@"+index, read), selected)
        self.assertEqual(platform_image(index, selected, read), selected)
        self.assertEqual(platform_image(child, selected, lambda _: {"layers":[]}), selected)
        for image in ("other/repo@"+child, IMAGE+"@sha256:"+"c"*64):
            self.assertRaises(ValueError, platform_image, index, image, read)
        for manifests in ([], [item,item], [{"platform":{"os":"linux","architecture":"arm64"}, "digest":child}]):
            self.assertRaises(ValueError, platform_image, index, selected, lambda _: {"manifests":manifests})

    def test_rollback_does_not_invent_image_identity(self):
        import runpy
        collect = runpy.run_path(str(ROOT / "scripts/release/read-provenance.py"))["collect"]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "production.json"
            record = dict(rollbackOnly=True, productionRevision="threadsworks-old", rollbackRevision="threadsworks-new")
            path.write_text(json.dumps(record))
            result = collect(root, 1)
            self.assertEqual(result["rollbackOnly"], "true")
            self.assertNotIn("commit", result)
            self.assertNotIn("imageDigest", result)
            path.write_text(json.dumps({**record, "commit":SHA}))
            self.assertRaises(ValueError, collect, root, 1)

    def test_image_metadata_writer(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.json"
            base = ["node", "scripts/release/write-source.cjs", str(path)]
            subprocess.run([*base, REPOSITORY, SHA], cwd=ROOT, check=True)
            self.assertEqual(json.loads(path.read_text()), {"repository":REPOSITORY, "commit":SHA})
            for args in (["", SHA], [REPOSITORY, ""], [REPOSITORY, "bad"]):
                self.assertNotEqual(subprocess.run([*base, *args], cwd=ROOT, capture_output=True).returncode, 0)

    def test_autonomous_workflows_enforce_concurrency_and_emergency_stop(self):
        auto_merge = (ROOT / ".github/workflows/autonomous-auto-merge.yml").read_text(encoding="utf-8")
        self.assertIn("AUTO_RELEASE_EMERGENCY_STOP", auto_merge)
        self.assertIn("gh pr merge", auto_merge)
        self.assertIn("--auto", auto_merge)

        release_wf = (ROOT / ".github/workflows/autonomous-release-pipeline.yml").read_text(encoding="utf-8")
        self.assertIn("cancel-in-progress: false", release_wf)
        self.assertIn("henkedouglas1@gmail.com", release_wf)


if __name__ == "__main__":
    unittest.main()
