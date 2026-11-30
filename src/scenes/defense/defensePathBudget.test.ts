import { describe, expect, it } from "vitest";
import { readPathStats, resetPathStats } from "../../pathfinding/pathStats";
import { createDefenseTickHarness } from "../../test/defenseTickHarness";

/**
 * Deterministic pathfinding budget. Wall-clock perf is opt-in (`npm run perf`)
 * and machine-relative; these counters are the same on every runner, so a
 * regression back to per-node allocation or per-frame replans fails in CI.
 *
 * The ceilings are roughly 4× today's numbers: they catch a pathological
 * change (the pre-rewrite crowd path was ~20× slower), not ordinary tuning
 * drift in `public/data`. Re-record them with the printout below when
 * pathfinding changes on purpose.
 */
const FRAMES = 300;
const WARMUP_FRAMES = 120;

/**
 * Today's numbers at 60 enemies (recorded 2026-11-30): ~1.9 finds and ~2,700
 * expansions per frame, ~1,400 expansions per find. Paths cross the whole field
 * with 60 peers excluded, so one search is expensive by nature; what matters is
 * how often it runs.
 */
const MAX_FINDS_PER_FRAME = 6;
const MAX_EXPANSIONS_PER_FRAME = 10_000;
const MAX_EXPANSIONS_PER_FIND = 5_000;

function measure(enemyCount: number) {
  const harness = createDefenseTickHarness(enemyCount, 3);
  for (let i = 0; i < WARMUP_FRAMES; i++) harness.step(16);
  resetPathStats();
  for (let i = 0; i < FRAMES; i++) harness.step(16);
  const stats = readPathStats();
  return {
    stats,
    findsPerFrame: stats.finds / FRAMES,
    expansionsPerFrame: stats.expansions / FRAMES,
    expansionsPerFind: stats.finds > 0 ? stats.expansions / stats.finds : 0,
  };
}

/**
 * Two 60-enemy measurements under coverage take ~5-6 s each on a 4-vCPU CI
 * runner, so give the counters room: the assertions below are on stats, not on
 * how long the tick takes.
 */
describe("defense pathfinding budget", { timeout: 60_000 }, () => {
  it("keeps replans and expansions per frame bounded at 60 enemies", () => {
    const m = measure(60);
    expect(
      m.findsPerFrame,
      `finds/frame ${m.findsPerFrame.toFixed(2)} (expansions ${m.stats.expansions})`,
    ).toBeLessThanOrEqual(MAX_FINDS_PER_FRAME);
    expect(
      m.expansionsPerFrame,
      `expansions/frame ${m.expansionsPerFrame.toFixed(1)}`,
    ).toBeLessThanOrEqual(MAX_EXPANSIONS_PER_FRAME);
  });

  it("keeps each search cheap on average", () => {
    const m = measure(60);
    expect(m.stats.finds).toBeGreaterThan(0);
    expect(
      m.expansionsPerFind,
      `expansions/find ${m.expansionsPerFind.toFixed(1)}`,
    ).toBeLessThanOrEqual(MAX_EXPANSIONS_PER_FIND);
  });
});
