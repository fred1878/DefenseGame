import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import { DefenseStructures } from "./DefenseStructures";
import { createStructureRuntimes } from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

/**
 * The structure guards a live night rarely reaches: a run with no solid
 * structures, a tick before combat is wired, an unknown uid, and a hit that
 * removes no HP.
 */
describe("DefenseStructures guards (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(23);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a run with no solid structures has no breach field", () => {
    const runtimes = createStructureRuntimes(
      getStructuresConfig(),
      [
        {
          uid: "trap-only",
          typeId: "spike_trap",
          tileX: 4,
          tileY: 8,
          level: 1,
          hp: 1,
        },
      ],
      defense.registry,
    );
    const structures = new DefenseStructures({
      scene: defense,
      runtimes,
      obstacleGroup: defense.run.obstacleGroup,
      obstacleBlockers: [],
      registerWorld: () => {},
      enemyBreachInfo: (() => ({})) as never,
      onSolidDestroyed: () => {},
      persists: false,
    });
    expect(structures.createBreachField()).toBeUndefined();
    // No combat host yet: the per-frame trap pass is a no-op.
    structures.tickEffects(16);
    // An attacker that is not a solid is ignored, and the tick still swaps.
    structures.noteAttacker("nobody", 5);
    structures.endTick();
    expect(structures.damage("nobody", 10)).toBe(false);
    const hp = structures.get("trap-only")?.hp;
    expect(structures.damage("trap-only", 0)).toBe(false);
    expect(structures.get("trap-only")?.hp).toBe(hp);
  });
});
