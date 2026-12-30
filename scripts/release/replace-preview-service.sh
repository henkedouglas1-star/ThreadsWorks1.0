#!/usr/bin/env bash
set -euo pipefail

: "${GCP_PROJECT:?GCP_PROJECT is required}"
: "${GCP_REGION:?GCP_REGION is required}"
: "${CLOUD_RUN_SERVICE:?CLOUD_RUN_SERVICE is required}"
: "${IMAGE_DIGEST:?IMAGE_DIGEST is required}"
: "${ENV_UPDATES:?ENV_UPDATES is required}"
: "${PROD_REVISION:?PROD_REVISION is required}"
: "${PREVIEW_TAG:?PREVIEW_TAG is required}"

trap 'rm -f /tmp/founder_uid.txt /tmp/service_replace.json /tmp/service_replace.json.tmp' EXIT

if gcloud run services replace --help 2>&1 | grep -q -- '--no-traffic'; then
  echo 'Unexpected gcloud SDK surface: services replace advertises --no-traffic.' >&2
  exit 1
fi
if ! gcloud run services update-traffic --help 2>&1 | grep -q -- '--update-tags'; then
  echo 'Installed gcloud SDK lacks update-traffic --update-tags.' >&2
  exit 1
fi

gcloud run services describe "$CLOUD_RUN_SERVICE" \
  --project="$GCP_PROJECT" --region="$GCP_REGION" --format=json > /tmp/service_replace.json

SERVICE_JSON=/tmp/service_replace.json IMAGE_DIGEST="$IMAGE_DIGEST" ENV_UPDATES="$ENV_UPDATES" PROD_REVISION="$PROD_REVISION" python3 - <<'PY'
import json
import os

path = os.environ["SERVICE_JSON"]
with open(path, encoding="utf-8") as f:
    svc = json.load(f)

svc.pop("status", None)
meta = svc.get("metadata", {})
for key in ("resourceVersion", "uid", "generation", "creationTimestamp", "selfLink", "managedFields"):
    meta.pop(key, None)

template = svc.setdefault("spec", {}).setdefault("template", {})
template_meta = template.setdefault("metadata", {})
template_meta.pop("name", None)
annotations = template_meta.setdefault("annotations", {})
annotations.pop("run.googleapis.com/sources", None)
if "run.googleapis.com/sources" in annotations:
    raise SystemExit("Template source annotation was not removed")

container = template["spec"]["containers"][0]
container["image"] = os.environ["IMAGE_DIGEST"]
updates = dict(item.split("=", 1) for item in os.environ["ENV_UPDATES"].split(",") if item)
env = {item["name"]: item for item in container.get("env", []) if item.get("name")}
for name, value in updates.items():
    # Cloud Run can omit an empty literal's value field. Remove the key entirely.
    if name == "MCP_PREVIEW_TEST_UIDS" and value == "":
        env.pop(name, None)
        continue
    env[name] = {"name": name, "value": value}
# Cloud Run can omit the value field for an empty string. Never leave
# a preview identity entry (even an inherited secret) on a general release.
if updates.get("MCP_SERVER_ENABLED") == "false":
    if updates.get("MCP_PREVIEW_TEST_UIDS"):
        raise SystemExit("Disabled MCP cannot have preview identities")
    env.pop("MCP_PREVIEW_TEST_UIDS", None)
    key = "STRIPE_MONTHLY_PRICE_ID"
    if "valueFrom" in env.get(key, {}):
        raise SystemExit("Review monthly price secret binding before release")
    env[key] = {"name": key, "value": "price_1U86MSK7Obw8ICyawKx6BSPY"}
container["env"] = list(env.values())

svc["metadata"] = meta
svc["spec"]["traffic"] = [{"revisionName": os.environ["PROD_REVISION"], "percent": 100}]

with open(path, "w", encoding="utf-8") as f:
    json.dump(svc, f)
PY

python3 - <<'PY'
import json
import os

with open("/tmp/service_replace.json", encoding="utf-8") as f:
    svc = json.load(f)
annotations = svc.get("spec", {}).get("template", {}).get("metadata", {}).get("annotations", {})
if "run.googleapis.com/sources" in annotations:
    raise SystemExit("Offline validation failed: stale template annotation remains")
image = svc["spec"]["template"]["spec"]["containers"][0].get("image", "")
if image != os.environ["IMAGE_DIGEST"]:
    raise SystemExit("Offline validation failed: immutable image mismatch")
traffic = svc.get("spec", {}).get("traffic", [])
if traffic != [{"revisionName": os.environ["PROD_REVISION"], "percent": 100}]:
    raise SystemExit("Offline validation failed: production traffic is not pinned at 100%")
print("Offline validation passed: template annotation removed; image pinned; production traffic pinned; settings retained.")
PY

gcloud run services replace /tmp/service_replace.json \
  --project="$GCP_PROJECT" --region="$GCP_REGION" --quiet

new_revision=$(gcloud run services describe "$CLOUD_RUN_SERVICE" \
  --project="$GCP_PROJECT" --region="$GCP_REGION" \
  --format="value(status.latestCreatedRevisionName)")
if [[ -z "$new_revision" ]]; then
  echo "Unable to determine the newly created preview revision." >&2
  exit 1
fi

# Cloud Run applies tag changes before traffic changes when both are supplied.
# Use update-tags to preserve unrelated tags while targeting the exact revision.
gcloud run services update-traffic "$CLOUD_RUN_SERVICE" \
  --project="$GCP_PROJECT" --region="$GCP_REGION" \
  --update-tags="$PREVIEW_TAG=$new_revision" \
  --to-revisions="$PROD_REVISION=100" --quiet

for attempt in {1..12}; do
  current=$(gcloud run services describe "$CLOUD_RUN_SERVICE" \
    --project="$GCP_PROJECT" --region="$GCP_REGION" --format=json)
  if jq -e --arg tag "$PREVIEW_TAG" --arg rev "$new_revision" \
    'any(.status.traffic[]?; .tag == $tag and .revisionName == $rev and (.percent // 0) == 0)' \
    <<< "$current" >/dev/null; then
    echo "Preview tag confirmed: $PREVIEW_TAG -> $new_revision (0% traffic)."
    break
  fi
  if [[ "$attempt" == "12" ]]; then
    echo "Preview tag was not confirmed on the exact new revision." >&2
    exit 1
  fi
  sleep 5
done

echo "Preview revision created: $new_revision (tag=$PREVIEW_TAG, production=$PROD_REVISION at 100%)."
