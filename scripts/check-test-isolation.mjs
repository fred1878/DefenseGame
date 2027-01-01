#!/usr/bin/env node
/**
 * Test-isolation checks for the `shared` Vitest project (`isolate: false`).
 *
 * Shuffled run (`npm run test:isolation`): runs the shared project in one
 * worker with files and tests shuffled under fixed seeds 4242, 1 and 2 plus
 * one rotating seed (from GITHUB_RUN_ID, or ISOLATION_SEED / the clock
 * locally). A file that leaves module state behind fails when another order
 * puts it before the file that reads that state. `--seed <n>` runs only that
 * seed; the PR gate uses seed 4242.
 *
 * Repeat run (`npm run test:isolation:repeat`): runs the stateful key files in
 * one worker with every test repeated once (`--repeats 1`), so state that
 * survives a second run in the same process fails.
 *
 * Both runs are slow enough for the twice-daily quality workflow; one seed
 * runs in PR `verify`. A failure prints the failing tests and the file order
 * for that seed, with the command to reproduce it.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITEST = path.join(ROOT, "node_modules", ".bin", "vitest");
const ORDER_REPORTER = path.join(
  ROOT,
  "scripts",
  "isolation-order-reporter.mjs",
);
const FIXED_SEEDS = [4242, 1, 2];
const TIMEOUT_MS = 300_000;
/** Shared-project files that hold one-shot flags, caches or catalogs. */
const KEY_FILES = [
  "src/combat/rules/DamageSystem.test.ts",
  "src/core/data/DataStore.integration.test.ts",
  "src/core/data/DataStore.retry.test.ts",
  "src/core/runSeed.test.ts",
  "src/debug/branchCloseG6.test.ts",
  "src/debug/networkDebug.test.ts",
  "src/e2e/e2eMode.test.ts",
  "src/e2e/installE2EApi.test.ts",
  "src/gear/gearRuntime.test.ts",
  "src/gear/loot.test.ts",
  "src/scenes/defense/DefenseEnemySpawner.pool.test.ts",
  "src/scenes/defense/defenseSceneE2eHook.test.ts",
  "src/structures/placement.test.ts",
  "src/talents/talentCombat.test.ts",
  "src/ui/gearPanel/gearPanelState.test.ts",
  "src/ui/gearPanel/panelDispatch.test.ts",
];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv) {
  let onlySeed = null;
  let repeatKeyFiles = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--repeat-key-files") {
      repeatKeyFiles = true;
    } else if (arg === "--seed") {
      onlySeed = Number(argv[++i]);
    } else if (arg.startsWith("--seed=")) {
      onlySeed = Number(arg.slice("--seed=".length));
    } else {
      fail(`test isolation: unknown argument ${arg}`);
    }
  }
  if (onlySeed !== null && (!Number.isInteger(onlySeed) || onlySeed < 0)) {
    fail("test isolation: --seed needs a non-negative integer");
  }
  return { onlySeed, repeatKeyFiles };
}

/** One seed that changes per scheduled run, never colliding with fixed seeds. */
function rotatingSeed(taken) {
  const override = process.env.ISOLATION_SEED?.trim();
  if (override && /^\d+$/.test(override)) return Number(override);
  const raw = process.env.GITHUB_RUN_ID ?? String(Date.now());
  let hash = 2166136261;
  for (const ch of raw) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  let seed = 100_000 + (hash % 900_000);
  while (taken.includes(seed)) seed += 1;
  return seed;
}

function relativeName(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function collectFailures(report) {
  const files = report.testResults ?? [];
  const failedFiles = new Set(
    files.filter((file) => file.status === "failed").map((file) => file.name),
  );
  const failedSuites = [];
  const failedTests = [];
  for (const file of files) {
    if (failedFiles.has(file.name) && (file.message ?? "").trim()) {
      failedSuites.push({
        file: relativeName(file.name),
        message: file.message.split("\n")[0],
      });
    }
    for (const test of file.assertionResults ?? []) {
      if (test.status !== "failed") continue;
      failedTests.push({
        file: relativeName(file.name),
        title: test.fullName || test.title,
        message: (test.failureMessages?.[0] ?? "").split("\n")[0],
      });
    }
  }
  return { files, failedFiles, failedSuites, failedTests };
}

function printFailingItems(label, failedSuites, failedTests) {
  if (failedSuites.length > 0) {
    console.error(`test isolation: failed files (${label}):`);
    for (const suite of failedSuites) {
      console.error(`  - ${suite.file} — ${suite.message}`);
    }
  }
  if (failedTests.length > 0) {
    console.error(`test isolation: failed tests (${label}):`);
    for (const test of failedTests) {
      const suffix = test.message ? ` — ${test.message}` : "";
      console.error(`  - ${test.file} > ${test.title}${suffix}`);
    }
  }
}

function readFileOrder(orderPath, files) {
  if (orderPath && existsSync(orderPath)) {
    const order = readFileSync(orderPath, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => relativeName(line.trim()));
    if (order.length > 0) return order;
  }
  return [...files]
    .sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0))
    .map((file) => relativeName(file.name));
}

