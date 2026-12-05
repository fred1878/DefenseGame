import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { grainCrop, grainTexture } from "./pixelGrain";

/** A scene whose texture manager bakes canvases and records their painting. */
function fakeScene(opts: { canvas?: boolean } = {}) {
  const keys = new Set<string>();
  const inks: string[] = [];
  const rects: number[][] = [];
  let refreshed = 0;
  let bakes = 0;
  const ctx = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push([x, y, w, h]);
      inks.push(this.fillStyle);
    },
  };
  const scene = {
    textures: {
      exists: (key: string) => keys.has(key),
      createCanvas:
        opts.canvas === false
          ? undefined
          : (key: string) => {
              bakes += 1;
              keys.add(key);
              return {
                getContext: () => ctx,
                refresh: () => {
                  refreshed += 1;
                },
              };
            },
    },
  };
  return { scene, rects, inks, refreshed: () => refreshed, bakes: () => bakes };
}

const asScene = (scene: unknown) => scene as Phaser.Scene;

describe("grainTexture", () => {
  it("bakes the mockup's dither once into a shared sheet that every small face crops", () => {
    const f = fakeScene();
    const key = grainTexture(asScene(f.scene), 60, 26);
    expect(key).toBe("dg-grain-sheet");
    // The 512×128 sheet is 16×4 tiles of 32px, each tile 50 dark + 64 light
    // 2×2 blocks.
    expect(f.rects).toHaveLength(16 * 4 * (50 + 64));
    expect(f.rects.every(([, , w, h]) => w === 2 && h === 2)).toBe(true);
    expect(f.inks).toContain("rgba(28, 18, 6, 0.07)");
    expect(f.inks).toContain("rgba(255, 237, 196, 0.07)");
    expect(f.refreshed()).toBe(1);
    // Faces of other sizes are the same texture, not another bake.
    expect(grainTexture(asScene(f.scene), 60, 26)).toBe(key);
    expect(grainTexture(asScene(f.scene), 164, 32)).toBe(key);
    expect(grainTexture(asScene(f.scene), 0.4, 0.4)).toBe(key);
    expect(f.bakes()).toBe(1);
  });

  it("crops a shared-sheet face to its rounded size and nothing else", () => {
    expect(grainCrop("dg-grain-sheet", 59.6, 25.5)).toEqual({ w: 60, h: 26 });
    expect(grainCrop("dg-grain-sheet", 0.4, 0.4)).toEqual({ w: 1, h: 1 });
    expect(grainCrop("dg-grain-600x40", 600, 40)).toBeNull();
  });

  it("bakes a face bigger than the sheet at its own size, keeping every block on the canvas", () => {
    const f = fakeScene();
    expect(grainTexture(asScene(f.scene), 600, 40)).toBe("dg-grain-600x40");
    expect(f.rects.every(([x = -1, y = -1]) => x >= 0 && y >= 0)).toBe(true);
    expect(grainTexture(asScene(f.scene), 600, 40)).toBe("dg-grain-600x40");
    expect(f.bakes()).toBe(1);
  });

  it("leaves the face flat on a scene that cannot bake a canvas", () => {
    const f = fakeScene({ canvas: false });
    expect(grainTexture(asScene(f.scene), 40, 20)).toBeNull();
  });
});
