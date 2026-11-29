import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { tapTown, waitForDefense } from "../../test/scene/sceneFlow";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import type { DefenseScene } from "../DefenseScene";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

const ROW = 15;

function chainSave(base: SaveGame): SaveGame {
  const cfg = getStructuresConfig();
  const mk = (
    uid: string,
    typeId: "spike_trap" | "powder_keg",
    x: number,
    charges?: number,
  ) => {
    const l = cfg.types[typeId].levels[0]!;
    return {
      uid,
      typeId,
      tileX: x,
      tileY: ROW,
      level: 1,
      hp: l.hp,
      ...(l.charges === undefined ? {} : { charges: charges ?? l.charges }),
    };
  };
  return {
    ...base,
    defense: {
      structures: [
        mk("spike", "spike_trap", 0),
        mk("spent", "spike_trap", 2, 0),
        mk("kegA", "powder_keg", 5),
        mk("kegB", "powder_keg", 6),
        mk("far", "powder_keg", 8),
      ],
      layouts: [],
    },
  };
}

describe("keg chain reaction and trap upkeep (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const state = (uid: string) =>
    e2e.structureStates().find((s) => s.uid === uid)!;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown({ save: chainSave });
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

  it("damaging an unknown uid is a no-op", () => {
    expect(e2e.damageStructure("nope", 10)).toBe(false);
  });

  it("a trap's spike animation plays out and resets", () => {
    const s = state("spike");
    defense.spawnEnemyAt(s.x, s.y, undefined, "grunt", 5000);
    boot.h.step(5);
    expect(state("spike").charges).toBeLessThan(s.charges ?? 0);
    boot.h.step(60); // longer than the 420 ms animation
    expect(state("spike").alive).toBe(true);
  });

  it("breaking one keg sets off its neighbour but not the far one", () => {
    const a = state("kegA");
    defense.spawnEnemyAt(a.x, a.y + 30, undefined, "grunt", 5000);
    boot.h.step(5);
    expect(state("kegA").alive).toBe(false);
    expect(state("kegB").alive).toBe(false);
    expect(state("far").alive).toBe(true);
  });
});
