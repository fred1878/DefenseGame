#!/usr/bin/env node
/**
 * Put the coverage totals — and any global-threshold breach — into
 * `$GITHUB_STEP_SUMMARY`, so a failing `test:coverage` can be read on the run
 * page instead of dug out of a multi-megabyte job log.
 *
 * Floors are parsed from `vitest.config.ts`, the same file that gates the run,
 * so the table cannot drift from what actually failed. Per-file numbers stay in
 * the `vitest-coverage` artifact.
 *
 * Run after `npm run test:coverage`:
 *   node scripts/coverage-job-summary.mjs
 *
 * Outside CI (no `GITHUB_STEP_SUMMARY`) the Markdown goes to stdout. Exits 1
 * when a global threshold is breached, so the step turns red on its own.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUMMARY_PATH = path.join(ROOT, "coverage/coverage-summary.json");
const CONFIG_PATH = path.join(ROOT, "vitest.config.ts");
const METRICS = ["lines", "statements", "functions", "branches"];

/** `{ lines: 97.8, ... }` from the `thresholds` block; `{}` if unreadable. */
function readFloors() {
  const floors = {};
  if (!existsSync(CONFIG_PATH)) return floors;
  const config = readFileSync(CONFIG_PATH, "utf8");
  // Only the thresholds object, so another `lines:` elsewhere cannot win.
  const block = /thresholds:\s*\{([\s\S]*?)\}/.exec(config)?.[1] ?? "";
  for (const metric of METRICS) {
    const match = new RegExp(`\\b${metric}:\\s*([0-9]+(?:\\.[0-9]+)?)`).exec(
      block,
    );
    if (match) floors[metric] = Number(match[1]);
  }
  return floors;
}

function readSummary() {
  if (!existsSync(SUMMARY_PATH)) return null;
  try {
    return JSON.parse(readFileSync(SUMMARY_PATH, "utf8"));
  } catch {
    return null;
  }
}

const summary = readSummary();
const out = ["### Coverage (`npm run test:coverage`)", ""];
const breaches = [];

if (!summary?.total) {
  out.push(
    "No readable `coverage/coverage-summary.json`: the run failed before it could report, or the report could not be parsed (read the failed step's log for the test error).",
  );
} else {
  const floors = readFloors();
  out.push(
    "| Metric | Covered | Total | Percent | Floor | Result |",
    "|:--|---:|---:|---:|---:|:--|",
  );
  for (const metric of METRICS) {
    const counts = summary.total[metric] ?? {};
    const pct = Number(counts.pct ?? 0);
    const floor = floors[metric];
    const breached = floor !== undefined && pct < floor;
    if (breached) breaches.push({ metric, pct, floor });
    const result =
      floor === undefined
        ? "floor not read"
        : breached
          ? "**below floor**"
          : "pass";
    out.push(
      `| ${metric} | ${counts.covered ?? "?"} | ${counts.total ?? "?"} | ${pct}% | ${floor ?? "?"}% | ${result} |`,
    );
  }
  out.push("");
  if (breaches.length > 0) {
    out.push(
      `**Threshold breach:** ${breaches
        .map((b) => `${b.metric} ${b.pct}% < ${b.floor}%`)
        .join(", ")}`,
    );
  } else {
    out.push("All four global thresholds hold.");
  }
  out.push(
    "",
    "Per-file numbers: the `vitest-coverage` artifact (`coverage/coverage-summary.json`), uploaded only when a step failed, for 3 days. New modules: `npm run check:coverage`.",
  );
}

const body = `${out.join("\n")}\n`;
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  appendFileSync(summaryPath, body);
  console.log(`coverage summary appended to ${summaryPath}`);
} else {
  process.stdout.write(body);
}
if (breaches.length > 0) process.exit(1);
