#!/usr/bin/env python3
"""
Restricted GitHub App installation token credential broker for ThreadsWorks1.0.

Security properties:
- Never stores or accepts private signing keys inside the repository workspace.
- Enforces 0600 permissions on local key files (or delegates to an external broker URL).
- Mints short-lived RS256 App JWTs (9 min) and exchanges them for 1-hour installation
  access tokens explicitly scoped to repository "ThreadsWorks1.0".
- Fails closed if the installation token grants forbidden privileged scopes
  (e.g. administration, environments, workflows, secrets, deployments, actions:write).
- Automatically renews cached short-lived tokens when fewer than 5 minutes remain.
- Prevents fallback to founder OAuth credentials in both `git` and `gh` by isolating
  PATH (/usr/bin before plugin wrappers), GH_CONFIG_DIR, GIT_CONFIG_NOSYSTEM,
  GIT_CONFIG_GLOBAL=/dev/null, and GIT_TERMINAL_PROMPT=0.
- Never prints private keys, JWTs, or tokens to logs or doctor output.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import os
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

REPO_ROOT = Path(__file__).resolve().parents[2]
EXPECTED_REPO_FULL = "henkedouglas1-star/ThreadsWorks1.0"
EXPECTED_REPO_NAME = "ThreadsWorks1.0"
DEFAULT_INSTALLATION_ID = 188567726
DEFAULT_APP_SLUG = "threadsworks-antigravity-dev"

DEFAULT_CONFIG_DIR = Path.home() / ".config" / "threadsworks-dev-auth"
DEFAULT_CACHE_DIR = Path.home() / ".cache" / "threadsworks-dev-auth"
DEFAULT_CONFIG_FILE = DEFAULT_CONFIG_DIR / "app.json"
DEFAULT_KEY_FILE = DEFAULT_CONFIG_DIR / "threadsworks-antigravity-dev.pem"
DEFAULT_TOKEN_CACHE_FILE = DEFAULT_CACHE_DIR / "installation-token.json"

RENEW_MARGIN_SECONDS = 300
JWT_LIFETIME_SECONDS = 540
JWT_CLOCK_SKEW_SECONDS = 60

FORBIDDEN_PERMISSION_KEYS = {
    "administration",
    "environments",
    "workflows",
    "secrets",
    "deployments",
    "repository_hooks",
    "members",
    "organization_administration",
    "organization_secrets",
    "organization_self_hosted_runners",
    "pages",
    "packages",
    "security_events",
}

ALLOWED_MAX_PERMISSIONS = {
    "contents": {"read", "write"},
    "pull_requests": {"read", "write"},
    "actions": {"read"},
    "metadata": {"read"},
    "checks": {"read"},
    "statuses": {"read"},
}

STRIPPED_ENV_PREFIXES = (
    "GOOGLE_APPLICATION_CREDENTIALS",
    "CLOUDSDK_",
    "FIREBASE_",
    "STRIPE_",
    "GEMINI_",
    "GITHUB_TOKEN_FILE",
    "ANTIGRAVITY_GITHUB",
    "GH_ENTERPRISE_TOKEN",
)


class BrokerAuthError(RuntimeError):
    """Fail-closed authentication error (never falls back to founder credentials)."""


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _parse_iso8601_epoch(value: str) -> float:
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    return dt.datetime.fromisoformat(text).timestamp()


def _is_inside_directory(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def load_config(config_path: Path | None = None) -> dict[str, Any]:
    cfg_file = Path(
        os.environ.get("THREADSWORKS_GH_APP_CONFIG")
        or (str(config_path) if config_path else str(DEFAULT_CONFIG_FILE))
    ).expanduser()
    data: dict[str, Any] = {}
    if cfg_file.exists():
        try:
            loaded = json.loads(cfg_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
        except (OSError, json.JSONDecodeError) as exc:
            raise BrokerAuthError(f"Invalid GitHub App config at {cfg_file}: {exc}") from exc

    app_id = os.environ.get("THREADSWORKS_GH_APP_ID") or data.get("app_id")
    installation_id = os.environ.get("THREADSWORKS_GH_APP_INSTALLATION_ID") or data.get(
        "installation_id", DEFAULT_INSTALLATION_ID
    )
    key_path = os.environ.get("THREADSWORKS_GH_APP_KEY_PATH") or data.get(
        "key_path", str(DEFAULT_KEY_FILE)
    )
    broker_url = (
        os.environ.get("THREADSWORKS_TOKEN_BROKER_URL") or data.get("broker_url") or ""
    ).strip()
    token_cache_path = os.environ.get("THREADSWORKS_GH_APP_CACHE_PATH") or data.get(
        "token_cache_path", str(DEFAULT_TOKEN_CACHE_FILE)
    )
    app_slug = str(data.get("app_slug") or DEFAULT_APP_SLUG).strip()
    repository = str(data.get("repository") or EXPECTED_REPO_FULL).strip()

    if repository != EXPECTED_REPO_FULL:
        raise BrokerAuthError(
            f"Unsupported repository in config: expected {EXPECTED_REPO_FULL}, got {repository}"
        )

    return {
        "config_file": str(cfg_file),
        "app_id": str(app_id).strip() if app_id not in (None, "") else "",
        "app_slug": app_slug,
        "installation_id": int(installation_id),
        "repository": repository,
        "key_path": str(Path(str(key_path)).expanduser()),
        "broker_url": broker_url,
        "token_cache_path": str(Path(str(token_cache_path)).expanduser()),
    }


def validate_key_file_security(key_path: Path, repo_root: Path = REPO_ROOT) -> None:
    resolved = key_path.expanduser().resolve()
    if _is_inside_directory(resolved, repo_root):
        raise BrokerAuthError(
            f"Refusing signing key inside repository workspace ({resolved}). "
            f"Store the private key outside the workspace (e.g. {DEFAULT_KEY_FILE})."
        )
    if not resolved.exists():
        raise BrokerAuthError(
            f"GitHub App signing key not found at {resolved}. "
            "Place the private .pem key outside the workspace with chmod 600, "
            "or configure THREADSWORKS_TOKEN_BROKER_URL."
        )
    if not resolved.is_file():
        raise BrokerAuthError(f"Signing key path is not a regular file: {resolved}")
    st = resolved.stat()
    if st.st_mode & (stat.S_IRWXG | stat.S_IRWXO):
        raise BrokerAuthError(
            f"Signing key permissions too open ({oct(st.st_mode & 0o777)}) on {resolved}. "
            "Run: chmod 600 <key_path>."
        )


def sign_rs256(signing_input: bytes, pem_bytes: bytes) -> bytes:
    """Signs JWT payload with RS256 using cryptography (or openssl CLI fallback)."""
    try:
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import padding

        private_key = serialization.load_pem_private_key(pem_bytes, password=None)
        return private_key.sign(signing_input, padding.PKCS1v15(), hashes.SHA256())
    except ImportError:
        with tempfile.NamedTemporaryFile(mode="wb", delete=False) as tmp:
            os.chmod(tmp.name, 0o600)
            tmp.write(pem_bytes)
            tmp_path = tmp.name
        try:
            proc = subprocess.run(
                ["openssl", "dgst", "-sha256", "-sign", tmp_path],
                input=signing_input,
                capture_output=True,
                check=True,
            )
            return proc.stdout
        except subprocess.CalledProcessError as exc:
            raise BrokerAuthError("Failed to sign GitHub App JWT with openssl.") from exc
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def build_app_jwt(app_id: str, pem_bytes: bytes, now: int | None = None) -> str:
    if not app_id or not app_id.isdigit():
        raise BrokerAuthError(
            "Valid numeric GitHub App ID is required (set app_id in ~/.config/threadsworks-dev-auth/app.json "
            "or THREADSWORKS_GH_APP_ID)."
        )
    ts = int(time.time()) if now is None else int(now)
    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(
        json.dumps(
            {
                "iat": ts - JWT_CLOCK_SKEW_SECONDS,
                "exp": ts + JWT_LIFETIME_SECONDS,
                "iss": app_id,
            },
            separators=(",", ":"),
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = _b64url(sign_rs256(signing_input, pem_bytes))
    return f"{header}.{payload}.{sig}"


def validate_installation_token_response(payload: dict[str, Any]) -> dict[str, Any]:
    token = payload.get("token")
    expires_at = payload.get("expires_at")
    permissions = payload.get("permissions")
    repositories = payload.get("repositories")

    if not isinstance(token, str) or not token.startswith("ghs_") or len(token) < 20:
        raise BrokerAuthError("Broker returned an invalid GitHub App installation token format.")
    if not isinstance(expires_at, str) or not expires_at.strip():
        raise BrokerAuthError("Installation token response missing expires_at timestamp.")
    expires_epoch = _parse_iso8601_epoch(expires_at)

    if isinstance(permissions, dict):
        for perm_name, perm_level in permissions.items():
            if perm_name in FORBIDDEN_PERMISSION_KEYS:
                raise BrokerAuthError(
                    f"Refusing over-privileged GitHub App token: forbidden permission '{perm_name}:{perm_level}'."
                )
            allowed_levels = ALLOWED_MAX_PERMISSIONS.get(perm_name)
            if allowed_levels is None or str(perm_level) not in allowed_levels:
                raise BrokerAuthError(
                    f"Refusing unexpected GitHub App permission '{perm_name}:{perm_level}'."
                )
    else:
        raise BrokerAuthError("Installation token response missing permissions map.")

    repo_selection = payload.get("repository_selection")
    if repo_selection is not None and str(repo_selection) != "selected":
        raise BrokerAuthError(
            f"Refusing installation token with non-selected repository scope: '{repo_selection}'."
        )

    if not isinstance(repositories, list) or len(repositories) == 0:
        raise BrokerAuthError(
            f"Refusing installation token without explicit repository scope for {EXPECTED_REPO_FULL}."
        )

    repo_names: list[str] = []
    for entry in repositories:
        if isinstance(entry, dict):
            full_name = entry.get("full_name")
            if not isinstance(full_name, str) or not full_name.strip():
                raise BrokerAuthError(
                    "Refusing installation token with malformed repository entry."
                )
            repo_names.append(full_name.strip())
        elif isinstance(entry, str) and entry.strip():
            repo_names.append(entry.strip())
        else:
            raise BrokerAuthError(
                "Refusing installation token with invalid repository entry type."
            )

    if repo_names != [EXPECTED_REPO_FULL]:
        raise BrokerAuthError(
            f"Refusing installation token scoped beyond {EXPECTED_REPO_FULL}: {repo_names}"
        )

    return {
        "token": token,
        "expires_at": expires_at,
        "expires_epoch": expires_epoch,
        "permissions": permissions,
        "repository_selection": "selected",
        "repositories": [EXPECTED_REPO_FULL],
    }


def _default_http_exchange(
    installation_id: int, app_jwt: str, api_base: str = "https://api.github.com"
) -> dict[str, Any]:
    url = f"{api_base.rstrip('/')}/app/installations/{installation_id}/access_tokens"
    body = json.dumps({"repositories": [EXPECTED_REPO_NAME]}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {app_jwt}",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "User-Agent": "threadsworks-antigravity-dev-broker",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise BrokerAuthError(
            f"GitHub App installation token exchange failed (HTTP {exc.code})."
        ) from exc
    except urllib.error.URLError as exc:
        raise BrokerAuthError(f"Network error contacting GitHub token API: {exc.reason}") from exc


def _default_external_broker_fetch(broker_url: str, installation_id: int) -> dict[str, Any]:
    if not (broker_url.startswith("http://127.0.0.1:") or broker_url.startswith("https://")):
        raise BrokerAuthError(
            "THREADSWORKS_TOKEN_BROKER_URL must use https:// or local http://127.0.0.1:<port>."
        )
    body = json.dumps(
        {"installation_id": installation_id, "repositories": [EXPECTED_REPO_NAME]}
    ).encode("utf-8")
    req = urllib.request.Request(
        broker_url,
        data=body,
        method="POST",
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": "threadsworks-antigravity-dev-broker",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except (urllib.error.HTTPError, urllib.error.URLError) as exc:
        raise BrokerAuthError(f"External credential broker request failed: {exc}") from exc


def read_cached_token(cache_path: Path, now: float | None = None) -> dict[str, Any] | None:
    if not cache_path.exists():
        return None
    try:
        st = cache_path.stat()
        if st.st_mode & (stat.S_IRWXG | stat.S_IRWXO):
            return None
        cached = json.loads(cache_path.read_text(encoding="utf-8"))
        validated = validate_installation_token_response(cached)
        current = time.time() if now is None else now
        if validated["expires_epoch"] - current > RENEW_MARGIN_SECONDS:
            return validated
    except Exception:
        return None
    return None


def write_cached_token(cache_path: Path, token_record: dict[str, Any]) -> None:
    if _is_inside_directory(cache_path, REPO_ROOT):
        raise BrokerAuthError(f"Refusing to cache installation token inside repository: {cache_path}")
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(cache_path.parent, 0o700)
    tmp_path = cache_path.with_suffix(".tmp")
    fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(token_record, fh)
        os.chmod(tmp_path, 0o600)
        os.replace(tmp_path, cache_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def acquire_installation_token(
    config: dict[str, Any],
    *,
    force_refresh: bool = False,
    now: float | None = None,
    exchange_fn: Callable[[int, str], dict[str, Any]] | None = None,
    broker_fetch_fn: Callable[[str, int], dict[str, Any]] | None = None,
    repo_root: Path = REPO_ROOT,
) -> dict[str, Any]:
    cache_path = Path(config["token_cache_path"]).expanduser()
    if not force_refresh:
        cached = read_cached_token(cache_path, now=now)
        if cached is not None:
            return {**cached, "cache_hit": True}

    if config.get("broker_url"):
        fetcher = broker_fetch_fn or _default_external_broker_fetch
        raw_resp = fetcher(config["broker_url"], int(config["installation_id"]))
    else:
        key_path = Path(config["key_path"]).expanduser()
        validate_key_file_security(key_path, repo_root=repo_root)
        pem_bytes = key_path.read_bytes()
        app_jwt = build_app_jwt(config["app_id"], pem_bytes, now=int(now) if now is not None else None)
        exchanger = exchange_fn or _default_http_exchange
        raw_resp = exchanger(int(config["installation_id"]), app_jwt)

    validated = validate_installation_token_response(raw_resp)
    write_cached_token(cache_path, validated)
    return {**validated, "cache_hit": False}


def build_isolated_subprocess_env(
    token: str,
    *,
    base_env: dict[str, str] | None = None,
    script_path: Path | None = None,
    isolated_gh_config_dir: Path | None = None,
) -> dict[str, str]:
    """
    Constructs a strict fail-closed environment for child `git`/`gh` commands:
    - Places /usr/bin before /opt/antigravity/bin so standard `gh` runs with GH_TOKEN.
    - Isolates GH_CONFIG_DIR so founder ~/.config/gh auth cannot be used.
    - Disables /etc/gitconfig & ~/.gitconfig via GIT_CONFIG_NOSYSTEM=1 + GIT_CONFIG_GLOBAL=/dev/null.
    - Pins git credential helper exclusively to this broker (after empty reset).
    - Strips GCP/Firebase/Stripe/Gemini/plugin token environment variables.
    """
    src = dict(os.environ if base_env is None else base_env)
    env: dict[str, str] = {}
    for k, v in src.items():
        if any(k.startswith(prefix) for prefix in STRIPPED_ENV_PREFIXES):
            continue
        env[k] = v

    # Reorder PATH so /usr/bin precedes /opt/antigravity/bin (prevents OAuth plugin fallback)
    orig_parts = [p for p in env.get("PATH", "/usr/bin:/bin").split(":") if p]
    filtered = [p for p in orig_parts if not p.startswith("/opt/antigravity")]
    if "/usr/bin" not in filtered:
        filtered.insert(0, "/usr/bin")
    env["PATH"] = ":".join(filtered)

    gh_dir = isolated_gh_config_dir or (DEFAULT_CACHE_DIR / "empty-gh-config")
    gh_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(gh_dir, 0o700)

    broker_script = str((script_path or Path(__file__)).resolve())
    env.update(
        {
            "GH_TOKEN": token,
            "GITHUB_TOKEN": token,
            "GH_CONFIG_DIR": str(gh_dir),
            "GH_PROMPT_DISABLED": "1",
            "GIT_TERMINAL_PROMPT": "0",
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": "/dev/null",
            "GIT_CONFIG_COUNT": "4",
            "GIT_CONFIG_KEY_0": "credential.https://github.com.helper",
            "GIT_CONFIG_VALUE_0": "",
            "GIT_CONFIG_KEY_1": "credential.https://github.com.helper",
            "GIT_CONFIG_VALUE_1": f"!python3 {broker_script} git-credential",
            "GIT_CONFIG_KEY_2": "user.name",
            "GIT_CONFIG_VALUE_2": "ThreadsWorks Antigravity Dev[bot]",
            "GIT_CONFIG_KEY_3": "user.email",
            "GIT_CONFIG_VALUE_3": "threadsworks-antigravity-dev[bot]@users.noreply.github.com",
        }
    )
    return env


def run_git_credential(operation: str, config: dict[str, Any]) -> int:
    if operation != "get":
        # `store` and `erase` are no-ops because tokens are managed in 0600 cache only
        return 0
    attrs: dict[str, str] = {}
    for line in sys.stdin.read().splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            attrs[k.strip()] = v.strip()
    if attrs.get("protocol") != "https" or attrs.get("host") != "github.com":
        return 0
    record = acquire_installation_token(config)
    sys.stdout.write("protocol=https\n")
    sys.stdout.write("host=github.com\n")
    sys.stdout.write("username=x-access-token\n")
    sys.stdout.write(f"password={record['token']}\n")
    sys.stdout.flush()
    return 0


def run_doctor(config: dict[str, Any]) -> dict[str, Any]:
    key_path = Path(config["key_path"]).expanduser()
    cache_path = Path(config["token_cache_path"]).expanduser()
    key_outside = not _is_inside_directory(key_path, REPO_ROOT)
    key_exists = key_path.exists()
    key_perms_ok = False
    if key_exists:
        key_perms_ok = (key_path.stat().st_mode & (stat.S_IRWXG | stat.S_IRWXO)) == 0
    cached = read_cached_token(cache_path)

    blockers: list[str] = []
    if not config["broker_url"]:
        if not config["app_id"]:
            blockers.append("Missing numeric GitHub App ID (set app_id in ~/.config/threadsworks-dev-auth/app.json).")
        if not key_exists:
            blockers.append(
                f"Private signing key not yet placed outside workspace at {key_path} (chmod 600)."
            )
        elif not key_outside:
            blockers.append("Signing key path is inside the repository workspace (forbidden).")
        elif not key_perms_ok:
            blockers.append(f"Signing key permissions must be 0600 on {key_path}.")

    return {
        "repository": config["repository"],
        "app_slug": config["app_slug"],
        "installation_id": config["installation_id"],
        "app_id_configured": bool(config["app_id"]),
        "mode": "external_broker" if config["broker_url"] else "outside_workspace_keyfile",
        "config_file": config["config_file"],
        "key_path": str(key_path),
        "key_outside_workspace": key_outside,
        "key_present": key_exists,
        "key_permissions_0600": key_perms_ok,
        "token_cache_path": str(cache_path),
        "cached_token_valid": cached is not None,
        "cached_token_expires_at": cached["expires_at"] if cached else None,
        "cached_token_permissions": cached["permissions"] if cached else None,
        "founder_fallback_blocked": True,
        "ready": len(blockers) == 0,
        "blockers": blockers,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="ThreadsWorks GitHub App restricted token broker")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("doctor", help="Inspect broker readiness without printing secrets")
    sub.add_parser("verify-live", help="Mint/renew token and verify read-only App access")
    cred = sub.add_parser("git-credential", help="Git credential helper entrypoint")
    cred.add_argument("operation", choices=["get", "store", "erase"])
    ex = sub.add_parser("exec", help="Run a command with fail-closed GitHub App auth")
    ex.add_argument("cmd", nargs=argparse.REMAINDER)

    args = parser.parse_args(argv)
    try:
        config = load_config()
        if args.command == "doctor":
            print(json.dumps(run_doctor(config), indent=2))
            return 0
        if args.command == "git-credential":
            return run_git_credential(args.operation, config)
        if args.command == "verify-live":
            record = acquire_installation_token(config, force_refresh=True)
            env = build_isolated_subprocess_env(record["token"])
            runs = subprocess.check_output(
                [
                    "gh",
                    "api",
                    f"repos/{EXPECTED_REPO_FULL}/actions/runs?per_page=1",
                    "--jq",
                    ".total_count",
                ],
                env=env,
                text=True,
            ).strip()
            print(
                json.dumps(
                    {
                        "verified": True,
                        "installation_id": config["installation_id"],
                        "repository": config["repository"],
                        "permissions": record["permissions"],
                        "expires_at": record["expires_at"],
                        "actions_read_total_runs": int(runs) if runs.isdigit() else runs,
                        "founder_fallback_blocked": True,
                    },
                    indent=2,
                )
            )
            return 0
        if args.command == "exec":
            cmd = list(args.cmd)
            if cmd and cmd[0] == "--":
                cmd = cmd[1:]
            if not cmd:
                raise BrokerAuthError("Provide a command after `exec -- <cmd>`.")
            record = acquire_installation_token(config)
            env = build_isolated_subprocess_env(record["token"])
            return subprocess.call(cmd, env=env)
    except BrokerAuthError as exc:
        print(f"GITHUB_APP_AUTH_BLOCKED: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
