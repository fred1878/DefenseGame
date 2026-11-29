import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { peekSave } from "../../core/registryKeys";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

function layoutSave(base: SaveGame): SaveGame {
  const mk = (uid: string, x: number, hp: number, ruined = false) => ({
    uid,
    typeId: "palisade" as const,
    tileX: x,
    tileY: 13,
    level: 1,
    hp,
    ...(ruined ? { ruined: true } : {}),
  });
  return {
    ...base,
    defense: {
      structures: [mk("p0", 0, 120), mk("p1", 1, 120), mk("p2", 2, 0, true)],
      layouts: [],
    },
  };
}

describe("campaign night end writes the base layout back (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(8);
    boot = await bootToTown({ save: layoutSave });
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("a won night keeps damage, wears survivors, turns the fallen into ruins", () => {
    expect(defense.run.structures?.persists).toBe(true);
    e2e.damageStructure("p0", 30);
    e2e.damageStructure("p1", 500);
    e2e.forceWinNight();
    boot.h.step(3);
    const saved = peekSave(defense.registry)!.defense.structures;
    const wear = Math.ceil(
      (120 * getStructuresConfig().structureWinWearPct) / 100,
    );
    expect(saved.find((s) => s.uid === "p0")?.hp).toBe(120 - 30 - wear);
    expect(saved.find((s) => s.uid === "p1")).toMatchObject({
      ruined: true,
      hp: 0,
    });
    // An old ruin stays a ruin and is not "lost" again.
    expect(saved.find((s) => s.uid === "p2")?.ruined).toBe(true);
    expect(saved).toHaveLength(3);
  });
});
