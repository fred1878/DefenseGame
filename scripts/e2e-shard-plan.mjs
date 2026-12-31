#!/usr/bin/env node
/**
 * Assign whole e2e spec files to Playwright shards by measured duration.
 *
 * `playwright test --shard=n/N` splits the sorted test list by test *count*, so
 * the shard that happens to own the heavy specs does most of the work. On
 * 5 Dec 2026 that was 477 s of test time in shard 3 of 3 against 219 s and 233 s
 * in shards 1 and 2 — the slowest shard took 172 s of Playwright while another
 * finished in 84 s, and the e2e check waits for the slowest shard.
 *
 * This planner keeps the same 3 workers per job but balances the work: files
 * are listed by measured seconds (e2e/shard-weights.json) plus a per-file
 * packing weight (`bootPerFile`, 1 s) and greedily packed onto the
 * least-loaded shard
 * (longest processing time first). A spec with no measurement still runs — it
 * gets `defaultWeight` and a warning — so a newly added spec does not break
 * CI; record its time after its first run.
 *
 * The per-file term is a packing weight, not a measured per-file cost: the
 * wall a job spends outside its test time is about 19 s per job and roughly
 * flat in file count (a re-fit over these runs' 12 planner jobs found a ~19 s
 * per-job constant with ~0 s per-file slope). It is charged per file so a
 * spec that filters to nothing is not free to stack — without it a 0 s file
 * looks free, and the greedy packer piled every one onto whichever shard was
 * lowest: run 47534301506 gave shard 3 18 files and it ran 106 s against
 * 62-74 s in the other three jobs. At 6-13 files per job its 1 s/file adds
 * 6-13 s to each shard, which shapes the split without claiming a measured
 * cost.
 *
 * Usage:
 *   node scripts/e2e-shard-plan.mjs --shard 2 --shards 4   # files for one shard
 *   node scripts/e2e-shard-plan.mjs --check --shards 4     # verify the split
 *
 * Refresh e2e/shard-weights.json with scripts/e2e-shard-weights-from-report.mjs
 * (Playwright JSON and/or CI list-reporter logs), then re-run --check.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const weightsPath = join(root, "e2e", "shard-weights.json");
const specDir = join(root, "e2e");

function fail(message) {
  console.error(`e2e-shard-plan: ${message}`);
  process.exit(1);
}

function option(name, fallback) {
  const at = process.argv.indexOf(name);
  if (at < 0) return fallback;
  const value = process.argv[at + 1];
  if (value === undefined) fail(`${name} needs a value`);
  return value;
}

const shardCount = Number(option("--shards", "3"));
if (!Number.isInteger(shardCount) || shardCount < 1) {
  fail("--shards must be a positive integer");
}
const check = process.argv.includes("--check");
const shardIndex = Number(option("--shard", "0"));
if (
  !check &&
  (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > shardCount)
) {
  fail(
    `--shard must be 1..${shardCount} (got ${option("--shard", "nothing")})`,
  );
}

const {
  defaultWeight = 20,
  bootPerFile = 1,
  files: weights,
} = JSON.parse(readFileSync(weightsPath, "utf8"));
if (!Number.isFinite(bootPerFile) || bootPerFile < 0) {
  fail(`bootPerFile must be a non-negative number (got ${bootPerFile})`);
}
const specs = readdirSync(specDir)
  .filter((name) => name.endsWith(".spec.ts"))
  .map((name) => `e2e/${name}`)
  .sort();

const missing = specs.filter((spec) => !(spec in weights));
if (missing.length > 0) {
  console.warn(
    `warning: no measured weight for ${missing.length} spec(s), using ${defaultWeight}s: ${missing.join(", ")}`,
  );
}
const stale = Object.keys(weights).filter((spec) => !specs.includes(spec));
if (stale.length > 0) {
  console.warn(
    `warning: weights listed for missing spec(s): ${stale.join(", ")}`,
  );
}

const weightOf = (spec) => weights[spec] ?? defaultWeight;
/**
 * What the packer charges a shard for one file: its measured tests plus the
 * per-file packing weight. The weight is not a measured boot — the wall
 * outside test time is a ~19 s per-job constant, flat in file count — but it
 * stops a file that filters to nothing (`@manual`, weight 0) looking free to
 * stack.
 */
const costOf = (spec) => weightOf(spec) + bootPerFile;
// Longest first, path as tie-break, so the plan is deterministic.
const ordered = [...specs].sort(
  (a, b) => weightOf(b) - weightOf(a) || a.localeCompare(b),
);

const shards = Array.from({ length: shardCount }, (_, index) => ({
  index: index + 1,
  seconds: 0,
  testSeconds: 0,
  files: [],
}));
for (const spec of ordered) {
  let target = shards[0];
  for (const candidate of shards) {
    // Strict `<`: ties keep the lower-numbered shard.
    if (candidate.seconds < target.seconds) target = candidate;
  }
  target.seconds += costOf(spec);
  target.testSeconds += weightOf(spec);
  target.files.push(spec);
}
for (const shard of shards) shard.files.sort();

if (check) {
  const assigned = shards.flatMap((shard) => shard.files);
  const duplicated = assigned.filter(
    (spec, at) => assigned.indexOf(spec) !== at,
  );
  const absent = specs.filter((spec) => !assigned.includes(spec));
  const empty = shards.filter((shard) => shard.files.length === 0);
  const slowest = shards.reduce((a, b) => (b.seconds > a.seconds ? b : a));
  const fastest = shards.reduce((a, b) => (b.seconds < a.seconds ? b : a));
  console.log(
    `e2e-shard-plan: ${specs.length} specs in ${shardCount} shards ` +
      `(packing ${bootPerFile}s/file)`,
  );
  for (const shard of shards) {
    console.log(
      `  shard ${shard.index}: ${shard.seconds.toFixed(1)}s = ` +
        `${shard.testSeconds.toFixed(1)}s tests + ` +
        `${(shard.seconds - shard.testSeconds).toFixed(1)}s packing, ` +
        `${shard.files.length} files`,
    );
  }
  console.log(
    `  imbalance: slowest ${slowest.seconds.toFixed(1)}s / fastest ${fastest.seconds.toFixed(1)}s = ${(slowest.seconds / Math.max(fastest.seconds, 1)).toFixed(2)}x`,
  );
  if (duplicated.length > 0)
    fail(`duplicated specs: ${[...new Set(duplicated)].join(", ")}`);
  if (absent.length > 0) fail(`unassigned specs: ${absent.join(", ")}`);
  if (empty.length > 0)
    fail(`empty shards: ${empty.map((shard) => shard.index).join(", ")}`);
  process.exit(0);
}

for (const spec of shards[shardIndex - 1].files) console.log(spec);
