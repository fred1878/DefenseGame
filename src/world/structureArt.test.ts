import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { structureTierTint } from "../content/structureAssets";
import { applyStructureLook, type StructureArt } from "./structureArt";

function fakeArt() {
  const calls = { tints: [] as number[], cleared: 0, alpha: 1 };
  const art = {
    texture: { key: "none" },
    setTexture(k: string) {
      this.texture.key = k;
      return this;
    },
    setAlpha(a: number) {
      calls.alpha = a;
      return this;
    },
    clearTint() {
      calls.cleared++;
      return this;
    },
    setTint(t: number) {
      calls.tints.push(t);
      return this;
    },
  };
  return { art: art as unknown as StructureArt, raw: art, calls };
}

const scene = (hasTextures: boolean) =>
  ({
    textures: { exists: () => hasTextures },
  }) as unknown as Phaser.Scene;

const look = (level: number, ruined = false) => ({
  typeId: "arrow_turret" as const,
  level,
  hp: ruined ? 0 : 10,
  hpMax: 10,
  ruined,
});

describe("applyStructureLook", () => {
  it("tints an upgraded turret by tier and leaves plain art alone", () => {
    const { art, calls } = fakeArt();
    applyStructureLook(scene(true), art, look(3));
    applyStructureLook(scene(true), art, look(1));
    const t3 = structureTierTint("arrow_turret", 3);
    const t1 = structureTierTint("arrow_turret", 1);
    expect(calls.tints).toEqual([t3, t1].filter((t) => t !== null));
    expect(calls.cleared).toBe(2);
  });

  it("B5: a ruin drops the tier tint it carried", () => {
    const { art, raw, calls } = fakeArt();
    applyStructureLook(scene(true), art, look(3));
    applyStructureLook(scene(true), art, look(3, true));
    expect(calls.tints).toHaveLength(
      structureTierTint("arrow_turret", 3) === null ? 0 : 1,
    );
    expect(calls.cleared).toBe(2);
    expect(raw.texture.key).not.toBe("none");
    expect(calls.alpha).toBe(1);
  });

  it("dims a ruin that has no texture (placeholder art)", () => {
    const { art, calls } = fakeArt();
    applyStructureLook(scene(false), art, look(2, true));
    expect(calls.alpha).toBe(0.35);
    expect(calls.tints).toEqual([]);
  });
});
