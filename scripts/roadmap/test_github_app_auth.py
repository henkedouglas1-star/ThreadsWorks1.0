import json
import os
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

import github_app_auth as broker


def _generate_ephemeral_rsa_pem() -> bytes:
    """Generates a throwaway in-memory RSA test key (never a real credential)."""
    try:
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        return key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
    except ImportError:
        return subprocess.check_output(["openssl", "genrsa", "2048"], stderr=subprocess.DEVNULL)


class GitHubAppBrokerTests(unittest.TestCase):
    def setUp(self):
        self.pem = _generate_ephemeral_rsa_pem()
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.key_file = self.base / "app.pem"
        self.key_file.write_bytes(self.pem)
        os.chmod(self.key_file, 0o600)
        self.cache_file = self.base / "cache" / "token.json"

    def tearDown(self):
        self.tmp.cleanup()

    def _config(self, **overrides):
        cfg = {
            "config_file": str(self.base / "app.json"),
            "app_id": "123456",
            "app_slug": "threadsworks-antigravity-dev",
            "installation_id": 188567726,
            "repository": "henkedouglas1-star/ThreadsWorks1.0",
            "key_path": str(self.key_file),
            "broker_url": "",
            "token_cache_path": str(self.cache_file),
        }
        cfg.update(overrides)
        return cfg

    def test_refuses_signing_key_inside_workspace_or_wide_permissions(self):
        inside_repo = broker.REPO_ROOT / "tmp_bad_key.pem"
        with self.assertRaises(broker.BrokerAuthError):
            broker.validate_key_file_security(inside_repo)

        os.chmod(self.key_file, 0o644)
        with self.assertRaises(broker.BrokerAuthError):
            broker.validate_key_file_security(self.key_file)
        os.chmod(self.key_file, 0o600)
        broker.validate_key_file_security(self.key_file)

    def test_jwt_minting_automatic_renewal_and_restart_cache_persistence(self):
        calls = []

        def fake_exchange(installation_id: int, app_jwt: str):
            calls.append((installation_id, app_jwt))
            parts = app_jwt.split(".")
            self.assertEqual(len(parts), 3)
            return {
                "token": f"ghs_test_token_round_{len(calls)}_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {
                    "contents": "write",
                    "pull_requests": "write",
                    "actions": "read",
                    "metadata": "read",
                },
                "repositories": [{"full_name": "henkedouglas1-star/ThreadsWorks1.0"}],
            }

        cfg = self._config()
        now_t0 = 4070908800.0  # 2099-01-01T00:00:00Z
        first = broker.acquire_installation_token(cfg, now=now_t0, exchange_fn=fake_exchange)
        self.assertFalse(first["cache_hit"])
        self.assertEqual(len(calls), 1)
        self.assertEqual(self.cache_file.stat().st_mode & 0o777, 0o600)

        # Simulated process restart: fresh read from disk cache hits cache while > 5 min remain
        restarted = broker.acquire_installation_token(
            cfg, now=now_t0 + 1800, exchange_fn=fake_exchange
        )
        self.assertTrue(restarted["cache_hit"])
        self.assertEqual(restarted["token"], first["token"])
        self.assertEqual(len(calls), 1)

        # Within 5-minute renewal margin -> automatically renews short-lived token
        renewed = broker.acquire_installation_token(
            cfg, now=now_t0 + 3400, exchange_fn=fake_exchange
        )
        self.assertFalse(renewed["cache_hit"])
        self.assertNotEqual(renewed["token"], first["token"])
        self.assertEqual(len(calls), 2)

    def test_rejects_overprivileged_or_multi_repo_installation_tokens(self):
        bad_perm_payload = {
            "token": "ghs_bad_perm_token_0123456789abcdef",
            "expires_at": "2099-01-01T01:00:00Z",
            "permissions": {
                "contents": "write",
                "actions": "write",  # Forbidden: could dispatch production workflows
                "metadata": "read",
            },
            "repositories": [{"full_name": "henkedouglas1-star/ThreadsWorks1.0"}],
        }
        with self.assertRaises(broker.BrokerAuthError):
            broker.validate_installation_token_response(bad_perm_payload)

        bad_admin_payload = {
            "token": "ghs_bad_admin_token_0123456789abcdef",
            "expires_at": "2099-01-01T01:00:00Z",
            "permissions": {"administration": "write", "metadata": "read"},
            "repositories": [{"full_name": "henkedouglas1-star/ThreadsWorks1.0"}],
        }
        with self.assertRaises(broker.BrokerAuthError):
            broker.validate_installation_token_response(bad_admin_payload)

        multi_repo_payload = {
            "token": "ghs_multi_repo_token_0123456789abcdef",
            "expires_at": "2099-01-01T01:00:00Z",
            "permissions": {"contents": "write", "metadata": "read"},
            "repositories": [
                {"full_name": "henkedouglas1-star/ThreadsWorks1.0"},
                {"full_name": "henkedouglas1-star/OtherRepo"},
            ],
        }
        with self.assertRaises(broker.BrokerAuthError):
            broker.validate_installation_token_response(multi_repo_payload)

        for invalid_repo_payload in (
            {
                "token": "ghs_missing_repos_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {"contents": "write", "metadata": "read"},
            },
            {
                "token": "ghs_empty_repos_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {"contents": "write", "metadata": "read"},
                "repositories": [],
            },
            {
                "token": "ghs_all_repos_sel_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {"contents": "write", "metadata": "read"},
                "repository_selection": "all",
                "repositories": [{"full_name": "henkedouglas1-star/ThreadsWorks1.0"}],
            },
            {
                "token": "ghs_malformed_repo_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {"contents": "write", "metadata": "read"},
                "repositories": [{}],
            },
            {
                "token": "ghs_wrong_repo_str_0123456789abcdef",
                "expires_at": "2099-01-01T01:00:00Z",
                "permissions": {"contents": "write", "metadata": "read"},
                "repositories": ["henkedouglas1-star/OtherRepo"],
            },
        ):
            with self.assertRaises(broker.BrokerAuthError):
                broker.validate_installation_token_response(invalid_repo_payload)

    def test_isolated_env_prevents_founder_credential_and_cloud_fallback(self):
        base_env = {
            "PATH": "/opt/antigravity/bin:/usr/bin:/bin",
            "GITHUB_TOKEN_FILE": "/opt/antigravity/tokens/github",
            "GOOGLE_APPLICATION_CREDENTIALS": "/tmp/fake-gcp.json",
            "GEMINI_API_KEY": "fake-key",
            "STRIPE_SECRET_KEY": "sk_test_fake",
        }
        isolated = broker.build_isolated_subprocess_env(
            "ghs_isolated_test_0123456789abcdef",
            base_env=base_env,
            isolated_gh_config_dir=self.base / "empty-gh",
        )
        # No /opt/antigravity in PATH -> cannot invoke founder OAuth plugin wrapper
        self.assertNotIn("/opt/antigravity/bin", isolated["PATH"])
        self.assertEqual(isolated["GH_TOKEN"], "ghs_isolated_test_0123456789abcdef")
        self.assertEqual(isolated["GIT_CONFIG_NOSYSTEM"], "1")
        self.assertEqual(isolated["GIT_CONFIG_GLOBAL"], "/dev/null")
        self.assertEqual(isolated["GIT_TERMINAL_PROMPT"], "0")
        self.assertEqual(isolated["GIT_CONFIG_VALUE_0"], "")
        self.assertIn("github_app_auth.py git-credential", isolated["GIT_CONFIG_VALUE_1"])
        # Cloud/payment/AI/plugin token env vars stripped
        for forbidden in (
            "GITHUB_TOKEN_FILE",
            "GOOGLE_APPLICATION_CREDENTIALS",
            "GEMINI_API_KEY",
            "STRIPE_SECRET_KEY",
        ):
            self.assertNotIn(forbidden, isolated)

        # Live fail-closed verification: invalid GH_TOKEN in isolated env fails with 401 instead of founder login
        proc = subprocess.run(
            ["gh", "api", "user"],
            env=isolated,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertNotEqual(proc.returncode, 0)
        self.assertNotIn("henkedouglas1-star", proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()
