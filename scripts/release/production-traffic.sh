#!/usr/bin/env bash
set -euo pipefail

action=${1:?Pass check or rollback}
previous=${2:?Pass the prior serving revision}
[[ "$previous" =~ ^threadsworks-[a-z0-9-]+$ ]]
run=(gcloud run services)
target=("${CLOUD_RUN_SERVICE:?}" --project="${GCP_PROJECT:?}" --region="${GCP_REGION:?}")
current_revision() {
  "${run[@]}" describe "${target[@]}" --format=json |
    jq -er '[.status.traffic[] | select((.percent // 0) > 0)] |
      if length == 1 and .[0].percent == 100 then .[0].revisionName
      else error("Expected one 100% traffic target") end'
}

current=$(current_revision)
if [[ "$action" == check ]]; then
  [[ "$current" == "$previous" ]]
  exit
fi

[[ "$action" == rollback ]]
attempted=${3:?Pass the attempted revision}
[[ "$attempted" =~ ^threadsworks-[a-z0-9-]+$ ]]
if [[ "$current" == "$previous" ]]; then
  echo "Prior revision still serves 100% of traffic."
  exit 0
fi
if [[ "$current" != "$attempted" ]]; then
  echo "::error::Traffic changed outside this release. Inspect the serving revision before manual rollback."
  exit 1
fi
"${run[@]}" update-traffic "${target[@]}" --to-revisions="$previous=100" --quiet
[[ "$(current_revision)" == "$previous" ]]
curl -fsS --max-time 20 --retry 3 "${PRODUCTION_URL:?}/api/health" |
  jq -e --arg revision "$previous" '.status == "ok" and .revision == $revision' >/dev/null
printf 'Rollback restored and verified `%s`.\n' "$previous" >> "$GITHUB_STEP_SUMMARY"
