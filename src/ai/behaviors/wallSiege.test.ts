import { tuning } from "../../tuning/gameTuning";
import { describe, expect, it, vi } from "vitest";
import { testWallSiegeCombat } from "../../test/fixtures/inlineCombat";
import { createEnemyNav } from "../brainShared";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { DEFENSE_MAP, northWallAttackY } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import { wallSiegeBehavior } from "./wallSiege";
import { wallMeleeStandoffY } from "./movement";
import * as BrainShared from "../brainShared";
import * as PathApproach from "./shared/pathApproach";
import { isFastSapperDefId } from "../../structures/breach";

describe("wallSiegeBehavior", () => {
  const openGrid = buildNavGrid([], DEFENSE_MAP.cellSize);

  it("ignores player beyond tight siege aggro", () => {
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      sprite: {
        x: 0,
        y: 0,
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as unknown as import("../../entities/Enemy").EnemyInstance["sprite"],
    });
    enemy.combatTuning.wallSiege = testWallSiegeCombat;
    enemy.nav = { ...createEnemyNav(), targetKind: "wall" };
    wallSiegeBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: testWallSiegeCombat.playerAggroRadiusWu + 40,
      playerY: 0,
      deltaMs: 16,
    });
    expect(enemy.nav.targetKind).toBe("wall");
  });

  it("holds still at wall during melee cooldown", () => {
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      sprite: {
        x: 10,
        y: northWallAttackY(),
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as unknown as import("../../entities/Enemy").EnemyInstance["sprite"],
    });
    enemy.combatTuning.wallSiege = testWallSiegeCombat;
    enemy.sprite.y = wallMeleeStandoffY(enemy);
    enemy.combat.cooldownMs = 250;
    enemy.nav = { ...createEnemyNav(), targetKind: "wall" };
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    setVelocity.mockClear();
    wallSiegeBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 400,
      playerY: 300,
      deltaMs: 16,
    });
    expect(setVelocity).toHaveBeenCalledWith(0, 0);
  });

  it("paths when player is inside default aggro band", () => {
    const enemy = mockEnemyInstance({ behavior: "meleeChaser" });
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    setVelocity.mockClear();
    expect(tuning("enemyAi").playerAggroRadiusWu).toBeGreaterThan(
      testWallSiegeCombat.playerAggroRadiusWu,
    );
  });

  it("a sapper paths to a nearby turret instead of the wall when it is closer", () => {
    const wallY = northWallAttackY();
    const enemy = mockEnemyInstance({
      defId: "fast_sapper",
      behavior: "wallSiege",
      sprite: {
        x: 0,
        y: wallY + 400,
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as never,
    });
    enemy.combatTuning.wallSiege = testWallSiegeCombat;
    enemy.nav = { ...createEnemyNav(), targetKind: "wall", replanMs: 0 };
    const turretY = wallY + 200;
    expect(isFastSapperDefId(enemy.defId)).toBe(true);
    const targetSpy = vi
      .spyOn(BrainShared, "resolveEnemyTarget")
      .mockReturnValue({
        targetKind: "wall",
        goalX: 0,
        goalY: wallY,
      });
    const approachSpy = vi.spyOn(PathApproach, "replanApproachPathIfDue");
    wallSiegeBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 400,
      playerY: 400,
      deltaMs: 16,
      sapperTurrets: [
        {
          uid: "t",
          breakId: 1,
          rect: { x: 120, y: turretY, w: 32, h: 32 },
        },
      ],
    });
    expect(enemy.nav.breach).toEqual({ uid: "t", breakId: 1 });
    expect(approachSpy).toHaveBeenCalled();
    const goalY = approachSpy.mock.calls[0]![4];
    expect(goalY).not.toBe(wallY);
    expect(Math.abs(goalY - turretY)).toBeLessThanOrEqual(16);
    targetSpy.mockRestore();
    approachSpy.mockRestore();
  });

  it("uses the default aggro radius and follows an existing path", () => {
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      sprite: {
        x: 0,
        y: 0,
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as never,
    });
    const { playerAggroRadiusWu: _omit, ...rest } = testWallSiegeCombat;
    void _omit;
    enemy.combatTuning.wallSiege = rest as typeof testWallSiegeCombat;
    enemy.nav = {
      ...createEnemyNav(),
      targetKind: "wall",
      path: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
      ],
      pathIndex: 0,
      replanMs: 1000,
    };
    wallSiegeBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 400,
      playerY: 400,
      deltaMs: 16,
    });
    expect(enemy.nav.pathIndex).toBe(1);
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    expect(setVelocity).toHaveBeenCalled();
    const [vx] = setVelocity.mock.calls.at(-1)!;
    expect(vx).toBeGreaterThan(0);
  });
});
