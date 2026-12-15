import { createCanvas } from "@napi-rs/canvas";
import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ensureWallTexture,
  opaqueBounds,
  verticalEndsOnFace,
  verticalWallBands,
  verticalWallWidth,
} from "./wallArt";

/** A stubbed 2D context: records draws, reports an opaque box of `box`. */
function paintContext(box: { x: number; y: number; w: number; h: number }) {
  const draws: number[][] = [];
  const getImageData = vi.fn((_x: number, _y: number, w: number, h: number) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        data[(y * w + x) * 4 + 3] = 255;
      }
    }
    return { data };
  });
  const ctx = {
    imageSmoothingEnabled: true,
    clearRect: vi.fn(),
    drawImage: vi.fn((...args: unknown[]) => {
      draws.push(args.slice(1).map(Number));
    }),
    getImageData,
  };
  return { ctx, draws, getImageData };
}

function sceneWith(keys: readonly string[], ctx: unknown | null) {
  const textures = new Set(keys);
  const createCanvas = vi.fn((key: string) => {
    if (!ctx) return null;
    textures.add(key);
    return { getContext: () => ctx, refresh: vi.fn() };
  });
  const addCanvas = vi.fn((key: string) => {
    textures.add(key);
    return null;
  });
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      get: () => ({ getSourceImage: () => ({ width: 8, height: 8 }) }),
      createCanvas,
      addCanvas,
    },
  };
  return { scene: scene as unknown as Phaser.Scene, textures, createCanvas };
}

const PALISADE_L2 = "structure_palisade_l2";

describe("opaqueBounds", () => {
  it("reports the art box inside the transparent margin", () => {
    const { ctx } = paintContext({ x: 2, y: 3, w: 4, h: 2 });
    expect(opaqueBounds(ctx, 8, 8)).toEqual({ x: 2, y: 3, w: 4, h: 2 });
  });

  it("is null for a sprite with no pixels or an unreadable surface", () => {
    const empty = paintContext({ x: 0, y: 0, w: 0, h: 0 });
    expect(opaqueBounds(empty.ctx, 8, 8)).toBeNull();
    const throws = {
      getImageData: () => {
        throw new Error("tainted");
      },
    };
    expect(opaqueBounds(throws, 8, 8)).toBeNull();
    expect(opaqueBounds({}, 8, 8)).toBeNull();
  });
});

describe("ensureWallTexture", () => {
  it("bakes each linked variant once, from the tier's own sprite", () => {
    const { ctx, draws } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const { scene, createCanvas } = sceneWith([PALISADE_L2], ctx);
    const key = ensureWallTexture(scene, "palisade", 2, 2 /* east */);
    expect(key).toBe(`${PALISADE_L2}_c2`);
    expect(createCanvas).toHaveBeenCalledTimes(1);
    // The probe draw, then the wall itself: a run end has nothing else to draw.
    expect(draws).toHaveLength(2);
    expect(draws[1]).toHaveLength(2); // the sprite, at its own position
    // Cached: the same variant is never baked twice.
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBe(key);
    expect(createCanvas).toHaveBeenCalledTimes(1);
  });

  it("draws one wall for a straight run, two for a turn", () => {
    // Every bake probes the art by drawing it once. A run either way is then a
    // single draw: no bridging piece, and never the other orientation as well.
    for (const mask of [0b1010 /* east+west */, 0b0101 /* north+south */]) {
      const { ctx, draws } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
      const { scene } = sceneWith([PALISADE_L2], ctx);
      expect(ensureWallTexture(scene, "palisade", 2, mask)).toBe(
        `${PALISADE_L2}_c${mask}`,
      );
      expect(draws).toHaveLength(2);
    }
    // A turn draws both walls, each cut to its own half of the tile.
    const { ctx, draws } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const { scene } = sceneWith([PALISADE_L2], ctx);
    expect(ensureWallTexture(scene, "palisade", 2, 0b0110)).toBe(
      `${PALISADE_L2}_c6`,
    );
    expect(draws).toHaveLength(3);
  });

  it("gives corner, T and four-way masks their own textures", () => {
    const { ctx } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const { scene } = sceneWith([PALISADE_L2], ctx);
    expect(ensureWallTexture(scene, "palisade", 2, 0b0110)).toBe(
      `${PALISADE_L2}_c6`,
    );
    expect(ensureWallTexture(scene, "palisade", 2, 0b0111)).toBe(
      `${PALISADE_L2}_c7`,
    );
    expect(ensureWallTexture(scene, "palisade", 2, 0b1111)).toBe(
      `${PALISADE_L2}_c15`,
    );
  });

  it("bakes a linked wall from the wall's own sprite", () => {
    const { ctx, draws } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const { scene, createCanvas } = sceneWith(["structure_wall"], ctx);
    expect(ensureWallTexture(scene, "wall", 1, 0b0110)).toBe(
      "structure_wall_c6",
    );
    expect(createCanvas).toHaveBeenCalledTimes(1);
    // The probe draw, then the two walls of a turn.
    expect(draws).toHaveLength(3);
  });

  it("does not bake what the plain sprite already draws", () => {
    const { ctx } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const { scene, createCanvas } = sceneWith(
      [PALISADE_L2, "structure_palisade_l1"],
      ctx,
    );
    expect(ensureWallTexture(scene, "palisade", 1, 0b1111)).toBeNull();
    expect(ensureWallTexture(scene, "palisade", 2, 0)).toBeNull();
    expect(ensureWallTexture(scene, "ballista", 2, 0b1111)).toBeNull();
    expect(createCanvas).not.toHaveBeenCalled();
  });

  it("falls back to the plain sprite without a base texture or a canvas", () => {
    const { ctx } = paintContext({ x: 2, y: 2, w: 4, h: 4 });
    const missing = sceneWith([], ctx).scene;
    expect(ensureWallTexture(missing, "palisade", 2, 2)).toBeNull();
    const noCanvas = sceneWith([PALISADE_L2], null);
    const baked = ensureWallTexture(noCanvas.scene, "palisade", 2, 2);
    // A DOM-backed run can still paint the variant; a stubbed one cannot.
    expect(baked === null || baked === `${PALISADE_L2}_c2`).toBe(true);
  });

  it.skipIf(typeof document !== "undefined")(
    "returns null when the scene cannot make a canvas at all",
    () => {
      const { scene } = sceneWith([PALISADE_L2], null);
      expect(ensureWallTexture(scene, "palisade", 2, 0b0101)).toBeNull();
    },
  );
});

