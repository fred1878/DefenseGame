#!/usr/bin/env node
/**
 * Where is the next test worth writing, when no branch is *wholly* dead?
 *
 * `coverage-gaps.mjs` ranks a branch only when every one of its paths has zero
 * hits, so a branch with hits `[1, 0]` never appears. That is the common shape:
 * on 14 Dec 2026 the run had 1,278 partly covered branches, 0 wholly untested
 * ones, and branch coverage was 93.66% — every missing path sat inside a
 * branch that ran at least once. This report ranks those un-hit paths with the
 * same weight as the other one (paths × (1 + importers)), so the two lists are
 * comparable.
 *
 * The area table at the top puts each area's branch total next to its own floor
 * from `vitest.config.ts`, because the global 93.66% hides the two large areas
 * that sit below it (`src/scenes/defense/**`, `src/ui/**`). The floors are read
 * from that file, so raising one there changes this table too.
 *
 * Needs `coverage/coverage-final.json`, written by the `json` coverage reporter:
 *
 *   npm run test:coverage && npm run coverage:gaps:extra
 *   npm run coverage:gaps:extra -- --limit 40
 *   npm run coverage:gaps:extra -- --json > gaps-extra.json
 */
import {
  branchFloors,
  importers,
  loadCoverage,
  option,
  relative,
  weight,
} from "./coverage-gaps-lib.mjs";

const DEFAULT_LIMIT = 20;

/** Branch floors, read from `coverage.thresholds` in `vitest.config.ts`. */
const { global: globalFloor, areas: AREAS } = branchFloors();

const json = process.argv.includes("--json");
const limit = Number(option("limit", String(DEFAULT_LIMIT)));

const fanIn = importers();
const coverage = loadCoverage("coverage gaps (extra)");

/** A `/**` area is a folder prefix; anything else is one exact file. */
function inArea(rel, area) {
  if (area.endsWith("/**")) return rel.startsWith(area.slice(0, -2));
  return rel === area;
}

/** Paths run and paths un-hit for one area, filled while the files are read. */
function areaTotals() {
  const totals = new Map(
    AREAS.map((a) => [a.area, { paths: 0, unHitPaths: 0 }]),
  );
  return { totals, all: { paths: 0, unHitPaths: 0 } };
}

const { totals: byArea, all } = areaTotals();

let partlyCovered = 0;
let whollyUntested = 0;
const rows = [];

for (const [absPath, data] of Object.entries(coverage)) {
  const rel = relative(absPath);
  if (!rel.startsWith("src/") || rel.endsWith(".test.ts")) continue;
  const maps = data.branchMap ?? {};
  const counts = data.b ?? {};
  const missing = [];
  let filePaths = 0;
  let fileUnhit = 0;
  for (const [key, hits] of Object.entries(counts)) {
    if (hits.length === 0) continue;
    filePaths += hits.length;
    const unhit = hits.reduce((n, count) => n + (count === 0 ? 1 : 0), 0);
    if (unhit === 0) continue;
    fileUnhit += unhit;
    // A branch no path reached is `coverage:gaps`' row, not this one.
    if (unhit === hits.length) {
      whollyUntested++;
      continue;
    }
    partlyCovered++;
    const map = maps[key];
    missing.push({
      line: map?.loc?.start?.line ?? 0,
      type: map?.type ?? "branch",
      unHit: unhit,
      paths: hits.length,
    });
  }

  all.paths += filePaths;
  all.unHitPaths += fileUnhit;
  for (const area of AREAS) {
    if (!inArea(rel, area.area)) continue;
    const totals = byArea.get(area.area);
    totals.paths += filePaths;
    totals.unHitPaths += fileUnhit;
  }

  if (missing.length === 0) continue;
  const unhit = missing.reduce((n, m) => n + m.unHit, 0);
  const importerCount = fanIn.get(absPath) ?? 0;
  rows.push({
    file: rel,
    importers: importerCount,
    branches: missing.length,
    unHitPaths: unhit,
    weight: weight(unhit, importerCount),
    missing,
  });
}

rows.sort(
  (a, b) =>
    b.weight - a.weight ||
    b.unHitPaths - a.unHitPaths ||
    a.file.localeCompare(b.file),
);

/** Percent covered and the distance to a floor, in points. */
function scored(paths, unHitPaths, floor) {
  const percent = (1 - unHitPaths / Math.max(paths, 1)) * 100;
  return { percent, vsFloor: percent - floor };
}

const areaRows = AREAS.map((area) => {
  const totals = byArea.get(area.area);
  return {
    ...area,
    ...totals,
    ...scored(totals.paths, totals.unHitPaths, area.branches),
  };
})
  // Worst against its floor first: that is where a test is worth writing.
  .sort((a, b) => a.vsFloor - b.vsFloor || a.area.localeCompare(b.area));

const globalRow = {
  area: "global (all src)",
  branches: globalFloor,
  ...all,
  ...scored(all.paths, all.unHitPaths, globalFloor),
};

if (json) {
  process.stdout.write(
    `${JSON.stringify(
      {
        totals: {
          totalPaths: all.paths,
          unhitPaths: all.unHitPaths,
          partlyCovered,
          whollyUntested,
        },
        areas: [globalRow, ...areaRows],
        rows,
      },
      null,
      2,
    )}\n`,
  );
  process.exit(0);
}

const percent = ((1 - all.unHitPaths / Math.max(all.paths, 1)) * 100).toFixed(
  2,
);
process.stdout.write(
  `\nBranch paths: ${all.unHitPaths} of ${all.paths} never run (${percent}% covered).` +
    ` ${partlyCovered} branches partly covered, ${whollyUntested} wholly untested` +
    " (those belong to `coverage:gaps`).\n",
);

process.stdout.write(
  "\nBranch coverage by area (floors from vitest.config.ts):\n\n" +
    "  area                           covered  floor   vs floor   un-hit paths\n",
);
for (const row of [...areaRows, globalRow]) {
  const below = row.vsFloor < 0 ? "  BELOW FLOOR" : "";
  process.stdout.write(
    `  ${row.area.padEnd(28)} ${row.percent.toFixed(2).padStart(7)}%` +
      ` ${row.branches.toFixed(1).padStart(5)}` +
      ` ${(row.vsFloor >= 0 ? "+" : "") + row.vsFloor.toFixed(2)}`.padStart(
        10,
      ) +
      `   ${row.unHitPaths} of ${row.paths}${below}\n`,
  );
}

if (rows.length === 0) {
  process.stdout.write("\nEvery branch that ran also ran on every path.\n");
  process.exit(0);
}

const shown = rows.slice(0, limit);
const totalUnhit = rows.reduce((n, r) => n + r.unHitPaths, 0);
process.stdout.write(
  "\nUn-hit paths inside partly covered branches, weighted by how many" +
    ` modules import the file (${rows.length} files, ${totalUnhit} paths):\n\n`,
);
for (const row of shown) {
  const sites = row.missing
    .slice(0, 3)
    .map((m) => `L${m.line}`)
    .join(", ");
  const more = row.missing.length > 3 ? `, +${row.missing.length - 3}` : "";
  process.stdout.write(
    `  ${String(row.weight).padStart(5)}  ${row.file}:${sites}${more}` +
      `  (${row.unHitPaths} un-hit paths in ${row.branches} branches,` +
      ` ${row.importers} importer${row.importers === 1 ? "" : "s"})\n`,
  );
}
process.stdout.write(
  "\nWeight = un-hit paths × (1 + importers). Pass --limit N for more,\n" +
    "--json for the whole list.\n",
);
