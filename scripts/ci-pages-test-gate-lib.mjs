/**
 * Pure Pages unit-test skip decisions. The CLI in ci-pages-test-gate.mjs
 * supplies GitHub/git lookups; tests pass fakes. Skip only when `verify`
 * succeeded on this SHA or on another commit whose tree matches.
 */

export const CHECK_NAME = "verify";
export const MAX_WAIT_MS = 90_000;
export const POLL_MS = 15_000;
export const SAME_TREE_LOOKBACK = 40;

export function verifyPassed(check) {
  return check?.status === "completed" && check?.conclusion === "success";
}

export function verifyFailedHard(check) {
  return (
    check?.status === "completed" &&
    check?.conclusion !== "success" &&
    check?.conclusion !== "skipped"
  );
}

export function treesMatch(a, b) {
  return Boolean(a) && Boolean(b) && a === b;
}

/**
 * Immediate skip: this SHA already green, or a same-tree SHA (history or
 * associated PR head) already green. Never skip on a missing/failed check.
 */
export function immediateSkipDecision({
  headSha,
  headTree,
  headCheck,
  historyHits,
  pullHits,
}) {
  if (verifyPassed(headCheck)) {
    return {
      skip: true,
      reason: `verify succeeded on ${headSha.slice(0, 7)}`,
    };
  }
  for (const hit of [...(historyHits ?? []), ...(pullHits ?? [])]) {
    if (!treesMatch(hit.tree, headTree)) continue;
    if (!verifyPassed(hit.check)) continue;
    const via = hit.source === "pull" ? "associated PR head" : "same tree";
    return {
      skip: true,
      reason: `verify succeeded on ${hit.sha.slice(0, 7)} (${via} as ${headSha.slice(0, 7)})`,
    };
  }
  return null;
}

export function fallbackRunReason({ waitedMs, headSha, headCheck }) {
  if (verifyFailedHard(headCheck)) {
    return `verify ${headCheck.conclusion} on ${headSha.slice(0, 7)}`;
  }
  if (waitedMs > 0) {
    return `verify still pending after ${MAX_WAIT_MS / 1000}s and no same-tree green check`;
  }
  return "no green verify for this commit or tree";
}

/**
 * Collect history SHAs whose tree matches `headTree`. `treeForSha` may throw
 * for a SHA that is not in the local clone.
 */
export function matchingHistoryHits(
  historyShas,
  headSha,
  headTree,
  treeForSha,
) {
  const hits = [];
  for (const sha of historyShas) {
    if (!sha || sha === headSha) continue;
    let tree;
    try {
      tree = treeForSha(sha);
    } catch {
      continue;
    }
    if (treesMatch(tree, headTree)) hits.push({ sha, tree, source: "history" });
  }
  return hits;
}

/**
 * PR heads associated with `headSha` whose tree matches. Trees come from the
 * API so a squash-merge head that is not in main's history still counts.
 */
export function matchingPullHits(pulls, headTree) {
  const hits = [];
  for (const pull of pulls ?? []) {
    const sha = pull?.headSha;
    const tree = pull?.tree;
    if (!sha || !treesMatch(tree, headTree)) continue;
    hits.push({ sha, tree, source: "pull" });
  }
  return hits;
}
