import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GROUND_DECOR_ASSETS,
  GROUND_DECOR_DISPLAY,
  GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
  GROUND_NIGHT_GRASS_TEXTURE,
  GROUND_NIGHT_ROAD_B_TEXTURE,
  GROUND_NIGHT_ROAD_TEXTURE,
} from "../content/assets";
import {
  applyDefenseMapLayout,
  defenseFieldTiles,
  defenseObstaclePlacements,
  type DefenseMapArt,
} from "../config/defense";
import { structureBodyTexture } from "../content/structureAssets";
import { asScene, fakeScene } from "../test/fakeScene";
import { buildGroundArtLayers } from "./buildGroundArtLayers";
import { buildGroundDecorLayer } from "./buildGroundDecorLayer";
import { pickWaveSpawnPoint } from "./defenseSpawns";
import { planMapArt } from "./mapArtPlan";
import {
  applyStructureLook,
  createStructureArt,
  type StructureArt,
} from "./structureArt";
import { ensureWallTexture, opaqueBounds } from "./wallArt";

const PALISADE_L2 = "structure_palisade_l2";

afterEach(() => {
  vi.unstubAllGlobals();
});

function ctxWith(box = { x: 2, y: 2, w: 4, h: 4 }) {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      data[(y * 8 + x) * 4 + 3] = 255;
    }
  }
  return {
    imageSmoothingEnabled: true,
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn(() => ({ data })),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
  };
}

function sceneWith(opts: {
  keys: string[];
  image?: unknown;
  createCanvas?: (key: string, width: number, height: number) => unknown;
  addCanvas?: (key: string, canvas: unknown) => unknown;
}) {
  const textures = new Set(opts.keys);
  const createCanvas = opts.createCanvas ? vi.fn(opts.createCanvas) : undefined;
  const addCanvas = vi.fn(opts.addCanvas ?? (() => null));
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      get: () => ({
        getSourceImage: () =>
          "image" in opts ? opts.image : { width: 8, height: 8 },
      }),
      addCanvas,
      ...(createCanvas ? { createCanvas } : {}),
    },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    createCanvas,
    addCanvas,
  };
}

describe("wallArt branch closure", () => {
  it("treats missing alpha samples as transparent", () => {
    expect(
      opaqueBounds({ getImageData: () => ({ data: [] }) }, 2, 2),
    ).toBeNull();
  });

  it("returns early when the paint context cannot draw", () => {
    const { scene } = sceneWith({
      keys: [PALISADE_L2],
      createCanvas: () => ({ getContext: () => ({}), refresh: vi.fn() }),
    });
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBe(
      `${PALISADE_L2}_c2`,
    );
  });

  it("returns early when the sprite has no opaque pixels", () => {
    const ctx = ctxWith({ x: 0, y: 0, w: 0, h: 0 });
    const { scene } = sceneWith({
      keys: [PALISADE_L2],
      createCanvas: () => ({ getContext: () => ctx, refresh: vi.fn() }),
    });
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBe(
      `${PALISADE_L2}_c2`,
    );
  });

  it("falls back when the DOM canvas has no 2D context", () => {
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    });
    const fallback = ctxWith();
    const { scene, createCanvas } = sceneWith({
      keys: [PALISADE_L2],
      createCanvas: () => ({ getContext: () => fallback, refresh: vi.fn() }),
    });
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBe(
      `${PALISADE_L2}_c2`,
    );
    expect(createCanvas).toHaveBeenCalled();
  });

  it("falls back when addCanvas declines the painted canvas", () => {
    const domCtx = ctxWith();
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => domCtx,
      }),
    });
    const fallback = ctxWith();
    const { scene, createCanvas, addCanvas } = sceneWith({
      keys: [PALISADE_L2],
      addCanvas: () => null,
      createCanvas: () => ({ getContext: () => fallback, refresh: vi.fn() }),
    });
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBe(
      `${PALISADE_L2}_c2`,
    );
    expect(addCanvas).toHaveBeenCalled();
    expect(createCanvas).toHaveBeenCalled();
  });

  it("returns null when the scene cannot create a canvas", () => {
    const { scene } = sceneWith({ keys: [PALISADE_L2] });
    expect(ensureWallTexture(scene, "palisade", 2, 2)).toBeNull();
  });

  it("returns null for a missing or zero-sized source image", () => {
    for (const image of [
      null,
      { width: 0, height: 8 },
      { width: 8, height: 0 },
    ]) {
      const { scene } = sceneWith({ keys: [PALISADE_L2], image });
      expect(ensureWallTexture(scene, "palisade", 2, 2)).toBeNull();
    }
  });
});

