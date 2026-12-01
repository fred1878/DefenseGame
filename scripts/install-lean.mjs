#!/usr/bin/env node
/**
 * Low-resource install for the web game and `npm run perf`.
 * Does not run npm ci, does not install Playwright/knip/webpack/the
 * full Phaser npm package (or coverage, unless asked), and does not
 * download Playwright browsers.
 *
 * Usage:
 *   npm run setup                              # Vite, Vitest, jsdom, canvas, vendored Phaser
 *   npm run setup -- --with-tsc-biome           # also TypeScript + Biome (one libc)
 *   npm run setup -- --with-coverage            # also @vitest/coverage-v8 (`npm run test:coverage`)
 *   npm run setup -- --with-tsc-biome --with-coverage   # CI's gate, locally
 *
 * Versions come from package-lock.lean.json, a pruned copy of
 * package-lock.json (`npm run setup:lean-lock` regenerates it; CI checks it).
 * npm installs from that lock in a staging dir (.lean-install/), a few direct
 * dependencies at a time, so it never resolves from registry metadata and
 * package.json / package-lock.json are never modified. That keeps the peak
 * RSS within small VMs (no swap).
 *
 * Extras persist: a re-run keeps whatever extras the tree already has (npm
 * would otherwise prune them against the temporary manifest). To drop them,
 * remove node_modules first.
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
import {
  LEAN_BASE,
  LEAN_COVERAGE,
  LEAN_TSC_BIOME,
  leanLockPath,
  leanLockProblems,
} from "./write-lean-lock.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: "inherit",
    ...opts,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

const destNm = path.join(repoRoot, "node_modules");
const installed = (rel) => fs.existsSync(path.join(destNm, rel));

/**
 * Extras are additive. A top-up run reifies from a temporary manifest and npm
 * drops anything that manifest does not list, so each extra also counts as
 * requested when it is already in the tree: `--with-tsc-biome` must not prune
 * coverage (or the other way round).
 */
const withTscBiome =
  process.argv.includes("--with-tsc-biome") ||
  (installed("typescript") && installed("@biomejs/biome"));
const withCoverage =
  process.argv.includes("--with-coverage") || installed("@vitest/coverage-v8");
const extras = [
  ...(withTscBiome ? ["tsc + biome"] : []),
  ...(withCoverage ? ["coverage"] : []),
];
/** `lean`, `lean + coverage`, `lean + tsc + biome + coverage`, ... */
const label = extras.length ? `lean + ${extras.join(" + ")}` : "lean";

// Versions come from package-lock.lean.json (a pruned copy of
// package-lock.json; see scripts/write-lean-lock.mjs). Refuse a stale one
// rather than silently installing something CI does not test.
const problems = leanLockProblems();
if (problems.length) {
  console.error(
    `setup (lean): package-lock.lean.json is out of sync with package-lock.json:\n  ${problems.join("\n  ")}\nRegenerate it with: npm run setup:lean-lock`,
  );
  process.exit(1);
}
const leanLockText = fs.readFileSync(leanLockPath, "utf8");
const leanRootDeps = JSON.parse(leanLockText).packages[""].dependencies;
const packages = Object.fromEntries(
  [
    ...LEAN_BASE,
    ...(withTscBiome ? LEAN_TSC_BIOME : []),
    ...(withCoverage ? LEAN_COVERAGE : []),
  ].map((n) => [n, leanRootDeps[n]]),
);

const markerPath = path.join(repoRoot, ".defensegame-lean-install");

const libc = detectLibc();
// Older setups swapped package.json in place; a SIGKILL could leave the
// temporary manifest behind. Put the real one back.
const pkgPath = path.join(repoRoot, "package.json");
const pkgBackupPath = path.join(repoRoot, ".package.json.lean-backup");
if (fs.existsSync(pkgBackupPath)) {
  console.log(
    "setup (lean): restoring package.json left behind by an interrupted setup",
  );
  fs.writeFileSync(pkgPath, fs.readFileSync(pkgBackupPath, "utf8"));
  fs.rmSync(pkgBackupPath, { force: true });
}

/**
 * npm runs in a staging directory with its own package.json and the lean
 * lock, so package.json / package-lock.json are never touched (a killed
 * setup leaves git clean) and npm never sees the full manifest.
 */
const stageDir = path.join(repoRoot, ".lean-install");
const stageNm = path.join(stageDir, "node_modules");
if (fs.existsSync(stageDir)) {
  console.log("setup (lean): discarding a half-finished earlier setup");
  fs.rmSync(stageDir, { recursive: true, force: true });
}

const npmArgs = [
  "install",
  "--ignore-scripts",
  "--no-audit",
  "--no-fund",
  "--no-save",
  "--no-update-notifier",
  // Fewer tarballs in flight at once: measured ~270 -> ~180 MB peak RSS.
  "--maxsockets=2",
];
if (process.platform === "linux" && libc) {
  npmArgs.push(`--libc=${libc === "musl" ? "musl" : "glibc"}`);
}
console.log(
  `setup (${label}): installing ${Object.entries(packages)
    .map(([n, v]) => `${n}@${v}`)
    .join(", ")} from package-lock.lean.json` +
    (libc ? ` (libc=${libc} bindings only)` : ""),
);

