import type Phaser from "phaser";
import { afterEach, describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { spellSheetLabel, type SpellSheetLabelStyle } from "./spellBarLabels";

const STYLE: SpellSheetLabelStyle = {
  size: 24,
  color: "#2b1d10",
  originX: 0.5,
  originY: 0.5,
};

function build(bitmapFont = false) {
  const scene = fakeScene({ bitmapFont });
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => FakeGameObject;
    }
  ).container(0, 0);
  return {
    scene,
    root,
    label: (str: string, extra: Partial<SpellSheetLabelStyle> = {}) =>
      spellSheetLabel(
        asScene(scene),
        root as unknown as Phaser.GameObjects.Container,
        10,
        20,
        str,
        { ...STYLE, ...extra },
      ),
  };
}

/** A loaded-face document with a 2D context, so the atlas can bake. */
function installFakeDocument(): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 16);
      return { width: s.length * px * 0.55, fontBoundingBoxAscent: px * 0.8 };
    },
  };
  g.document = {
    fonts: { check: () => true, load: async () => [] },
    createElement: (tag: string) =>
      tag === "canvas" ? { width: 0, height: 0, getContext: () => ctx } : {},
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

describe("spellSheetLabel", () => {
  it("draws plain text from the atlas when the scene has BitmapText", () => {
    const restore = installFakeDocument();
    try {
      const { scene, label } = build(true);
      const l = label("Spell bar");
      expect(l.bitmap).toBe(true);
      expect((l.obj as unknown as { kind: string }).kind).toBe("bitmapText");
      expect(l.text).toBe("Spell bar");
      expect(l.x).toBe(10);
      expect(l.y).toBe(20);
      expect(l.width()).toBeGreaterThan(0);
      expect(scene.created.some((o) => o.kind === "bitmapText")).toBe(true);
    } finally {
      restore();
    }
  });

  it("hands the atlas label back unparented so the caller sets z-order", () => {
    const restore = installFakeDocument();
    try {
      const { label, root } = build(true);
      // `createCardLabel` adds to the host root while creating; the sheet's own
      // layer order (pill, grain, then name) has to win instead.
      const l = label("Spell bar");
      expect(root.list).not.toContain(l.obj);
      expect(root.last("remove")).toEqual([l.obj]);
    } finally {
      restore();
    }
  });

  it("keeps canvas text for glyphs the atlas charset lacks", () => {
    const restore = installFakeDocument();
    try {
      const { label } = build(true);
      // A name outside the fixed charset stays on a canvas Text.
      const l = label("☾");
      expect(l.bitmap).toBe(false);
      expect((l.obj as unknown as { args: unknown[] }).args[2]).toBe("☾");
      expect(label("Éclair").bitmap).toBe(false);
    } finally {
      restore();
    }
  });

  it("falls back to a canvas Text before the webfont has loaded", () => {
    const { label } = build(true);
    const l = label("Spell bar", { bold: true, letterSpacing: 1 });
    expect(l.bitmap).toBe(false);
    const text = l.obj as unknown as { args: unknown[] };
    expect(text.args[2]).toBe("Spell bar");
    expect(text.args[3]).toMatchObject({
      fontStyle: "bold",
      letterSpacing: 1,
    });
  });

  it("defaults a label with no colour and no origins", () => {
    const { label } = build(false);
    // Explicit `undefined` keys: `exactOptionalPropertyTypes` forbids the
    // literal, but a runtime style can carry them, and the label must not
    // bake a colour or an origin for them.
    const style = {
      color: undefined,
      originX: undefined,
      originY: undefined,
    } as unknown as Parameters<typeof label>[1];
    const l = label("Plain", style);
    const text = l.obj as unknown as FakeGameObject;
    expect(text.args[3]).not.toHaveProperty("color");
    expect(text.last("setOrigin")).toEqual([0, 0]);
  });

  it("works without BitmapText at all (headless scenes)", () => {
    const { label } = build(false);
    const l = label("Ember", { originX: 0, originY: 1 });
    expect(l.bitmap).toBe(false);
    const text = l.obj as unknown as FakeGameObject;
    expect(text.args[2]).toBe("Ember");
    expect(text.last("setOrigin")).toEqual([0, 1]);
  });
});
