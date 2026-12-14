#!/usr/bin/env node
/**
 * Prints sapper turret path-pick cost (A* evaluations per replan).
 * Same harness as src/ai/sapperPathPick.perf.test.ts.
 */
import { spawnSync } from "node:child_process";

const r = spawnSync(
  "npm",
  ["run", "perf:sapper-path"],
  { stdio: "inherit", env: { ...process.env, PERF: "1" } },
);
process.exit(r.status ?? 1);