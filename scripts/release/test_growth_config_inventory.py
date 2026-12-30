import json
import unittest
from growth_config_inventory import (ARTICLE_URLS, KEYS, PROJECT, PROJECT_NUMBER, classify_revision, inventory, qualified_secret)


class TestGrowthInventory(unittest.TestCase):
    def test_serving_evidence_does_not_trust_template_or_print_values(self):
        from growth_config_inventory import serving_evidence
        digest = "sha256:" + "a" * 64
        data = {"spec": {"containers": [{"image": "scratch", "env": [
            {"name": "STRIPE_MONTHLY_PRICE_ID", "value": "PRIVATE"},
            {"name": "MCP_SERVER_ENABLED", "value": " True "},
        ]}]}, "status": {"imageDigest": "registry/service@" + digest}}
        self.assertEqual(serving_evidence(data), {
            "resolvedImageDigest": digest, "mcpServerFlag": "enabled",
            "matchesReviewedMonthlyPrice": "no"})
        data["spec"]["containers"][0]["env"][0] = {
            "name": "STRIPE_MONTHLY_PRICE_ID", "valueFrom": {"secretKeyRef": {"name": "PRIVATE"}}}
        data["status"] = {"containerStatuses": [{"imageDigest": digest}]}
        self.assertEqual(serving_evidence(data)["matchesReviewedMonthlyPrice"], "unknown")
        self.assertEqual(serving_evidence(data)["resolvedImageDigest"], digest)
        data["status"]["imageDigest"] = "sha256:" + "b" * 64
        self.assertEqual(serving_evidence(data)["resolvedImageDigest"], "unavailable")
        data["status"] = {"imageDigest": "PRIVATE"}
        self.assertNotIn("PRIVATE", json.dumps(serving_evidence(data)))
        self.assertEqual(serving_evidence(data)["resolvedImageDigest"], "unavailable")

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
                self.assertIn("--format=json", args)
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

    def test_v2_full_revision_and_no_secret_values(self):
        data = {"containers": [{"env": [
            {"name": "GROWTH_BING_API_KEY", "valueSource": {"secretKeyRef": {"secret": "projects/" + PROJECT + "/secrets/growth-bing-api-key", "version": "1"}}},
            {"name": "GROWTH_GOOGLE_REFRESH_TOKEN", "value": "V2_SECRET_NOT_PRINTED"}
        ]}]}
        report = classify_revision(data, lambda name, version: "ENABLED")
        self.assertEqual(report["configuration"]["GROWTH_BING_API_KEY"]["versionMetadata"], "ENABLED")
        self.assertNotIn("V2_SECRET_NOT_PRINTED", json.dumps(report))

    def test_direct_exact_metadata_probe_when_listing_denied(self):
        calls = []
        def fake(args):
            calls.append(args)
            if args[:2] == ["secrets", "list"]:
                raise PermissionError()
            if args[:2] == ["secrets", "describe"] and args[2] == "growth-google-refresh-token":
                return {"name": "projects/" + PROJECT + "/secrets/growth-google-refresh-token"}
            if args[:3] == ["secrets", "versions", "describe"] and "growth-google-refresh-token" in args:
                return {"state": "ENABLED"}
            raise PermissionError()
        report = inventory(fake)
        self.assertEqual(report["canonicalSecretMatches"]["GROWTH_GOOGLE_REFRESH_TOKEN"],
                         [{"referenceName": "growth-google-refresh-token", "latestVersionMetadata": "ENABLED"}])
        self.assertEqual(report["secretNameInventory"], "unavailable_exact_credential_probes_attempted")
        self.assertFalse(any("access" in x for x in calls))

    def test_permissions_fail_closed(self):
        def denied(_):
            raise RuntimeError("SECRET_MUST_NOT_BE_PRINTED")
        report = inventory(denied)
        self.assertEqual(report["revisionsInspected"], 0)
        self.assertEqual(report["secretNameInventory"], "unavailable_exact_credential_probes_attempted")
        self.assertEqual(report["revisionConfigurationInventory"], "unavailable")
        self.assertNotIn("SECRET_MUST_NOT_BE_PRINTED", json.dumps(report))


if __name__ == "__main__":
    unittest.main()
