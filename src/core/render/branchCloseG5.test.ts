import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAME } from "../../config/game";
import { WORLD_PIXEL_SCALE_REGISTRY_KEY } from "../../config/worldScale";
import { computeBackingSize, installHiDpiCanvas } from "./hiDpiCanvas";
import {
  installPhaser3VertexRounding,
  setVertexSnapScale,
  snapQuadLikePhaser3,
} from "./phaser3PixelParity";
import {
  applyRendererRoundPixels,
  setDebugWorldTextureFilter,
} from "./pixelRenderDebug";
import { cycleDebugWorldPixelScale } from "./worldPixelScale";

class FakeDrawingContext {
  width = 0;
  height = 0;
  state = { scissor: { box: [0, 0, 0, 0] }, viewport: [0, 0, 0, 0] };
  constructor(readonly useCanvas: boolean) {}
  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.state.scissor.box = [0, 0, width, height];
    this.state.viewport = [0, 0, width, height];
  }
  setScissorBox(x: number, y: number, width: number, height: number): void {
    this.state.scissor.box = [x, this.height - y - height, width, height];
  }
}

function fakeGame(opts: {
  css: { width: number; height: number };
  displaySize?: { width: number; height: number };
  withBase?: boolean;
  scenes?: unknown[];
}) {
  const store: Record<string, unknown> = {};
  const base = new FakeDrawingContext(true);
  base.resize(540, 1200);
  let texturesReady: (() => void) | null = null;
  const updateScale = vi.fn();
  const game = {
    canvas: {
      style: { imageRendering: "pixelated" },
      width: 540,
      height: 1200,
      getBoundingClientRect: () => opts.css,
    },
    renderer: {
      gl: { drawingBufferHeight: 0 },
      drawingBufferHeight: 0,
      baseDrawingContext: opts.withBase === false ? null : base,
    },
    scale: { displaySize: opts.displaySize ?? opts.css, updateScale },
    registry: {
      get: (key: string) => store[key],
      set: (key: string, value: unknown) => {
        store[key] = value;
      },
    },
    scene: {
      scenes: opts.scenes ?? [
        {
          sys: {
            displayList: {
              list: [
                {
                  type: "Text",
                  style: { resolution: 1 },
                  setResolution: vi.fn(),
                },
              ],
            },
          },
        },
      ],
    },
    textures: {
      once: (_event: string, fn: () => void) => {
        texturesReady = fn;
      },
    },
  };
  return {
    game,
    base,
    updateScale,
    fireTexturesReady: () => texturesReady?.(),
  };
}

describe("hiDpiCanvas branch closure", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      devicePixelRatio: 2,
      matchMedia: () => ({
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to the logical size when the device box is zero", () => {
    expect(computeBackingSize(0, 0)).toEqual({
      width: 540,
      height: 1200,
      scale: 1,
    });
  });

  it("uses the scale display size when the canvas rect is empty", () => {
    const g = fakeGame({
      css: { width: 0, height: 0 },
      displaySize: { width: 540, height: 1200 },
      scenes: [{ sys: { displayList: { list: [] } } }, { sys: {} }],
    });
    installHiDpiCanvas(g.game as never);
    expect(g.game.canvas.width).toBe(1080);
    expect(g.game.canvas.height).toBe(2400);

    // Same backing key: apply returns before touching the canvas.
    g.game.scale.updateScale();
    expect(g.game.canvas.width).toBe(1080);
    expect(g.game.canvas.height).toBe(2400);
  });

  it("skips a canvas dimension that already matches the new size", () => {
    const g = fakeGame({ css: { width: 540, height: 1200 } });
    installHiDpiCanvas(g.game as never);
    expect([g.game.canvas.width, g.game.canvas.height]).toEqual([1080, 2400]);

    const css = g.game.canvas.getBoundingClientRect();
    css.height = 600;
    g.game.scale.updateScale();
    expect([g.game.canvas.width, g.game.canvas.height]).toEqual([1080, 1200]);

    css.width = 270;
    g.game.scale.updateScale();
    expect([g.game.canvas.width, g.game.canvas.height]).toEqual([540, 1200]);
  });

  it("skips the drawing-buffer read when WebGL disappears", () => {
    const g = fakeGame({ css: { width: 540, height: 1200 } });
    installHiDpiCanvas(g.game as never);
    (g.game.renderer as { gl?: unknown }).gl = undefined;
    const css = g.game.canvas.getBoundingClientRect();
    css.width = 270;
    css.height = 600;
    expect(() => g.game.scale.updateScale()).not.toThrow();
    expect(g.game.canvas.width).toBe(540);
  });

  it("does not install after the ready callback was cancelled", () => {
    const g = fakeGame({
      css: { width: 540, height: 1200 },
      withBase: false,
    });
    const dispose = installHiDpiCanvas(g.game as never);
    dispose();
    g.fireTexturesReady();
    expect(g.game.canvas.width).toBe(540);
  });
});

