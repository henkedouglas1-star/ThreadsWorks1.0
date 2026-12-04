#!/usr/bin/env bash
set -euo pipefail
image="${ARTIFACT_REPO_IMAGE:?}:${SOURCE_COMMIT:?}"
describe() { gcloud artifacts docker images describe "$image" --format='value(image_summary.digest)'; }

bash scripts/release/require-main.sh
if ! digest=$(describe 2>&1); then
  if [[ "$digest" != *NOT_FOUND* && "$digest" != *"not found"* ]]; then
    printf '%s\n' "$digest" >&2
    exit 1
  fi
  gcloud auth configure-docker "${ARTIFACT_REPO_IMAGE%%/*}" --quiet
  docker push "$image"
  digest=$(describe)
fi
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
printf 'IMAGE_DIGEST=%s@%s\n' "$ARTIFACT_REPO_IMAGE" "$digest" >> "$GITHUB_ENV"
printf 'image=%s@%s\n' "$ARTIFACT_REPO_IMAGE" "$digest" >> "$GITHUB_OUTPUT"
printf 'Published image: `%s@%s`\n' "$ARTIFACT_REPO_IMAGE" "$digest" >> "$GITHUB_STEP_SUMMARY"
