#!/usr/bin/env node
/**
 * Cognitive-complexity ratchet.
 *
 * Biome already fails any function above 25 (biome.json). This check covers the
 * band underneath it: every function at or above BUDGET is recorded per file in
 * scripts/data/complexity-baseline.json, and the file's count and highest
 * complexity may only go down. Growing either fails with the file and numbers.
 * Shrinking either passes and is reported, so a refactor is never blocked by
 * having improved things: the improvement is locked in with `--update-baseline`
 * (CI keeps the last recorded baseline until someone does).
 *
 * Only a change can grow a file's complexity, so `--changed[=<ref>]` measures
 * just the files the branch touched since `<ref>` (default `origin/main`).
 * `--update-baseline` always re-records the whole tree, so a narrowed run can
 * never drop a file from the baseline.
 *
 * Run: node scripts/check-complexity.mjs [--changed[=<ref>]] [--update-baseline]
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUDGET = 20;
const BASELINE_PATH = path.join(ROOT, "scripts/data/complexity-baseline.json");
const TARGETS = ["src", "e2e", "scripts"];
const CATEGORY = "lint/complexity/noExcessiveCognitiveComplexity";
const LINTABLE = /\.[cm]?[jt]sx?$/;

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

function biomeBinary() {
  const name = process.platform === "win32" ? "biome.cmd" : "biome";
  const local = path.join(ROOT, "node_modules", ".bin", name);
  return existsSync(local) ? local : "biome";
}

/** Write the temporary Biome config used to report everything at/above BUDGET. */
function writeConfig() {
  const dir = path.join(
    ROOT,
    "node_modules",
    ".cache",
    "defensegame-complexity",
  );
  mkdirSync(dir, { recursive: true });
  const configPath = path.join(dir, "biome.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      formatter: { enabled: false },
      linter: {
        enabled: true,
        rules: {
          complexity: {
            noExcessiveCognitiveComplexity: {
              level: "error",
              options: { maxAllowedComplexity: BUDGET - 1 },
            },
          },
        },
      },
    }),
  );
  return configPath;
}

/** Files under TARGETS that differ from `ref`'s merge base, plus untracked ones. */
function changedFiles(ref) {
  const base = git(["merge-base", ref, "HEAD"]);
  const tracked = git([
    "diff",
    "--name-only",
    "--diff-filter=ACMR",
    base,
  ]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split(
    "\n",
  );
  return [...new Set([...tracked, ...untracked])]
    .filter((file) => file.length > 0 && LINTABLE.test(file))
    .filter((file) => TARGETS.some((dir) => file.startsWith(`${dir}/`)))
    .filter((file) => existsSync(path.join(ROOT, file)))
    .sort();
}

/** The base ref of `--changed[=<ref>]`, or null when the flag is absent. */
function changedRef(argv) {
  const flag = argv.find(
    (arg) => arg === "--changed" || arg.startsWith("--changed="),
  );
  if (!flag) return null;
  const ref = flag.includes("=") ? flag.slice(flag.indexOf("=") + 1) : "";
  if (ref) return ref;
  for (const candidate of ["origin/main", "main"]) {
    try {
      git(["rev-parse", "--verify", "--quiet", candidate]);
      return candidate;
    } catch {
      // Not every clone has this ref; try the next one.
    }
  }
  throw new Error("--changed needs a base ref: pass --changed=<ref>");
}

/** Run Biome and return its JSON diagnostics, even though it exits non-zero. */
function lintDiagnostics(configPath, files = null) {
  const args = [
    "lint",
    `--config-path=${configPath}`,
    "--reporter=json",
    ...(files ?? TARGETS),
  ];
  try {
    return parse(
      execFileSync(biomeBinary(), args, {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      }),
    );
  } catch (err) {
    if (typeof err.stdout === "string" && err.stdout.length > 0) {
      return parse(err.stdout);
    }
    throw err;
  }
}

function parse(stdout) {
  const start = stdout.indexOf("{");
  if (start < 0) throw new Error("biome produced no JSON report");
  return JSON.parse(stdout.slice(start));
}

/** `{ "src/a.ts": { count, max } }` for every file with a flagged function. */
function measure(targets = null) {
  const report = lintDiagnostics(writeConfig(), targets);
  const files = new Map();
  for (const d of report.diagnostics ?? []) {
    if (d.category !== CATEGORY) continue;
    const complexity = Number(/complexity of (\d+)/.exec(d.message ?? "")?.[1]);
    if (!Number.isFinite(complexity)) continue;
    const entry = files.get(d.location.path) ?? { count: 0, max: 0 };
    entry.count += 1;
    entry.max = Math.max(entry.max, complexity);
    files.set(d.location.path, entry);
  }
  return files;
}

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) return { budget: BUDGET, files: {} };
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
}

