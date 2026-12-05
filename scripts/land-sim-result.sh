#!/usr/bin/env bash
# Land a sim run's result files on the branch tip instead of replaying the
# checkout commit: that commit can itself be a merge from another branch, and
# replaying it conflicts on the files both branches touched.
#
# Usage: land-sim-result.sh "<commit message>" <file>...
#
# When the branch moved away while the run played (merged, then deleted), the
# commit goes to a result branch of its own instead of being lost.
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

target="refs/heads/${GITHUB_REF_NAME}"
if git fetch --quiet origin "${GITHUB_REF_NAME}"; then
  # Replaying no longer conflicts, so say when the tip already changed one of
  # these files: this run's numbers replace that change.
  if ! git diff --quiet HEAD FETCH_HEAD -- "$@"; then
    echo "::warning title=Sim result overwritten::${GITHUB_REF_NAME} changed $* after this run's checkout; this run's numbers replace it"
  fi
  # The fetch put the tip's tree in the index; the worktree still holds this
  # run's files, so re-adding them keeps everything else at the tip.
  git reset --quiet FETCH_HEAD
  git add -- "$@"
  if git diff --cached --quiet; then
    echo "${GITHUB_REF_NAME} already has this result."
    exit 0
  fi
else
  echo "* ${GITHUB_REF_NAME} moved away mid-run: landing the result on sim/results-${GITHUB_RUN_ID:-local}"
  target="refs/heads/sim/results-${GITHUB_RUN_ID:-local}"
fi
git commit -m "$message"
git push origin "HEAD:${target}"