describe("verticalWallWidth", () => {
  it("is thinner than the wall, and the reach of an L's horizontal arm", () => {
    // The L2 fence is 26 px thick: 0.7 of that is the 18 px leg, whose half (9)
    // is how far the horizontal wall reaches back over the middle.
    expect(verticalWallWidth({ x: 4, y: 20, w: 56, h: 26 })).toBe(18);
    expect(verticalWallWidth({ x: 12, y: 12, w: 44, h: 44 })).toBe(31);
  });
});

describe("verticalWallBands", () => {
  it("gives a segment with a segment under it the whole tile to its coping", () => {
    // The top face reaches the tile's bottom edge, over the joint to the next
    // segment, so a stack reads as one wall instead of a dash per tile.
    expect(verticalWallBands(64, false)).toEqual({ coping: 64, face: 0 });
  });

  it("caps the bottom of a run with a bit of the wall's own face", () => {
    const { coping, face } = verticalWallBands(64, true);
    expect(face).toBe(19);
    expect(coping + face).toBe(64);
    expect(coping).toBeGreaterThan(face);
  });
});

describe("verticalEndsOnFace", () => {
  it("caps the bottom of a vertical run, and the leg of a corner or T", () => {
    // No wall under it: this is where the run stops.
    expect(verticalEndsOnFace(0b0001 /* north */)).toBe(true);
    // A corner and a T both turn the wall at the elbow, so the leg ends on the
    // wall's face and the corner joins.
    expect(verticalEndsOnFace(0b0010 | 0b0100 /* east+south */)).toBe(true);
    expect(verticalEndsOnFace(0b1010 | 0b0100 /* east+west+south */)).toBe(
      true,
    );
    expect(verticalEndsOnFace(0b1010 | 0b0001 /* east+west+north */)).toBe(
      true,
    );
  });

  it("leaves a wall that carries on as coping all the way", () => {
    expect(verticalEndsOnFace(0b0101 /* north+south */)).toBe(false);
    // A wall going down from the top end of a run still carries on below.
    expect(verticalEndsOnFace(0b0100 /* south */)).toBe(false);
    expect(verticalEndsOnFace(0b0010 /* east */)).toBe(false);
  });
});

