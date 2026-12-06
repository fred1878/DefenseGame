#!/usr/bin/env bash
# Land a sim run's result files on the branch tip instead of replaying the
# checkout commit: that commit can itself be a merge from another branch, and
# replaying it conflicts on the files both branches touched.
#
# Usage: land-sim-result.sh "<commit message>" <file>...
#
# The branch can be protected (`main` requires a pull request) or hold code a
# bot commit must not join, so a rejected or skipped direct push does not fail
# the run: this run's result files are committed on the tip of `main` and go to
# one shared result branch (`SIM_RESULT_BRANCH`, default `sim/results`), whose
# pull request against `main` this opens, or rewrites. Consecutive runs reuse
# both: a landing replaces the result branch with this run's commit (built on
# `main`'s tip) and rewrites the same pull request, so results do not leave a
# branch and a pull request behind for every run, and merging (then deleting)
# the branch a run played on cannot close the result pull request and lose the
# numbers.
#
# A code branch is never written to: a bot commit there would sit at a feature
# pull request's head with no checks run on it, so its result takes the shared
# branch the way a rejected push does.
#
# Nothing is replaced on the branch: when the branch moved away while the run
# played (merged, then deleted) or its tip already changed one of these files
# (a newer run, or a hand edit), the commit goes to the result branch and the
# run summary says so.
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
result_branch="${SIM_RESULT_BRANCH:-sim/results}"
target="refs/heads/${result_branch}"
base_branch="main"
api_base="${GITHUB_API_URL:-https://api.github.com}"
# A pull request opened with `GITHUB_TOKEN` starts no checks at all (GitHub
# does not run workflows for events that token created; closing and reopening
# the pull request starts them), so use the `AUTO_UPDATE_TOKEN` PAT when the
# secret exists.
token="${RESULT_TOKEN:-${GITHUB_TOKEN:-}}"

