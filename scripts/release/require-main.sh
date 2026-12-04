#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_REF:?}" == refs/heads/main ]]
[[ "${SOURCE_COMMIT:?}" =~ ^[0-9a-f]{40}$ ]]
current=$(git ls-remote --exit-code origin refs/heads/main)
if [[ "${current%%$'\t'*}" != "$SOURCE_COMMIT" ]]; then
  echo "::error::The verified source commit is no longer the tip of main."
  exit 1
fi
