import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { grainTexture } from "./pixelGrain";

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
  it("bakes the mockup's dither at the face size and reuses it", () => {
    const f = fakeScene();
    const key = grainTexture(asScene(f.scene), 60, 26);
    expect(key).toBe("dg-grain-60x26");
    // Two 32px tiles across, one down: every 2×2 block of both passes.
    expect(f.rects).toHaveLength(2 * (50 + 64));
    expect(f.rects.every(([, , w, h]) => w === 2 && h === 2)).toBe(true);
    expect(f.inks).toContain("rgba(28, 18, 6, 0.07)");
    expect(f.inks).toContain("rgba(255, 237, 196, 0.07)");
    expect(f.refreshed()).toBe(1);
    // A second face of the same size is the texture already baked.
    expect(grainTexture(asScene(f.scene), 60, 26)).toBe(key);
    expect(f.bakes()).toBe(1);
  });

  it("rounds the size into the key and keeps every block on the canvas", () => {
    const f = fakeScene();
    expect(grainTexture(asScene(f.scene), 0.4, 0.4)).toBe("dg-grain-1x1");
    expect(f.rects.every(([x = -1, y = -1]) => x >= 0 && y >= 0)).toBe(true);
  });

  it("leaves the face flat on a scene that cannot bake a canvas", () => {
    const f = fakeScene({ canvas: false });
    expect(grainTexture(asScene(f.scene), 40, 20)).toBeNull();
  });
});
