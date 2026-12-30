import copy
import json
import unittest
from stage_growth_config import ARTICLE_KEY, ARTICLE_VALUE, RUNTIME_SA, SECRET_NAMES, StageError, stage

PROD = "threadsworks-prod"
PREVIEW = "threadsworks-preview"
STAGED = "threadsworks-growth-config-123"


def make_service(latest=PREVIEW):
    return {"metadata": {"generation": 12},
            "status": {"latestReadyRevisionName": latest, "latestCreatedRevisionName": latest,
                       "traffic": [{"revisionName": PROD, "percent": 100},
                                   {"revisionName": PREVIEW, "tag": "preview"}]}}


def make_revision(configured=False):
    env = [{"name": "THREADSWORKS_DISABLE_BACKGROUND_WORKERS", "value": "1"},
           {"name": "UNRELATED", "value": "FAKE_VALUE_NOT_PRINTED"}]
    if configured:
        env.extend({"name": key, "valueFrom": {"secretKeyRef": {"name": key, "key": "latest"}}} for key in SECRET_NAMES)
        env.append({"name": ARTICLE_KEY, "value": ARTICLE_VALUE})
    else:
        env.append({"name": SECRET_NAMES[1], "value": "FAKE_REFRESH_SECRET_NOT_PRINTED"})
    return {"spec": {"serviceAccountName": RUNTIME_SA, "containers": [{"image": "test@sha256:digest", "env": env}]},
            "status": {"conditions": [{"type": "Ready", "status": "True"}]}}


class FakeCloud:
    def __init__(self, before=None, after=None, service=None, fail=False, drift=False):
        self.before = before or make_revision()
        self.after = after or make_revision(True)
        self.initial = service or make_service()
        self.fail = fail
        self.drift = drift
        self.updated = False
        self.calls = []

    def __call__(self, args, timeout=45):
        self.calls.append(args)
        if args[:3] == ["run", "services", "describe"]:
            if self.updated:
                result = make_service(STAGED)
                if self.drift:
                    result["status"]["traffic"][0]["revisionName"] = STAGED
                return json.dumps(result)
            return json.dumps(self.initial)
        if args[:3] == ["run", "revisions", "describe"]:
            return json.dumps(self.after if args[3] == STAGED else self.before)
        if args[:3] == ["run", "services", "update"]:
            if self.fail:
                raise StageError("PERMISSION_DENIED_CHECK_RUNTIME_SECRET_ACCESS")
            self.updated = True
            return "{}"
        raise AssertionError("Unapproved cloud call")


class TestStageGrowthConfig(unittest.TestCase):
    def test_stage_no_traffic_with_existing_secret_references(self):
        cloud = FakeCloud()
        summary = stage(cloud, "123")
        self.assertEqual(summary["status"], "STAGED")
        self.assertTrue(summary["productionTrafficUnchanged"])
        command = next(args for args in cloud.calls if args[:3] == ["run", "services", "update"])
        self.assertIn("--no-traffic", command)
        self.assertNotIn("--tag", command)
        self.assertEqual(command[command.index("--remove-env-vars") + 1], SECRET_NAMES[1])
        self.assertEqual(command[command.index("--update-secrets") + 1],
                         ",".join(f"{key}={key}:latest" for key in SECRET_NAMES))
        self.assertEqual(command[command.index("--update-env-vars") + 1], "^~^" + ARTICLE_KEY + "=" + ARTICLE_VALUE)
        self.assertNotIn("FAKE_", json.dumps(cloud.calls))
        self.assertNotIn("FAKE_", json.dumps(summary))
        self.assertFalse(any("access" in args or "update-traffic" in args for args in cloud.calls))

    def test_requires_isolated_worker_disabled_preview(self):
        cloud = FakeCloud(service=make_service(PROD))
        with self.assertRaisesRegex(StageError, "EXPECTED_READY_ZERO_TRAFFIC_PREVIEW"):
            stage(cloud, "123")
        self.assertFalse(cloud.updated)

    def test_permission_failure_preserves_production_check(self):
        cloud = FakeCloud(fail=True)
        with self.assertRaisesRegex(StageError, "PERMISSION_DENIED"):
            stage(cloud, "123")
        self.assertFalse(cloud.updated)

    def test_idempotence_does_not_update(self):
        cloud = FakeCloud(before=make_revision(True))
        self.assertEqual(stage(cloud, "123")["status"], "ALREADY_STAGED")
        self.assertFalse(cloud.updated)

    def test_reject_existing_different_reference_before_mutation(self):
        rev = make_revision(True)
        ref = rev["spec"]["containers"][0]["env"][2]["valueFrom"]["secretKeyRef"]
        ref["name"] = "other-secret"
        cloud = FakeCloud(before=rev)
        with self.assertRaisesRegex(StageError, "EXISTING_SECRET_REFERENCE_REQUIRES_REVIEW"):
            stage(cloud, "123")
        self.assertFalse(cloud.updated)

    def test_reject_traffic_drift(self):
        cloud = FakeCloud(drift=True)
        with self.assertRaisesRegex(StageError, "TRAFFIC_DRIFT"):
            stage(cloud, "123")

    def test_detect_unrelated_environment_drift(self):
        after = make_revision(True)
        after["spec"]["containers"][0]["env"][1]["value"] = "CHANGED"
        cloud = FakeCloud(after=after)
        with self.assertRaisesRegex(StageError, "UNRELATED_ENVIRONMENT_CHANGED"):
            stage(cloud, "123")

    def test_preserve_pinned_canonical_version(self):
        before = make_revision()
        before["spec"]["containers"][0]["env"].append({"name": SECRET_NAMES[0], "valueFrom": {"secretKeyRef": {"name": SECRET_NAMES[0], "key": "3"}}})
        after = make_revision(True)
        after["spec"]["containers"][0]["env"][2]["valueFrom"]["secretKeyRef"]["key"] = "3"
        cloud = FakeCloud(before=before, after=after)
        self.assertEqual(stage(cloud, "123")["status"], "STAGED")
        update = next(args for args in cloud.calls if args[:3] == ["run", "services", "update"])
        self.assertEqual(update[update.index("--update-secrets") + 1], SECRET_NAMES[1] + "=" + SECRET_NAMES[1] + ":latest")


if __name__ == "__main__":
    unittest.main()
