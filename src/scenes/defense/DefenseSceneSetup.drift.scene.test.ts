import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

/** Drift learned: enemies are scenery, so the hero walks through them. */
function driftSave(base: SaveGame): SaveGame {
  // Station III opens at twelve vigils spent globally: the Kairos early rows pay
  // it, then Drift is the one pick-one node off that row.
  return {
    ...base,
    talents: {
      ranks: {
        slowglass: 2,
        echo_step: 2,
        sand: 2,
        sandglass: 2,
        de_sync: 3,
        borrowed_hour: 1,
        drift: 1,
      },
      earned: 99,
    },
  };
}

describe("DefenseSceneSetup drift (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(7);
    boot = await bootToTown({ save: driftSave });
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("turns the player-enemy collider off once Drift is learned", () => {
    const player = defense.run.player.sprite;
    type Collider = { active: boolean; object1: unknown; object2: unknown };
    const colliders = defense.physics.world.colliders.getActive() as Collider[];
    const touching = colliders.filter(
      (c) => c.object1 === player || c.object2 === player,
    );
    expect(touching.length).toBeGreaterThan(0);
    expect(touching.some((c) => c.active === false)).toBe(true);
  });
});
