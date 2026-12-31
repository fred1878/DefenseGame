import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSave, setSave } from "../../core/registryKeys";
import type { DaySegment } from "../../core/save/saveTypes";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense } from "../../test/scene/sceneFlow";
import type { DefenseScene } from "../DefenseScene";
import { launchReverseSiegeDefense } from "../town/defenseLaunch";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

describe("DefenseSceneSetup reverse siege (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(19);
    boot = await bootToTown();
    const save = getSave(boot.town.registry);
    setSave(boot.town.registry, {
      ...save,
      night: 6,
      player: { ...save.player, hp: 1 },
      day: {
        segment: "afternoon",
        spent: ["morning"] as DaySegment[],
        activeRun: { activityId: "reverse_siege" },
      },
    });
    launchReverseSiegeDefense(boot.town, "reverse_siege");
    defense = await waitForDefense(boot.h);
  }, 60_000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("starts the street raid at full HP with no wall defenses", () => {
    expect(defense.run.reverseSiegeMode).toBe(true);
    expect(defense.run.save.player.hp).toBe(defense.run.save.player.hpMax);
    expect(defense.run.wallDefenses).toBeNull();
  });

  it("stops spawning once the street raid has ended", () => {
    const before = defense.run.enemies.length;
    defense.run.nightEnded = true;
    defense.spawnEnemyAt(0, 0, undefined, "grunt");
    expect(defense.run.enemies.length).toBe(before);
    defense.run.nightEnded = false;
  });
});
