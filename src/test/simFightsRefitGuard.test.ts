import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * `sim-fights fit` is the entry point of the workflow's refit step, and
 * `sim.yml` relies on it exiting non-zero so the commit step never runs: a fit
 * that leaves `offenceWeight` on 0 prices no damage. The fixture is one real
 * saved fight (a losing night-18 no-spend build) repeated three times, the
 * smallest sample whose free fit runs offence to the bottom of its grid.
 */
const root = process.cwd();
const fixture = path.join(root, "src/test/fixtures/refit-guard");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "refit-guard-"));

/** Run `sim-fights fit` with one `--fix` pin, the way the workflow does. */
function runFit(fix: string) {
  const out = path.join(outDir, `${fix.replaceAll("=", "-")}.json`);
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
    ],
    { cwd: root, encoding: "utf8" },
  );
  const result = fs.existsSync(out)
    ? (JSON.parse(fs.readFileSync(out, "utf8")) as {
        model: { offenceWeight: number };
      })
    : null;
  return { status: run.status, stderr: run.stderr, result };
}

afterAll(() => fs.rmSync(outDir, { recursive: true, force: true }));

describe("sim-fights fit guard", () => {
  it("fails the step when the fit lands offenceWeight on 0", () => {
    const run = runFit("crowdControl=0");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      "refit is not shippable: offenceWeight=0 (the bottom of its grid)",
    );
    // The fit is still written, so the log above can be read.
    expect(run.result?.model.offenceWeight).toBe(0);
  });

  it("fits around a non-zero pinned weight and exits zero", () => {
    const run = runFit("crowdControl=0,offenceWeight=1.3");
    expect(run.status).toBe(0);
    expect(run.stderr).not.toContain("refit is not shippable");
    expect(run.result?.model.offenceWeight).toBe(1.3);
  });

  it("still fails a pinned 0, which prices no damage either", () => {
    const run = runFit("crowdControl=0,offenceWeight=0");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      "refit is not shippable: offenceWeight=0 (the bottom of its grid)",
    );
    expect(run.result?.model.offenceWeight).toBe(0);
  });
});