// Lean = has the lean toolchain and none of the heavy full-install
// packages (a polluted tree with a stale marker is rebuilt, not kept).
// Coverage is optional-lean: it is small, so it never forces a rebuild.
const leanAlready =
  installed("vite") &&
  installed("vitest") &&
  !installed("webpack") &&
  !installed("playwright") &&
  !installed("@playwright/test") &&
  !installed("knip") &&
  !installed("phaser/src");
// Extras top up the existing tree; without them, a plain setup resets it.
const keepTree = extras.length > 0 && leanAlready;
if (fs.existsSync(destNm) && !keepTree) {
  console.log("setup (lean): replacing existing node_modules");
  fs.rmSync(destNm, { recursive: true, force: true });
} else if (keepTree) {
  console.log(
    `setup (${label}): keeping the existing lean node_modules (extras: ${extras.join(" + ")})`,
  );
}

/**
 * npm reads every cached tarball into memory at once (it extracts the whole
 * tree in parallel), so one install of all ~70 packages peaks far higher
 * than a few small ones. Add the big direct dependencies a few at a time;
 * each step is an `npm install` of the growing manifest against the lean
 * lock (no resolve, nothing re-downloaded). Already-installed packages go
 * into the first step so a re-run is a single no-op install.
 */
const BATCHES = [
  ["vite"],
  ["@types/node"],
  ["vitest", "jsdom"],
  ["@napi-rs/canvas"],
  ["typescript"],
  ["@biomejs/biome"],
  ["@vitest/coverage-v8"],
];
function installedVersion(name) {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(destNm, name, "package.json"), "utf8"),
    ).version;
  } catch {
    return undefined;
  }
}
const present = keepTree
  ? Object.keys(packages).filter((n) => installedVersion(n) === packages[n])
  : [];
const steps = [];
let cumulative = [...present];
for (const batch of BATCHES) {
  const missing = batch.filter((n) => n in packages && !cumulative.includes(n));
  if (!missing.length) continue;
  cumulative = [...cumulative, ...missing];
  steps.push(cumulative);
}
// Nothing missing: one install of the full set still repairs/prunes deps.
if (!steps.length) steps.push(Object.keys(packages));

function writeStageManifest(names) {
  fs.writeFileSync(
    path.join(stageDir, "package.json"),
    `${JSON.stringify(
      {
        name: "defensegame",
        private: true,
        type: "module",
        dependencies: Object.fromEntries(names.map((n) => [n, packages[n]])),
      },
      null,
      2,
    )}\n`,
  );
}

fs.mkdirSync(stageDir, { recursive: true });
let npmStatus = 0;
try {
  fs.writeFileSync(path.join(stageDir, "package-lock.json"), leanLockText);
  fs.copyFileSync(path.join(repoRoot, ".npmrc"), path.join(stageDir, ".npmrc"));
  if (keepTree) fs.renameSync(destNm, stageNm);
  for (const [i, names] of steps.entries()) {
    if (steps.length > 1) {
      console.log(
        `setup (${label}): npm install step ${i + 1}/${steps.length}: ${names.join(" ")}`,
      );
    }
    writeStageManifest(names);
    const res = spawnSync("npm", npmArgs, {
      cwd: stageDir,
      stdio: "inherit",
      env: {
        ...process.env,
        DEFENSEGAME_LEAN_INSTALL: "1",
        // Do not inherit a VM's CI=true into a full-tree reconcile.
        DEFENSEGAME_FULL_INSTALL: "",
        // A small heap cap makes npm collect garbage instead of growing.
        // A caller's own --max-old-space-size comes later and wins.
        NODE_OPTIONS:
          `--max-old-space-size=160 ${process.env.NODE_OPTIONS ?? ""}`.trim(),
      },
    });
    npmStatus = res.status ?? 1;
    if (npmStatus !== 0) break;
  }
} finally {
  if (fs.existsSync(stageNm) && !fs.existsSync(destNm)) {
    fs.renameSync(stageNm, destNm);
  }
  fs.rmSync(stageDir, { recursive: true, force: true });
}
if (npmStatus !== 0) {
  console.error(`setup (${label}): npm install failed (exit ${npmStatus})`);
  process.exit(npmStatus);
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

const marker = [
  "lean",
  ...(withTscBiome ? ["tsc", "biome"] : []),
  ...(withCoverage ? ["coverage"] : []),
].join("+");
fs.writeFileSync(markerPath, `${marker}\n`);

const size = spawnSync("du", ["-sh", destNm], { encoding: "utf8" });
const rule = "=".repeat(64);
const tools =
  (withTscBiome
    ? "   npx tsc -b --noEmit    npx biome check --error-on-warnings <files>\n" +
      "   (lean tsc has no Phaser typings; Phaser type errors are expected)\n"
    : "   (no tsc/biome in this tree: add --with-tsc-biome)\n") +
  (withCoverage
    ? "   npm run test:coverage  # CI's gate (vitest.config.ts thresholds), not npm test\n"
    : "   (no coverage in this tree: add --with-coverage for CI's gate)\n");
const fullInstallOnly = [
  "Playwright",
  "knip",
  ...(withCoverage ? [] : ["coverage"]),
  "build:phaser",
].join(", ");
console.log(
  `\n${rule}\n` +
    ` setup (${label}): done. node_modules is ${size.stdout.split("\t")[0].trim() || "ready"}.\n\n` +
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
    ` ${fullInstallOnly} need the full install.\n` +
    `${rule}`,
);
