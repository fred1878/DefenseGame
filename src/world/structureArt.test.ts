import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  structureBodyTexture,
  STRUCTURE_TEXTURE,
} from "../content/structureAssets";
import {
  applyStructureLook,
  createStructureArt,
  type StructureArt,
} from "./structureArt";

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

function fakeImage(key: string) {
  const data = new Map<string, unknown>();
  const img = {
    texture: { key },
    displayWidth: 0,
    displayHeight: 0,
    setTexture(k: string) {
      this.texture.key = k;
      return this;
    },
    setData(k: string, v: unknown) {
      data.set(k, v);
      return this;
    },
    getData(k: string) {
      return data.get(k);
    },
    setDisplaySize(w: number, h: number) {
      this.displayWidth = w;
      this.displayHeight = h;
      return this;
    },
  };
  return img;
}

const imageScene = () =>
  ({
    textures: { exists: () => true },
    add: { image: (_x: number, _y: number, key: string) => fakeImage(key) },
  }) as unknown as Phaser.Scene;

describe("createStructureArt", () => {
  it("sizes the trebuchet to the catapult's pixel scale on a tier swap", () => {
    const scene = imageScene();
    const rect = { x: 0, y: 0, w: 120, h: 120 };
    const art = createStructureArt(scene, rect, "catapult", 1);
    const img = art as unknown as ReturnType<typeof fakeImage>;
    expect(img.texture.key).toBe(structureBodyTexture("catapult", 1));
    // The siege frames are taller than their art, so the box grows with the
    // cell (120 x 96 / 80) and the engine keeps its pixel size.
    expect(img.displayWidth).toBe(144);
    applyStructureLook(scene, art, {
      typeId: "catapult",
      level: 2,
      hp: 10,
      hpMax: 10,
      ruined: false,
    });
    expect(img.texture.key).toBe(structureBodyTexture("catapult", 2));
    expect(img.displayWidth).toBe(168.75);
    expect(img.displayHeight).toBe(168.75);
  });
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
