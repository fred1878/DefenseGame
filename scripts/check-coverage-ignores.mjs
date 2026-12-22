#!/usr/bin/env node
/**
 * Inline `v8 ignore` coverage pragma audit.
 *
 * The gated run targets 100% coverage; a new `/* v8 ignore … *\/` or
 * `// v8 ignore …` without a reviewed exemption hides a gap. This check
 * scans `src/**` (excluding tests, `src/test/**` and the production entries)
 * and requires each pragma to appear in
 * `scripts/data/coverage-ignores.json` with a non-empty reason. Stale rows
 * also fail.
 *
 *   npm run check:coverage-ignores
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findCoverageIgnores } from "./coverage-ignores-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWLIST = path.join(ROOT, "scripts/data/coverage-ignores.json");

function loadExemptions() {
  if (!existsSync(ALLOWLIST)) return {};
  const body = JSON.parse(readFileSync(ALLOWLIST, "utf8"));
  return body.exemptions && typeof body.exemptions === "object"
    ? body.exemptions
    : {};
}

const found = findCoverageIgnores(ROOT);
const foundKeys = new Map(found.map((hit) => [hit.key, hit]));
const exemptions = loadExemptions();
const problems = [];

for (const hit of found) {
  if (!Object.hasOwn(exemptions, hit.key)) {
    problems.push(
      `${hit.key}: \`v8 ignore ${hit.directive}\` is not listed in scripts/data/coverage-ignores.json`,
    );
    continue;
  }
  const reason = String(exemptions[hit.key]).trim();
  if (!reason) {
    problems.push(`${hit.key}: exemption has no reason`);
  }
}

for (const key of Object.keys(exemptions)) {
  if (!foundKeys.has(key)) {
    problems.push(`${key}: stale exemption (no v8 ignore pragma on that line)`);
  }
}

if (problems.length > 0) {
  console.error("coverage-ignores audit failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  `coverage-ignores audit: ${found.length} pragma(s); all listed in scripts/data/coverage-ignores.json`,
);
