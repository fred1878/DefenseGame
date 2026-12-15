#!/usr/bin/env node
/**
 * Test-isolation check.
 *
 * The `shared` Vitest project runs with `isolate: false`, so module state can
 * survive from one test file to the next in the same worker. Run that project
 * in one worker with files and tests shuffled under fixed seeds: a test file
 * that leaves shared state behind fails when a different seed puts it before
 * the file that reads that state.
 *
 *   npm run test:isolation
 *
 * Slow enough for the twice-daily quality workflow, not the PR gate.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITEST = path.join(ROOT, "node_modules", ".bin", "vitest");
const SEEDS = [4242, 1, 2];

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(VITEST)) {
  fail("test isolation: vitest is not installed (run `npm run setup`)");
}

for (const seed of SEEDS) {
  process.stdout.write(
    `test isolation: shared project, one worker, shuffle seed ${seed}\n`,
  );
  const run = spawnSync(
    VITEST,
    [
      "run",
      "--project",
      "shared",
      "--no-file-parallelism",
      "--maxWorkers=1",
      "--sequence.shuffle",
      `--sequence.seed=${seed}`,
      "--reporter=dot",
    ],
    { cwd: ROOT, stdio: "inherit", timeout: 300_000, env: process.env },
  );
  if (run.error?.code === "ETIMEDOUT") {
    fail(`test isolation: seed ${seed} did not finish in 5 minutes`);
  }
  if (run.status !== 0) {
    fail(
      `test isolation: seed ${seed} failed; rerun with --sequence.seed=${seed}`,
    );
  }
}
process.stdout.write("test isolation: all shuffled runs passed.\n");
