#!/usr/bin/env node
/**
 * `npm run typecheck` — one check, two installs.
 *
 * The lean install (`npm run setup -- --with-tsc-biome`) has neither Phaser's
 * type declarations nor Playwright, so a clean checkout used to report about
 * 1,000 TS7016/TS2503/TS2307 errors that said nothing about the change being
 * made and could not be told apart from real ones. This script picks the
 * config that matches the tree:
 *
 *   full install (real Phaser types + @playwright/test) -> tsconfig.json,
 *     exactly what CI's `verify` job runs.
 *   lean install (either missing) -> tsconfig.lean.json: src plus the root
 *     configs, Phaser from types/lean/phaser.d.ts, e2e/ left out because
 *     Playwright is not installed.
 *
 * Both configs typecheck `src/**` (src/build/typecheckConfig.test.ts fails if
 * that drifts), so a lean run still catches this repository's own mistakes;
 * only the e2e specs and the depth of the Phaser types differ. The PR's
 * `verify` job runs the full check.
 *
 * Run: npm run typecheck
 *      node scripts/typecheck.mjs --print-config   # config this tree would use
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Parsed `node_modules/<name>/package.json`, or null when not installed. */
function installedPackage(name) {
  try {
    return JSON.parse(
      readFileSync(
        path.join(ROOT, "node_modules", name, "package.json"),
        "utf8",
      ),
    );
  } catch {
    return null;
  }
}

/**
 * The lean `phaser` package is a marker stub around the vendored UMD bundle
 * (scripts/build/install-phaser-defense.mjs); the npm package ships `types/`.
 */
function hasRealPhaserTypes() {
  const pkg = installedPackage("phaser");
  if (!pkg || pkg.defensegameLeanStub) return false;
  const types = pkg.types ?? pkg.typings;
  return (
    typeof types === "string" &&
    existsSync(path.join(ROOT, "node_modules", "phaser", types))
  );
}

const lean = !hasRealPhaserTypes() || !installedPackage("@playwright/test");
const config = lean ? "tsconfig.lean.json" : "tsconfig.json";
if (process.argv.includes("--print-config")) {
  console.log(config);
  process.exit(0);
}
if (lean) {
  console.log(
    "typecheck: lean install (no Phaser typings / Playwright) — using " +
      `${config}; the PR's verify job runs the full check`,
  );
}

const local = path.join(
  ROOT,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsc.cmd" : "tsc",
);
const hasLocalTsc = existsSync(local);
const args = ["-b", config, "--noEmit"];
const result = spawnSync(
  hasLocalTsc ? local : "npx",
  hasLocalTsc ? args : ["tsc", ...args],
  { cwd: ROOT, stdio: "inherit" },
);
process.exit(result.status ?? 1);
