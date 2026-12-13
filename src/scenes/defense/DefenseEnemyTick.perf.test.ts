import { describe, expect, it } from "vitest";
import {
  settleSolidBody,
  type SolidRect,
} from "../../entities/allyBodySeparation";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { defensePlayBoundsInset } from "../../entities/entityPhysics";
import type { EnemyAggroAlly } from "./DefenseEnemyTick";
import {
  createDefenseTickHarness,
  sealedStructureRects,
} from "../../test/defenseTickHarness";

/**
 * Enemy-loop cost per simulated frame. Opt-in: `npm run perf` (PERF=1).
 * Record the printed numbers in docs/TESTING.md when a perf-sensitive refactor
 * lands; compare on the same machine only. Each row prints the median frame and
 * the worst frame: a median hides the hitch that a map-shape change causes.
 */
const enabled = process.env.PERF === "1";

/** Risen zombie body radius at the 2× baseline (`ALLY_BODY_RADIUS_WU`). */
const ZOMBIE_RADIUS_PX = 32;

/** Median and worst of a set of per-frame timings, in ms. */
type FrameStats = { median: number; max: number };

function statsOf(samples: readonly number[]): FrameStats {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)]!,
    max: sorted[sorted.length - 1]!,
  };
}

/** Frame stats with 4 decimals, for the printed JSON. */
function rounded(stats: FrameStats): FrameStats {
  return {
    median: Number(stats.median.toFixed(4)),
    max: Number(stats.max.toFixed(4)),
  };
}

function medianOf(samples: readonly number[]): number {
  return statsOf(samples).median;
}

/** Run one frame and return its wall-clock cost in ms. */
function timedStep(run: (deltaMs: number) => void): number {
  const t0 = performance.now();
  run(16);
  return performance.now() - t0;
}

/** A line of standing zombies for enemies to settle against and path around. */
function zombieWall(count: number, y: number): EnemyAggroAlly[] {
  const firstX = -Math.floor(count / 2) * ZOMBIE_RADIUS_PX * 2;
  return Array.from({ length: count }, (_, i) => {
    const id = `z${i}`;
    const damageable: Damageable = {
      id,
      hp: 1e9,
      maxHp: 1e9,
      alive: true,
      team: "ally",
    };
    return {
      id,
      x: firstX + i * ZOMBIE_RADIUS_PX * 2,
      y,
      radius: ZOMBIE_RADIUS_PX,
      damageable,
    };
  });
}

function msPerFrame(
  count: number,
  frames: number,
  structures = 0,
  allies?: readonly EnemyAggroAlly[],
  obstacles?: readonly SolidRect[],
): FrameStats {
  const harness = createDefenseTickHarness(
    count,
    3,
    structures > 0 ? sealedStructureRects(structures) : undefined,
    allies,
    obstacles,
  );
  // Warm up so enemies have spread out, picked targets and JIT has settled.
  for (let i = 0; i < 120; i++) harness.step(16);
  const samples: number[] = [];
  for (let round = 0; round < 5; round++) {
    for (let i = 0; i < frames; i++) samples.push(timedStep(harness.step));
  }
  return statsOf(samples);
}

