#!/usr/bin/env node
/**
 * Paired summary of the boot A/B written by
 * `scripts/perf/load-audit.mjs --scenario boot --cpuprofile all`.
 *
 * The variants are interleaved run-by-run (baseline-1, packed-1, baseline-2, …),
 * so pairing by repetition index cancels drift (thermal, runner neighbours) that
 * would swamp a repeated-median comparison on one box. Reports medians, the
 * median paired difference and an exact sign test — with 10 pairs, 10/10 or 9/1
 * is the only outcome that can reach p < 0.05.
 *
 *   node scripts/perf/compare-boot-ab.mjs <results-dir> baseline packed
 */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const dir = path.resolve(argv[0] ?? ".");
const variants = argv.slice(1);
if (variants.length < 2) {
  console.error(
    "usage: compare-boot-ab.mjs <results-dir> <baseline> <variant> [...]",
  );
  process.exit(2);
}

const files = fs.readdirSync(dir).filter((f) => /^boot-.*-\d+\.json$/.test(f));
if (files.length === 0) {
  console.error(`no boot-*-<label>-<n>.json in ${dir}`);
  process.exit(1);
}

/** Rows of one variant, sorted by repetition index. */
function load(variant) {
  const re = new RegExp(`-${variant}-(\\d+)\\.json$`);
  const rows = [];
  for (const f of files) {
    const m = f.match(re);
    if (!m) continue;
    const { rows: runs } = JSON.parse(
      fs.readFileSync(path.join(dir, f), "utf8"),
    );
    for (const r of runs) rows.push({ i: Number(m[1]), ...r });
  }
  return rows.sort((a, b) => a.i - b.i);
}

const median = (values) => {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};
const quantile = (values, q) => {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  return v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))];
};
const binom = (n, k) => {
  let r = 1;
  for (let i = 0; i < k; i++) r *= (n - i) / (i + 1);
  return r;
};
/** Two-sided exact sign test; 0 when every pair is identical. */
const signTest = (pos, neg) => {
  const n = pos + neg;
  if (n === 0) return 1;
  let tail = 0;
  for (let k = 0; k <= Math.min(pos, neg); k++) tail += binom(n, k);
  return Math.min(1, (2 * tail) / 2 ** n);
};
const round = (n, digits = 0) =>
  Number.isFinite(n) ? Number(n.toFixed(digits)) : n;

const kb = (bytes) => (Number.isFinite(bytes) ? bytes / 1024 : undefined);

// Bytes and requests come from the run's own `served` totals (the origin log),
// so they are exact per run: a variant that asks for 40 fewer files shows -40
// every time, whatever the runner's mood.
const METRICS = [
  ["_processTexture ms", (r) => r.textureMs],
  ["handoff ms", (r) => r.navigationToHandoffMs],
  ["long tasks ms", (r) => r.longTaskTotalMs],
  ["boot-assets ms", (r) => r.boot?.["defensegame:boot-assets"]],
  ["requests", (r) => r.served?.requests],
  ["image requests", (r) => r.served?.byKind?.image?.requests],
  ["served KB", (r) => kb(r.served?.bytes)],
  ["image KB", (r) => kb(r.served?.byKind?.image?.bytes)],
];

const loaded = Object.fromEntries(variants.map((v) => [v, load(v)]));
for (const v of variants) {
  if (loaded[v].length === 0) {
    console.error(`no runs for variant "${v}" (files: ${files.join(", ")})`);
    process.exit(1);
  }
}

const lines = [];
lines.push(`# Boot A/B — ${path.basename(dir)}`, "");
lines.push(
  `Runs per variant: ${variants.map((v) => `${v}=${loaded[v].length}`).join(", ")}`,
  "",
);
lines.push(`| variant | ${METRICS.map(([label]) => label).join(" | ")} |`);
lines.push(`|---|${METRICS.map(() => "---:").join("|")}|`);
for (const v of variants) {
  const cells = METRICS.map(([, pick]) => {
    const vals = loaded[v].map(pick);
    const med = median(vals);
    return med === null
      ? "-"
      : `${round(med, 1)} (${round(quantile(vals, 0.25), 1)}–${round(quantile(vals, 0.75), 1)})`;
  });
  lines.push(`| ${v} | ${cells.join(" | ")} |`);
}
lines.push("");
lines.push(
  "Median (p25–p75). Paired differences are variant − baseline, same repetition:",
);
lines.push("");

const base = variants[0];
const byIndex = (v) => new Map(loaded[v].map((r) => [r.i, r]));
const baseByIndex = byIndex(base);
const summary = {};
for (const v of variants.slice(1)) {
  summary[v] = {};
  lines.push(
    `| metric | baseline | ${v} | median Δ | Δ % | better / worse | p (sign test) |`,
  );
  lines.push(`|---|---:|---:|---:|---:|---:|---:|`);
  for (const [label, pick] of METRICS) {
    const pairs = [];
    for (const [i, r] of byIndex(v)) {
      const b = baseByIndex.get(i);
      if (!b) continue;
      const rb = pick(b);
      const rv = pick(r);
      if (Number.isFinite(rb) && Number.isFinite(rv)) pairs.push([rb, rv]);
    }
    if (pairs.length === 0) {
      lines.push(`| ${label} | - | - | - | - | - | - |`);
      continue;
    }
    const mb = median(pairs.map(([b]) => b));
    const mv = median(pairs.map(([, x]) => x));
    const diffs = pairs.map(([b, x]) => x - b);
    const md = median(diffs);
    const better = diffs.filter((d) => d < 0).length;
    const worse = diffs.filter((d) => d > 0).length;
    const p = signTest(worse, better);
    summary[v][label] = {
      baselineMedian: round(mb, 1),
      variantMedian: round(mv, 1),
      medianDelta: round(md, 1),
      deltaPct: mb ? round((100 * (mv - mb)) / mb, 1) : null,
      better,
      worse,
      p: round(p, 4),
    };
    lines.push(
      `| ${label} | ${round(mb, 1)} | ${round(mv, 1)} | ${round(md, 1)} | ${
        mb ? round((100 * (mv - mb)) / mb, 1) : "-"
      }% | ${better}/${worse} | ${round(p, 4)} |`,
    );
  }
  lines.push("");
}

const markdown = `${lines.join("\n")}\n`;
process.stdout.write(markdown);
fs.writeFileSync(
  path.join(dir, "boot-ab-summary.json"),
  JSON.stringify({ dir, variants, summary }, null, 2),
);
