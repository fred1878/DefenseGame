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

/** `"`, `'` or a backtick: a character that opens a string in the config. */
function isQuote(ch) {
  return ch === '"' || ch === "'" || ch.charCodeAt(0) === 96;
}

/** The last index of a line or block comment that starts at `at`. */
function commentEnd(text, at) {
  if (text[at + 1] === "/") {
    const newline = text.indexOf("\n", at);
    return newline === -1 ? text.length - 1 : newline;
  }
  const close = text.indexOf("*/", at + 2);
  return close === -1 ? text.length - 1 : close + 1;
}

/** Remove comments so a comma in prose cannot split a key. */
function stripComments(text) {
  let out = "";
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      out += ch;
      if (ch === quote && text[i - 1] !== "\\") quote = null;
      continue;
    }
    if (isQuote(ch)) {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      i = commentEnd(text, i);
      out += "\n";
      continue;
    }
    out += ch;
  }
  return out;
}

/** Text between the `{` at `from` and its matching `}`. */
function blockAt(text, from) {
  let depth = 0;
  let opener = null;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (opener) {
      if (ch === opener && text[i - 1] !== "\\") opener = null;
      continue;
    }
    if (isQuote(ch)) {
      opener = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(from + 1, i);
  }
  return null;
}

/** Split the entries of an object body at its top-level commas. */
function topLevelParts(block) {
  const parts = [];
  let depth = 0;
  let opener = null;
  let start = 0;
  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    if (opener) {
      if (ch === opener && block[i - 1] !== "\\") opener = null;
      continue;
    }
    if (isQuote(ch)) {
      opener = ch;
      continue;
    }
    if (ch === "{" || ch === "[" || ch === "(") depth++;
    else if (ch === "}" || ch === "]" || ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(block.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(block.slice(start));
  return parts;
}

/**
 * The branch floors from `coverage.thresholds` in `vitest.config.ts`, so this
 * report and the gate cannot drift: raise a floor there and the table follows.
 * Areas with no `branches` floor are left out.
 */
export function branchFloors() {
  const config = stripComments(
    readFileSync(path.join(ROOT, "vitest.config.ts"), "utf8"),
  );
  const at = config.indexOf("thresholds:");
  if (at === -1) {
    fail("coverage gaps: no `thresholds` block in vitest.config.ts");
  }
  const block = blockAt(config, config.indexOf("{", at));
  if (block === null) {
    fail(
      "coverage gaps: the `thresholds` block in vitest.config.ts has no body",
    );
  }
  let global = null;
  const areas = [];
  for (const part of topLevelParts(block)) {
    const match = part.match(/^\s*(?:"([^"]+)"|(\w+))\s*:/);
    if (!match) continue;
    const key = match[1] ?? match[2];
    const value = part.slice(match[0].length).trim();
    const body = value.startsWith("{") ? blockAt(value, 0) : null;
    if (body === null) {
      if (key === "branches") global = Number(value);
      continue;
    }
    const floor = body.match(/\bbranches\s*:\s*([\d.]+)/);
    if (floor) areas.push({ area: key, branches: Number(floor[1]) });
  }
  if (!Number.isFinite(global)) {
    fail("coverage gaps: no global `branches` floor in vitest.config.ts");
  }
  if (areas.length === 0) {
    fail("coverage gaps: no area `branches` floors in vitest.config.ts");
  }
  return { global, areas };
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
