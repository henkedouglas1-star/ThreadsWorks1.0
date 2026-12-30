"""Growth configuration inventory for the existing founder-approved inspection.
Read Cloud Run revision metadata and Secret Manager metadata only. Never
access secret payloads, print env values, change resources, or deploy.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import re
import subprocess

PROJECT = "studio-6594275665-9cb0f"
PROJECT_NUMBER = "509495617419"
REGION = "us-west1"
SERVICE = "threadsworks"
LIMIT = 25
KEYS = (
    "GROWTH_ARTICLE_URLS", "GROWTH_GA4_PROPERTY_ID",
    "GROWTH_GOOGLE_CLIENT_ID", "GROWTH_GOOGLE_CLIENT_SECRET",
    "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_BING_API_KEY",
    "GROWTH_INTELLIGENCE_ADMIN_UID",
)
CREDENTIALS = frozenset(("GROWTH_GOOGLE_CLIENT_SECRET", "GROWTH_GOOGLE_REFRESH_TOKEN", "GROWTH_BING_API_KEY"))
REVISION = re.compile(r"threadsworks-[a-z0-9-]+\Z")
SECRET = re.compile(r"[A-Za-z0-9_-]+\Z")
VERSION = re.compile(r"(?:latest|[0-9]+)\Z")
ARTICLE_SLUGS = (
    "best-ai-tool-for-threads", "what-is-the-best-threads-scheduler",
    "how-to-schedule-threads-posts-automatically",
    "best-content-calendar-for-threads", "affordable-buffer-alternatives",
    "how-can-i-generate-a-week-of-social-media-content",
    "ai-tools-help-creators-post-consistently",
    "best-social-media-scheduling-software", "best-ai-content-creation-platforms",
)
ARTICLE_URLS = frozenset("https://threadsworks.com/blog/" + slug for slug in ARTICLE_SLUGS)


def command(args):
    # JSON may contain existing plaintext env values. Capture privately; errors
    # cannot be relayed to Actions logs. No secret versions access command.
    raw = subprocess.run(["gcloud", "--quiet", *args], check=True,
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                         text=True, timeout=30).stdout
    return json.loads(raw)


def read(command_fn, args):
    try:
        return command_fn(args)
    except Exception:
        return None


def qualified_secret(name):
    if not isinstance(name, str):
        return None
    if SECRET.fullmatch(name):
        return name
    m = re.fullmatch(r"projects/([^/]+)/secrets/([A-Za-z0-9_-]+)", name)
    return m[2] if m and m[1] in (PROJECT, PROJECT_NUMBER) else None


def secret_aliases(revision):
    annotations = revision.get("metadata", {}).get("annotations", revision.get("annotations", {})) or {}
    result = {}
    for part in (annotations.get("run.googleapis.com/secrets", "") or "").split(","):
        name, sep, resource = part.partition(":")
        if sep:
            result[name.strip()] = resource.strip()
    return result


def classify_revision(data, inspect_ref):
    """Return ONLY fixed keys, enumerated statuses, and public inventory-match flags."""
    # Full Cloud Run v1 Revision JSON is intentionally retained only in
    # private subprocess memory. Repeated-field projections can lose the
    # containers array. Support the v2 representation as a safe fallback.
    containers = data.get("spec", {}).get("containers", data.get("containers", []))
    if len(containers) != 1:
        return {"containerStatus": "unexpected_container_count"}
    entries = containers[0].get("env", []) or []
    aliases = secret_aliases(data)
    results = {}
    for key in KEYS:
        matches = [entry for entry in entries if entry.get("name") == key]
        if len(matches) != 1:
            results[key] = {"status": "missing" if not matches else "duplicate"}
            continue
        entry = matches[0]
        ref = (entry.get("valueFrom") or {}).get("secretKeyRef")
        if not ref:
            v2_ref = (entry.get("valueSource") or {}).get("secretKeyRef")
            if v2_ref:
                ref = {"name": v2_ref.get("secret"), "key": v2_ref.get("version")}
        if ref:
            name = ref.get("name")
            identity = qualified_secret(aliases.get(name, name))
            version = ref.get("key")
            if not identity or not isinstance(version, str) or not VERSION.fullmatch(version):
                results[key] = {"status": "invalid_or_cross_project_reference"}
            else:
                results[key] = {"status": "secret_reference",
                                "versionMetadata": inspect_ref(identity, version)}
        elif isinstance(entry.get("value"), str) and entry["value"].strip():
            status = "plaintext_credential_requires_secure_migration" if key in CREDENTIALS else "plain_configured"
            results[key] = {"status": status}
            if key == "GROWTH_ARTICLE_URLS":
                urls = [url.strip() for url in entry["value"].split(",")]
                results[key]["matchesIntendedNine"] = len(urls) == len(ARTICLE_URLS) and frozenset(urls) == ARTICLE_URLS
            elif key == "GROWTH_GA4_PROPERTY_ID":
                results[key]["numericFormat"] = bool(re.fullmatch(r"[0-9]+", entry["value"].strip()))
        else:
            results[key] = {"status": "empty_or_unsupported"}
    return {"configuration": results,
            "existingFounderUidConfigured": any(
                e.get("name") == "CONTENTPAYS_FOUNDER_UID" and bool(e.get("value") or e.get("valueFrom"))
                for e in entries)}


def serving_evidence(revision):
    """Use only resolved revision status, never the service template or a tag."""
    status = revision.get("status") or {}
    images = [status.get("imageDigest")]
    images.extend(c.get("imageDigest") for c in status.get("containerStatuses") or [])
    digests = set()
    for image in images:
        if isinstance(image, str):
            match = re.fullmatch(r"(?:[^@\s]+@)?(sha256:[a-f0-9]{64})", image)
            if match:
                digests.add(match.group(1))
    containers = (revision.get("spec") or {}).get("containers") or []
    result = {"resolvedImageDigest": "unavailable", "mcpServerFlag": "unknown",
              "matchesReviewedMonthlyPrice": "unknown"}
    if len(containers) != 1:
        return result
    if len(digests) == 1:
        result["resolvedImageDigest"] = digests.pop()

    def literal(name):
        entries = [e for e in containers[0].get("env") or [] if e.get("name") == name]
        if len(entries) == 1 and "valueFrom" not in entries:
            return entries[0].get("value")

    flag = literal("MCP_SERVER_ENABLED")
    if isinstance(flag, str):
        result["mcpServerFlag"] = "enabled" if flag.strip().lower() == "true" else "disabled"
    price = literal("STRIPE_MONTHLY_PRICE_ID")
    # Public catalog identifier verified against the active USD 7 monthly price.
    if isinstance(price, str) and price:
        result["matchesReviewedMonthlyPrice"] = "yes" if price == "price_1U86MSK7Obw8ICyawKx6BSPY" else "no"
    return result


def inventory(command_fn=command):
    base = ["--project", PROJECT, "--region", REGION]
    service = read(command_fn, ["run", "services", "describe", SERVICE, *base,
                                "--format=json(status.traffic,status.latestReadyRevisionName)"])
    revisions = read(command_fn, ["run", "revisions", "list", "--service", SERVICE, *base,
                                  "--limit", str(LIMIT), "--sort-by=~metadata.creationTimestamp",
                                  "--format=json(metadata.name)"])
    # Scope revision inspection to names actually returned for this service.
    status = service.get("status", {}) if isinstance(service, dict) else {}
    listed = [item.get("metadata", {}).get("name") for item in revisions] if isinstance(revisions, list) else []
    traffic = [item for item in status.get("traffic", []) if isinstance(item, dict)]
    live = [item.get("revisionName") for item in traffic if item.get("percent") == 100]
    tagged = [item.get("revisionName") for item in traffic if item.get("tag") and not item.get("percent")]
    selected = []
    for name in live + tagged + [status.get("latestReadyRevisionName")] + listed:
        if isinstance(name, str) and REVISION.fullmatch(name) and name not in selected:
            selected.append(name)
        if len(selected) == LIMIT + 3:
            break

    # Metadata only, including enabled/disabled state. A metadata success does
    # not establish payload access, OAuth scopes, or provider validity.
    def version_metadata(secret, version):
        value = read(command_fn, ["secrets", "versions", "describe", version,
                                  "--secret", secret, "--project", PROJECT, "--format=json(state)"])
        state = value.get("state") if isinstance(value, dict) else None
        return state if state in ("ENABLED", "DISABLED", "DESTROYED") else "unavailable"

    def examine(name):
        result = read(command_fn, ["run", "revisions", "describe", name, *base,
                                   "--format=json"])
        roles = []
        if name in live:
            roles.append("production_100_percent")
        if name in tagged:
            roles.append("tagged_zero_traffic")
        if name == status.get("latestReadyRevisionName"):
            roles.append("latest_ready")
        if not roles:
            roles.append("historical")
        summary = classify_revision(result, version_metadata) if isinstance(result, dict) else {"revisionStatus": "unavailable"}
        if name in live and isinstance(result, dict):
            summary["servingEvidence"] = serving_evidence(result)
        return {"revision": name, "roles": roles, **summary}

    with ThreadPoolExecutor(max_workers=4) as pool:
        reports = list(pool.map(examine, selected))

    # Canonical matches only; do not disclose unrelated secret names or infer
    # that similarly named secret payloads correspond to the OAuth client.
    secrets = read(command_fn, ["secrets", "list", "--project", PROJECT, "--format=json(name)"])
    known = {}
    if isinstance(secrets, list):
        names = [qualified_secret(x.get("name")) for x in secrets if isinstance(x, dict)]
        for key in KEYS:
            matches = sorted({n for n in names if isinstance(n, str)
                              and n.lower().replace("-", "_") == key.lower()})
            known[key] = [{"referenceName": name, "latestVersionMetadata": version_metadata(name, "latest")}
                          for name in matches]
    else:
        # Listing requires project-wide permission that the deployer may not
        # have. Try only deterministic canonical IDs for the three credential
        # keys, using secret/version metadata APIs (never payload access).
        for key in sorted(CREDENTIALS):
            matches = []
            for name in sorted({key, key.lower(), key.lower().replace("_", "-")}):
                metadata = read(command_fn, ["secrets", "describe", name, "--project", PROJECT, "--format=json(name)"])
                state = version_metadata(name, "latest")
                present = isinstance(metadata, dict) and qualified_secret(metadata.get("name")) == name
                if present or state in ("ENABLED", "DISABLED", "DESTROYED"):
                    matches.append({"referenceName": name, "latestVersionMetadata": state})
            known[key] = matches

    classified = sum("configuration" in item for item in reports)
    return {"scope": "read_only_metadata_no_secret_payloads_no_deployment",
            "revisionInventory": "available" if isinstance(revisions, list) else "unavailable",
            "revisionConfigurationInventory": ("available" if classified and classified == len(reports)
                                               else "partial" if classified else "unavailable"),
            "secretNameInventory": "available" if isinstance(secrets, list) else "unavailable_exact_credential_probes_attempted",
            "revisionsInspected": len(reports),
            "revisionConfigurationsClassified": classified,
            "revisionReports": reports,
            "canonicalSecretMatches": known,
            "articlesInIntendedInventory": len(ARTICLE_URLS),
            "acceptanceNote": "Metadata does not prove credential access, OAuth/provider success, administrator authorization, or release readiness."}


if __name__ == "__main__":
    try:
        report = inventory()
        print(json.dumps(report, indent=2))
        # An unreadable revision is NOT evidence of missing configuration.
        if report["revisionConfigurationInventory"] != "available":
            raise SystemExit(2)
    except Exception:
        # Never emit exception messages (upstream responses may contain values).
        print(json.dumps({"scope": "read_only_metadata", "status": "inventory_failed"}))
        raise SystemExit(1)
