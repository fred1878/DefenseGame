import { describe, expect, it } from "vitest";
import { buildNavGrid } from "../pathfinding/grid";
import { createEnemyNav, sapperTurretGoalIfShorterPath } from "./brainShared";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import { createNavBreach, resolveEnemyBreachInfo } from "../structures/breach";
import type { BreachConfig } from "../structures/structureTypes";
import {
  getSapperPathPickMetrics,
  resetSapperPathPickMetrics,
} from "./sapperPathPickMetrics";

/**
 * Opt-in: `npm run perf:sapper-path` (PERF=1). Reports how many living turrets
 * each sapper path-pick evaluates (one A* per turret plus the wall).
 */
const enabled = process.env.PERF === "1";

const BREACH_CFG: BreachConfig = {
  defaultDetourCells: 30,
  detourScale: 1,
  referenceHp: 120,
  hysteresis: 0.75,
  committedDiscount: 0.5,
  maxDetourCells: 200,
  structureDmgMul: 3,
  stallBreachMs: 1500,
  sapperTurretPathMarginCells: 4,
};

function sapperBreachInfo() {
  return resolveEnemyBreachInfo(
    { detourCells: 4, wallDamage: 10, cycleMs: 1000 },
    BREACH_CFG,
  );
}

function gridWithTurrets(count: number) {
  const turrets = Array.from({ length: count }, (_, i) => ({
    x: -200 + (i % 8) * 48,
    y: 80 + Math.floor(i / 8) * 48,
    w: 32,
    h: 32,
  }));
  const grid = buildNavGrid([], 16, 18, undefined, turrets);
  grid.breach = createNavBreach({
    cfg: BREACH_CFG,
    structures: turrets.map((_, i) => ({
      uid: `t${i}`,
      alive: true,
      hp: 90,
      hpMax: 90,
      typeId: "arrow_turret" as const,
    })),
    attackersDps: () => Array.from({ length: count }, () => 0),
    infoFor: sapperBreachInfo,
  });
  return { grid, turrets };
}

describe("sapper path-pick profiling", () => {
  it.skipIf(!enabled)("prints turret evals per pick", () => {
    resetSapperPathPickMetrics();
    const sappers = 24;
    const turretCounts = [4, 12, 24] as const;
    const rows: Record<string, number> = {};

    for (const n of turretCounts) {
      const { grid, turrets } = gridWithTurrets(n);
      const targets = turrets.map((r, i) => ({
        uid: `t${i}`,
        breakId: i + 1,
        rect: r,
      }));
      for (let s = 0; s < sappers; s++) {
        const nav = createEnemyNav();
        const enemy = mockEnemyInstance({
          defId: "fast_sapper",
          behavior: "wallSiege",
        });
        enemy.sprite.x = -100 + s * 12;
        enemy.sprite.y = 400;
        sapperTurretGoalIfShorterPath(
          nav,
          grid,
          enemy,
          enemy.sprite.x,
          enemy.sprite.y,
          0,
          -500,
          targets,
        );
      }
      const m = getSapperPathPickMetrics();
      rows[`turrets_${n}_evals_per_pick`] = Number(
        (m.turretEvals / m.picks).toFixed(2),
      );
      resetSapperPathPickMetrics();
    }

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify({
        suite: "sapperPathPick",
        sappersPerRow: sappers,
        ...rows,
        note: "evals_per_pick ≈ living turret count; cap candidates if sustained >12",
      }),
    );
    expect(rows.turrets_24_evals_per_pick).toBe(24);
  });

  it("records one eval per turret per pick", () => {
    resetSapperPathPickMetrics();
    const { grid, turrets } = gridWithTurrets(3);
    const targets = turrets.map((r, i) => ({
      uid: `t${i}`,
      breakId: i + 1,
      rect: r,
    }));
    const nav = createEnemyNav();
    const enemy = mockEnemyInstance({
      defId: "fast_sapper",
      behavior: "wallSiege",
    });
    sapperTurretGoalIfShorterPath(nav, grid, enemy, 0, 300, 0, -500, targets);
    const m = getSapperPathPickMetrics();
    expect(m.picks).toBe(1);
    expect(m.turretEvals).toBe(3);
  });
});
