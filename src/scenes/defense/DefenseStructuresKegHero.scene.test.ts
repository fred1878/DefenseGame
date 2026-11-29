import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

function kegSave(base: SaveGame): SaveGame {
  const l = getStructuresConfig().types.powder_keg.levels[0]!;
  return {
    ...base,
    defense: {
      structures: [
        {
          uid: "keg",
          typeId: "powder_keg",
          tileX: 4,
          tileY: 14,
          level: 1,
          hp: l.hp,
          charges: 1,
        },
      ],
      layouts: [],
    },
  };
}

describe("hero detonates a powder keg (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(9);
    boot = await bootToTown({ save: kegSave });
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    defense.run.spawnPlanComplete = true;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a melee swing at the keg blasts for 1.5x, a walking enemy would not", () => {
    const cfg = getStructuresConfig();
    const stats = cfg.types.powder_keg.levels[0]!;
    const mul = cfg.types.powder_keg.heroDetonateMul ?? 1;
    const keg = e2e.structureStates().find((s) => s.uid === "keg")!;
    // Victim inside the blast but outside the walk-by trigger distance.
    defense.spawnEnemyAt(keg.x + 72, keg.y, undefined, "grunt", 5000);
    const victim = defense.run.enemies[defense.run.enemies.length - 1]!;
    victim.sprite.body?.stop();
    const hp0 = victim.damageable.hp;
    // Hero stands left of the keg, swinging right.
    e2e.setPlayerPosition(keg.x - 44, keg.y);
    boot.h.step(1);
    expect(e2e.structureStates().find((s) => s.uid === "keg")?.alive).toBe(
      true,
    );
    e2e.tapMelee();
    boot.h.step(90);
    const after = e2e.structureStates().find((s) => s.uid === "keg")!;
    expect(after.alive).toBe(false);
    expect(hp0 - victim.damageable.hp).toBeGreaterThanOrEqual(
      (stats.damage ?? 0) * mul,
    );
  });
});
