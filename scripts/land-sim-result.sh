#!/usr/bin/env bash
# Land a sim run's result files on the branch tip instead of replaying the
# checkout commit: that commit can itself be a merge from another branch, and
# replaying it conflicts on the files both branches touched.
#
# Usage: land-sim-result.sh "<commit message>" <file>...
#
# The branch can be protected (`main` requires a pull request), so a rejected
# direct push does not fail the run: the commit, which sits on the fetched
# tip, goes to a result branch of its own and this opens the pull request
# that lands it, so the run's numbers still reach the branch.
#
# Nothing is replaced: when the branch moved away while the run played
# (merged, then deleted) or its tip already changed one of these files (a
# newer run, or a hand edit), the commit goes to a result branch of its own
# and the run summary says so.
set -euo pipefail

message=$1
shift

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -- "$@"
if git diff --cached --quiet; then
  echo "Nothing new to land."
  exit 0
fi

branch="${GITHUB_REF_NAME}"
# A re-run keeps the run id but starts a new attempt: suffix it so the second
# attempt lands on its own branch instead of force-pushing over the first.
result_branch="sim/results-${GITHUB_RUN_ID:-local}"
if [ "${GITHUB_RUN_ATTEMPT:-1}" != "1" ]; then
  result_branch="${result_branch}-${GITHUB_RUN_ATTEMPT}"
fi
target="refs/heads/${result_branch}"

# A pull request opened with `GITHUB_TOKEN` starts no checks at all (GitHub
# does not run workflows for events that token created; closing and reopening
# the pull request starts them), so use the `AUTO_UPDATE_TOKEN` PAT when the
# secret exists.
token="${RESULT_TOKEN:-${GITHUB_TOKEN:-}}"

# Open the pull request that lands the result branch on `branch`, and put its
# link into the run summary.
open_pull_request() {
  if [ -z "${GITHUB_REPOSITORY:-}" ] || [ -z "${token}" ] || ! command -v jq >/dev/null 2>&1; then
    echo "::warning title=Sim result needs a pull request::${result_branch} is pushed, but this is not a GitHub run (or it has no token / jq): open a pull request from ${result_branch} by hand"
    return 0
  fi
  local body payload reply status url detail
  body=$(printf 'The simulation run recorded these files on `%s`, which requires a pull request, so this lands them.\n\nRun: https://github.com/%s/actions/runs/%s\n' \
    "${branch}" "${GITHUB_REPOSITORY}" "${GITHUB_RUN_ID:-}")
  payload=$(jq -n --arg title "$message" --arg head "$result_branch" --arg base "$branch" --arg body "$body" \
    '{title: $title, head: $head, base: $base, body: $body}')
  reply=$(mktemp)
  status=$(curl -sS -o "$reply" -w '%{http_code}' \
    -X POST \
    -H "Authorization: Bearer ${token}" \
    -H "Accept: application/vnd.github+json" \
    -H "Content-Type: application/json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    --data "$payload" \
    "https://api.github.com/repos/${GITHUB_REPOSITORY}/pulls") || status=000
  if [ "$status" = "201" ]; then
    url=$(jq -r '.html_url' "$reply")
    echo "Opened the result pull request: ${url}"
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      printf 'Sim result landing: %s\n' "$url" >> "$GITHUB_STEP_SUMMARY"
    fi
    return 0
  fi
  detail=$(jq -r '.message // empty' "$reply" 2>/dev/null || true)
  detail="${detail%.}"
  hint=""
  if [ "$status" = "403" ]; then
    hint=" A 403 refusing to create the pull request is this repository's workflow permission: enable 'Allow GitHub Actions to create and approve pull requests' under Settings → Actions → General → Workflow permissions."
  fi
  echo "::error title=Sim result has no pull request::GitHub answered ${status:-?} for ${result_branch}: ${detail:-$(head -c 400 "$reply")}.${hint} The branch is pushed; open a pull request from it by hand."
  exit 1
}

if git fetch --quiet origin "${branch}"; then
  # The tip already changed one of these files: this run's numbers are older
  # than that change, so land them where they replace nothing and say where
  # they went. Committing here keeps the checked-out tree (this run's files).
  if ! git diff --quiet HEAD FETCH_HEAD -- "$@"; then
    echo "::warning title=Sim result on a result branch::${branch} changed $* after this run's checkout; landing the result on ${result_branch} instead of replacing it"
    git commit -m "$message"
    git push origin "HEAD:${target}"
    exit 0
  fi
  # The fetch put the tip's tree in the index; the worktree still holds this
  # run's files, so re-adding them keeps everything else at the tip.
  git reset --quiet FETCH_HEAD
  git add -- "$@"
  if git diff --cached --quiet; then
    echo "${branch} already has this result."
    exit 0
  fi
  git commit -m "$message"
  if git push origin "HEAD:refs/heads/${branch}" 2>/dev/null; then
    echo "Landed the result on ${branch}."
    exit 0
  fi
  # `main` requires a pull request, so it rejected the push: the commit sits
  # on the fetched tip, so publishing it on a result branch and opening the
  # pull request shows only the result files.
  echo "::warning title=Sim result on a result branch::${branch} rejected the direct push (a pull request is required); landing the result on ${result_branch} and opening its pull request"
  git push origin "HEAD:${target}"
  open_pull_request
else
  echo "* ${branch} moved away mid-run: landing the result on ${result_branch}"
  git commit -m "$message"
  git push origin "HEAD:${target}"
fi