describe("horizontal wall width", () => {
  it("scales the horizontal art out to the tile's edges", () => {
    const scale = vi.fn();
    const translate = vi.fn();
    const draws: number[][] = [];
    const ctx = {
      imageSmoothingEnabled: true,
      clearRect: vi.fn(),
      drawImage: vi.fn((...args: unknown[]) => {
        draws.push(args.slice(1).map(Number));
      }),
      getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 2; y < 6; y++) {
          for (let x = 2; x < 6; x++) data[(y * w + x) * 4 + 3] = 255;
        }
        return { data };
      }),
      save: vi.fn(),
      restore: vi.fn(),
      translate,
      scale,
      rotate: vi.fn(),
    };
    const { scene } = sceneWith([PALISADE_L2], ctx);
    // A straight left-right run: the 4px art box in an 8px tile doubles.
    expect(ensureWallTexture(scene, "palisade", 2, 10 /* e+w */)).toBe(
      "structure_palisade_l2_c10",
    );
    expect(scale).toHaveBeenCalledWith(2, 1);
    // Placed so the art box fills the tile: its margin is translated away.
    expect(translate).toHaveBeenCalledWith(-2, 0);
    expect(draws.at(-1)).toEqual([0, 0]);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("turned wall", () => {
  /** A 16 px sprite: the coping red, the wall's own face blue underneath it. */
  function twoToneSprite() {
    const canvas = createCanvas(16, 16);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(4, 4, 8, 4);
    ctx.fillStyle = "#0000ff";
    ctx.fillRect(4, 8, 8, 4);
    return canvas;
  }

  function bake(mask: number) {
    const sprite = twoToneSprite();
    vi.stubGlobal("document", {
      createElement: () => createCanvas(16, 16),
    });
    let canvas: ReturnType<typeof createCanvas> | null = null;
    const scene = {
      textures: {
        exists: (key: string) => key === PALISADE_L2,
        get: () => ({ getSourceImage: () => sprite }),
        addCanvas: (_key: string, painted: typeof canvas) => {
          canvas = painted;
          return { key: _key };
        },
        createCanvas: () => null,
      },
    };
    const key = ensureWallTexture(
      scene as unknown as Phaser.Scene,
      "palisade",
      2,
      mask,
    );
    return {
      key,
      canvas: canvas as unknown as ReturnType<typeof createCanvas>,
    };
  }

  const pixel = (
    canvas: ReturnType<typeof createCanvas>,
    x: number,
    y: number,
  ) => {
    const data = canvas.getContext("2d").getImageData(x, y, 1, 1).data;
    return [data[0], data[1], data[2], data[3]];
  };

  it("turns the sprite's coping into a wall running up the screen", () => {
    const { key, canvas } = bake(0b0101 /* north+south */);
    expect(key).toBe(`${PALISADE_L2}_c5`);
    // Thinner than the segment it came from: 0.7 of 8 px, centred in the tile.
    expect(opaqueBounds(canvas.getContext("2d"), 16, 16)).toEqual({
      x: 5,
      y: 0,
      w: 6,
      h: 16,
    });
    // Carrying on past the tile, the coping reaches the bottom edge so the next
    // segment joins it.
    expect(pixel(canvas, 8, 15)).toEqual([255, 0, 0, 255]);
  });

  it("caps the end of the run on the wall's own face", () => {
    const { canvas } = bake(0b0001 /* north only: nothing under it */);
    // The last 5 px are the wall's face, not its coping.
    expect(pixel(canvas, 8, 15)).toEqual([0, 0, 255, 255]);
    expect(pixel(canvas, 8, 8)).toEqual([255, 0, 0, 255]);
  });
});

describe("cut corners", () => {
  it("clips the horizontal arm to the half it runs into, and the leg to its own", () => {
    const rect = vi.fn();
    const clip = vi.fn();
    const ctx = {
      imageSmoothingEnabled: true,
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 2; y < 6; y++) {
          for (let x = 2; x < 6; x++) data[(y * w + x) * 4 + 3] = 255;
        }
        return { data };
      }),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      rect,
      clip,
    };
    const { scene } = sceneWith([PALISADE_L2], ctx);
    expect(ensureWallTexture(scene, "palisade", 2, 0b0110)).toBe(
      `${PALISADE_L2}_c6`,
    );
    // 8 px tile, 4 px art, 3 px leg: the horizontal arm reaches 2 px (half the
    // leg) back over the middle, the leg stops at it.
    expect(rect).toHaveBeenCalledWith(2, 0, 6, 8);
    expect(rect).toHaveBeenCalledWith(0, 4, 8, 4);
    expect(clip).toHaveBeenCalledTimes(2);
  });
});