describe.skipIf(!enabled)("tickDefenseEnemies perf", () => {
  it("reports median and worst ms per frame", () => {
    const rows = [20, 60, 120].map((count) => ({
      enemies: count,
      ...rounded(msPerFrame(count, 120)),
    }));
    process.stdout.write(
      `\nenemy-tick perf (ms/frame): ${JSON.stringify(rows)}\n`,
    );
    for (const r of rows) expect(r.median).toBeGreaterThan(0);
  }, 300_000);

  // A shipped map stands 17 solid blockers (8 rocks, 9 palisades) and the
  // settle tests every enemy against each of them, so the plain rows measure
  // less work than a real night does.
  it("reports the cost of a map's solid blockers (120 enemies, 17 blockers)", () => {
    const plain = rounded(msPerFrame(120, 120));
    const blocked = rounded(
      msPerFrame(120, 120, 0, undefined, sealedStructureRects(17)),
    );
    process.stdout.write(
      `\nenemy-tick perf vs map blockers (ms/frame, 120 enemies): ${JSON.stringify({ plain, blocked17: blocked })}\n`,
    );
    expect(blocked.median).toBeGreaterThan(0);
  }, 300_000);

  // An enemy holds melee range from a zombie it targets (measured: the closest
  // body stayed ~10 px clear), so this measures the blocker and path-peer work
  // a standing wall adds, not a crowd shoving bodies into it.
  it("reports the cost of a crowd beside a zombie wall (120 enemies)", () => {
    const plain = rounded(msPerFrame(120, 120));
    const walled = rounded(msPerFrame(120, 120, 0, zombieWall(13, 0)));
    process.stdout.write(
      `\nenemy-tick perf vs zombie wall (ms/frame, 120 enemies): ${JSON.stringify({ plain, walled13: walled })}\n`,
    );
    expect(walled.median).toBeGreaterThan(0);
  }, 300_000);

  it("reports the free-spot search when a field edge crowds a zombie wall (120 bodies)", () => {
    const bounds = defensePlayBoundsInset(ZOMBIE_RADIUS_PX);
    // Two rows at the edge: the clamp puts every body back into a zombie, so
    // each settle runs the ring search instead of stopping at the push-out.
    const blockers = [
      ...zombieWall(15, bounds.maxY - ZOMBIE_RADIUS_PX),
      ...zombieWall(15, bounds.maxY - ZOMBIE_RADIUS_PX * 3),
    ];
    const bodies = Array.from({ length: 120 }, (_, i) => ({
      x: -400 + (i % 40) * 20,
      y: bounds.maxY + 8,
      radius: ZOMBIE_RADIUS_PX,
    }));
    const step = () => {
      for (const body of bodies) {
        body.y = bounds.maxY + 8;
        settleSolidBody(body, { bounds, blockers });
      }
    };
    for (let i = 0; i < 20; i++) step();
    const samples: number[] = [];
    for (let round = 0; round < 5; round++) {
      for (let i = 0; i < 120; i++) {
        const t0 = performance.now();
        step();
        samples.push(performance.now() - t0);
      }
    }
    const stats = rounded(statsOf(samples));
    process.stdout.write(
      `\nfree-spot search perf (ms/frame, 120 bodies at a zombie wall on the edge): ${JSON.stringify(stats)}\n`,
    );
    expect(stats.median).toBeGreaterThan(0);
  }, 300_000);

  it("reports the cost of breach pathing with a sealed field (113 enemies, 20 structures)", () => {
    const plain = rounded(msPerFrame(113, 120));
    const sealed = rounded(msPerFrame(113, 120, 20));
    process.stdout.write(
      `\nbreach perf (ms/frame, 113 enemies): ${JSON.stringify({ plain, sealed20: sealed })}\n`,
    );
    expect(sealed.median).toBeGreaterThan(0);
  }, 300_000);

  // A fortify row's palisades fall together, so nine structure cells open on
  // one frame and every enemy that was detouring has to replan through the new
  // hole. The worst frame around that event is what the player feels; a median
  // over the whole night hides it. Three fresh runs, because a single worst
  // frame also catches a GC pause.
  it("reports the worst frame when palisades fall (120 enemies, 17 structures)", () => {
    const runs: {
      before: FrameStats;
      destroy: number;
      after: readonly number[];
    }[] = [];
    for (let run = 0; run < 3; run++) {
      const rects = sealedStructureRects(17);
      const harness = createDefenseTickHarness(120, 3, rects);
      for (let i = 0; i < 120; i++) harness.step(16);
      const before: number[] = [];
      for (let i = 0; i < 60; i++) before.push(timedStep(harness.step));
      // The last nine rects are the second row: the palisade line.
      const t0 = performance.now();
      for (const st of harness.structures.slice(-9)) {
        st.hp = 0;
        st.alive = false;
      }
      harness.step(16);
      const destroy = performance.now() - t0;
      const after: number[] = [];
      for (let i = 0; i < 60; i++) after.push(timedStep(harness.step));
      runs.push({ before: statsOf(before), destroy, after });
    }
    const out = {
      beforeMedianMs: Number(
        medianOf(runs.map((r) => r.before.median)).toFixed(4),
      ),
      beforeWorstMs: Number(
        Math.max(...runs.map((r) => r.before.max)).toFixed(4),
      ),
      destroyFrameMs: Number(medianOf(runs.map((r) => r.destroy)).toFixed(4)),
      destroyWorstMs: Number(
        Math.max(...runs.map((r) => r.destroy)).toFixed(4),
      ),
      afterMedianMs: Number(
        medianOf(runs.map((r) => medianOf(r.after))).toFixed(4),
      ),
      afterWorstMs: Number(
        Math.max(...runs.map((r) => Math.max(...r.after))).toFixed(4),
      ),
    };
    process.stdout.write(
      `\npalisade-fall perf (ms/frame, 120 enemies, 17 structures, 9 fall): ${JSON.stringify(out)}\n`,
    );
    expect(out.afterMedianMs).toBeGreaterThan(0);
  }, 300_000);
});
