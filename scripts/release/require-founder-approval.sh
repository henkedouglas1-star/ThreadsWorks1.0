#!/usr/bin/env bash
set -euo pipefail
stage=${1:?Pass a GitHub environment name}
[[ "$stage" == preview || "$stage" == production ]]
founder=henkedouglas1-star
gh api "repos/$GITHUB_REPOSITORY/environments/$stage" |
  jq -e --arg founder "$founder" '
    .can_admins_bypass == false and
    any(.protection_rules[]?;
      .type == "required_reviewers" and
      (.reviewers | length) == 1 and
      .reviewers[0].reviewer.login == $founder)
  ' >/dev/null
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/approvals" |
  jq -e --arg stage "$stage" --arg founder "$founder" '
    any(.[]; .state == "approved" and .user.login == $founder and
      any(.environments[]?; .name == $stage))
  ' >/dev/null
