#!/usr/bin/env bash
# Land a sim run's result files on the branch tip instead of replaying the
# checkout commit: that commit can itself be a merge from another branch, and
# replaying it conflicts on the files both branches touched.
#
# Usage: land-sim-result.sh "<commit message>" <file>...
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
result_branch="sim/results-${GITHUB_RUN_ID:-local}"
target="refs/heads/${result_branch}"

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
  target="refs/heads/${branch}"
else
  echo "* ${branch} moved away mid-run: landing the result on ${result_branch}"
fi
git commit -m "$message"
git push origin "HEAD:${target}"
