import type Phaser from "phaser";
import { afterEach, describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { spellLabel, type SpellLabelStyle } from "./spellBarLabels";

const STYLE = { size: 24, color: "#2b1d10", originX: 0.5, originY: 0.5 };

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
    label: (str: string, extra: Partial<SpellLabelStyle> = {}, wrap?: number) =>
      spellLabel(
        asScene(scene),
        root as unknown as Phaser.GameObjects.Container,
        10,
        20,
        str,
        { ...STYLE, ...extra },
        wrap,
      ),
  };
}

/** A loaded-face document with a 2D context, so the atlas can bake. */
function installFakeDocument(ready = true): () => void {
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
    fonts: { check: () => ready, load: async () => [] },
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

describe("spellLabel", () => {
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
      // The fake BitmapText reports no glyph height; the real one does.
      expect(typeof l.height()).toBe("number");
      expect(scene.created.some((o) => o.kind === "bitmapText")).toBe(true);
    } finally {
      restore();
    }
  });

  it("keeps canvas text for a wrapped label (BitmapText cannot wrap)", () => {
    const restore = installFakeDocument();
    try {
      const { label } = build(true);
      const l = label("A longer spell description that wraps", {}, 120);
      expect(l.bitmap).toBe(false);
      expect((l.obj as unknown as { args: unknown[] }).args[3]).toMatchObject({
        wordWrap: { width: 120 },
      });
    } finally {
      restore();
    }
  });

  it("keeps canvas text for glyphs the atlas charset lacks", () => {
    const restore = installFakeDocument();
    try {
      const { label } = build(true);
      // A name outside the fixed charset stays on a canvas Text.
      expect(label("☾").bitmap).toBe(false);
      expect(label("Éclair").bitmap).toBe(false);
    } finally {
      restore();
    }
  });

  it("falls back to a canvas Text before the webfont has loaded", () => {
    const restore = installFakeDocument(false);
    try {
      const { label } = build(true);
      const l = label("Spell bar", { bold: true, letterSpacing: 1 });
      expect(l.bitmap).toBe(false);
      const text = l.obj as unknown as { args: unknown[] };
      expect(text.args[2]).toBe("Spell bar");
      expect(text.args[3]).toMatchObject({
        fontStyle: "bold",
        letterSpacing: 1,
      });
    } finally {
      restore();
    }
  });

  it("gives a wrapped canvas label bold weight, spacing and no origin", () => {
    const { scene, root } = build(false);
    // A style with no origin: the canvas label defaults to top-left.
    const l = spellLabel(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      10,
      20,
      "Éclair",
      { size: 24, color: "#2b1d10", bold: true, letterSpacing: 1 },
      90,
    );
    expect(l.bitmap).toBe(false);
    expect((l.obj as unknown as { args: unknown[] }).args[3]).toMatchObject({
      fontStyle: "bold",
      letterSpacing: 1,
      wordWrap: { width: 90 },
    });
    expect(l.x).toBe(10);
  });

  it("works without BitmapText at all (headless scenes)", () => {
    const { label } = build(false);
    const l = label("Ember");
    expect(l.bitmap).toBe(false);
    expect((l.obj as unknown as { args: unknown[] }).args[2]).toBe("Ember");
  });

  it("a canvas label tracks setText, visibility, colour and position", () => {
    const { label } = build(false);
    // Wrapped, so this is the sheet's own canvas label rather than the atlas
    // path's fallback Text.
    const l = label("Ember", { letterSpacing: 0.5 }, 80);
    expect(l.setText("Rime").text).toBe("Rime");
    expect(l.width()).toBeGreaterThanOrEqual(0);
    expect(l.height()).toBeGreaterThanOrEqual(0);
    expect(l.setVisible(false).visible).toBe(false);
    l.setVisible(true);
    l.setColor("#ffffff").setFontStyle("bold").setAlpha(0.5);
    l.setOrigin(0, 0).setPosition(3, 4);
    expect(l.x).toBe(3);
    expect(l.y).toBe(4);
    expect(l.fit("Flash", 100).text).toBe("Flash");
    expect(l.shrink("Bolt", 100).text).toBe("Bolt");
    // The card's wrap/size calls, kept on the canvas label it is drawn with.
    expect(typeof l.wrap("Bolt Spark", 40, 2)).toBe("boolean");
    l.setSize(18);
    expect(l.setGlow("#ffffff", true)).toBe(l);
    const text = l.obj as unknown as FakeGameObject & {
      last(method: string): unknown[] | undefined;
    };
    expect(text.last("setColor")).toEqual(["#ffffff"]);
    expect(text.last("setFontStyle")).toEqual(["bold"]);
    expect(text.last("setAlpha")).toEqual([0.5]);
    expect(text.last("setOrigin")).toEqual([0, 0]);
    expect(text.last("setFontSize")).toEqual([18]);
  });
});
