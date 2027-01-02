import { afterEach, describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import { setSfxVolumePercent } from "./sfxVolume";
import { StructureMaterialSfx } from "./structureMaterialSfx";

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

afterEach(() => setSfxVolumePercent(100));

describe("StructureMaterialSfx", () => {
  it("plays the family cue for hits, stage drops and destruction", () => {
    const scene = fakeScene({ audio: ALL });
    const sfx = new StructureMaterialSfx(asScene(scene), () => 0);
    expect(sfx.play("a", "stone", "hit")).toBe("sfx_structure_stone_hit");
    expect(sfx.play("b", "wood", "stage")).toBe("sfx_structure_wood_stage");
    expect(sfx.play("c", "metal", "destroy")).toBe(
      "sfx_structure_metal_destroy",
    );
    const volumes = scene.sound.play.mock.calls.map(
      (c) => (c[1] as { volume: number }).volume,
    );
    expect(volumes[1]!).toBeGreaterThan(volumes[0]!);
  });

  it("throttles repeat hits on one structure but lets a stage drop through", () => {
    const scene = fakeScene({ audio: ALL });
    let now = 0;
    const sfx = new StructureMaterialSfx(asScene(scene), () => now);
    expect(sfx.play("a", "wood", "hit")).not.toBeNull();
    now = 50;
    expect(sfx.play("a", "wood", "hit")).toBeNull();
    expect(sfx.play("a", "wood", "stage")).toBe("sfx_structure_wood_stage");
    now = 1000;
    expect(sfx.play("a", "wood", "hit")).not.toBeNull();
    sfx.forget("a");
    expect(sfx.play("a", "wood", "hit")).not.toBeNull();
  });

  it("caps simultaneous voices", () => {
    const scene = fakeScene({ audio: ALL });
    let now = 0;
    const sfx = new StructureMaterialSfx(asScene(scene), () => now);
    expect(sfx.play("a", "stone", "hit")).not.toBeNull();
    expect(sfx.play("b", "stone", "hit")).not.toBeNull();
    expect(sfx.play("c", "stone", "stage")).not.toBeNull();
    expect(sfx.play("d", "stone", "hit")).toBeNull();
    expect(sfx.play("e", "stone", "destroy")).not.toBeNull();
    expect(sfx.play("f", "stone", "destroy")).not.toBeNull();
    expect(sfx.play("g", "stone", "destroy")).toBeNull();
    now = 1000;
    expect(sfx.play("d", "stone", "hit")).not.toBeNull();
    expect(sfx.play("g", "stone", "destroy")).not.toBeNull();
  });

  it("is silent when muted or when the clip is missing", () => {
    const scene = fakeScene({ audio: ALL });
    setSfxVolumePercent(0);
    const sfx = new StructureMaterialSfx(asScene(scene), () => 0);
    sfx.play("a", "stone", "hit");
    expect(scene.sound.play).not.toHaveBeenCalled();
    setSfxVolumePercent(50);
    const bare = fakeScene();
    new StructureMaterialSfx(asScene(bare), () => 0).play("a", "stone", "hit");
    expect(bare.sound.play).not.toHaveBeenCalled();
    sfx.play("b", "metal", "hit");
    expect(scene.sound.play).toHaveBeenCalledTimes(1);
  });
});
