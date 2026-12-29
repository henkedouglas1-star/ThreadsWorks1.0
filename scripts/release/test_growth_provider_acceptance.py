import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("growth_acceptance", Path(__file__).with_name("growth-provider-acceptance.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
SHA = "a" * 40

class AcceptanceReportTests(unittest.TestCase):
    def test_success_only_for_exact_candidate_and_all_inspections(self):
        data = {
            "commit": SHA, "sourceRevision": "threadsworks-example",
            "providerReadPass": True,
            "providers": {key: {"status": "ok", "data": "secret-value"} for key in module.PROVIDERS},
            "articleInspections": {"expected": 9, "inspected": 9, "indexed": 8, "needsReview": 1},
            "token": "secret-value",
        }
        report, passed = module.parse_sanitized(json.dumps(data), "", SHA, 0)
        self.assertTrue(passed)
        self.assertNotIn("secret-value", json.dumps(report))
        self.assertFalse(module.parse_sanitized(json.dumps(data), "", SHA, 1)[1])
        data["articleInspections"]["inspected"] = 8
        self.assertFalse(module.parse_sanitized(json.dumps(data), "", SHA, 0)[1])
        data["commit"] = "b" * 40
        self.assertFalse(module.parse_sanitized(json.dumps(data), "", SHA, 0)[1])

    def test_missing_configuration_redacts_unknown_names_and_raw_output(self):
        data = {"commit": SHA, "missing": ["GROWTH_BING_API_KEY", "private-value"], "providerReadPass": False}
        report, passed = module.parse_sanitized("", "warning: private-value\n" + json.dumps(data), SHA, 2)
        self.assertFalse(passed)
        self.assertEqual(report["missingConfigurationNames"], ["GROWTH_BING_API_KEY"])
        self.assertNotIn("private-value", json.dumps(report))

    def test_unexpected_output_fails_closed_without_leaking(self):
        report, passed = module.parse_sanitized("not-json secret", "raw auth error secret", SHA, 2)
        self.assertFalse(passed)
        self.assertNotIn("secret", json.dumps(report).replace("secret access", ""))

    def test_required_provider_statuses(self):
        payload = {"commit": SHA, "providerReadPass": True,
                   "providers": {key: {"status": "ok"} for key in module.PROVIDERS if key != "bing"},
                   "articleInspections": {"expected": 9, "inspected": 9, "indexed": 9, "needsReview": 0}}
        self.assertFalse(module.parse_sanitized(json.dumps(payload), "", SHA, 0)[1])

if __name__ == "__main__":
    unittest.main()
