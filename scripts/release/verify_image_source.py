"""Require release image evidence independent of the runtime source label."""
import json
import re
import subprocess
import sys
import urllib.request

REPOSITORY = "henkedouglas1-star/ThreadsWorks1.0"
IMAGE = "us-west1-docker.pkg.dev/studio-6594275665-9cb0f/cloud-run-source-deploy/threadsworks-reviewed"
SHA = re.compile(r"[a-f0-9]{40}")
DIGEST = re.compile(r"sha256:[a-f0-9]{64}")


def check_health(data, revision, commit):
    if (not isinstance(data, dict) or data.get("status") != "ok" or
            data.get("service") != "threadsworks" or data.get("revision") != revision or
            not re.fullmatch(r"threadsworks-[a-z0-9-]+", revision)):
        raise ValueError("Expected a healthy ThreadsWorks response on the exact revision")
    if (not SHA.fullmatch(commit) or data.get("buildRepository") != REPOSITORY or
            data.get("commitMetadataMismatch") is not False or
            any(data.get(k) != commit for k in ("commitSha", "runtimeCommitSha", "buildCommitSha"))):
        raise ValueError("Release repository, image build and runtime commit must agree")


def manifest(digest):
    host, path = IMAGE.split("/", 1)
    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    request = urllib.request.Request(
        f"https://{host}/v2/{path}/manifests/{digest}",
        headers={"Authorization": f"Bearer {token}",
                 "Accept": "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json"})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


def platform_image(published, requested, get_manifest=manifest):
    if not DIGEST.fullmatch(published):
        raise ValueError("Invalid Artifact Registry source tag digest")
    index = get_manifest(published)
    digest = published
    if not isinstance(index, dict):
        raise ValueError("Malformed image manifest")
    if "manifests" in index:
        matches = [m.get("digest") for m in index["manifests"]
                   if (m.get("platform") or {}).get("os") == "linux"
                   and (m.get("platform") or {}).get("architecture") == "amd64"]
        if len(matches) != 1 or not DIGEST.fullmatch(matches[0] or ""):
            raise ValueError("Expected exactly one Linux amd64 image")
        digest = matches[0]
    elif not isinstance(index.get("layers"), list):
        raise ValueError("Missing image manifest")
    if requested not in (f"{IMAGE}@{published}", f"{IMAGE}@{digest}"):
        raise ValueError("Requested digest does not match the published commit tag")
    return f"{IMAGE}@{digest}"


if __name__ == "__main__":
    mode, commit, target = sys.argv[1:]
    if not SHA.fullmatch(commit):
        sys.exit("Expected reviewed main SHA")
    if mode == "health":
        check_health(json.load(sys.stdin), target, commit)
    elif mode == "registry":
        published = subprocess.check_output([
            "gcloud", "artifacts", "docker", "images", "describe", f"{IMAGE}:{commit}",
            "--format=value(image_summary.digest)"], text=True).strip()
        print(platform_image(published, target))
    else:
        sys.exit("Unknown verification mode")