# A result must not be committed onto a code branch: the commit would be that
# pull request's new head, and a push made with a bot token runs no checks.
# Only `main` (where the ruleset rejects the push) and a `sim/...` branch
# (which carries results only) may try the direct push.
is_code_branch() {
  case "$1" in
  main | sim/*) return 1 ;;
  *) return 0 ;;
  esac
}

# Put this run's commit on the shared result branch in place of whatever was
# there. The lease catches a branch that moved between the read and the push;
# the loser re-reads it and retries, so the branch ends up holding the run that
# landed last.
land_on_result_branch() {
  local old attempt
  for attempt in 1 2 3; do
    old=$(git ls-remote origin "${target}" 2>/dev/null | awk 'NR == 1 { print $1 }')
    if git push --quiet --force-with-lease="${target}:${old}" origin "HEAD:${target}"; then
      echo "Landed the result on ${result_branch} (replacing the result of the run before it)."
      return 0
    fi
    echo "::warning title=Sim result branch moved::${result_branch} changed while this run pushed; re-reading it and retrying (attempt ${attempt}/3)"
    sleep 2
  done
  echo "::error title=Sim result not landed::${result_branch} could not be replaced with this run's result after 3 attempts"
  exit 1
}

# Rebuild this run's result on the tip of `main`: the shared branch and its
# pull request are against `main`, not the branch the run played on, so merging
# (and deleting) that branch cannot close the pull request and take the numbers
# with it.
land_on_main() {
  if ! git fetch --quiet origin "${base_branch}"; then
    echo "::error title=Sim result not landed::${base_branch} could not be fetched to carry this run's result"
    exit 1
  fi
  # The index becomes `main`'s tree; the worktree still holds this run's files,
  # so re-adding them keeps everything else at `main`'s tip.
  git reset --quiet FETCH_HEAD
  git add -- "$@"
  if git diff --cached --quiet; then
    echo "${base_branch} already has this result."
    exit 0
  fi
  git commit -m "$message"
  land_on_result_branch
  open_pull_request "$@"
}

# Open the shared result branch's pull request, or rewrite the open one so its
# title, run link and file list name this run.
open_pull_request() {
  if [ -z "${GITHUB_REPOSITORY:-}" ] || [ -z "${token}" ] || ! command -v jq >/dev/null 2>&1; then
    echo "::warning title=Sim result needs a pull request::${result_branch} is pushed, but this is not a GitHub run (or it has no token / jq): open a pull request from ${result_branch} by hand"
    return 0
  fi

  local owner files body payload number url detail hint method status
  local -a data
  local list reply
  owner="${GITHUB_REPOSITORY%%/*}"
  files=$(printf '`%s`, ' "$@")
  files=${files%, }
  body=$(printf 'This pull request carries the shared `%s` branch, rebuilt on the tip of `%s` by every run that lands here. A simulation run whose result cannot be pushed to the branch it played on (a code branch, `%s` itself, or a branch that moved during the run) replaces this branch with its own commit and rewrites this description, so it stays the only open result pull request and merging the branch it played on cannot close it.\n\nRun: https://github.com/%s/actions/runs/%s\nFiles: %s\n' \
    "${result_branch}" "${base_branch}" "${base_branch}" "${GITHUB_REPOSITORY}" "${GITHUB_RUN_ID:-}" "$files")
  payload=$(jq -n --arg title "$message" --arg body "$body" --arg base "${base_branch}" '{title: $title, body: $body, base: $base}')
  list=$(mktemp)
  reply=$(mktemp)

  api() { # <method> <path> [json payload]
    data=()
    if [ -n "${3:-}" ]; then data=(--data "$3"); fi
    status=$(curl -sS -o "$reply" -w '%{http_code}' \
      -X "$1" \
      -H "Authorization: Bearer ${token}" \
      -H "Accept: application/vnd.github+json" \
      -H "Content-Type: application/json" \
      -H "X-GitHub-Api-Version: 2022-11-28" \
      "${data[@]}" "${api_base}${2}") || status=000
  }

  status=$(curl -sS -o "$list" -w '%{http_code}' \
    -H "Authorization: Bearer ${token}" \
    -H "Accept: application/vnd.github+json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    "${api_base}/repos/${GITHUB_REPOSITORY}/pulls?state=open&head=${owner}:${result_branch}") || status=000
  number=""
  if [ "$status" = "200" ]; then
    number=$(jq -r 'if type == "array" then (.[0].number // empty) else empty end' "$list" 2>/dev/null || true)
  fi

  if [ -n "$number" ]; then
    api PATCH "/repos/${GITHUB_REPOSITORY}/pulls/${number}" "$payload"
    method="updated"
  else
    api POST "/repos/${GITHUB_REPOSITORY}/pulls" "$(jq -n \
      --arg title "$message" --arg head "$result_branch" --arg base "${base_branch}" --arg body "$body" \
      '{title: $title, head: $head, base: $base, body: $body}')"
    method="opened"
  fi
  if [ "$status" = "200" ] || [ "$status" = "201" ]; then
    url=$(jq -r '.html_url // empty' "$reply")
    echo "The result pull request was ${method}: ${url}"
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      printf 'Sim result landing (%s): %s\n' "$method" "$url" >> "$GITHUB_STEP_SUMMARY"
    fi
    return 0
  fi
  detail=$(jq -r '.message // empty' "$reply" 2>/dev/null || true)
  detail="${detail%.}"
  hint=""
  if [ "$status" = "403" ]; then
    hint=" A 403 refusing the pull request is this repository's workflow permission: enable 'Allow GitHub Actions to create and approve pull requests' under Settings → Actions → General → Workflow permissions."
  fi
  echo "::error title=Sim result has no pull request::GitHub answered ${status:-?} for ${method} ${result_branch}: ${detail:-$(head -c 400 "$reply")}.${hint} The branch is pushed; open a pull request from it by hand."
  exit 1
}

if git fetch --quiet origin "${branch}"; then
  # The tip already changed one of these files: this run's numbers are older
  # than that change, so land them where they replace nothing and say where
  # they went.
  if ! git diff --quiet HEAD FETCH_HEAD -- "$@"; then
    echo "::warning title=Sim result on the result branch::${branch} changed $* after this run's checkout; landing the result on ${result_branch} instead of replacing it"
    land_on_main "$@"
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
  if is_code_branch "${branch}"; then
    echo "::notice title=Sim result on the result branch::${branch} is a code branch, so this result is not committed onto it; landing it on ${result_branch} and updating its pull request"
    land_on_main "$@"
    exit 0
  fi
  git commit -m "$message"
  if git push origin "HEAD:refs/heads/${branch}" 2>/dev/null; then
    echo "Landed the result on ${branch}."
    exit 0
  fi
  # The branch rejected the push (a required pull request): land the result on
  # `main`'s tip, so the shared branch and its pull request show only the
  # result files and outlive the branch the run played on.
  echo "::warning title=Sim result on the result branch::${branch} rejected the direct push (a pull request is required); landing the result on ${result_branch} and updating its pull request"
  land_on_main "$@"
else
  echo "* ${branch} moved away mid-run: landing the result on ${result_branch}"
  land_on_main "$@"
fi
