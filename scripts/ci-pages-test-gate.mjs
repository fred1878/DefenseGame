#!/usr/bin/env node
/**
 * Pages runs on every push to main. When the same commit (or another commit
 * with the same tree) already has a green `verify` check from ci.yml, unit
 * tests need not run again before deploy.
 *
 * Writes `skip_tests=true|false` to GITHUB_OUTPUT. Exits 0 unless the GitHub
 * API fails unexpectedly.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const CHECK_NAME = "verify";
const MAX_WAIT_MS = 90_000;
const POLL_MS = 15_000;
const SAME_TREE_LOOKBACK = 40;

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

function treeForSha(sha) {
  return execFileSync("git", ["rev-parse", `${sha}^{tree}`], {
    encoding: "utf8",
  }).trim();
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

const head = process.env.GITHUB_SHA;
if (!head) {
  writeSkip(false, "GITHUB_SHA missing");
  process.exit(0);
}

const headTree = treeForSha(head);
let waited = 0;

while (waited <= MAX_WAIT_MS) {
  const { status, conclusion } = verifyStatusForSha(head);
  if (status === "completed" && conclusion === "success") {
    writeSkip(true, `verify succeeded on ${head.slice(0, 7)}`);
    process.exit(0);
  }
  if (
    status === "completed" &&
    conclusion !== "success" &&
    conclusion !== "skipped"
  ) {
    writeSkip(false, `verify ${conclusion} on ${head.slice(0, 7)}`);
    process.exit(0);
  }
  if (waited >= MAX_WAIT_MS) break;
  console.log(
    `verify ${status}${conclusion ? ` (${conclusion})` : ""} on ${head.slice(0, 7)}; waiting ${POLL_MS / 1000}s (${waited / 1000}s / ${MAX_WAIT_MS / 1000}s)`,
  );
  sleep(POLL_MS);
  waited += POLL_MS;
}

const history = execFileSync(
  "git",
  ["log", "-n", String(SAME_TREE_LOOKBACK), "--format=%H"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n")
  .filter(Boolean);

for (const sha of history) {
  if (sha === head) continue;
  if (treeForSha(sha) !== headTree) continue;
  const { status, conclusion } = verifyStatusForSha(sha);
  if (status === "completed" && conclusion === "success") {
    writeSkip(
      true,
      `verify succeeded on ${sha.slice(0, 7)} (same tree as ${head.slice(0, 7)})`,
    );
    process.exit(0);
  }
}

writeSkip(
  false,
  waited > 0
    ? `verify still pending after ${MAX_WAIT_MS / 1000}s and no same-tree green check`
    : "no green verify for this commit or tree",
);