describe("phaser3PixelParity branch closure", () => {
  it("skips vertex flooring and quad snapping when neither is wanted", () => {
    const proto = {
      __phaser3Rounding: false,
      vertexRoundMode: "safeAuto",
      willRoundVertices: vi.fn(() => true),
    };
    const transformer = {
      quad: new Float32Array([1.4, 2.6, 1.4, 10, 8, 10, 8, 2.6]),
      run: vi.fn(),
    };
    const fakePhaser = {
      GameObjects: { GameObject: { prototype: proto } },
      Renderer: {
        WebGL: {
          RenderNodes: { TransformerImage: { prototype: transformer } },
        },
      },
    };
    installPhaser3VertexRounding(fakePhaser as never);

    const gameObject = { x: 4.7, y: 5.2 };
    transformer.run({ camera: { roundPixels: false } }, gameObject);
    expect(gameObject).toEqual({ x: 4.7, y: 5.2 });
    expect(transformer.quad[0]).toBeCloseTo(1.4);

    transformer.run({ camera: { roundPixels: true } }, gameObject);
    expect(gameObject).toEqual({ x: 4.7, y: 5.2 });
    expect(transformer.quad[0]).toBeCloseTo(1.4);
  });

  it("falls back to scale 1 for non-positive vertex scales", () => {
    try {
      setVertexSnapScale(0, 0);
      const quad = [1.2, 2.6, 1.2, 10, 8, 10, 8, 2.6];
      snapQuadLikePhaser3(quad);
      expect(quad[0]).toBeCloseTo(1);
      expect(quad[1]).toBeCloseTo(3);
    } finally {
      setVertexSnapScale(1, 1);
    }
  });

  it("treats missing fractional-quad entries as zero", () => {
    const quad: number[] = [];
    snapQuadLikePhaser3(quad, 2.5);
    expect(quad[0]).toBe(0);
    expect(quad[1]).toBe(0);
  });
});

describe("pixelRenderDebug branch closure", () => {
  it("skips a camera manager without a roundPixels field", () => {
    const cam = { setRoundPixels: vi.fn() };
    const scene = {
      sys: { isActive: () => true },
      cameras: { cameras: [cam] },
    };
    const game = {
      config: { roundPixels: true },
      scene: { scenes: [scene] },
    } as unknown as Phaser.Game;

    applyRendererRoundPixels(game, false);

    expect(cam.setRoundPixels).toHaveBeenCalledWith(false);
  });

  it("restarts an active Defense scene after a filter change", () => {
    const restart = vi.fn();
    const setRoundPixels = vi.fn();
    const registry = new Map<string, unknown>();
    const game = {
      registry: {
        get: (key: string) => registry.get(key),
        set: (key: string, value: unknown) => registry.set(key, value),
      },
      scale: { autoRound: true },
      config: { roundPixels: true },
      scene: {
        scenes: [] as unknown[],
        getScene: () => host,
      },
    } as unknown as Phaser.Game;
    const host = {
      game,
      scene: { isActive: () => true, restart },
      sys: { isActive: () => true },
      cameras: {
        roundPixels: true,
        cameras: [{ setRoundPixels }],
        main: { setRoundPixels },
      },
      textures: { exists: () => false },
    };
    (game.scene.scenes as unknown[]).push(host);

    expect(setDebugWorldTextureFilter(game, "linear")).toBe("linear");
    expect(restart).toHaveBeenCalledOnce();
  });
});

describe("worldPixelScale branch closure", () => {
  it("advances a scale below the cap", () => {
    const store = new Map<string, unknown>([
      [WORLD_PIXEL_SCALE_REGISTRY_KEY, 1],
    ]);
    const game = {
      registry: {
        get: (key: string) => store.get(key),
        set: (key: string, value: unknown) => store.set(key, value),
      },
      events: { emit: vi.fn() },
      scene: {
        getScene: () => ({
          scene: { isActive: () => false, restart: vi.fn() },
        }),
      },
    } as unknown as Phaser.Game;

    expect(cycleDebugWorldPixelScale(game)).toBe(2);
    expect(GAME.renderResolutionCap).toBe(3);
  });
});
