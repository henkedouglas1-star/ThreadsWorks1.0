"""Stage user-confirmed Growth references on an isolated Cloud Run revision.
No secret payload access, IAM changes, promotion, or raw command logging.
Run only under the approved main-branch configuration workflow.
"""
import json
import os
import re
import subprocess

from growth_config_inventory import ARTICLE_SLUGS, PROJECT, REGION, SERVICE, qualified_secret, secret_aliases

RUNTIME_SA = "509495617419-compute@developer.gserviceaccount.com"
SECRET_NAMES = ("GROWTH_GOOGLE_CLIENT_SECRET", "GROWTH_GOOGLE_REFRESH_TOKEN")
ARTICLE_KEY = "GROWTH_ARTICLE_URLS"
ARTICLE_VALUE = ",".join("https://threadsworks.com/blog/" + slug for slug in ARTICLE_SLUGS)
TARGETS = frozenset((*SECRET_NAMES, ARTICLE_KEY))
REV = re.compile(r"threadsworks-[a-z0-9-]+\Z")


class StageError(Exception):
    """Only fixed safe outcome codes are emitted."""


def command(args, timeout=45):
    try:
        result = subprocess.run(["gcloud", "--quiet", *args], capture_output=True,
                                text=True, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise StageError("GCLOUD_UNAVAILABLE_OR_TIMEOUT") from None
    if result.returncode:
        # Classify error in memory without exposing names, values, or raw stderr.
        message = result.stderr.lower()
        if "permission" in message or "denied" in message or "forbidden" in message:
            raise StageError("PERMISSION_DENIED_CHECK_RUNTIME_SECRET_ACCESS") from None
        if "not found" in message or "does not exist" in message:
            raise StageError("RESOURCE_OR_SECRET_VERSION_NOT_FOUND") from None
        if "disabled" in message:
            raise StageError("SECRET_VERSION_OR_API_DISABLED") from None
        raise StageError("GCLOUD_OPERATION_FAILED") from None
    return result.stdout


def description(run, args, timeout=45):
    try:
        value = json.loads(run(args, timeout))
    except (ValueError, TypeError):
        raise StageError("INVALID_CLOUD_RUN_DESCRIPTION") from None
    if not isinstance(value, dict):
        raise StageError("INVALID_CLOUD_RUN_DESCRIPTION")
    return value


def base():
    return ["--project", PROJECT, "--region", REGION]


def service(run):
    return description(run, ["run", "services", "describe", SERVICE, *base(), "--format=json"])


def revision(run, name):
    if not isinstance(name, str) or not REV.fullmatch(name):
        raise StageError("INVALID_REVISION_NAME")
    return description(run, ["run", "revisions", "describe", name, *base(), "--format=json"])


def traffic(service_description):
    entries = service_description.get("status", {}).get("traffic", [])
    positive = [(item.get("revisionName"), item.get("percent", 0)) for item in entries if item.get("percent", 0) > 0]
    if len(positive) != 1 or positive[0][1] != 100 or not REV.fullmatch(positive[0][0] or ""):
        raise StageError("EXPECTED_SINGLE_PRODUCTION_REVISION")
    tagged = {item["tag"]: item.get("revisionName") for item in entries if item.get("tag")}
    if len(tagged) != sum(bool(item.get("tag")) for item in entries):
        raise StageError("DUPLICATE_TRAFFIC_TAG")
    return positive[0][0], tagged


def container_config(document):
    spec = document.get("spec", {})
    containers = spec.get("containers", [])
    if len(containers) != 1 or spec.get("serviceAccountName") != RUNTIME_SA:
        raise StageError("UNEXPECTED_RUNTIME_CONFIGURATION")
    container = containers[0]
    env = container.get("env", [])
    variables = {item.get("name"): item for item in env}
    if len(variables) != len(env) or None in variables:
        raise StageError("DUPLICATE_OR_INVALID_ENVIRONMENT_VARIABLE")
    return container, variables


def ref_info(document, entry):
    ref = (entry.get("valueFrom") or {}).get("secretKeyRef")
    if not ref:
        return None
    name = ref.get("name")
    identity = qualified_secret(secret_aliases(document).get(name, name))
    version = ref.get("key")
    return (identity, version)


def valid_version(version):
    return isinstance(version, str) and bool(re.fullmatch(r"latest|[1-9][0-9]*", version))


def plan(document):
    _, values = container_config(document)
    if values.get("THREADSWORKS_DISABLE_BACKGROUND_WORKERS", {}).get("value") != "1":
        raise StageError("LATEST_REVISION_NOT_WORKER_DISABLED_PREVIEW")
    secret_updates = {}
    remove_plain = []
    for key in SECRET_NAMES:
        current = values.get(key)
        if current:
            ref = ref_info(document, current)
            if ref is not None:
                if ref[0] != key or not valid_version(ref[1]):
                    # Never silently replace an existing different secret or version.
                    raise StageError("EXISTING_SECRET_REFERENCE_REQUIRES_REVIEW")
                continue
            if not isinstance(current.get("value"), str):
                raise StageError("UNSUPPORTED_EXISTING_ENVIRONMENT_VALUE")
            remove_plain.append(key)
        secret_updates[key] = "latest"  # Initial isolated staging only; pin after acceptance.
    article = values.get(ARTICLE_KEY)
    if article and ref_info(document, article) is not None:
        raise StageError("EXISTING_ARTICLE_SECRET_REFERENCE_REQUIRES_REVIEW")
    if article and article.get("value") not in (None, "", ARTICLE_VALUE):
        # User may have independently updated the inventory; do not overwrite.
        raise StageError("EXISTING_ARTICLE_INVENTORY_DIFFERS")
    return secret_updates, remove_plain, not article or article.get("value") != ARTICLE_VALUE


def verify_candidate(before, after):
    old_container, old = container_config(before)
    new_container, new = container_config(after)
    if old_container.get("image") != new_container.get("image"):
        raise StageError("IMAGE_CHANGED")
    if {k: v for k, v in old.items() if k not in TARGETS} != {k: v for k, v in new.items() if k not in TARGETS}:
        raise StageError("UNRELATED_ENVIRONMENT_CHANGED")
    for key in SECRET_NAMES:
        if key not in new:
            raise StageError("SECRET_REFERENCE_MISSING")
        ref = ref_info(after, new[key])
        if not ref or ref[0] != key or not valid_version(ref[1]) or "value" in new[key]:
            raise StageError("SECRET_REFERENCE_NOT_VERIFIED")
        previous = ref_info(before, old.get(key, {}))
        if previous and previous != ref:
            raise StageError("EXISTING_PINNED_SECRET_REFERENCE_CHANGED")
    if new.get(ARTICLE_KEY, {}).get("value") != ARTICLE_VALUE:
        raise StageError("ARTICLE_INVENTORY_NOT_VERIFIED")


def stage(run=command, run_id=None):
    run_id = run_id or os.environ.get("GITHUB_RUN_ID", "")
    if not re.fullmatch(r"[0-9]{1,20}", run_id):
        raise StageError("INVALID_WORKFLOW_RUN_ID")
    initial = service(run)
    prod, tags = traffic(initial)
    status = initial.get("status", {})
    latest = status.get("latestReadyRevisionName")
    if (not latest or latest == prod or latest != status.get("latestCreatedRevisionName")):
        raise StageError("EXPECTED_READY_ZERO_TRAFFIC_PREVIEW")
    before = revision(run, latest)
    updates, remove_plain, article_update = plan(before)
    if not updates and not article_update:
        verify_candidate(before, before)
        return {"status": "ALREADY_STAGED", "productionRevision": prod,
                "stagedRevision": latest, "productionTrafficUnchanged": True,
                "secretReferencesVerified": len(SECRET_NAMES), "articleInventoryConfigured": True,
                "liveProviderAcceptance": "pending"}
    suffix = "growth-config-" + run_id
    # Read service again immediately before mutation; shared release concurrency
    # serializes GitHub-managed writes, and this guards intervening console edits.
    current = service(run)
    if (traffic(current) != (prod, tags) or current.get("metadata", {}).get("generation") != initial.get("metadata", {}).get("generation")
        or current.get("status", {}).get("latestReadyRevisionName") != latest):
        raise StageError("CONCURRENT_CONFIGURATION_CHANGE")
    args = ["run", "services", "update", SERVICE, *base(), "--no-traffic",
            "--revision-suffix", suffix, "--format=json(metadata.name)"]
    if remove_plain:
        args += ["--remove-env-vars", ",".join(remove_plain)]
    if updates:
        args += ["--update-secrets", ",".join(f"{key}={key}:{version}" for key, version in updates.items())]
    if article_update:
        args += ["--update-env-vars", "^~^" + ARTICLE_KEY + "=" + ARTICLE_VALUE]
    # gcloud's default synchronous update checks revision readiness.
    # No tag, traffic change, image change, or IAM update.
    try:
        run(args, 420)
    except StageError as exc:
        # Confirm production remained pinned before reporting a failed update.
        if traffic(service(run)) != (prod, tags):
            raise StageError("TRAFFIC_DRIFT_REQUIRES_OPERATOR") from None
        raise exc from None
    after_service = service(run)
    if traffic(after_service) != (prod, tags):
        raise StageError("TRAFFIC_DRIFT_REQUIRES_OPERATOR")
    expected = SERVICE + "-" + suffix
    after_status = after_service.get("status", {})
    if after_status.get("latestReadyRevisionName") != expected or after_status.get("latestCreatedRevisionName") != expected:
        raise StageError("STAGED_REVISION_NOT_READY_OR_CONCURRENT_CHANGE")
    after = revision(run, expected)
    if not any(c.get("type") == "Ready" and c.get("status") == "True" for c in after.get("status", {}).get("conditions", [])):
        raise StageError("STAGED_REVISION_NOT_READY")
    verify_candidate(before, after)
    return {"status": "STAGED", "productionRevision": prod, "stagedRevision": expected,
            "productionTrafficUnchanged": True, "existingTagsUnchanged": True,
            "secretReferencesVerified": len(SECRET_NAMES), "articleInventoryConfigured": True,
            "liveProviderAcceptance": "pending", "versions": "latest for new isolated references; pin before release"}


if __name__ == "__main__":
    try:
        print(json.dumps(stage(), indent=2))
    except StageError as error:
        # Fixed codes only; errors from cloud resources are never logged.
        print(json.dumps({"status": "BLOCKED", "reason": str(error), "productionPromotion": "not_attempted"}))
        raise SystemExit(1)
    except Exception:
        print(json.dumps({"status": "BLOCKED", "reason": "UNEXPECTED_SAFE_FAILURE", "productionPromotion": "not_attempted"}))
        raise SystemExit(1)
