/**
 * Helpers shared by `coverage-gaps.mjs` and `coverage-gaps-extra.mjs`.
 *
 * Both reports rank the same way — un-hit paths times how many modules import
 * the file — so the import scan and the weight live here once. A change to the
 * ranking then moves both lists together instead of drifting apart.
 */
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const COVERAGE = path.join(ROOT, "coverage/coverage-final.json");

/** `--name value` from argv, or `fallback` when absent or followed by a flag. */
export function option(name, fallback) {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at === -1) return fallback;
  const value = args[at + 1];
  return value === undefined || value.startsWith("--") ? fallback : value;
}

export function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Project-relative path, `/`-separated, for logs and keys. */
export function relative(abs) {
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
export function importers() {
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

/**
 * Ranking weight: un-hit paths times the file's importers plus itself. Both
 * reports use it, so their rows sort against the same scale.
 */
export function weight(paths, importerCount) {
  return paths * (1 + importerCount);
}

/** `coverage/coverage-final.json`, or exit with the command's own name. */
export function loadCoverage(label) {
  if (!existsSync(COVERAGE)) {
    fail(
      `${label}: no coverage/coverage-final.json — run \`npm run test:coverage\` first`,
    );
  }
  return JSON.parse(readFileSync(COVERAGE, "utf8"));
}
