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

function buffSave(base: SaveGame): SaveGame {
  return {
    ...base,
    nightBuffs: [{ buffId: "wall_hp_cap_-5pct", nightsLeft: 1 }],
  };
}

describe("DefenseSceneSetup night buffs (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(43);
    boot = await bootToTown({ save: buffSave });
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("starts the night at the buffed wall HP cap", () => {
    const max = defense.run.save.townWallHpMax;
    expect(defense.run.nightMods.wallHpMaxMul).toBeCloseTo(0.95);
    expect(defense.run.wallHp).toBe(Math.round(max * 0.95));
    expect(defense.run.wallHpStart).toBe(defense.run.wallHp);
    expect(defense.run.save.townWallHp).toBe(defense.run.wallHp);
  });
});
