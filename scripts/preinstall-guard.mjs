#!/usr/bin/env node
/**
 * Stop low-resource / agent sessions from running a full `npm ci` or
 * `npm install` (measured at 691 MB node_modules, often OOM with no swap).
 * CI and an explicit full install are allowed through.
 *
 *   npm run setup                          # lean web + perf workspace
 *   DEFENSEGAME_FULL_INSTALL=1 npm install # full toolchain (Biome, Playwright, …)
 */
if (process.env.CI === "true" || process.env.CI === "1") process.exit(0);
if (process.env.DEFENSEGAME_FULL_INSTALL === "1") process.exit(0);

// `npm uninstall --package-lock-only` / lockfile-only edits should not be blocked.
if (process.env.npm_config_package_lock_only === "true") process.exit(0);

console.error(`
DefenseGame: a full npm install is too heavy for low-resource VMs
(measured node_modules: 691 MB, plus Playwright browsers under ~/.cache).

For a usable web-game and perf workspace, run:

  npm run setup

That installs only Vite, Vitest, jsdom and one @napi-rs/canvas binary,
copies the committed 6.3 MB Phaser bundle, and does not use npm ci.

To install the full toolchain (lint, knip, Playwright, webpack, coverage)
on a machine that can take it:

  DEFENSEGAME_FULL_INSTALL=1 npm install

`);
process.exit(1);
