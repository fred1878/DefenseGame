#!/usr/bin/env node
/**
 * Low-resource install for the web game and `npm run perf`.
 * Does not run npm ci, does not install Playwright/knip/webpack/
 * coverage/the full Phaser npm package, and does not download
 * Playwright browsers.
 *
 * Usage:
 *   npm run setup                       # Vite, Vitest, jsdom, canvas, vendored Phaser
 *   npm run setup -- --with-tsc-biome   # also TypeScript + Biome (one libc)
 *
 * Agents and small VMs: run `npm run setup -- --with-tsc-biome` and nothing else.
 * Do not follow setup with `npm ci`, `npm install`, or
 * `npm install --no-save typescript @biomejs/biome`. (.npmrc omit=dev and the
 * phaser stub keep those from pulling the full tree, but they still drift
 * versions off the lockfile.)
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

const withTscBiome = process.argv.includes("--with-tsc-biome");

const packages = {
  vite: lockedVersion("vite"),
  vitest: lockedVersion("vitest"),
  jsdom: lockedVersion("jsdom"),
  "@napi-rs/canvas": lockedVersion("@napi-rs/canvas"),
  "@types/node": lockedVersion("@types/node"),
  ...(withTscBiome
    ? {
        typescript: lockedVersion("typescript"),
        "@biomejs/biome": lockedVersion("@biomejs/biome"),
      }
    : {}),
};

const markerPath = path.join(repoRoot, ".defensegame-lean-install");

const libc = detectLibc();
const destNm = path.join(repoRoot, "node_modules");
const pkgPath = path.join(repoRoot, "package.json");
const pkgBackupPath = path.join(repoRoot, ".package.json.lean-backup");
if (fs.existsSync(pkgBackupPath)) {
  console.log(
    "setup (lean): restoring package.json left behind by an interrupted setup",
  );
  fs.writeFileSync(pkgPath, fs.readFileSync(pkgBackupPath, "utf8"));
  fs.rmSync(pkgBackupPath, { force: true });
}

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
  `setup (lean${withTscBiome ? " + tsc + biome" : ""}): installing ${Object.entries(
    packages,
  )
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
  // Lean = has the lean toolchain and none of the heavy full-install
  // packages (a polluted tree with a stale marker is rebuilt, not kept).
  const has = (rel) => fs.existsSync(path.join(destNm, rel));
  const leanAlready =
    has("vite") &&
    has("vitest") &&
    !has("webpack") &&
    !has("playwright") &&
    !has("@playwright/test") &&
    !has("knip") &&
    !has("@vitest/coverage-v8") &&
    !has("phaser/src");
  if (fs.existsSync(destNm) && !(withTscBiome && leanAlready)) {
    console.log("setup (lean): replacing existing node_modules");
    fs.rmSync(destNm, { recursive: true, force: true });
  } else if (withTscBiome && leanAlready) {
    console.log(
      "setup (lean): keeping the existing lean node_modules and adding TypeScript and Biome only",
    );
  }
  run("npm", npmArgs, {
    cwd: repoRoot,
    env: {
      ...process.env,
      DEFENSEGAME_LEAN_INSTALL: "1",
      // Do not inherit a VM's CI=true into a full-tree reconcile.
      DEFENSEGAME_FULL_INSTALL: "",
    },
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

fs.writeFileSync(markerPath, `${withTscBiome ? "lean+tsc+biome" : "lean"}\n`);

const size = spawnSync("du", ["-sh", destNm], { encoding: "utf8" });
const rule = "=".repeat(64);
const tools = withTscBiome
  ? "   npx tsc -b --noEmit    npx biome check --error-on-warnings <files>\n" +
    "   (lean tsc has no Phaser typings; Phaser type errors are expected)\n"
  : "   (no tsc/biome in this tree: rerun the command above to add them)\n";
console.log(
  `\n${rule}\n` +
    ` setup (lean${withTscBiome ? " + tsc + biome" : ""}): done. node_modules is ${size.stdout.split("\t")[0].trim() || "ready"}.\n\n` +
    " THE install command for agents and small VMs:\n\n" +
    "   npm run setup -- --with-tsc-biome\n\n" +
    " Do NOT run any of these afterwards (they waste RAM/disk or OOM):\n" +
    "   npm ci\n" +
    "   npm install\n" +
    "   npm install --no-save typescript @biomejs/biome   (or any npm install)\n\n" +
    " You can now run:\n" +
    "   npm run dev        # Vite web game\n" +
    "   npm test           # vitest\n" +
    "   npm run perf       # enemy-tick + UI-frame perf tests\n" +
    "   npm run build:app  # Vite production bundle (skips tsc)\n" +
    tools +
    " Playwright, knip, coverage and build:phaser need the full install.\n" +
    `${rule}`,
);
