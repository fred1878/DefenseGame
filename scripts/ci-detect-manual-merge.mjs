#!/usr/bin/env node
/**
 * Decide whether a main push is a conflict-resolution merge whose tree no
 * automatic merge produced. Clean squash/merge commits skip e2e on main
 * because the PR already ran that tree.
 *
 * Prints `had_manual_merge=true|false` for GITHUB_OUTPUT.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

export function isManualMerge({
  eventName,
  ref,
  parents,
  autoTree,
  actualTree,
  mergeTreeStatus,
  mergeTreeLog,
}) {
  if (eventName !== "push" || ref !== "refs/heads/main") return false;
  if (!Array.isArray(parents) || parents.length < 2) return false;
  const log = mergeTreeLog ?? "";
  if (/changed in both|CONFLICT/.test(log)) return true;
  if (mergeTreeStatus !== 0 || !autoTree || autoTree !== actualTree)
    return true;
  return false;
}

function git(args, opts = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  }).trim();
}

function detectFromGit(eventName, ref) {
  if (eventName !== "push" || ref !== "refs/heads/main") {
    return false;
  }
  const parents = git(["log", "-1", "--pretty=%P"])
    .split(/\s+/)
    .filter(Boolean);
  if (parents.length < 2) return false;
  const [p1, p2] = parents;
  const base = git(["merge-base", p1, p2]);
  let autoTree = "";
  let mergeTreeStatus = 0;
  try {
    autoTree = git([
      "merge-tree",
      "--write-tree",
      `--merge-base=${base}`,
      p1,
      p2,
    ]);
  } catch (err) {
    mergeTreeStatus = err.status ?? 1;
    autoTree = (err.stdout ?? "").toString().trim();
  }
  let mergeTreeLog = "";
  try {
    mergeTreeLog = execFileSync(
      "git",
      [
        "merge-tree",
        "--write-tree",
        "--messages",
        `--merge-base=${base}`,
        p1,
        p2,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (err) {
    mergeTreeLog = `${err.stdout ?? ""}${err.stderr ?? ""}`;
  }
  const actualTree = git(["rev-parse", "HEAD^{tree}"]);
  return isManualMerge({
    eventName,
    ref,
    parents,
    autoTree,
    actualTree,
    mergeTreeStatus,
    mergeTreeLog,
  });
}

const isCli =
  process.argv[1] &&
  (process.argv[1].endsWith("ci-detect-manual-merge.mjs") ||
    process.argv[1].endsWith("ci-detect-manual-merge"));

if (isCli) {
  const eventName = process.env.GITHUB_EVENT_NAME ?? "";
  const ref = process.env.GITHUB_REF ?? "";
  const manual = detectFromGit(eventName, ref);
  const line = `had_manual_merge=${manual ? "true" : "false"}`;
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  }
  console.log(line);
}
