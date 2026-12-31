import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * `sim-fights fit` is the entry point of the workflow's refit step, and
 * `sim.yml` relies on it exiting non-zero so the commit step never runs: a fit
 * that leaves `offenceWeight` on 0 prices no damage. The fixture is two real
 * saved fights repeated three times each — a wall loss on night 17 and a player
 * loss on night 18 — so both the whole-campaign fit and the per-regime split
 * run offence to the bottom of its grid.
 */
const root = process.cwd();
const fixture = path.join(root, "src/test/fixtures/refit-guard");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "refit-guard-"));

type Model = { offenceWeight: number };
type FitJson = {
  model?: Model;
  shift?: { before: number; after: number };
  before?: { model: Model };
  after?: { model: Model };
};

/**
 * Run `sim-fights fit` with one `--fix` pin, the way the workflow does.
 * `perRegime` adds `--per-regime`, which fits one model on each side of the
 * regime shift and writes `before` / `after` instead of a single `model`.
 */
function runFit(fix: string, perRegime = false) {
  const name = `${fix.replaceAll(/[=,]/g, "-")}${perRegime ? "-per-regime" : ""}`;
  const out = path.join(outDir, `${name}.json`);
  const run = spawnSync(
    process.execPath,
    [
      "scripts/sim-fights.mjs",
      "fit",
      fixture,
      "--min-night",
      "13",
      "--fix",
      fix,
      "--out",
      out,
      ...(perRegime ? ["--per-regime"] : []),
    ],
    { cwd: root, encoding: "utf8" },
  );
  const json = fs.existsSync(out)
    ? (JSON.parse(fs.readFileSync(out, "utf8")) as FitJson)
    : null;
  return { status: run.status, stderr: run.stderr, json };
}

afterAll(() => fs.rmSync(outDir, { recursive: true, force: true }));

// Each test spawns a real fit; a busy CI runner can take longer than 5 s.
const FIT_TIMEOUT_MS = 30_000;
const GUARD =
  "refit is not shippable: offenceWeight=0 (the bottom of its grid)";

describe("sim-fights fit guard", { timeout: FIT_TIMEOUT_MS }, () => {
  it("fails the step when the fit lands offenceWeight on 0", () => {
    const run = runFit("crowdControl=0");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(GUARD);
    // The fit is still written, so the log above can be read.
    expect(run.json?.model?.offenceWeight).toBe(0);
  });

  it("fits around a non-zero pinned weight and exits zero", () => {
    const run = runFit("crowdControl=0,offenceWeight=1.3");
    expect(run.status).toBe(0);
    expect(run.stderr).not.toContain("refit is not shippable");
    expect(run.json?.model?.offenceWeight).toBe(1.3);
  });

  it("still fails a pinned 0, which prices no damage either", () => {
    const run = runFit("crowdControl=0,offenceWeight=0");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(GUARD);
    expect(run.json?.model?.offenceWeight).toBe(0);
  });
});

describe("sim-fights fit --per-regime guard", {
  timeout: FIT_TIMEOUT_MS,
}, () => {
  it("fails the step when either regime lands offenceWeight on 0", () => {
    const run = runFit("crowdControl=0", true);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(GUARD);
    // The split is written, with both sides fitted to the bottom of the grid.
    expect(run.json?.shift).toMatchObject({ before: 17, after: 18 });
    expect(run.json?.before?.model.offenceWeight).toBe(0);
    expect(run.json?.after?.model.offenceWeight).toBe(0);
  });

  it("holds a non-zero pinned weight in both regimes and exits zero", () => {
    const run = runFit("crowdControl=0,offenceWeight=1.3", true);
    expect(run.status).toBe(0);
    expect(run.stderr).not.toContain("refit is not shippable");
    expect(run.json?.before?.model.offenceWeight).toBe(1.3);
    expect(run.json?.after?.model.offenceWeight).toBe(1.3);
  });
});
