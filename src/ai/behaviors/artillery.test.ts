import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP, northWallAttackY } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import { createEnemyNav } from "../brainShared";
import * as BrainShared from "../brainShared";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { createStructureCastState } from "../../entities/enemyRanged/types";
import { artilleryBehavior } from "./artillery";

function mockArtillery(x: number, y: number) {
  return mockEnemyInstance({
    id: "a",
    defId: "artillery",
    behavior: "artillery",
    speedWu: 34,
    textureKey: "enemy_artillery",
    sprite: {
      x,
      y,
      setVelocity: vi.fn(),
      scene: { registry: { get: () => undefined } },
    } as never,
    nav: { ...createEnemyNav(), targetKind: "player" },
    artillery: createStructureCastState(),
  });
}

describe("artilleryBehavior", () => {
  const openGrid = buildNavGrid([], DEFENSE_MAP.cellSize);

  it("holds its band at preferred range from the wall", () => {
    // The gun out-ranges the player aggro radius, so a far player is ignored
    // and the wall is the target: it stops once the wall sits in its band.
    const enemy = mockArtillery(0, 0);
    const gun = enemy.combatTuning.artillery!;
    const inBand = (gun.preferredRangeWu + gun.attackTriggerRangeWu) / 2;
    enemy.sprite.y =
      northWallAttackY({ get: () => undefined } as never) + inBand;
    artilleryBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 900,
      playerY: 0,
      deltaMs: 16,
    });
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    expect(setVelocity).toHaveBeenCalledWith(0, 0);
  });

  it("holds the same band against the wall objective", () => {
    const enemy = mockArtillery(0, 0);
    const gun = enemy.combatTuning.artillery!;
    const inBand = (gun.preferredRangeWu + gun.attackTriggerRangeWu) / 2;
    const wallY = northWallAttackY({ get: () => undefined } as never);
    enemy.sprite.y = wallY + inBand;
    const spy = vi.spyOn(BrainShared, "resolveEnemyTarget").mockReturnValue({
      targetKind: "wall",
      goalX: 0,
      goalY: 0,
    });
    artilleryBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 900,
      playerY: 0,
      deltaMs: 16,
    });
    spy.mockRestore();
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    expect(setVelocity).toHaveBeenCalledWith(0, 0);
  });

  it("walks the planned path when the row has no gun kit", () => {
    const enemy = mockArtillery(0, 0);
    delete enemy.combatTuning.artillery;
    artilleryBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 600,
      playerY: 0,
      deltaMs: 16,
    });
    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("backs away when the player closes inside preferred range", () => {
    // Close enough to aggro the gun (the test aggro radius is smaller than its
    // preferred range) and inside the band, so it retreats from the player.
    const enemy = mockArtillery(0, 0);
    artilleryBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 150,
      playerY: 0,
      deltaMs: 16,
    });
    const calls = (enemy.sprite.setVelocity as ReturnType<typeof vi.fn>).mock
      .calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]![0]).toBeLessThan(0);
  });
});
