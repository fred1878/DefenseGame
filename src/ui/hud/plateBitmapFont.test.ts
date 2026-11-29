import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PLATE_CHARSET,
  ensurePlateFont,
  layoutPlateFont,
  plateFontData,
} from "./plateBitmapFont";

describe("layoutPlateFont", () => {
  it("packs glyph cells left to right and wraps at the atlas width", () => {
    const l = layoutPlateFont("abc", () => 10, 20, 3, 40);
    expect(l.lineHeight).toBe(25);
    expect(l.glyphs.map((g) => [g.x, g.y, g.w, g.h])).toEqual([
      [0, 0, 16, 31],
      [16, 0, 16, 31],
      [0, 31, 16, 31],
    ]);
    expect([l.width, l.height]).toEqual([32, 62]);
  });

  it("takes an explicit line height and clamps negative advances", () => {
    const l = layoutPlateFont("a", () => -4, 10, 0, 100, 13);
    expect(l.lineHeight).toBe(13);
    expect(l.glyphs[0]).toMatchObject({ w: 0, advance: 0 });
    expect([l.width, l.height]).toEqual([1, 13]);
  });

  it("covers printable ASCII", () => {
    expect(PLATE_CHARSET).toHaveLength(95);
    expect(PLATE_CHARSET[0]).toBe(" ");
    expect(PLATE_CHARSET.endsWith("~")).toBe(true);
  });
});

describe("plateFontData", () => {
  it("builds Phaser bitmap font data with padding offsets and UVs", () => {
    const l = layoutPlateFont("A1", (ch) => (ch === "A" ? 7.4 : 5.6), 10, 2);
    const d = plateFontData("k", l);
    expect(d).toMatchObject({ font: "k", size: 10, lineHeight: 13 });
    expect(d.chars[65]).toMatchObject({
      x: 0,
      width: 12,
      xOffset: -2,
      yOffset: -2,
      xAdvance: 7,
      u0: 0,
      v0: 1,
    });
    expect(d.chars[49]).toMatchObject({ x: 12, xAdvance: 6 });
  });
});

describe("ensurePlateFont", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function fakeScene(exists = false) {
    const frames: unknown[] = [];
    const added: unknown[] = [];
    const scene = {
      registry: { get: () => 2 },
      cache: {
        bitmapFont: {
          exists: () => exists,
          add: (key: string, v: unknown) => added.push([key, v]),
        },
      },
      textures: {
        addCanvas: vi.fn(() => ({ add: (...a: unknown[]) => frames.push(a) })),
      },
    };
    return { scene, frames, added };
  }

  function stubCanvas(withCtx: boolean) {
    const calls: string[] = [];
    const ctx = {
      font: "",
      measureText: (ch: string) => ({
        width: ch === " " ? 0 : 8,
        fontBoundingBoxAscent: 16,
        fontBoundingBoxDescent: 4,
      }),
      strokeText: (ch: string) => calls.push(`s${ch}`),
      fillText: (ch: string) => calls.push(`f${ch}`),
    };
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => (withCtx ? ctx : null) }),
    });
    return calls;
  }

  it("bakes stroke then fill per glyph at the render resolution", () => {
    const calls = stubCanvas(true);
    const { scene, frames, added } = fakeScene();
    const res = ensurePlateFont(scene as never, "f", {
      fontPx: 10,
      color: "#fff",
      stroke: "#000",
      strokeThickness: 3,
      shadow: { offsetX: 0, offsetY: 1, color: "#111", blur: 1 },
    });
    expect(res).toBe(2);
    expect(calls.slice(0, 4)).toEqual(["s ", "f ", "s!", "f!"]);
    // One atlas frame per glyph (the space is padding only).
    expect(frames).toHaveLength(95);
    const [key, entry] = added[0] as [
      string,
      { data: { size: number; lineHeight: number } },
    ];
    expect(key).toBe("f");
    expect(entry.data.size).toBe(20);
    expect(entry.data.lineHeight).toBe(20);
  });

  it("skips stroke without thickness and survives a missing 2D context", () => {
    const calls = stubCanvas(true);
    const { scene } = fakeScene();
    ensurePlateFont(scene as never, "g", {
      fontPx: 12,
      color: "#fff",
      stroke: "#000",
      strokeThickness: 0,
    });
    expect(calls.some((c) => c.startsWith("s"))).toBe(false);

    stubCanvas(false);
    const other = fakeScene();
    other.scene.textures.addCanvas = vi.fn(() => null) as never;
    ensurePlateFont(other.scene as never, "h", {
      fontPx: 12,
      color: "#fff",
      stroke: "#000",
      strokeThickness: 3,
    });
    expect(other.added).toHaveLength(1);
  });

  it("does nothing when the font is already cached", () => {
    const { scene } = fakeScene(true);
    expect(
      ensurePlateFont(scene as never, "f", {
        fontPx: 10,
        color: "#fff",
        stroke: "#000",
        strokeThickness: 3,
      }),
    ).toBe(2);
    expect(scene.textures.addCanvas).not.toHaveBeenCalled();
  });
});
