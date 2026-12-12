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
# both: each landing adds a commit on top of the result branch instead of
# replacing it, so a later run cannot erase an earlier run's files, and the
# same pull request collects every landing. A file a newer run records again is
# updated by that run; every other result stays, so merging (then deleting) the
# branch a run played on cannot close the result pull request and lose the
# numbers.
#
# A code branch is never written to: a bot commit there would sit at a feature
# pull request's head with no checks run on it, so its result takes the shared
# branch the way a rejected push does.
#
# The branch is never reset: when `main` and the branch have both moved since
# the branch was built, this run's commit merges the branch (bringing every
# earlier landing's commits and files along), so nothing landed before is
# dropped. When the branch moved away while the run played (merged, then
# deleted), the commit starts a new branch the same way.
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
# does not run workflows for events that token created), and the ruleset then
# refuses its merge. The `AUTO_UPDATE_TOKEN` PAT is the only way to make the
# pull request start its own checks, so without it the landing fails once the
# result is pushed (see `start_checks`).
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

# Add this run's commit to the shared result branch so every earlier landing
# stays. A fast-forward push lands it when the branch is behind; a branch that
# moved since the run started (or `main` that moved since the branch was built)
# is merged into this run's commit first, which keeps both histories. A plain
# push, not a force: if the branch moved between the read and the push the
# loser re-reads it, merges it and retries. A result path `main` has since
# renamed or deleted is dropped instead of being re-added.
land_on_result_branch() {
  local attempt f
  local -a conflicted
  # `actions/checkout` clones one commit by default. A shallow clone cannot see
  # that the result branch and `main` share history, so the merge below looks
  # like an unrelated history and refuses. Deepen the clone once.
  if [ "$(git rev-parse --is-shallow-repository 2>/dev/null)" = "true" ]; then
    # Name every branch: `--unshallow origin` alone asks for the remote HEAD,
    # which a bare mirror without one (or a deleted default) does not have.
    if ! git fetch --quiet --unshallow origin "+refs/heads/*:refs/remotes/origin/*"; then
      echo "::error title=Sim result not landed::the shallow checkout could not be deepened to merge ${result_branch}"
      exit 1
    fi
  fi
  for attempt in 1 2 3; do
    if git fetch --quiet origin "${target}" 2>/dev/null; then
      if ! git merge-base --is-ancestor FETCH_HEAD HEAD; then
        # This run's files are already committed, so dropping other uncommitted
        # copies is safe. Untracked copies of files the branch carries (an
        # earlier landing's files left in the worktree) would block the merge,
        # so remove exactly those, then restore the tracked tree.
        #
        # Only a regular file or a symlink can be cleared with `rm -f`. A
        # gitlink is a directory, and a stray path such as `node_modules` can
        # sit over the installed dependency directory, so `rm -f` exited 1 and
        # `set -e` stopped the landing after the commit and before the push
        # (the fights-nights-6-25 report, run 48529786263). Skip those paths: a
        # directory is left for the merge to handle, and the step no longer
        # dies on it.
        git ls-tree -r FETCH_HEAD | while IFS=$'\t' read -r meta f; do
          case "${meta%% *}" in
          100644 | 100755 | 120000) ;;
          *) continue ;;
          esac
          if git ls-files --error-unmatch -- "$f" >/dev/null 2>&1; then
            continue
          fi
          if [ -f "$f" ] || [ -L "$f" ]; then rm -f -- "$f"; fi
        done
        git reset --quiet --hard HEAD
        # Earlier landings ride along in the merge. `-X ours` keeps this run's
        # file where the branch recorded the same one: the newest measurement
        # wins, and no other file is touched. Rename detection is off so the
        # merge works path by path: pairing this run's rename of a result with
        # the branch's copy of the old path can drop the renamed file.
        #
        # `-X ours` settles a file both sides changed, but not a file this
        # run's side deleted while the branch still carries it -- a result
        # `main` renamed or retired. Resolve those leftovers the same way, in
        # this run's favour, so a landing never re-adds a file `main` deleted.
        if ! git -c merge.renames=false merge --quiet --no-edit -X ours FETCH_HEAD; then
          conflicted=()
          while IFS= read -r -d '' f; do conflicted+=("$f"); done \
            < <(git diff --name-only -z --diff-filter=U)
          if [ "${#conflicted[@]}" -eq 0 ]; then
            git merge --abort || true
            echo "::error title=Sim result not landed::${result_branch} could not be merged with this run's result"
            exit 1
          fi
          for f in "${conflicted[@]}"; do
            if git cat-file -e ":2:${f}" 2>/dev/null; then
              git checkout --ours -- "$f"
              git add -- "$f"
            else
              git rm --quiet --force -- "$f"
            fi
          done
          git commit --quiet --no-edit
          echo "::warning title=Sim result conflicts::${result_branch} conflicted on ${conflicted[*]}; resolved in favour of this run"
        fi
      fi
    fi
    if git push --quiet origin "HEAD:${target}"; then
      echo "Landed the result on ${result_branch} (it keeps every earlier run's commit)."
      return 0
    fi
    echo "::warning title=Sim result branch moved::${result_branch} changed while this run pushed; re-reading it and retrying (attempt ${attempt}/3)"
    sleep 2
  done
  echo "::error title=Sim result not landed::${result_branch} could not be updated with this run's result after 3 attempts"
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
  body=$(printf 'This pull request carries the shared `%s` branch, which keeps one commit per simulation landing. A simulation run whose result cannot be pushed to the branch it played on (a code branch, `%s` itself, or a branch that moved during the run) adds its commit on top of this branch, merging `%s` in when either moved, so a later run never erases an earlier landing; a file measured again is updated by the newest run that recorded it. This title and description name the newest landing.\n\nRun: https://github.com/%s/actions/runs/%s\nFiles: %s\n' \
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
    # A PAT makes the pull request event real, so its checks run and the ruleset
    # counts them. A `GITHUB_TOKEN` pull request gets no run at all, and the
    # `workflow_dispatch` run below is not counted by the ruleset, so run the
    # checks for the numbers and then fail: a green sim job must not read as a
    # mergeable landing.
    if [ -z "${RESULT_TOKEN:-}" ]; then
      start_checks
      echo "::error title=Sim landing cannot merge::${result_branch} has its pull request, but it was opened with GITHUB_TOKEN, so GitHub counts neither verify nor e2e for it and the main ruleset refuses the merge with '2 of 2 required status checks are expected'. Set the AUTO_UPDATE_TOKEN secret (a fine-grained PAT with Contents and Pull requests write) so the pull request starts and counts its own checks. Without the secret, close and reopen the pull request by hand to get a counted run."
      exit 1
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

# Show the landing's checks. A pull request opened with `GITHUB_TOKEN` starts
# no workflow run (GitHub skips the events that token created). `workflow_dispatch`
# is exempt from that rule, so ask `ci.yml` for a run on the result branch: its
# `verify` and `e2e` appear on the pull request and can be read before a human
# reopens it. They are NOT counted by the ruleset: a dispatched suite leaves the
# merge refused with "2 of 2 required status checks are expected" (probe on
# PR #780, 12 Dec 2026), which is why the caller fails when the PAT is missing.
# This needs `actions: write` on the token, and its `changes` job sees a docs-only
# diff (the result files) and skips the e2e shards.
start_checks() {
  local status reply
  if [ -z "${GITHUB_TOKEN:-}" ] || [ -z "${GITHUB_REPOSITORY:-}" ] || ! command -v jq >/dev/null 2>&1; then
    echo "::warning title=Sim landing has no checks::this is not a GitHub run (or it has no token / jq): close and reopen the pull request by hand to start verify and e2e"
    return 0
  fi
  reply=$(mktemp)
  status=$(curl -sS -o "$reply" -w '%{http_code}' \
    -X POST \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" \
    -H "Accept: application/vnd.github+json" \
    -H "Content-Type: application/json" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    --data "$(jq -n --arg ref "${result_branch}" '{ref: $ref}')" \
    "${api_base}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/dispatches") || status=000
  if [ "$status" = "204" ]; then
    echo "Started ci.yml on ${result_branch}: verify and e2e are queued for the record. The ruleset does not count them, so this landing still cannot merge without AUTO_UPDATE_TOKEN."
    return 0
  fi
  echo "::warning title=Sim landing has no checks::ci.yml did not start on ${result_branch} (GitHub answered ${status:-?}; is the sim workflow allowed actions: write?): close and reopen the pull request by hand to start verify and e2e. $(head -c 200 "$reply")"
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
