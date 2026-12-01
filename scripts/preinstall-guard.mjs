#!/usr/bin/env node
/**
 * Root `preinstall` check for DefenseGame installs.
 *
 * npm 11 runs the root preinstall script AFTER it has reified node_modules,
 * and not at all for `npm install <pkg>`. This guard cannot stop a download;
 * it only fails loudly afterwards. The real protection for low-resource VMs is:
 *   - .npmrc `omit=dev`: the heavy tools (Playwright, webpack, knip, coverage)
 *     are devDependencies, so an incremental `npm install` skips them;
 *   - the lean toolchain (vite, vitest, jsdom, canvas, typescript, biome) and
 *     phaser are `dependencies`;
 *   - scripts/build/install-phaser-defense.mjs writes a node_modules/phaser
 *     stub package.json so npm does not fetch the 125 MB phaser package.
 *
 * Allowed:
 *   npm run setup -- --with-tsc-biome         # what agents / small VMs run
 *   npm run setup                             # smaller web + perf tree
 *   DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev   # full toolchain
 *   GitHub Actions: npm ci --include=dev
 *
 * `CI=true` alone is not enough: many agent VMs set it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const nm = path.join(root, "node_modules");

function envTrue(name) {
  const v = process.env[name];
  return v === "true" || v === "1";
}

function includesDev() {
  const include = (process.env.npm_config_include ?? "").split(/[\s,]+/);
  return include.includes("dev");
}

function hasPhaserStub() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(nm, "phaser", "package.json"), "utf8"),
    );
    return pkg.defensegameLeanStub === true;
  } catch {
    return false;
  }
}

if (envTrue("DEFENSEGAME_LEAN_INSTALL")) process.exit(0);
// `npm install --package-lock-only` edits only the lockfile.
if (process.env.npm_config_package_lock_only === "true") process.exit(0);

const fullAllowed =
  envTrue("DEFENSEGAME_FULL_INSTALL") || envTrue("GITHUB_ACTIONS");

if (fullAllowed) {
  if (!includesDev()) {
    console.error(`
DefenseGame: .npmrc sets omit=dev, so this install skipped the devDependencies
(Playwright, webpack, knip, coverage). For the full toolchain use:

  DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev
  npm ci --include=dev          # GitHub Actions
`);
    process.exit(1);
  }
  if (hasPhaserStub()) {
    console.error(`
DefenseGame: node_modules/phaser is the lean stub (vendored UMD only), so this
full install has no Phaser sources or typings. Start from an empty tree:

  rm -rf node_modules && DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev
`);
    process.exit(1);
  }
  process.exit(0);
}

console.error(`
================================================================
 DefenseGame: do not run npm install / npm ci on this machine.
 Run this instead (lean tree + TypeScript + Biome, ~200 MB):

   npm run setup -- --with-tsc-biome

 Never: npm ci | npm install | npm install --no-save typescript @biomejs/biome
 Full toolchain (big machines only, ~700 MB):
   DEFENSEGAME_FULL_INSTALL=1 npm install --include=dev
================================================================
`);
process.exit(1);
