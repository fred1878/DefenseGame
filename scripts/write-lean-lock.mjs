#!/usr/bin/env node
/**
 * Writes package-lock.lean.json: the subset of package-lock.json that
 * `npm run setup` installs (Vite, Vitest, jsdom, canvas, @types/node, plus
 * the TypeScript, Biome and coverage extras), at exactly the full lock's
 * versions. No phaser, Playwright, webpack or knip.
 *
 * Why: without a lockfile npm resolves every dependency from registry
 * packuments (multi-MB JSON documents for typescript, @types/node, vite...)
 * and that resolve is what pushed `npm run setup` past the RAM of small
 * VMs. With this lock npm only downloads tarballs.
 *
 *   npm run setup:lean-lock            # regenerate after changing package-lock.json
 *   node scripts/write-lean-lock.mjs --check   # CI: fail if it is stale
 *
 * The lock also records `libc` on the gnu/musl native bindings (the full
 * lock omits it), so `npm install --libc=glibc` downloads one Biome, one
 * canvas, one rolldown and one lightningcss binding instead of both.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isGnuName, isMuslName } from "./prune-native-optional.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const fullLockPath = path.join(repoRoot, "package-lock.json");
export const leanLockPath = path.join(repoRoot, "package-lock.lean.json");

/** Always installed by `npm run setup`. */
export const LEAN_BASE = [
  "vite",
  "vitest",
  "jsdom",
  "@napi-rs/canvas",
  "@types/node",
];
/** Installed by `--with-tsc-biome`. */
export const LEAN_TSC_BIOME = ["typescript", "@biomejs/biome"];
/** Installed by `--with-coverage`. */
export const LEAN_COVERAGE = ["@vitest/coverage-v8"];
const ALL = [...LEAN_BASE, ...LEAN_TSC_BIOME, ...LEAN_COVERAGE];

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

function lockedVersion(lock, name) {
  const version = lock.packages?.[`node_modules/${name}`]?.version;
  if (!version) throw new Error(`No locked version for ${name}`);
  return version;
}

/** gnu/musl bindings get the `libc` npm needs to skip the other one. */
function addLibc(lock) {
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (!key || !entry.os?.includes("linux")) continue;
    const name = key.slice(key.lastIndexOf("node_modules/") + 13);
    const base = name.includes("/") ? name.split("/")[1] : name;
    if (isMuslName(base)) entry.libc = ["musl"];
    else if (isGnuName(base)) entry.libc = ["glibc"];
  }
  return lock;
}

/** Builds the lean lock by pruning the full lock with npm (no resolve). */
function generate() {
  const full = readJson(fullLockPath);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "defensegame-lean-lock-"));
  try {
    fs.copyFileSync(fullLockPath, path.join(tmp, "package-lock.json"));
    fs.copyFileSync(path.join(repoRoot, ".npmrc"), path.join(tmp, ".npmrc"));
    fs.writeFileSync(
      path.join(tmp, "package.json"),
      `${JSON.stringify(
        {
          name: "defensegame",
          private: true,
          type: "module",
          dependencies: Object.fromEntries(
            ALL.map((n) => [n, lockedVersion(full, n)]),
          ),
        },
        null,
        2,
      )}\n`,
    );
    const res = spawnSync(
      "npm",
      [
        "install",
        "--package-lock-only",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
      ],
      {
        cwd: tmp,
        stdio: "inherit",
        env: { ...process.env, DEFENSEGAME_LEAN_INSTALL: "1" },
      },
    );
    if (res.status !== 0) process.exit(res.status ?? 1);
    return addLibc(readJson(path.join(tmp, "package-lock.json")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Offline check: every lean entry must match the full lock (same path,
 * version, integrity) and the root must list the lean set at locked
 * versions. Returns a list of problems (empty = in sync).
 */
export function leanLockProblems() {
  if (!fs.existsSync(leanLockPath)) return ["package-lock.lean.json missing"];
  const full = readJson(fullLockPath);
  const lean = readJson(leanLockPath);
  const problems = [];
  const rootDeps = lean.packages?.[""]?.dependencies ?? {};
  for (const name of ALL) {
    const want = lockedVersion(full, name);
    if (rootDeps[name] !== want) {
      problems.push(`${name}: lean ${rootDeps[name]} vs full ${want}`);
    }
  }
  for (const [key, entry] of Object.entries(lean.packages ?? {})) {
    if (!key) continue;
    const f = full.packages?.[key];
    if (!f) problems.push(`${key}: not in package-lock.json`);
    else if (f.version !== entry.version || f.integrity !== entry.integrity) {
      problems.push(`${key}: lean ${entry.version} vs full ${f.version}`);
    }
    if (/^node_modules\/phaser(\/|$)/.test(key)) {
      problems.push(`${key}: the lean lock must not install phaser`);
    }
  }
  return problems;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.argv.includes("--check")) {
    const problems = leanLockProblems();
    if (problems.length) {
      console.error(
        `package-lock.lean.json is out of sync with package-lock.json:\n  ${problems.join("\n  ")}\nRun: npm run setup:lean-lock`,
      );
      process.exit(1);
    }
    console.log("package-lock.lean.json matches package-lock.json");
  } else {
    const lock = generate();
    fs.writeFileSync(leanLockPath, `${JSON.stringify(lock, null, 2)}\n`);
    console.log(
      `Wrote package-lock.lean.json (${Object.keys(lock.packages).length - 1} packages)`,
    );
  }
}