describe("mapArtPlan branch closure", () => {
  it("skips missing place textures and fills optional tile fields", () => {
    const plan = planMapArt({
      layers: [
        {
          kind: "place",
          tiles: [
            { x: 1, y: 1, textureKey: GROUND_NIGHT_ROAD_TEXTURE },
            { x: 2, y: 2, textureKey: GROUND_NIGHT_ROAD_B_TEXTURE },
          ],
        },
      ],
      cols: 4,
      rows: 4,
      textureExists: (key) => key === GROUND_NIGHT_ROAD_TEXTURE,
    });
    const tiles = plan.features.flatMap((item) =>
      item.kind === "tile" ? [item.tile] : [],
    );
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      x: 1,
      y: 1,
      angle: 0,
      flipX: false,
      flipY: false,
      role: "place",
    });
  });

  it("uses no shoulders when a strip has no edge keys", () => {
    const plan = planMapArt({
      layers: [
        {
          kind: "strip",
          axis: "v",
          x: 1,
          y: 0,
          lengthTiles: 2,
          widthTiles: 3,
          textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
        },
      ],
      cols: 6,
      rows: 6,
    });
    const tiles = plan.features.flatMap((item) =>
      item.kind === "tile" ? [item.tile] : [],
    );
    expect(tiles).toHaveLength(6);
    expect(tiles.every((tile) => tile.role === "strip")).toBe(true);
  });
});

describe("ground layer branch closure", () => {
  it("flips an authored overlay vertically", () => {
    const scene = fakeScene({
      textures: [
        GROUND_NIGHT_GRASS_TEXTURE,
        GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
      ],
    });
    buildGroundArtLayers(
      asScene(scene),
      64,
      64,
      2,
      2,
      [
        {
          kind: "scatter",
          area: { x: 0, y: 0, w: 1, h: 1 },
          textureKeys: [GROUND_NIGHT_GRASS_TEXTURE],
        },
      ],
      [
        {
          textureKey: GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
          cx: 1,
          cy: 1,
          widthTiles: 1,
          heightTiles: 1,
          angle: 0,
          flipX: false,
          flipY: true,
        },
      ],
    );
    const overlay = scene.made("image").at(-1)!;
    expect(overlay.last("setFlipY")).toEqual([true]);
  });

  it("uses the default decor size when a key has no display entry", () => {
    const display = GROUND_DECOR_DISPLAY as unknown as Record<string, number>;
    const saved = { ...display };
    for (const key of Object.keys(display)) delete display[key];
    try {
      const scene = fakeScene({
        textures: GROUND_DECOR_ASSETS.map((asset) => asset.key),
      });
      buildGroundDecorLayer(asScene(scene), 512, 512, 42);
      const image = scene.made("image")[0]!;
      expect(image.last("setDisplaySize")).toEqual([24, 24]);
    } finally {
      Object.assign(display, saved);
    }
  });
});

describe("structureArt branch closure", () => {
  it("draws a placeholder rectangle when the body texture is missing", () => {
    const rectangle = { setStrokeStyle: vi.fn(() => rectangle) };
    const addRectangle = vi.fn(() => rectangle);
    const scene = {
      textures: { exists: () => false },
      add: { rectangle: addRectangle },
    } as unknown as Phaser.Scene;

    expect(
      createStructureArt(
        scene,
        { x: 1, y: 2, w: 30, h: 40 },
        "arrow_turret",
        1,
      ),
    ).toBe(rectangle);
    expect(addRectangle).toHaveBeenCalledWith(1, 2, 30, 40, 0x6b4f2a);
  });

  it("swaps texture without resizing when the footprint data is gone", () => {
    const raw = {
      texture: { key: "old" },
      setTexture(key: string) {
        raw.texture.key = key;
        return raw;
      },
      getData: () => undefined,
      clearTint: vi.fn(),
    };
    const art = raw as unknown as StructureArt;
    const scene = {
      textures: { exists: () => true },
    } as unknown as Phaser.Scene;

    applyStructureLook(scene, art, {
      typeId: "arrow_turret",
      level: 2,
      hp: 10,
      hpMax: 10,
      ruined: false,
    });

    expect(raw.texture.key).toBe(structureBodyTexture("arrow_turret", 2));
  });
});

describe("defenseSpawns branch closure", () => {
  it("pins an e2e side wave to the left road", () => {
    const field = { cols: 15, rows: 18 };
    const art: DefenseMapArt = {
      layers: [
        {
          kind: "strip",
          axis: "h",
          x: 0,
          y: 8,
          lengthTiles: 15,
          widthTiles: 6,
          textureKeys: [GROUND_NIGHT_ROAD_TEXTURE],
        },
      ],
      gate: { textureKey: "wall_gate_night", tilesWide: 4 },
    };
    const originalField = { ...defenseFieldTiles() };
    const originalObstacles = defenseObstaclePlacements().map((p) => ({
      ...p,
    }));
    try {
      applyDefenseMapLayout(field, [], art, {
        enemySpawn: "sides",
        playerStart: "gate",
        wallTarget: "gate",
        gateOnlyWallDamage: true,
      });
      expect(pickWaveSpawnPoint(true).x).toBeLessThan(-480);
    } finally {
      applyDefenseMapLayout(originalField, originalObstacles);
    }
  });
});
