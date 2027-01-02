import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  structuresFixture,
  useStructuresFixture,
} from "../../test/structuresFixture";
import { setStructuresConfig } from "../../structures/structuresConfig";
import { StructureMaterialFeedback } from "./structureMaterialFeedback";
import { structureMaterialFxLiveCount } from "../../combat/fx/structureMaterialFx";

useStructuresFixture({
  types: {
    wall: { wearMaterial: "stone" },
    palisade: { wearMaterial: "wood", destroyStyle: "planks" },
    arrow_turret: { wearMaterial: "wood" },
  },
});

const ALL = [
  "sfx_structure_stone_hit",
  "sfx_structure_stone_stage",
  "sfx_structure_stone_destroy",
  "sfx_structure_wood_hit",
  "sfx_structure_wood_stage",
  "sfx_structure_wood_destroy",
  "sfx_structure_metal_hit",
  "sfx_structure_metal_stage",
  "sfx_structure_metal_destroy",
];

function target(uid: string, typeId: string, hpMax: number) {
  return {
    uid,
    typeId: typeId as never,
    hpMax,
    rect: { x: 100, y: 200, w: 64, h: 64 },
  };
}

function played(scene: ReturnType<typeof fakeScene>): string[] {
  return scene.sound.play.mock.calls.map((c) => c[0] as string);
}

describe("StructureMaterialFeedback", () => {
  it("plays the material hit sound, the heavier stage sound, and the destruction sound", () => {
    const scene = fakeScene({ audio: ALL });
    const fb = new StructureMaterialFeedback(asScene(scene), vi.fn());
    fb.onDamaged(target("w", "wall", 200), 200, 190, false);
    fb.onDamaged(target("w2", "wall", 200), 200, 100, false);
    fb.onDamaged(target("w3", "wall", 200), 100, 0, true);
    fb.onDamaged(target("k", "powder_keg", 40), 40, 38, false);
    fb.onDamaged(target("k2", "powder_keg", 40), 38, 0, true);
    expect(played(scene)).toEqual([
      "sfx_structure_stone_hit",
      "sfx_structure_stone_stage",
      "sfx_structure_stone_destroy",
      "sfx_structure_wood_hit",
    ]);
    // Wall hit chips + dust, stage chips + dust, rubble + dust, keg splinters.
    expect(structureMaterialFxLiveCount(asScene(scene))).toBe(5 + 5 + 15 + 4);
  });

  it("treats a type without wearMaterial as stone", () => {
    setStructuresConfig(structuresFixture());
    const scene = fakeScene({ audio: ALL });
    const fb = new StructureMaterialFeedback(asScene(scene), vi.fn());
    fb.onDamaged(target("w", "wall", 200), 200, 190, false);
    expect(played(scene)).toEqual(["sfx_structure_stone_hit"]);
  });

  it("uses a type destroyStyle override and metal feedback", () => {
    const cfg = structuresFixture({
      types: {
        arrow_turret: { wearMaterial: "metal" },
        palisade: { wearMaterial: "wood" },
      },
    });
    setStructuresConfig(cfg);
    const scene = fakeScene({ audio: ALL });
    const fb = new StructureMaterialFeedback(asScene(scene), vi.fn());
    fb.onDamaged(target("t", "arrow_turret", 90), 90, 80, false);
    fb.onDamaged(target("t", "arrow_turret", 90), 80, 0, true);
    fb.onDamaged(target("p", "palisade", 120), 10, 0, true);
    expect(played(scene)).toEqual([
      "sfx_structure_metal_hit",
      "sfx_structure_metal_destroy",
      "sfx_structure_wood_destroy",
    ]);
  });
});