function saveBaseline(files) {
  const sorted = {};
  for (const key of [...files.keys()].sort()) sorted[key] = files.get(key);
  const body = {
    budget: BUDGET,
    note: "Functions at or above `budget`, per file. Only shrinks: refresh with `node scripts/check-complexity.mjs --update-baseline` after a refactor.",
    files: sorted,
  };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(body, null, 2)}\n`);
}

function summarize(files) {
  let count = 0;
  let worst = 0;
  for (const entry of files.values()) {
    count += entry.count;
    worst = Math.max(worst, entry.max);
  }
  return { count, worst, files: files.size };
}

/**
 * Compare measurements with the baseline. Growth is a `blocked` problem (the
 * file got worse); an improvement is a `note` to lock in later, never a
 * failure — otherwise a refactor that reduces complexity goes red and reads as
 * a regression.
 */
function compare(current, baseline, changed = null) {
  const blocked = [];
  const notes = [];
  for (const [file, now] of current) {
    const before = baseline.files[file] ?? { count: 0, max: BUDGET - 1 };
    if (now.count > before.count) {
      blocked.push(
        `${file}: ${now.count} function(s) at or above ${BUDGET} (baseline ${before.count}) — split one out`,
      );
    } else if (now.max > before.max) {
      blocked.push(
        `${file}: complexity ${now.max} (baseline ${before.max}) — split the function`,
      );
    } else if (now.count < before.count || now.max < before.max) {
      notes.push(
        `${file}: improved to ${now.count} function(s) / max ${now.max} (baseline ${before.count} / ${before.max})`,
      );
    }
  }
  for (const file of Object.keys(baseline.files)) {
    if (!current.has(file) && (!changed || changed.has(file))) {
      notes.push(`${file}: no longer has functions at or above ${BUDGET}`);
    }
  }
  return { blocked, notes };
}

const argv = process.argv.slice(2);
const updateBaseline = argv.includes("--update-baseline");
const ref = updateBaseline ? null : changedRef(argv);
const changed = ref ? new Set(changedFiles(ref)) : null;

if (changed && changed.size === 0) {
  console.log(`complexity: no lintable files changed since ${ref}`);
  process.exit(0);
}

const current = measure(changed ? [...changed] : null);
const totals = summarize(current);
const scope = changed ? `${changed.size} changed file(s)` : "whole tree";

if (updateBaseline) {
  saveBaseline(current);
  console.log(
    `complexity: baseline updated — ${totals.count} functions at or above ${BUDGET} in ${totals.files} files (worst ${totals.worst})`,
  );
} else {
  const { blocked, notes } = compare(current, loadBaseline(), changed);
  if (notes.length > 0) {
    console.log(
      "complexity: better than the baseline — run `node scripts/check-complexity.mjs --update-baseline` to lock it in:",
    );
    for (const note of notes) console.log(`  - ${note}`);
  }
  if (blocked.length > 0) {
    console.error("complexity ratchet failed:");
    for (const problem of blocked) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `complexity: ${scope} — ${totals.count} functions at or above ${BUDGET} in ${totals.files} files (worst ${totals.worst}), all within the baseline`,
  );
}
