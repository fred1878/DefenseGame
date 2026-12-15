import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { grainTexture } from "./pixelGrain";

const asScene = (scene: unknown) => scene as Phaser.Scene;

const ctx = {
  fillStyle: "",
  fillRect: () => undefined,
  drawImage: () => undefined,
};

/** A DOM whose canvas has a 2D context. */
function installDocument(): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  g.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

/** A scene that can only make canvases through `createCanvas`. */
function sceneWith(createCanvas: unknown) {
  return {
    textures: {
      exists: () => false,
      createCanvas,
    },
  };
}

describe("grainTexture bake fallbacks", () => {
  it("bakes through the scene canvas when the DOM is gone", () => {
    vi.stubGlobal("document", undefined);
    try {
      expect(typeof document).toBe("undefined");
      const scene = sceneWith(() => ({
        getContext: () => ctx,
        refresh: vi.fn(),
      }));
      expect(grainTexture(asScene(scene), 40, 20)).toBe("dg-grain-sheet");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back when the canvas upload is refused", () => {
    const restore = installDocument();
    try {
      const scene = {
        textures: {
          exists: () => false,
          addCanvas: () => null,
          createCanvas: () => ({ getContext: () => ctx, refresh: vi.fn() }),
        },
      };
      expect(grainTexture(asScene(scene), 40, 20)).toBe("dg-grain-sheet");
    } finally {
      restore();
    }
  });

  it("leaves the face flat when the scene cannot make a canvas", () => {
    const restore = installDocument();
    try {
      const scene = {
        textures: {
          exists: () => false,
          addCanvas: () => null,
          createCanvas: () => null,
        },
      };
      expect(grainTexture(asScene(scene), 40, 20)).toBeNull();
    } finally {
      restore();
    }
  });
});
