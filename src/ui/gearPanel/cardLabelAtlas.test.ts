import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { cardFontKey, createCardLabel } from "./cardLabelAtlas";
import { DgKit } from "./dgPanelKit";

function makeKit() {
  const scene = fakeScene({ bitmapFont: true });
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

const NAME = { size: 15, bold: true, color: "#93c5fd" } as const;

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

/**
 * A document whose 2D canvas measures one em per glyph and 1.7 em for "Vo",
 * so the font it stands for has a real pair adjustment (−5 px at 16 px).
 * `ready` is what `document.fonts.check` answers; `faces` makes the set
 * iterable, as a browser's is.
 */
function installFakeDocument(
  ready = true,
  faces?: ReadonlyArray<{ family: string; status: string }>,
) {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const state = { ready };
  const loads: string[] = [];
  const px = (font: string) =>
    Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => {
      const em = s === "Vo" ? 1.7 : [...s].length;
      return {
        width: em * px(ctx.font),
        fontBoundingBoxAscent: px(ctx.font) * 0.8,
        fontBoundingBoxDescent: px(ctx.font) * 0.2,
      };
    },
  };
  g.document = {
    fonts: {
      check: () => state.ready,
      load: (font: string) => {
        loads.push(font);
        return Promise.resolve([]);
      },
      ...(faces
        ? {
            [Symbol.iterator]: function* () {
              yield* faces;
            },
          }
        : {}),
    },
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  };
  return {
    loads,
    setReady: (on: boolean) => {
      state.ready = on;
    },
    restore: () => {
      if (before === undefined) delete g.document;
      else g.document = before;
    },
  };
}

describe("atlas bake", () => {
  it("bakes one atlas per face, with the font's pair adjustments", () => {
    const doc = installFakeDocument();
    try {
      const { scene, kit } = makeKit();
      const style = { size: 16, color: "#ffffff", bold: false } as const;
      const label = createCardLabel(kit, 0, 0, "Vo", style);
      expect(label.bitmap).toBe(true);
      // One em per glyph, minus the font's 5 px pair adjustment.
      expect(label.width()).toBeCloseTo(27, 6);
      const font = (
        scene.cache as unknown as {
          bitmapFont: { get: (key: string) => { data: FakeFontData } };
        }
      ).bitmapFont.get(cardFontKey(style));
      // Phaser reads the adjustment off the second glyph.
      expect(font.data.chars[111]!.kerning![86]).toBe(-5);

      createCardLabel(kit, 0, 0, "Vo", style);
      expect(scene.textureBakes).toEqual([cardFontKey(style)]);
    } finally {
      doc.restore();
    }
  });

  it("draws canvas labels instead of baking before the webfont loads", () => {
    const doc = installFakeDocument(false);
    try {
      const { scene, kit } = makeKit();
      const early = createCardLabel(kit, 0, 0, "Sword", NAME);
      expect(early.bitmap).toBe(false);
      expect(scene.textureBakes).toEqual([]);
      expect(doc.loads).toHaveLength(1);

      doc.setReady(true);
      const after = createCardLabel(kit, 0, 0, "Sword", NAME);
      expect(after.bitmap).toBe(true);
      expect(scene.textureBakes).toEqual([cardFontKey(NAME)]);
    } finally {
      doc.restore();
    }
  });

  it("bakes when a failed duplicate face poisons document.fonts.check", () => {
    // The scene's font loader registers a second "Pixelify Sans" that never
    // loads; check() answers false for the whole stack because of it, while the
    // faces that actually draw are loaded.
    const doc = installFakeDocument(false, [
      { family: '"DG Digits"', status: "loaded" },
      { family: '"Pixelify Sans"', status: "loaded" },
      { family: "Pixelify Sans", status: "error" },
    ]);
    try {
      const { scene, kit } = makeKit();
      const label = createCardLabel(kit, 0, 0, "Sword", NAME);
      expect(label.bitmap).toBe(true);
      expect(scene.textureBakes).toEqual([cardFontKey(NAME)]);
    } finally {
      doc.restore();
    }
  });

  it("waits while a declared face is still loading", () => {
    const doc = installFakeDocument(false, [
      { family: '"DG Digits"', status: "loaded" },
      { family: '"Pixelify Sans"', status: "loading" },
    ]);
    try {
      const { scene, kit } = makeKit();
      const label = createCardLabel(kit, 0, 0, "Sword", NAME);
      expect(label.bitmap).toBe(false);
      expect(scene.textureBakes).toEqual([]);
      expect(doc.loads).toHaveLength(1);
    } finally {
      doc.restore();
    }
  });
});

type FakeFontData = {
  chars: Record<
    number,
    { xAdvance?: number; kerning?: Record<number, number> }
  >;
};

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
    expect(bmp.last("setTint")).toEqual([0x93c5fd]);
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

  it("wraps a name too wide for one line instead of cutting its tail", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword Sword", NAME);
    const bmp = scene.made("bitmapText")[0]!;
    // Each word is 35 px at 15 px: both fit, one per line.
    expect(label.wrap("Sword Sword", 40, 2)).toBe(true);
    expect(bmp.last("setText")).toEqual(["Sword\nSword"]);
    // Given one line, the rest is cut with "…" rather than dropped.
    expect(label.wrap("Sword Sword", 40, 1)).toBe(false);
    expect(bmp.last("setText")).toEqual(["Sword…"]);
  });

  it("draws at the size a two-line slip asks for", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword", NAME);
    const bmp = scene.made("bitmapText")[0]!;
    expect(label.width()).toBeCloseTo(35, 5);
    label.setSize(10);
    expect(bmp.last("setFontSize")).toEqual([10]);
    // 70 atlas px at 30 px, drawn at the smaller 10 px.
    expect(label.width()).toBeCloseTo(70 / 3, 5);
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

  it("shrinks a bitmap label's font to fit, then trims", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME));
    const label = createCardLabel(kit, 10, 20, "Sword", NAME);
    const bmp = scene.made("bitmapText")[0]!;
    label.shrink("Sword", 30);
    expect(bmp.last("setFontSize")).toEqual([12]);
    expect(label.width()).toBeLessThanOrEqual(30);
    label.shrink("Sword", 30);
    expect(bmp.callsTo("setFontSize")).toHaveLength(1);
  });
});
