// Prints the per-night difficulty curve of an economy-sim run as a Markdown
// table, for reading in a CI log: how many runs reached the night, the model's
// power ratio by tier, its median win chance and the too-easy / too-hard flag.
//
//   node scripts/sim-night-table.mjs sim-output/sim/summary.json [--stamp [--model m.json]]
//
// `--stamp` ends the table with the `Content:` line the committed baselines
// carry — the served data files it was measured on and the model it scored
// (`--model`, or `shipped`) — so a curve committed to docs/sim-baselines/ can
// be checked by `npm run check:sim-stamp`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contentStamp } from "./sim-stamp.mjs";

const argv = process.argv.slice(2);
const flag = (name, fallback = "") => {
  const at = argv.indexOf(name);
  return at >= 0 ? (argv[at + 1] ?? fallback) : fallback;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = argv[0] ?? "sim-output/summary.json";
const { summaries } = JSON.parse(fs.readFileSync(file, "utf8"));
const pct = (v) => `${Math.round(v * 100)}%`;
const num = (v, d = 2) => v.toFixed(d);

// Every strategy's per-night rows, grouped by night: the model's power ratio is
// per strategy, so take the median across strategies for the curve.
const byNight = new Map();
for (const s of summaries) {
  for (const n of s.nights) {
    const rows = byNight.get(n.night) ?? [];
    rows.push(n);
    byNight.set(n.night, rows);
  }
}
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
};

console.log(
  "| night | reached | losses/run | power p10 | p50 | p90 | win % | flag |",
);
console.log("|---|---|---|---|---|---|---|---|");
for (const night of [...byNight.keys()].sort((a, b) => a - b)) {
  const rows = byNight.get(night);
  const ratio = rows.map((r) => r.metrics.powerRatio);
  const flag =
    rows.filter((r) => r.flag === "too easy").length > rows.length / 2
      ? "too easy"
      : rows.filter((r) => r.flag === "too hard").length > rows.length / 2
        ? "too hard"
        : "";
  console.log(
    `| ${night} | ${pct(rows.reduce((a, r) => a + r.reachedPct, 0) / rows.length / 100)} ` +
      `| ${num(rows.reduce((a, r) => a + r.lossesPerRun, 0) / rows.length, 1)} ` +
      `| ${num(median(ratio.map((r) => r.p10)))} | ${num(median(ratio.map((r) => r.p50)))} ` +
      `| ${num(median(ratio.map((r) => r.p90)))} ` +
      `| ${pct(median(rows.map((r) => r.metrics.winChance.p50)))} | ${flag} |`,
  );
}

if (argv.includes("--stamp")) {
  console.log(`\n${contentStamp(root, flag("--model")).text}`);
}