function printFileOrder(label, order, failedRelative) {
  if (order.length === 0) return;
  let lastFailed = order.length - 1;
  for (let i = order.length - 1; i >= 0; i--) {
    if (failedRelative.has(order[i])) {
      lastFailed = i;
      break;
    }
  }
  console.error(
    `test isolation: file order for ${label} (oldest first, through the last failing file):`,
  );
  for (let i = 0; i <= lastFailed; i++) {
    const marker = failedRelative.has(order[i]) ? "  <-- failed" : "";
    console.error(`  ${String(i + 1).padStart(3)}. ${order[i]}${marker}`);
  }
}

function printFailure(label, reportPath, orderPath) {
  if (!existsSync(reportPath)) return;
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, "utf8"));
  } catch {
    return;
  }
  const { files, failedFiles, failedSuites, failedTests } =
    collectFailures(report);
  printFailingItems(label, failedSuites, failedTests);
  const failedRelative = new Set([...failedFiles].map(relativeName));
  printFileOrder(label, readFileOrder(orderPath, files), failedRelative);
}

function runVitest(args, extraEnv = {}) {
  return spawnSync(VITEST, args, {
    cwd: ROOT,
    stdio: "inherit",
    timeout: TIMEOUT_MS,
    env: { ...process.env, ...extraEnv },
  });
}

function runSeed(seed, reportPath, orderPath) {
  process.stdout.write(
    `test isolation: shared project, one worker, shuffle seed ${seed}\n`,
  );
  const run = runVitest(
    [
      "run",
      "--project",
      "shared",
      "--no-file-parallelism",
      "--maxWorkers=1",
      "--sequence.shuffle",
      `--sequence.seed=${seed}`,
      "--reporter=dot",
      "--reporter=json",
      `--outputFile.json=${reportPath}`,
      `--reporter=${ORDER_REPORTER}`,
    ],
    { ISOLATION_ORDER_FILE: orderPath },
  );
  if (run.error?.code === "ETIMEDOUT") {
    console.error(`test isolation: seed ${seed} did not finish in 5 minutes`);
    return false;
  }
  if (run.status !== 0) {
    console.error(
      `test isolation: seed ${seed} failed; rerun with:\n  npx vitest run --project shared --no-file-parallelism --maxWorkers=1 --sequence.shuffle --sequence.seed=${seed}`,
    );
    printFailure(`seed ${seed}`, reportPath, orderPath);
    return false;
  }
  return true;
}

function runRepeatKeyFiles(reportPath, orderPath) {
  process.stdout.write(
    "test isolation: key files repeated in one worker (--repeats 1)\n",
  );
  const run = runVitest(
    [
      "run",
      "--project",
      "shared",
      "--no-file-parallelism",
      "--maxWorkers=1",
      "--repeats=1",
      "--reporter=dot",
      "--reporter=json",
      `--outputFile.json=${reportPath}`,
      `--reporter=${ORDER_REPORTER}`,
      ...KEY_FILES,
    ],
    { ISOLATION_ORDER_FILE: orderPath },
  );
  if (run.error?.code === "ETIMEDOUT") {
    console.error("test isolation: repeat run did not finish in 5 minutes");
    return false;
  }
  if (run.status !== 0) {
    console.error(
      `test isolation: repeat run failed; rerun with:\n  npx vitest run --project shared --no-file-parallelism --maxWorkers=1 --repeats=1 ${KEY_FILES.join(" ")}`,
    );
    printFailure("repeat key files", reportPath, orderPath);
    return false;
  }
  return true;
}

if (!existsSync(VITEST)) {
  fail("test isolation: vitest is not installed (run `npm run setup`)");
}

const { onlySeed, repeatKeyFiles } = parseArgs(process.argv.slice(2));
const tempDir = mkdtempSync(path.join(os.tmpdir(), "defensegame-isolation-"));
let ok = true;
try {
  if (repeatKeyFiles) {
    ok = runRepeatKeyFiles(
      path.join(tempDir, "repeat.json"),
      path.join(tempDir, "repeat-order.txt"),
    );
    if (ok) console.log("test isolation: key files passed when repeated.");
  } else {
    const seeds =
      onlySeed !== null
        ? [onlySeed]
        : [...FIXED_SEEDS, rotatingSeed(FIXED_SEEDS)];
    for (const seed of seeds) {
      ok = runSeed(
        seed,
        path.join(tempDir, `seed-${seed}.json`),
        path.join(tempDir, `seed-${seed}-order.txt`),
      );
      if (!ok) break;
    }
    if (ok) {
      console.log(
        `test isolation: all shuffled runs passed (seeds ${seeds.join(", ")}).`,
      );
    }
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
if (!ok) process.exit(1);
