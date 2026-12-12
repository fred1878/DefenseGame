import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  structureBodyTexture,
  STRUCTURE_TEXTURE,
} from "../content/structureAssets";
import { applyStructureLook, type StructureArt } from "./structureArt";

function fakeArt() {
  const calls = { cleared: 0, alpha: 1 };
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
  it("swaps to the tier's own body sprite", () => {
    const { art, raw } = fakeArt();
    applyStructureLook(scene(true), art, look(1));
    expect(raw.texture.key).toBe(structureBodyTexture("arrow_turret", 1));
    applyStructureLook(scene(true), art, look(3));
    expect(raw.texture.key).toBe(structureBodyTexture("arrow_turret", 3));
  });

  it("a ruin shows the ruin sprite and drops the hit-flash tint", () => {
    const { art, raw, calls } = fakeArt();
    applyStructureLook(scene(true), art, look(3));
    applyStructureLook(scene(true), art, look(3, true));
    expect(raw.texture.key).toBe(STRUCTURE_TEXTURE.ruin);
    expect(calls.cleared).toBe(2);
    expect(calls.alpha).toBe(1);
  });

  it("dims a ruin that has no texture (placeholder art)", () => {
    const { art, calls } = fakeArt();
    applyStructureLook(scene(false), art, look(2, true));
    expect(calls.alpha).toBe(0.35);
  });
});
