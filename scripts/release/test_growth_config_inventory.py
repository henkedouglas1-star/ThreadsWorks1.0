import json
import unittest
from growth_config_inventory import (ARTICLE_URLS, KEYS, PROJECT, PROJECT_NUMBER, classify_revision, inventory, qualified_secret)


class TestGrowthInventory(unittest.TestCase):
    def test_never_prints_plaintext_or_unrelated_values(self):
        data = {"spec": {"containers": [{"env": [
            {"name": "GROWTH_GOOGLE_REFRESH_TOKEN", "value": "FAKE_TOKEN_DO_NOT_PRINT"},
            {"name": "GROWTH_GA4_PROPERTY_ID", "value": "123456"},
            {"name": "CONTENTPAYS_FOUNDER_UID", "value": "FAKE_UID_DO_NOT_PRINT"},
            {"name": "STRIPE_SECRET_KEY", "value": "FAKE_STRIPE_DO_NOT_PRINT"},
            {"name": "GROWTH_ARTICLE_URLS", "value": ",".join(sorted(ARTICLE_URLS))},
        ]}]}}
        result = classify_revision(data, lambda *_: self.fail("Unexpected metadata request"))
        encoded = json.dumps(result)
        self.assertNotIn("FAKE_", encoded)
        self.assertNotIn("123456", encoded)
        self.assertNotIn("https://", encoded)
        self.assertEqual(result["configuration"]["GROWTH_GOOGLE_REFRESH_TOKEN"]["status"],
                         "plaintext_credential_requires_secure_migration")
        self.assertTrue(result["configuration"]["GROWTH_ARTICLE_URLS"]["matchesIntendedNine"])
        self.assertTrue(result["existingFounderUidConfigured"])

    def test_aliases_and_other_projects(self):
        seen = []
        data = {"metadata": {"annotations": {"run.googleapis.com/secrets":
                     "local:projects/" + PROJECT_NUMBER + "/secrets/growth-token,foreign:projects/other/secrets/unrelated"}},
                "spec": {"containers": [{"env": [
                    {"name": "GROWTH_GOOGLE_REFRESH_TOKEN", "valueFrom": {"secretKeyRef": {"name": "local", "key": "4"}}},
                    {"name": "GROWTH_BING_API_KEY", "valueFrom": {"secretKeyRef": {"name": "foreign", "key": "latest"}}},
                    {"name": "GROWTH_GOOGLE_CLIENT_SECRET", "valueFrom": {"secretKeyRef": {"name": "local", "key": "bad"}}},
                ]}]}}
        result = classify_revision(data, lambda name, version: seen.append((name, version)) or "ENABLED")
        self.assertEqual(seen, [("growth-token", "4")])
        self.assertEqual(result["configuration"]["GROWTH_BING_API_KEY"]["status"], "invalid_or_cross_project_reference")
        self.assertEqual(result["configuration"]["GROWTH_GOOGLE_CLIENT_SECRET"]["status"], "invalid_or_cross_project_reference")
        self.assertNotIn("growth-token", json.dumps(result))
        self.assertIsNone(qualified_secret("projects/foreign/secrets/key"))

    def test_inventory_only_metadata_and_exact_canonical_names(self):
        commands = []
        def fake(args):
            commands.append(args)
            if args[:3] == ["run", "services", "describe"]:
                return {"status": {"traffic": [
                    {"revisionName": "threadsworks-live", "percent": 100},
                    {"revisionName": "threadsworks-preview", "tag": "preview"}
                ], "latestReadyRevisionName": "threadsworks-preview"}}
            if args[:3] == ["run", "revisions", "list"]:
                return [{"metadata": {"name": "threadsworks-historical"}},
                        {"metadata": {"name": "different-service-revision"}}]
            if args[:3] == ["run", "revisions", "describe"]:
                return {"spec": {"containers": [{"env": [
                    {"name": "GROWTH_GOOGLE_REFRESH_TOKEN", "value": "TOKEN_NOT_PRINTED"}
                ]}]}}
            if args[:2] == ["secrets", "list"]:
                return [{"name": "projects/" + PROJECT + "/secrets/growth-google-client-secret"},
                        {"name": "projects/" + PROJECT + "/secrets/unrelated-sensitive-name"}]
            if args[:3] == ["secrets", "versions", "describe"]:
                return {"state": "ENABLED"}
            self.fail("Unexpected command")
        result = inventory(fake)
        self.assertEqual(result["revisionsInspected"], 3)
        self.assertEqual(result["revisionReports"][0]["roles"], ["production_100_percent"])
        encoded = json.dumps(result)
        self.assertNotIn("TOKEN_NOT_PRINTED", encoded)
        self.assertNotIn("unrelated-sensitive-name", encoded)
        self.assertNotIn("different-service", encoded)
        self.assertEqual(result["canonicalSecretMatches"]["GROWTH_GOOGLE_CLIENT_SECRET"][0]["latestVersionMetadata"], "ENABLED")
        self.assertFalse(any("access" in x or "update" in x or "deploy" in x for x in commands))

    def test_permissions_fail_closed(self):
        def denied(_):
            raise RuntimeError("SECRET_MUST_NOT_BE_PRINTED")
        report = inventory(denied)
        self.assertEqual(report["revisionsInspected"], 0)
        self.assertEqual(report["secretNameInventory"], "unavailable")
        self.assertNotIn("SECRET_MUST_NOT_BE_PRINTED", json.dumps(report))


if __name__ == "__main__":
    unittest.main()
