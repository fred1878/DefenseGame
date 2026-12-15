import { describe, expect, it } from "vitest";
import { DEFENSE_MAP, northWallAttackY } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import { createEnemyNav } from "../brainShared";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  createNavBreach,
  resolveEnemyBreachInfo,
} from "../../structures/breach";
import type { BreachConfig } from "../../structures/structureTypes";
import { wallSiegeBehavior } from "./wallSiege";
import { testWallSiegeCombat } from "../../test/fixtures/inlineCombat";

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

const sapperBreachInfo = () =>
  resolveEnemyBreachInfo(
    { detourCells: 4, wallDamage: 10, cycleMs: 1000 },
    BREACH_CFG,
  );

describe("wallSiege sapper scenario (multi-tick)", () => {
  it("commits to a turret then keeps it across replan intervals", () => {
    const wallY = northWallAttackY();
    const turretRect = { x: 120, y: wallY + 200, w: 32, h: 32 };
    const grid = buildNavGrid([], DEFENSE_MAP.cellSize, 18, undefined, [
      turretRect,
    ]);
    grid.breach = createNavBreach({
      cfg: BREACH_CFG,
      structures: [
        {
          uid: "t",
          alive: true,
          hp: 90,
          hpMax: 90,
          typeId: "arrow_turret",
        },
      ],
      attackersDps: () => [0],
      infoFor: sapperBreachInfo,
    });
    const enemy = mockEnemyInstance({
      defId: "fast_sapper",
      behavior: "wallSiege",
      sprite: {
        x: 0,
        y: wallY + 320,
        setVelocity: () => undefined,
        scene: { registry: { get: () => undefined } },
      } as never,
    });
    enemy.combatTuning.wallSiege = testWallSiegeCombat;
    const nav = {
      ...createEnemyNav(),
      targetKind: "wall" as const,
      replanMs: 0,
      path: [] as { x: number; y: number }[],
    };
    enemy.nav = nav;
    const turrets = [{ uid: "t", breakId: 1, rect: turretRect }];
    const ctxBase = {
      enemy,
      nav,
      grid,
      playerX: 900,
      playerY: 900,
      sapperTurrets: turrets,
    };

    wallSiegeBehavior({ ...ctxBase, deltaMs: 16 });
    expect(nav.breach?.uid).toBe("t");
    const firstGoalY =
      nav.path.length > 0 ? nav.path[nav.path.length - 1]!.y : wallY;

    nav.replanMs = 800;
    nav.path = [
      { x: enemy.sprite.x, y: enemy.sprite.y },
      { x: turretRect.x, y: turretRect.y },
    ];
    wallSiegeBehavior({ ...ctxBase, deltaMs: 16 });
    expect(nav.breach?.uid).toBe("t");
    expect(nav.replanMs).toBeLessThan(800);

    nav.replanMs = 0;
    wallSiegeBehavior({ ...ctxBase, deltaMs: 16 });
    expect(nav.breach?.uid).toBe("t");
    expect(firstGoalY).not.toBe(wallY);
  });
});
