import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { gearRuntime } from "../../gear/gearRuntimeState";
import { talentSceneHooks } from "../../talents/talentCombatScene";
import { containerScreenRect } from "../../ui/touch/touchButtonGeometry";
import { buildNavGrid } from "../../pathfinding/grid";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

/** A save with one palisade, so the night builds a structures combat host. */
function wallSave(base: SaveGame): SaveGame {
  const level = getStructuresConfig().types.palisade.levels[0]!;
  return {
    ...base,
    defense: {
      structures: [
        {
          uid: "wall",
          typeId: "palisade",
          tileX: 4,
          tileY: 14,
          level: 1,
          hp: level.hp,
        },
      ],
      layouts: [],
    },
  };
}

describe("DefenseSceneSetup hooks (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(41);
    boot = await bootToTown({ save: wallSave });
    defense = await startNightFromTown(boot.h, boot.town);
    defense.registry.set("e2eGodMode", true);
    defense.run.spawnPlanComplete = true;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("wires brittle apply and damage through the night hooks", () => {
    const player = defense.run.player;
    defense.spawnEnemyAt(
      player.sprite.x + 80,
      player.sprite.y,
      undefined,
      "grunt",
    );
    const enemy = defense.run.enemies[defense.run.enemies.length - 1]!;
    talentSceneHooks()?.applyBrittle?.(enemy.id, 10, 2000);
    expect(defense.run.enemySpellStatus.brittlePct(enemy.id)).toBe(10);
    expect(
      talentSceneHooks()?.brittleDamageTakenMult?.(enemy.id, "fire"),
    ).toBeCloseTo(1.1);
    expect(
      talentSceneHooks()?.brittleDamageTakenMult?.(enemy.id, "frost"),
    ).toBe(1);
  });

  it("banks a jackpot on a won coin flip", () => {
    defense.run.jackpotGold = 0;
    talentSceneHooks()!.coinFlip(false, 500);
    expect(defense.run.jackpotGold).toBe(500);
    talentSceneHooks()!.coinFlip(false, 0);
    expect(defense.run.jackpotGold).toBe(500);
  });

  it("spares an enemy outside the rebuke's reach", () => {
    const player = defense.run.player;
    defense.spawnEnemyAt(
      player.sprite.x + 700,
      player.sprite.y,
      undefined,
      "grunt",
      900,
    );
    const enemy = defense.run.enemies[defense.run.enemies.length - 1]!;
    const hp = enemy.damageable.hp;
    talentSceneHooks()?.rebuke?.(100, 10, 0, 4);
    expect(enemy.damageable.hp).toBe(hp);
  });

  it("spares an enemy behind a wall from the rebuke", () => {
    const player = defense.run.player;
    const autoAttack = defense.run.autoAttackEnabled;
    defense.run.autoAttackEnabled = false;
    try {
      defense.spawnEnemyAt(
        player.sprite.x + 80,
        player.sprite.y,
        undefined,
        "grunt",
        900,
      );
      const enemy = defense.run.enemies[defense.run.enemies.length - 1]!;
      boot.h.step(1);
      const px = player.sprite.x;
      const py = player.sprite.y;
      const grid = buildNavGrid(
        [{ x: px + 40, y: py, w: 24, h: 60 }],
        16,
        0,
        undefined,
        undefined,
        { minX: px - 200, minY: py - 200, maxX: px + 300, maxY: py + 200 },
      );
      const spy = vi.spyOn(defense, "getNavGrid").mockReturnValue(grid);
      try {
        const hp = enemy.damageable.hp;
        talentSceneHooks()?.rebuke?.(100, 10, 0, 100);
        expect(enemy.damageable.hp).toBe(hp);
      } finally {
        spy.mockRestore();
      }
    } finally {
      defense.run.autoAttackEnabled = autoAttack;
    }
  });

  it("ignores a gear hit on an enemy that is not in the night", () => {
    const host = gearRuntime.mechanics.effectHost!;
    expect(() => host.damageEnemy("ghost", 5, "fire")).not.toThrow();
  });

  it("drops a manual attack while the player cannot act", () => {
    const manual = vi.spyOn(defense.combat, "manualAttack");
    const rect = containerScreenRect(defense.attackButton);
    // A night that has ended takes no taps: `playerCanAct` is false.
    defense.run.nightEnded = true;
    boot.h.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
    expect(manual).not.toHaveBeenCalled();
    defense.run.nightEnded = false;
    boot.h.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
    expect(manual).toHaveBeenCalledTimes(1);
    manual.mockRestore();
  });

  it("ignores a structure hit on an id the night does not hold", () => {
    const structures = defense.run.structures as unknown as {
      combat: { hurt: (...args: unknown[]) => void };
    };
    expect(() =>
      structures.combat.hurt("ghost", 5, "fire", "blast", "keg"),
    ).not.toThrow();
  });

  it("reads no player position once the hero is gone", () => {
    const player = defense.run.player;
    defense.run.player = undefined as unknown as typeof player;
    expect(gearRuntime.mechanics.effectHost!.playerPosition()).toBeNull();
    defense.run.player = player;
    expect(gearRuntime.mechanics.effectHost!.playerPosition()).not.toBeNull();
  });
});
