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
import { spawnPlayerProjectile } from "../../entities/Projectile";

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

describe("hero shots and a powder keg (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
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

  it("a hero shot spends itself on the keg, but enemy and turret shots pass over it", () => {
    const rect = defense.run.structures!.get("keg")!.rect;
    const alive = () =>
      e2e.structureStates().find((s) => s.uid === "keg")!.alive;
    /** A hero shot parked where it is fired; the caller sets its owner. */
    const shot = (x: number, y: number, id: string) => {
      const p = spawnPlayerProjectile(
        defense,
        x,
        y,
        0,
        0,
        0,
        5000,
        id,
        undefined,
        "impact",
      );
      defense.run.projectiles.push(p);
      return p;
    };

    // A bolt an enemy fired, then one a turret fired: neither counts as the
    // hero's touch, even sitting inside the keg's footprint.
    shot(rect.x, rect.y, "enemy-shot").sourceEnemyId = "grunt";
    boot.h.step(2);
    expect(alive()).toBe(true);
    shot(rect.x, rect.y, "turret-shot").sourceStructureId = "arrow";
    boot.h.step(2);
    expect(alive()).toBe(true);

    // A hero shot that lines up on x but misses on y does not touch the keg.
    shot(rect.x, rect.y + rect.h / 2 + 20, "graze-shot");
    boot.h.step(2);
    expect(alive()).toBe(true);

    // A hero shot inside the footprint is spent on the keg and sets it off.
    shot(rect.x, rect.y, "hero-shot");
    boot.h.step(2);
    expect(alive()).toBe(false);
  });
});
