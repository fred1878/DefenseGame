import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP, northWallAttackY } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import { createEnemyNav } from "../brainShared";
import * as BrainShared from "../brainShared";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { createStructureCastState } from "../../entities/enemyRanged/types";
import { casterBehavior } from "./caster";

function mockCaster(x: number, y: number) {
  return mockEnemyInstance({
    id: "c",
    defId: "caster",
    behavior: "caster",
    speedWu: 44,
    textureKey: "enemy_caster",
    sprite: {
      x,
      y,
      setVelocity: vi.fn(),
      scene: { registry: { get: () => undefined } },
    } as never,
    nav: { ...createEnemyNav(), targetKind: "player" },
    caster: createStructureCastState(),
  });
}

describe("casterBehavior", () => {
  const openGrid = buildNavGrid([], DEFENSE_MAP.cellSize);

  it("holds position in the attack band at preferred range", () => {
    const enemy = mockCaster(0, 0);
    const spell = enemy.combatTuning.caster!;
    const inBand = (spell.preferredRangeWu + spell.attackTriggerRangeWu) / 2;
    casterBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: inBand,
      playerY: 0,
      deltaMs: 16,
    });
    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    expect(setVelocity).toHaveBeenCalledWith(0, 0);
  });

  it("holds the same band against the wall objective", () => {
    const enemy = mockCaster(0, 0);
    const spell = enemy.combatTuning.caster!;
    const inBand = (spell.preferredRangeWu + spell.attackTriggerRangeWu) / 2;
    const wallY = northWallAttackY({ get: () => undefined } as never);
    enemy.sprite.y = wallY + inBand;
    const spy = vi.spyOn(BrainShared, "resolveEnemyTarget").mockReturnValue({
      targetKind: "wall",
      goalX: 0,
      goalY: 0,
    });
    casterBehavior({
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

  it("walks the planned path when the row has no spell kit", () => {
    const enemy = mockCaster(0, 0);
    delete enemy.combatTuning.caster;
    casterBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: 600,
      playerY: 0,
      deltaMs: 16,
    });
    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("backs away when the player is inside preferred range", () => {
    const enemy = mockCaster(0, 0);
    const spell = enemy.combatTuning.caster!;
    casterBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid,
      playerX: spell.preferredRangeWu - 40,
      playerY: 0,
      deltaMs: 16,
    });
    const calls = (enemy.sprite.setVelocity as ReturnType<typeof vi.fn>).mock
      .calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]![0]).toBeLessThan(0);
  });
});
