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
 * lands; compare on the same machine only.
 */
const enabled = process.env.PERF === "1";

/** Risen zombie body radius at the 2× baseline (`ALLY_BODY_RADIUS_WU`). */
const ZOMBIE_RADIUS_PX = 32;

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
): number {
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
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) harness.step(16);
    samples.push((performance.now() - t0) / frames);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)]!;
}

describe.skipIf(!enabled)("tickDefenseEnemies perf", () => {
  it("reports median ms per frame", () => {
    const rows = [20, 60, 120].map((count) => ({
      enemies: count,
      msPerFrame: Number(msPerFrame(count, 120).toFixed(4)),
    }));
    process.stdout.write(
      `\nenemy-tick perf (ms/frame): ${JSON.stringify(rows)}\n`,
    );
    for (const r of rows) expect(r.msPerFrame).toBeGreaterThan(0);
  }, 300_000);

  // A shipped map stands 17 solid blockers (8 rocks, 9 palisades) and the
  // settle tests every enemy against each of them, so the plain rows measure
  // less work than a real night does.
  it("reports the cost of a map's solid blockers (120 enemies, 17 blockers)", () => {
    const plain = Number(msPerFrame(120, 120).toFixed(4));
    const blocked = Number(
      msPerFrame(120, 120, 0, undefined, sealedStructureRects(17)).toFixed(4),
    );
    process.stdout.write(
      `\nenemy-tick perf vs map blockers (ms/frame, 120 enemies): ${JSON.stringify({ plain, blocked17: blocked })}\n`,
    );
    expect(blocked).toBeGreaterThan(0);
  }, 300_000);

  // An enemy holds melee range from a zombie it targets (measured: the closest
  // body stayed ~10 px clear), so this measures the blocker and path-peer work
  // a standing wall adds, not a crowd shoving bodies into it.
  it("reports the cost of a crowd beside a zombie wall (120 enemies)", () => {
    const plain = Number(msPerFrame(120, 120).toFixed(4));
    const walled = Number(
      msPerFrame(120, 120, 0, zombieWall(13, 0)).toFixed(4),
    );
    process.stdout.write(
      `\nenemy-tick perf vs zombie wall (ms/frame, 120 enemies): ${JSON.stringify({ plain, walled13: walled })}\n`,
    );
    expect(walled).toBeGreaterThan(0);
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
      const t0 = performance.now();
      for (let i = 0; i < 120; i++) step();
      samples.push((performance.now() - t0) / 120);
    }
    samples.sort((a, b) => a - b);
    const msPerFrame = Number(samples[2]!.toFixed(4));
    process.stdout.write(
      `\nfree-spot search perf (ms/frame, 120 bodies at a zombie wall on the edge): ${JSON.stringify({ msPerFrame })}\n`,
    );
    expect(msPerFrame).toBeGreaterThan(0);
  }, 300_000);

  it("reports the cost of breach pathing with a sealed field (113 enemies, 20 structures)", () => {
    const plain = Number(msPerFrame(113, 120).toFixed(4));
    const sealed = Number(msPerFrame(113, 120, 20).toFixed(4));
    process.stdout.write(
      `\nbreach perf (ms/frame, 113 enemies): ${JSON.stringify({ plain, sealed20: sealed })}\n`,
    );
    expect(sealed).toBeGreaterThan(0);
  }, 300_000);
});
