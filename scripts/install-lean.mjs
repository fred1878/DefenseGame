#!/usr/bin/env node
/**
 * Low-resource install for the web game and `npm run perf`.
 * Does not run npm ci, does not install Playwright/Biome/knip/webpack/
 * coverage/TypeScript/the full Phaser npm package, and does not download
 * Playwright browsers.
 *
 * Usage: npm run setup
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectLibc } from "./prune-native-optional.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = path.join(repoRoot, "package-lock.json");

function lockedVersion(name) {
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  const entry = lock.packages?.[`node_modules/${name}`];
  if (!entry?.version) {
    throw new Error(`No locked version for ${name} in package-lock.json`);
  }
  return entry.version;
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: "inherit",
    ...opts,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

const packages = {
  vite: lockedVersion("vite"),
  vitest: lockedVersion("vitest"),
  jsdom: lockedVersion("jsdom"),
  "@napi-rs/canvas": lockedVersion("@napi-rs/canvas"),
  "@types/node": lockedVersion("@types/node"),
};

const libc = detectLibc();
const destNm = path.join(repoRoot, "node_modules");
const pkgPath = path.join(repoRoot, "package.json");
const pkgBackupPath = path.join(repoRoot, ".package.json.lean-backup");
const originalPkg = fs.readFileSync(pkgPath, "utf8");
fs.writeFileSync(pkgBackupPath, originalPkg);

const npmArgs = [
  "install",
  "--ignore-scripts",
  "--no-audit",
  "--no-fund",
  "--package-lock=false",
];
if (process.platform === "linux" && libc) {
  npmArgs.push(`--libc=${libc === "musl" ? "musl" : "glibc"}`);
}
console.log(
  `setup (lean): installing ${Object.entries(packages)
    .map(([n, v]) => `${n}@${v}`)
    .join(", ")}` +
    (libc ? ` (libc=${libc}; unused gnu/musl bindings will be pruned)` : ""),
);

try {
  const meta = JSON.parse(originalPkg);
  fs.writeFileSync(
    pkgPath,
    `${JSON.stringify(
      {
        name: meta.name,
        private: true,
        type: "module",
        dependencies: Object.fromEntries(
          Object.entries(packages).map(([n, v]) => [n, v]),
        ),
      },
      null,
      2,
    )}\n`,
  );
  if (fs.existsSync(destNm)) {
    console.log("setup (lean): replacing existing node_modules");
    fs.rmSync(destNm, { recursive: true, force: true });
  }
  run("npm", npmArgs, {
    cwd: repoRoot,
    env: { ...process.env, DEFENSEGAME_FULL_INSTALL: "1" },
  });
} finally {
  fs.writeFileSync(pkgPath, originalPkg);
  fs.rmSync(pkgBackupPath, { force: true });
}

// Copy vendor/phaser-defense.js (~6.3 MB) into the Vite alias path.
// The full `phaser` npm package (~125 MB) is not installed: it is only
// needed for `npm run build:phaser` (webpack + phaser/src) and for `tsc`
// typings. Runtime, Vite and Vitest resolve the committed UMD bundle.
run("node", [path.join(repoRoot, "scripts/build/install-phaser-defense.mjs")], {
  cwd: repoRoot,
});
run("node", [path.join(repoRoot, "scripts/prune-native-optional.mjs")], {
  cwd: repoRoot,
});

const size = spawnSync("du", ["-sh", destNm], { encoding: "utf8" });
console.log(
  `setup (lean): done. node_modules is ${size.stdout.trim() || "ready"}.\n` +
    "  npm run dev     # Vite web game (no tsc)\n" +
    "  npm run perf    # vitest enemy-tick + UI-frame perf tests\n" +
    "  npm run build:app  # Vite production bundle (skips tsc)\n" +
    "Typecheck, Biome, Playwright, knip, coverage and `build:phaser` need a full install.",
);
