#!/usr/bin/env node
/**
 * Where is the next test worth writing?
 *
 * The global floors (`vitest.config.ts`) and the new-module floor
 * (`check-coverage-baseline.mjs`) both answer "is the number high enough?".
 * Neither answers "which uncovered branch matters most?", so picking the next
 * test by hand tends to follow whichever file is listed first.
 *
 * This ranks every uncovered branch by how many modules import the file that
 * contains it, so a gap in a module everything depends on (`gearRuntime`,
 * `DataStore`, `save/migrations`) sorts above a cosmetic one with the same
 * count. Branches that no other module imports still appear, at the bottom.
 *
 * Needs `coverage/coverage-final.json`, written by the `json` coverage reporter:
 *
 *   npm run test:coverage && npm run coverage:gaps
 *   npm run coverage:gaps -- --limit 40
 *   npm run coverage:gaps -- --json > gaps.json
 */
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COVERAGE = path.join(ROOT, "coverage/coverage-final.json");
const DEFAULT_LIMIT = 20;

function option(name, fallback) {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at === -1) return fallback;
  const value = args[at + 1];
  return value === undefined || value.startsWith("--") ? fallback : value;
}

const json = process.argv.includes("--json");
const limit = Number(option("limit", String(DEFAULT_LIMIT)));

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(COVERAGE)) {
  fail(
    "coverage gaps: no coverage/coverage-final.json — run `npm run test:coverage` first",
  );
}

/** Project-relative path, `/`-separated, for logs and keys. */
function relative(abs) {
  return path.relative(ROOT, abs).split(path.sep).join("/");
}

/** Every `src/**` module a file imports, resolved to an absolute path. */
const IMPORT_RE = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;

function resolveSpecifier(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [base, `${base}.ts`, path.join(base, "index.ts")]) {
    if (candidate.endsWith(".ts") && existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * How many modules import each file, counting each importer once. A module
 * imported by nobody is still a valid target, so the score starts at 1.
 */
function importers() {
  const counts = new Map();
  const files = globSync("src/**/*.ts", { cwd: ROOT }).filter(
    (f) => !f.endsWith(".test.ts"),
  );
  const seen = new Set();
  for (const rel of files) {
    const absolute = path.join(ROOT, rel);
    const text = readFileSync(absolute, "utf8");
    for (const match of text.matchAll(IMPORT_RE)) {
      const target = resolveSpecifier(absolute, match[1]);
      if (!target) continue;
      const edge = `${rel}\u0000${target}`;
      if (seen.has(edge)) continue;
      seen.add(edge);
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
  }
  return counts;
}

const fanIn = importers();
const coverage = JSON.parse(readFileSync(COVERAGE, "utf8"));

const rows = [];
for (const [absPath, data] of Object.entries(coverage)) {
  const rel = relative(absPath);
  if (!rel.startsWith("src/") || rel.endsWith(".test.ts")) continue;
  const branches = data.branchMap ?? {};
  const counts = data.b ?? {};
  const uncovered = [];
  for (const [key, map] of Object.entries(branches)) {
    const hits = counts[key] ?? [];
    if (hits.length === 0 || hits.some((n) => n > 0)) continue;
    uncovered.push({
      line: map?.loc?.start?.line ?? 0,
      type: map?.type ?? "branch",
    });
  }
  if (uncovered.length === 0) continue;
  const weight = uncovered.length * (1 + (fanIn.get(absPath) ?? 0));
  rows.push({ file: rel, fanIn: fanIn.get(absPath) ?? 0, uncovered, weight });
}

rows.sort(
  (a, b) =>
    b.weight - a.weight ||
    b.uncovered.length - a.uncovered.length ||
    a.file.localeCompare(b.file),
);

if (json) {
  process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
  process.exit(0);
}

if (rows.length === 0) {
  process.stdout.write("\nNo uncovered branches. Nothing to rank.\n");
  process.exit(0);
}

const shown = rows.slice(0, limit);
const totalBranches = rows.reduce((n, r) => n + r.uncovered.length, 0);
process.stdout.write(
  `\nUncovered branches, weighted by how many modules import the file` +
    ` (${rows.length} files, ${totalBranches} branches):\n\n`,
);
for (const row of shown) {
  const sites = row.uncovered
    .slice(0, 3)
    .map((u) => `L${u.line}`)
    .join(", ");
  const more = row.uncovered.length > 3 ? `, +${row.uncovered.length - 3}` : "";
  process.stdout.write(
    `  ${String(row.weight).padStart(5)}  ${row.file}:${sites}${more}` +
      `  (${row.uncovered.length} uncovered, ${row.fanIn} importer${row.fanIn === 1 ? "" : "s"})\n`,
  );
}
process.stdout.write(
  `\nWeight = uncovered branches × (1 + importers). Pass --limit N for more,\n` +
    `--json for the whole list.\n`,
);
