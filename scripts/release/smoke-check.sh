#!/usr/bin/env bash
set -euo pipefail

# Automated health & critical application smoke verifier for Preview and Production.
# Usage: bash scripts/release/smoke-check.sh <BASE_URL> [EXPECTED_REVISION]

BASE_URL="${1:?BASE_URL is required}"
EXPECTED_REVISION="${2:-}"
BASE_URL="${BASE_URL%/}"

check_endpoint() {
  local path="$1"
  local expected_substring="$2"
  local url="${BASE_URL}${path}"
  local body_file
  body_file="$(mktemp)"
  local status
  status="$(curl -sS --max-time 15 -o "$body_file" -w "%{http_code}" "$url" || echo "000")"
  if [[ "$status" != "200" ]]; then
    echo "SMOKE FAIL: $url returned HTTP $status" >&2
    rm -f "$body_file"
    return 1
  fi
  if [[ -n "$expected_substring" ]] && ! grep -qi "$expected_substring" "$body_file"; then
    echo "SMOKE FAIL: $url did not contain expected marker '$expected_substring'" >&2
    rm -f "$body_file"
    return 1
  fi
  rm -f "$body_file"
  echo "SMOKE PASS: $url (HTTP 200)"
}

# 1. Health endpoint (+ optional revision assertion)
health_file="$(mktemp)"
health_status="$(curl -sS --max-time 15 -o "$health_file" -w "%{http_code}" "${BASE_URL}/api/health" || echo "000")"
if [[ "$health_status" != "200" ]]; then
  echo "SMOKE FAIL: ${BASE_URL}/api/health returned HTTP ${health_status}" >&2
  rm -f "$health_file"
  exit 1
fi

if ! jq -e -s --arg revision "$EXPECTED_REVISION" '
    length == 1 and .[0].status == "ok" and
    ($revision == "" or .[0].revision == $revision)' "$health_file" >/dev/null; then
  echo "SMOKE FAIL: /api/health did not report expected revision '${EXPECTED_REVISION}'" >&2
  rm -f "$health_file"
  exit 1
fi
if [[ -n "$EXPECTED_REVISION" && -n "${EXPECTED_BUILD_COMMIT:-}" ]]; then
  python3 scripts/release/verify_image_source.py health "$EXPECTED_BUILD_COMMIT" "$EXPECTED_REVISION" < "$health_file"
fi
rm -f "$health_file"
echo "SMOKE PASS: ${BASE_URL}/api/health (HTTP 200)"

# 2. Critical public application & SEO routes
check_endpoint "/" "ThreadsWorks"
check_endpoint "/pricing" "ThreadsWorks"
check_endpoint "/robots.txt" "Sitemap:"
check_endpoint "/sitemap.xml" "<urlset"

echo "ALL SMOKE CHECKS PASSED for ${BASE_URL}"
