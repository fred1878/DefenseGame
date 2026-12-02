import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { cardFontKey, createCardLabel } from "./cardLabelAtlas";
import { DgKit } from "./dgPanelKit";

function makeKit() {
  const scene = fakeScene();
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

const NAME = { size: 15, bold: true, color: "#60a5fa" } as const;

/** Glyph advances of a 30 px atlas for "Sword…". */
const SWORD_FONT = {
  data: {
    size: 30,
    chars: {
      83: { xAdvance: 16 },
      119: { xAdvance: 14 },
      111: { xAdvance: 14 },
      114: { xAdvance: 10 },
      100: { xAdvance: 16 },
      8230: { xAdvance: 0 },
    },
  },
};

function registerFont(scene: ReturnType<typeof fakeScene>, key: string) {
  (scene.cache as unknown as { bitmapFont?: unknown }).bitmapFont = {
    exists: (k: string) => k === key,
    get: (k: string) => (k === key ? SWORD_FONT : undefined),
    add: () => undefined,
  };
}

describe("cardFontKey", () => {
  it("separates face and weight, sharing one atlas per size", () => {
    // Size and colour are not part of the key: one atlas per face and weight.
    const small = { size: 12, color: "#ffffff", bold: false };
    const bigTitle = { size: 16, title: true, color: "#ffffff" };
    expect(cardFontKey(NAME)).toBe("dg-card-u-b");
    expect(cardFontKey(small)).toBe("dg-card-u-n");
    expect(cardFontKey(bigTitle)).toBe("dg-card-t");
  });
});

describe("createCardLabel", () => {
  it("stays a canvas Text when no atlas is registered for the scene", () => {
    const { scene, kit } = makeKit();
    const label = createCardLabel(kit, 10, 20, "Sword", NAME);
    expect(label.bitmap).toBe(false);
    expect(scene.made("bitmapText")).toHaveLength(0);
    expect(label.obj).toBe(scene.made("text")[0]);
  });

  it("draws from the registered atlas and measures its advances", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword", NAME);
    expect(label.bitmap).toBe(true);
    const bmp = scene.made("bitmapText")[0]!;
    expect(bmp.args).toEqual([10, 20, "dg-card-u-b", "Sword", 15]);
    expect(bmp.last("setOrigin")).toEqual([0, 0]);
    expect(bmp.last("setTint")).toEqual([0x60a5fa]);
    expect(scene.made("text")).toHaveLength(0);
    // 70 atlas px at 30 px, drawn at 15 px.
    expect(label.width()).toBeCloseTo(35, 5);
  });

  it("trims to the advance sum without rewriting fitting text", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword", NAME);
    const bmp = scene.made("bitmapText")[0]!;
    label.fit("Sword", 35);
    expect(bmp.last("setText")).toBeUndefined();
    label.fit("Sword", 20);
    // "Sw" is 15 px at 15 px; "Swo" is 22, so the cut lands on "Sw…".
    expect(bmp.last("setText")).toEqual(["Sw…"]);
  });

  it("keeps a glowing name a canvas Text", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword", {
      ...NAME,
      glow: true,
    });
    expect(label.bitmap).toBe(false);
    expect(scene.made("bitmapText")).toHaveLength(0);
  });
});
