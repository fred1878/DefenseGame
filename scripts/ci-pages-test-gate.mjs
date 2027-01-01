#!/usr/bin/env node
/**
 * Pages runs on every push to main. When the same commit (or another commit
 * with the same tree) already has a green `verify` check from ci.yml, unit
 * tests need not run again before deploy.
 *
 * Same-tree history and the squash-merge PR head are checked immediately.
 * The gate waits for CI only when nothing already matches, and it never
 * skips tests for a tree that has not passed `verify`.
 *
 * Writes `skip_tests=true|false` to GITHUB_OUTPUT. Exits 0 unless the GitHub
 * API fails unexpectedly.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import {
  CHECK_NAME,
  MAX_WAIT_MS,
  POLL_MS,
  SAME_TREE_LOOKBACK,
  fallbackRunReason,
  immediateSkipDecision,
  matchingHistoryHits,
  matchingPullHits,
  verifyFailedHard,
} from "./ci-pages-test-gate-lib.mjs";

function gh(args) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function verifyStatusForSha(sha) {
  let raw = "";
  try {
    raw = gh([
      "api",
      `repos/${process.env.GITHUB_REPOSITORY}/commits/${sha}/check-runs?per_page=100`,
      "-q",
      `[.check_runs[] | select(.name == "${CHECK_NAME}")] | sort_by(.started_at) | last | [.status, .conclusion] | @tsv`,
    ]);
  } catch {
    return { status: "missing", conclusion: null };
  }
  if (!raw) return { status: "missing", conclusion: null };
  const [status, conclusion] = raw.split("\t");
  return { status: status ?? "missing", conclusion: conclusion ?? null };
}

function localTreeForSha(sha) {
  return execFileSync("git", ["rev-parse", `${sha}^{tree}`], {
    encoding: "utf8",
  }).trim();
}

function apiTreeForSha(sha) {
  return gh([
    "api",
    `repos/${process.env.GITHUB_REPOSITORY}/git/commits/${sha}`,
    "-q",
    ".tree.sha",
  ]);
}

function treeForSha(sha) {
  try {
    return localTreeForSha(sha);
  } catch {
    return apiTreeForSha(sha);
  }
}

function historyShas() {
  return execFileSync(
    "git",
    ["log", "-n", String(SAME_TREE_LOOKBACK), "--format=%H"],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .filter(Boolean);
}

function associatedPulls(sha) {
  let raw = "";
  try {
    raw = gh([
      "api",
      `repos/${process.env.GITHUB_REPOSITORY}/commits/${sha}/pulls`,
      "-H",
      "Accept: application/vnd.github+json",
    ]);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((pr) => {
      const headSha = pr?.head?.sha;
      if (!headSha) return null;
      let tree = null;
      try {
        tree = treeForSha(headSha);
      } catch {
        tree = null;
      }
      return { headSha, tree };
    })
    .filter(Boolean);
}

function sleep(ms) {
  execFileSync("sleep", [String(Math.ceil(ms / 1000))]);
}

function writeSkip(skip, reason) {
  const out = process.env.GITHUB_OUTPUT;
  if (out) {
    appendFileSync(out, `skip_tests=${skip ? "true" : "false"}\n`);
    appendFileSync(out, `skip_reason=${reason}\n`);
  }
  console.log(
    skip ? `Skipping unit tests: ${reason}` : `Running unit tests: ${reason}`,
  );
}

function withChecks(hits) {
  return hits.map((hit) => ({ ...hit, check: verifyStatusForSha(hit.sha) }));
}

function lookupSkip(head, headTree) {
  const historyHits = withChecks(
    matchingHistoryHits(historyShas(), head, headTree, treeForSha),
  );
  const pullHits = withChecks(
    matchingPullHits(associatedPulls(head), headTree),
  );
  return immediateSkipDecision({
    headSha: head,
    headTree,
    headCheck: verifyStatusForSha(head),
    historyHits,
    pullHits,
  });
}

const head = process.env.GITHUB_SHA;
if (!head) {
  writeSkip(false, "GITHUB_SHA missing");
  process.exit(0);
}

const repo = process.env.GITHUB_REPOSITORY;
if (!repo) {
  writeSkip(false, "GITHUB_REPOSITORY missing");
  process.exit(0);
}

const headTree = treeForSha(head);
const immediate = lookupSkip(head, headTree);
if (immediate) {
  writeSkip(true, immediate.reason);
  process.exit(0);
}

const headCheck = verifyStatusForSha(head);
if (verifyFailedHard(headCheck)) {
  writeSkip(
    false,
    fallbackRunReason({ waitedMs: 0, headSha: head, headCheck }),
  );
  process.exit(0);
}

let waited = 0;
while (waited < MAX_WAIT_MS) {
  const status = verifyStatusForSha(head);
  console.log(
    `verify ${status.status}${status.conclusion ? ` (${status.conclusion})` : ""} on ${head.slice(0, 7)}; waiting ${POLL_MS / 1000}s (${waited / 1000}s / ${MAX_WAIT_MS / 1000}s)`,
  );
  sleep(POLL_MS);
  waited += POLL_MS;
  const again = lookupSkip(head, headTree);
  if (again) {
    writeSkip(true, again.reason);
    process.exit(0);
  }
  if (verifyFailedHard(verifyStatusForSha(head))) break;
}

writeSkip(
  false,
  fallbackRunReason({
    waitedMs: waited,
    headSha: head,
    headCheck: verifyStatusForSha(head),
  }),
);
