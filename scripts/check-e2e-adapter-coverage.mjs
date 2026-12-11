#!/usr/bin/env node
/**
 * Coverage gate for the E2E-only defense adapters.
 *
 * `DefenseSceneE2ECombat.ts`, `DefenseSceneE2EHud.ts` and
 * `DefenseSceneE2EObstacles.ts` drive every Playwright hook. They are excluded
 * from the main coverage run (their Playwright-only paths would dilute the
 * game-code totals), so nothing measured them. This runs the full Vitest suite
 * with `vitest.adapters.config.ts`, reports only those files, and compares each
 * one with `scripts/data/e2e-adapter-coverage.json`.
 *
 *   npm run check:adapters
 *   node scripts/check-e2e-adapter-coverage.mjs --update
 *
 * Floors only go up: a lower measured number fails. `--update` records the
 * current numbers as the new floors after a deliberate test change.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITEST = path.join(ROOT, "node_modules", ".bin", "vitest");
const CONFIG = path.join(ROOT, "vitest.adapters.config.ts");
const REPORT = path.join(ROOT, "coverage/adapters/coverage-summary.json");
const FLOORS = path.join(ROOT, "scripts/data/e2e-adapter-coverage.json");
const METRICS = ["lines", "statements", "functions", "branches"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(VITEST)) {
  fail("adapter coverage: vitest is not installed (run `npm run setup`)");
}

const reportOnly = process.argv.includes("--report-only");
if (!reportOnly) {
  process.stdout.write("Running the suite for adapter coverage...\n");
  const run = spawnSync(
    VITEST,
    ["run", "--coverage", "--config", CONFIG, "--reporter=dot"],
    { cwd: ROOT, stdio: "inherit", timeout: 300_000, env: process.env },
  );
  if (run.error?.code === "ETIMEDOUT") {
    fail("adapter coverage: the suite did not finish in 5 minutes");
  }
  if (run.status !== 0) {
    fail("adapter coverage: the suite failed; fix the test run first");
  }
}
if (!existsSync(REPORT)) {
  fail(`adapter coverage: no report at ${path.relative(ROOT, REPORT)}`);
}

const summary = JSON.parse(readFileSync(REPORT, "utf8"));
const previous = existsSync(FLOORS)
  ? JSON.parse(readFileSync(FLOORS, "utf8"))
  : { files: {} };
const measured = {};
for (const [key, data] of Object.entries(summary)) {
  if (key === "total") continue;
  const rel = path.relative(ROOT, key).split(path.sep).join("/");
  if (!rel.startsWith("src/scenes/defense/DefenseSceneE2E")) continue;
  measured[rel] = Object.fromEntries(
    METRICS.map((metric) => [
      metric,
      Math.round(Number(data?.[metric]?.pct ?? 0) * 10) / 10,
    ]),
  );
}

if (Object.keys(measured).length === 0) {
  fail("adapter coverage: the report has no adapter files; check the include");
}

if (process.argv.includes("--update")) {
  // A renamed or removed adapter drops its floor, but an existing floor never
  // goes down: take the higher of the old and the measured value.
  const files = {};
  for (const [file, values] of Object.entries(measured)) {
    const old = previous.files?.[file] ?? {};
    files[file] = Object.fromEntries(
      METRICS.map((metric) => [
        metric,
        Math.max(Number(old[metric] ?? 0), values[metric]),
      ]),
    );
  }
  writeFileSync(
    FLOORS,
    `${JSON.stringify(
      {
        note: "Measured coverage for the E2E-only defense adapters. Floors only ratchet up; refresh with `node scripts/check-e2e-adapter-coverage.mjs --update` after adding tests.",
        files,
      },
      null,
      2,
    )}\n`,
  );
  process.stdout.write(
    `adapter coverage: floors updated at ${path.relative(ROOT, FLOORS)}\n`,
  );
  process.exit(0);
}

const rows = [];
const problems = [];
for (const [file, values] of Object.entries(measured).sort()) {
  const floors = previous.files?.[file] ?? {};
  const cells = METRICS.map((metric) => {
    const floor = floors[metric];
    const value = values[metric];
    if (floor === undefined) {
      problems.push(`${file}: no ${metric} floor (run --update)`);
      return `${value}% (-)`;
    }
    if (value < floor)
      problems.push(`${file}: ${metric} ${value}% < ${floor}%`);
    return `${value}% (${floor}%)`;
  });
  rows.push(`| \`${file}\` | ${cells.join(" | ")} |`);
}
for (const file of Object.keys(previous.files ?? {})) {
  if (!(file in measured)) {
    problems.push(`${file}: stale floor for a file that is no longer measured`);
  }
}

const table = [
  "| File | Lines (floor) | Statements (floor) | Functions (floor) | Branches (floor) |",
  "|:--|---:|---:|---:|---:|",
  ...rows,
  "",
].join("\n");
process.stdout.write(`\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const dest = process.env.GITHUB_STEP_SUMMARY;
  writeFileSync(
    dest,
    `${readFileSync(dest, "utf8")}\n### E2E adapter coverage\n\n${table}`,
  );
}

if (problems.length > 0) {
  console.error("adapter coverage failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
process.stdout.write(
  "adapter coverage: every file is at or above its floor.\n",
);
