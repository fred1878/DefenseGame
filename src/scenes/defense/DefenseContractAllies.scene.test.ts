import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

describe("Contract allies in a live night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(17);
    boot = await bootToTown({
      save: (save) => ({
        ...save,
        allies: [
          { allyId: "militia-captain", nightsLeft: 2 },
          { allyId: "snare-setter", nightsLeft: 2 },
        ],
      }),
    });
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  }, 60000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("spawns the contracted ally beside the hero and works the night", async () => {
    const living = defense.run.contractAllies.livingAllies();
    expect(living).toHaveLength(2);
    expect(living.map((ally) => ally.displayName)).toEqual([
      "Captain Thess",
      "Nell Wire",
    ]);
    expect(living[0]!.damageable.alive).toBe(true);
    await boot.h.stepUntil(
      () =>
        defense.run.enemies.some(
          (enemy) =>
            enemy.damageable.alive &&
            defense.run.enemySpellStatus.isSlowed(enemy.id),
        ),
      { maxFrames: 240 },
    );
    expect(
      defense.run.enemies.some((enemy) =>
        defense.run.enemySpellStatus.isSlowed(enemy.id),
      ),
    ).toBe(true);
    e2e.killAllEnemies();
    boot.h.step(10);
    expect(living[0]!.sprite.active).toBe(true);
  });
});
