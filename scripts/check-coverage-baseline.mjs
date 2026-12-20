#!/usr/bin/env node
/**
 * New-module coverage floor for `src/**`.
 *
 * The global floors in `vitest.config.ts` are a budget, not a per-file rule: a
 * module that ships with almost no tests only shows up as a small dip in the
 * total, which is hard to attribute to the file that caused it. This check
 * fails on the file instead:
 *
 *   - every `src/**` module in the coverage summary must already be listed in
 *     `scripts/data/coverage-baseline.json`
 *   - a module that is NOT listed is new, and must reach NEW_FILE_FLOOR lines
 *
 * The floor is 100 because the global line floor is 100: a new module should
 * ship fully covered, not with a fifth or a tenth of its lines untested. The
 * check still enforces the floor only on modules not yet in the baseline;
 * existing modules stay listed as-is. A deliberately under-tested new module
 * can be recorded with `--update-baseline`, which names it in the review.
 *
 * The baseline is therefore just the list of modules that already existed, so
 * the check needs no git history (CI checks out with `fetch-depth: 1`) and no
 * per-file percentages: those move between runs on their own (shared workers
 * with `isolate: false` attribute a module's lines differently depending on
 * which test file touched it first), so a numeric per-file ratchet would flake.
 *
 * Numbers come from `coverage/coverage-summary.json` (the `json-summary`
 * reporter in `vitest.config.ts`), so run `npm run test:coverage` first.
 *
 * Deliberately under-tested module? Record it so the review sees it: the
 * update lists any module it newly records below the floor.
 *
 *   node scripts/check-coverage-baseline.mjs --update-baseline
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUMMARY_PATH = path.join(ROOT, "coverage/coverage-summary.json");
const BASELINE_PATH = path.join(ROOT, "scripts/data/coverage-baseline.json");
/** Minimum lines % for a module that is not in the baseline yet. */
const NEW_FILE_FLOOR = 100;

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** `Map<"src/a.ts", 97.4>` — lines % for every covered `src/**` module. */
function measure() {
  if (!existsSync(SUMMARY_PATH)) {
    fail(
      "coverage ratchet: no coverage/coverage-summary.json — run `npm run test:coverage` first",
    );
  }
  const summary = JSON.parse(readFileSync(SUMMARY_PATH, "utf8"));
  const files = new Map();
  for (const [absPath, data] of Object.entries(summary)) {
    if (absPath === "total") continue;
    const rel = path.relative(ROOT, absPath).split(path.sep).join("/");
    if (!rel.startsWith("src/") || rel.endsWith(".test.ts")) continue;
    const lines = data?.lines;
    // Type-only modules have nothing to cover.
    if (!lines || lines.total === 0) continue;
    files.set(rel, Math.round(lines.pct * 100) / 100);
  }
  return files;
}

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) return new Set();
  const body = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  return new Set(Array.isArray(body.files) ? body.files : []);
}

function saveBaseline(files) {
  const body = {
    note: `Every src/** module that already existed. A module missing here is new and must reach ${NEW_FILE_FLOOR}% lines so it lands with tests; refresh with \`node scripts/check-coverage-baseline.mjs --update-baseline\` after adding (or deliberately accepting) a module.`,
    files: [...files.keys()].sort(),
  };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(body, null, 2)}\n`);
}

const current = measure();
if (current.size === 0) {
  fail(
    "coverage ratchet: the coverage summary lists no src/** modules — check `coverage.include` in vitest.config.ts",
  );
}

if (process.argv.includes("--update-baseline")) {
  const previous = loadBaseline();
  saveBaseline(current);
  console.log(
    `coverage ratchet: baseline updated — ${current.size} src modules, new-module floor ${NEW_FILE_FLOOR}% lines`,
  );
  // A module recorded under the floor is a deliberate bypass: name it so it
  // shows up in the review of the baseline diff instead of entering silently.
  const bypasses = [...current]
    .filter(([file, lines]) => !previous.has(file) && lines < NEW_FILE_FLOOR)
    .sort(([a], [b]) => a.localeCompare(b));
  if (bypasses.length > 0) {
    console.log(
      `  newly recorded below the ${NEW_FILE_FLOOR}% floor (justify in review):`,
    );
    for (const [file, lines] of bypasses) {
      console.log(`    ${file}: ${lines}% lines`);
    }
  }
} else {
  const known = loadBaseline();
  const problems = [];
  for (const [file, lines] of current) {
    if (!known.has(file) && lines < NEW_FILE_FLOOR) {
      problems.push(
        `${file}: ${lines}% lines — new module below the ${NEW_FILE_FLOOR}% floor; add tests, or record it deliberately with --update-baseline`,
      );
    }
  }
  if (problems.length > 0) {
    console.error("coverage ratchet failed:");
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  const stale = [...known].filter((file) => !current.has(file));
  const staleNote =
    stale.length > 0
      ? ` (${stale.length} stale entries for deleted modules: run --update-baseline)`
      : "";
  console.log(
    `coverage ratchet: ${current.size} src modules, all known or at ${NEW_FILE_FLOOR}%+ lines${staleNote}`,
  );
}
