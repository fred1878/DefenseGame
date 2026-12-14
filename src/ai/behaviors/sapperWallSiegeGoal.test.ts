import { describe, expect, it } from "vitest";
import { DEFENSE_MAP } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import { createEnemyNav } from "../brainShared";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  createNavBreach,
  resolveEnemyBreachInfo,
} from "../../structures/breach";
import type { BreachConfig } from "../../structures/structureTypes";
import { resolveSapperWallSiegeGoal } from "./sapperWallSiegeGoal";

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

describe("resolveSapperWallSiegeGoal", () => {
  const grid = buildNavGrid([], DEFENSE_MAP.cellSize);

  it("returns the wall goal for non-sappers", () => {
    const nav = createEnemyNav();
    const enemy = mockEnemyInstance({ behavior: "wallSiege", defId: "grunt" });
    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -100,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: { x: 0, y: 50, w: 32, h: 32 } }],
      [],
    );
    expect(out).toEqual({ goalX: 0, goalY: -100, sapperTurretPick: null });
  });

  it("keeps steering to a committed turret between replans", () => {
    const nav = createEnemyNav();
    nav.replanMs = 500;
    nav.path = [{ x: 0, y: 0 }];
    nav.breach = { uid: "t", breakId: 1 };
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });
    const rect = { x: 200, y: 0, w: 32, h: 32 };
    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -100,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect }],
      [],
    );
    expect(out.sapperTurretPick?.uid).toBe("t");
    expect(out.goalX).toBe(184);
    expect(out.goalY).toBe(0);
  });

  it("picks a turret when a replan is due and its path beats the wall", () => {
    const turretRect = { x: 0, y: 50, w: 32, h: 32 };
    const breachGrid = buildNavGrid([], 16, 18, undefined, [turretRect]);
    breachGrid.breach = createNavBreach({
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
    const nav = createEnemyNav();
    nav.replanMs = 0;
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });
    enemy.sprite.x = 0;
    enemy.sprite.y = 200;
    const out = resolveSapperWallSiegeGoal(
      nav,
      breachGrid,
      enemy,
      0,
      200,
      0,
      -500,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );
    expect(out.sapperTurretPick?.uid).toBe("t");
    expect(out.goalY).toBeLessThan(200);
  });

  it("clears a stale sapper-chosen breach when the wall path wins", () => {
    const rock = { x: 80, y: 0, w: 64, h: 160 };
    const turretRect = { x: 200, y: 0, w: 32, h: 32 };
    const breachGrid = buildNavGrid([rock], 16, 18, undefined, [turretRect]);
    breachGrid.breach = createNavBreach({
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
    const nav = createEnemyNav();
    nav.replanMs = 0;
    nav.breach = { uid: "t", breakId: 1 };
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });
    const out = resolveSapperWallSiegeGoal(
      nav,
      breachGrid,
      enemy,
      0,
      0,
      0,
      -160,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );
    expect(out.sapperTurretPick).toBeNull();
    expect(nav.breach).toBeNull();
    expect(out.goalY).toBe(-160);
  });
});
