#!/usr/bin/env node
/**
 * Refresh e2e/shard-weights.json from Playwright JSON reports and/or CI list
 * reporter lines copied from shard job logs.
 *
 * Each input is one full shard run. Spec weight is the median of that file's
 * summed test durations (seconds) across inputs. Only passing attempts count
 * when parsing logs (lines starting with ✓); JSON uses the last result per test.
 *
 * Usage:
 *   node scripts/e2e-shard-weights-from-report.mjs --write e2e/shard-weights.json r1.json r2.json
 *   gh run view RUN --job JOB --log | node scripts/e2e-shard-weights-from-report.mjs --stdin
 *   node scripts/e2e-shard-weights-from-report.mjs --merge-log job.log job2.log
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const specDir = join(root, "e2e");

const LOG_SPEC = /› e2e\/([a-z0-9_.-]+\.spec\.ts):\d+:\d+/;
const LOG_DURATION = /\((\d+(?:\.\d+)?)(m|s)\)\s*$/;

function fail(message) {
  console.error(`e2e-shard-weights-from-report: ${message}`);
  process.exit(1);
}

function parseDuration(value, unit) {
  const n = Number(value);
  return unit === "m" ? n * 60 : n;
}

function addPassedTests(perFile, specFile, spec) {
  const filePath = specFile ?? spec.file;
  if (!filePath?.endsWith(".spec.ts")) return;
  for (const test of spec.tests ?? []) {
    const results = test.results ?? [];
    const last = results[results.length - 1];
    if (last?.status !== "passed") continue;
    const sec = (last.duration ?? 0) / 1000;
    const key = filePath.startsWith("e2e/")
      ? filePath
      : `e2e/${filePath.split("/").pop()}`;
    perFile.set(key, (perFile.get(key) ?? 0) + sec);
  }
}

/** @returns {Map<string, number>} spec path -> summed seconds in this shard */
function fromPlaywrightJson(text) {
  const report = JSON.parse(text);
  const perFile = new Map();
  function walk(suite, file) {
    const specFile = suite.file ?? file;
    for (const spec of suite.specs ?? [])
      addPassedTests(perFile, specFile, spec);
    for (const child of suite.suites ?? []) walk(child, specFile);
  }
  for (const suite of report.suites ?? []) walk(suite, undefined);
  return perFile;
}

/** @returns {Map<string, number>} */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

function fromCiLog(text) {
  const perFile = new Map();
  for (const line of text.split(/\r?\n/)) {
    const plain = line.replace(ANSI_ESCAPE, "");
    if (!plain.includes("› e2e/") || !plain.includes("✓")) continue;
    if (plain.includes("✘")) continue;
    const zAt = plain.indexOf("Z ");
    const body = zAt >= 0 ? plain.slice(zAt + 2) : plain;
    const spec = body.match(LOG_SPEC);
    const dur = body.match(LOG_DURATION);
    if (!spec || !dur) continue;
    const key = `e2e/${spec[1]}`;
    perFile.set(key, (perFile.get(key) ?? 0) + parseDuration(dur[1], dur[2]));
  }
  return perFile;
}

function median(values) {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function loadInputs(argv) {
  const inputs = [];
  let stdin = false;
  let mergeLog = false;
  const paths = [];
  let writePath = null;
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--stdin") stdin = true;
    else if (arg === "--merge-log") mergeLog = true;
    else if (arg === "--write") {
      writePath = argv[++i];
      if (!writePath) fail("--write needs a path");
    } else paths.push(arg);
  }
  if (stdin) {
    inputs.push({ label: "stdin", map: fromCiLog(readFileSync(0, "utf8")) });
  }
  for (const path of paths) {
    const text = readFileSync(path, "utf8");
    const map =
      mergeLog || path.endsWith(".log") || path.endsWith(".txt")
        ? fromCiLog(text)
        : fromPlaywrightJson(text);
    inputs.push({ label: path, map });
  }
  return { inputs, writePath };
}

const allSpecs = readdirSync(specDir)
  .filter((name) => name.endsWith(".spec.ts"))
  .map((name) => `e2e/${name}`)
  .sort();

const { inputs, writePath } = loadInputs(process.argv);
if (inputs.length === 0) {
  fail("pass one or more JSON reports, --merge-log log files, or --stdin");
}

const samples = new Map();
for (const { label, map } of inputs) {
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  console.log(
    `${label}: ${map.size} files, ${total.toFixed(1)}s summed test time`,
  );
  for (const [file, sec] of map) {
    if (!samples.has(file)) samples.set(file, []);
    samples.get(file).push(sec);
  }
}

const files = Object.fromEntries(
  allSpecs.map((spec) => {
    const med = median(samples.get(spec) ?? []);
    const weight = med === undefined ? null : Math.round(med * 10) / 10;
    return [spec, weight];
  }),
);

// Manual-only specs never run in CI (grepInvert @manual, or skipped unless a
// capture env var is set). `obstacle-bump-capture.spec.ts` is a real CI spec
// despite the filename, so it keeps its measured weight.
const MANUAL_ONLY = new Set([
  "e2e/fps.spec.ts",
  "e2e/defense-play-area-viewport.spec.ts",
  "e2e/obstacle-above-entities-capture.spec.ts",
  "e2e/obstacle-bump-metrics.spec.ts",
  "e2e/obstacle-sprite-y6-capture.spec.ts",
  "e2e/obstacle-v2-visual-proof.spec.ts",
  "e2e/spellbar-textures.spec.ts",
  "e2e/town-spell-panel-drag.spec.ts",
  "e2e/town-spell-panel-layout.spec.ts",
  "e2e/ui-pass.spec.ts",
  "e2e/unbuildable-capture.spec.ts",
  "e2e/win-model.spec.ts",
]);
for (const spec of allSpecs) {
  if (MANUAL_ONLY.has(spec)) files[spec] = 0;
}

const missing = allSpecs.filter((s) => files[s] === null);
if (missing.length > 0) {
  console.warn(
    `warning: no measurements for ${missing.length} spec(s); keep prior weight or default 20 when merging`,
  );
}

const runIds = inputs.map((i) => i.label).join(", ");
const out = {
  measuredAt: new Date().toISOString().slice(0, 10),
  source: `Regenerated by scripts/e2e-shard-weights-from-report.mjs from ${inputs.length} shard input(s): ${runIds}. Per-file seconds are the median of summed passing test times per input. Re-run the script after e2e shards finish (download playwright-report/report.json artifacts or pass gh job logs with --merge-log).`,
  defaultWeight: 20,
  bootPerFile: 1,
  files,
};

if (writePath) {
  const existing = join(root, writePath);
  let prior = {};
  try {
    prior = JSON.parse(readFileSync(existing, "utf8")).files ?? {};
  } catch {
    /* fresh file */
  }
  for (const spec of allSpecs) {
    if (files[spec] === null) files[spec] = prior[spec] ?? 20;
  }
  writeFileSync(existing, `${JSON.stringify({ ...out, files }, null, 2)}\n`);
  console.log(`wrote ${existing}`);
} else {
  console.log(JSON.stringify({ ...out, files }, null, 2));
}
