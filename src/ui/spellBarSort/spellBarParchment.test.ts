import { describe, expect, it, vi } from "vitest";
import {
  PARCHMENT_GRAIN_CACHE_LIMIT,
  PARCHMENT_GRAIN_SCALE,
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
} from "../../content/parchment";
import {
  asScene,
  fakeGameObject,
  type FakeGameObject,
} from "../../test/fakeScene";

import {
  PARCHMENT,
  PAGE_SHEET_MARGIN_PX,
  PAPER_SHEET_EDGE_PX,
  addPaperBox,
  addPaperGrain,
  addPaperRule,
  addParchment,
  addParchmentDeskSheet,
  ageSheetEdge,
} from "./spellBarParchment";

/** The helpers return Phaser objects; the fakes record what was drawn. */
const fakes = (parts: unknown[]) => parts as FakeGameObject[];

/** Scene with just the pieces the paper helpers touch. */
function paperScene(
  options: {
    textures?: boolean;
    nineslice?: boolean;
    canvas?: boolean;
    renderer?: number;
  } = {},
) {
  const ns = fakeGameObject("nineslice");
  const nineslice = vi.fn((..._args: unknown[]) => ns);
  /** Baked grain keys, so a repeated size hits the cache instead of rebaking. */
  const baked = new Set<string>();
  const drawImage = vi.fn();
  const ctx = { imageSmoothingEnabled: true, drawImage };
  const canvasTexture = { getContext: () => ctx, refresh: vi.fn() };
  const createCanvas = vi.fn((key: string) => {
    baked.add(key);
    return canvasTexture;
  });
  const remove = vi.fn((key: string) => {
    baked.delete(key);
  });
  const scene = {
    game: { renderer: { type: options.renderer ?? 2 } },
    children: { list: [] as unknown[] },
    textures: {
      exists: (key: string) =>
        options.textures !== false &&
        (key.startsWith("ui_parch_grain_") ? baked.has(key) : true),
      get: () => ({
        setFilter: () => undefined,
        getSourceImage: () => ({ width: 128, height: 128 }),
      }),
      ...(options.canvas === false ? {} : { createCanvas }),
      remove,
    },
    add: {
      ...(options.nineslice === false ? {} : { nineslice }),
      graphics: () => fakeGameObject("graphics"),
      image: (x: number, y: number, key: string) =>
        fakeGameObject("image", [x, y, key]),
      rectangle: (x: number, y: number, w: number, h: number, c: number) =>
        fakeGameObject("rectangle", [x, y, w, h, c]),
    },
  };
  return {
    scene: asScene(scene as unknown as Parameters<typeof asScene>[0]),
    ns,
    nineslice,
    createCanvas,
    drawImage,
    remove,
  };
}

describe("addParchment", () => {
  it("stretches the piece to the box at its slice scale", () => {
    const { scene, ns, nineslice } = paperScene();
    const art = addParchment(scene, PARCHMENT_TEXTURE.paper, 10, 20, 200, 90);
    expect(art).toBe(ns);
    const { inset, scale } = PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper];
    expect(nineslice).toHaveBeenCalledWith(
      10,
      20,
      PARCHMENT_TEXTURE.paper,
      undefined,
      200 / scale,
      90 / scale,
      inset,
      inset,
      inset,
      inset,
    );
    expect(ns.last("setOrigin")).toEqual([0, 0]);
    expect(ns.last("setScale")).toEqual([scale]);
  });

  it("returns null when the art is missing", () => {
    const { scene } = paperScene({ textures: false });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.slot, 0, 0, 40, 40),
    ).toBeNull();
  });

  it("returns null without a nine-slice factory", () => {
    const { scene } = paperScene({ nineslice: false });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 40, 40),
    ).toBeNull();
  });

  it("returns null on the Canvas renderer, where NineSlice cannot draw", () => {
    const { scene } = paperScene({ renderer: 1 });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 40, 40),
    ).toBeNull();
  });
});

describe("addPaperGrain", () => {
  it("bakes the grain for the surface size and draws it as one image", () => {
    const { scene, createCanvas, drawImage } = paperScene();
    const grain = addPaperGrain(scene, 10.4, 20.6, 100, 50, {
      alpha: 0.6,
    }) as unknown as FakeGameObject;
    expect(createCanvas).toHaveBeenCalledWith(
      "ui_parch_grain_paper_100x50_0_0",
      100,
      50,
    );
    // The tile is stamped at its game scale, so the grain stays pixel art.
    expect(drawImage).toHaveBeenCalledWith(
      expect.anything(),
      0,
      0,
      128 * PARCHMENT_GRAIN_SCALE,
      128 * PARCHMENT_GRAIN_SCALE,
    );
    expect(grain.kind).toBe("image");
    expect(grain.args).toEqual([10, 21, "ui_parch_grain_paper_100x50_0_0"]);
    expect(grain.last("setOrigin")).toEqual([0, 0]);
    expect(grain.last("setAlpha")).toEqual([0.6]);
  });

  it("keys each variant and offset separately", () => {
    const { scene, createCanvas, drawImage } = paperScene();
    addPaperGrain(scene, 0, 0, 60, 20, {
      variant: "chip",
      offsetX: 12,
      offsetY: 4,
    });
    expect(createCanvas).toHaveBeenCalledWith(
      "ui_parch_grain_chip_60x20_12_4",
      60,
      20,
    );
    // The offset shifts where the first tile is stamped, past the surface edge.
    expect(drawImage).toHaveBeenCalledWith(
      expect.anything(),
      -12,
      -4,
      384,
      384,
    );
  });

  it("drops the oldest baked grain once the cache is capped", () => {
    const { scene, remove } = paperScene();
    for (let i = 1; i <= PARCHMENT_GRAIN_CACHE_LIMIT + 1; i++) {
      addPaperGrain(scene, 0, 0, 100, 50 + i);
    }
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("ui_parch_grain_paper_100x51_0_0");
  });

  it("defers eviction while a baked grain is still drawn on the scene", () => {
    const { scene, remove } = paperScene();
    for (let i = 1; i <= PARCHMENT_GRAIN_CACHE_LIMIT; i++) {
      addPaperGrain(scene, 0, 0, 100, 50 + i);
    }
    const oldestKey = "ui_parch_grain_paper_100x51_0_0";
    const nested = {
      texture: { key: oldestKey },
      list: [{ texture: { key: "other" } }],
    };
    (scene as { children: { list: unknown[] } }).children.list.push(nested);
    addPaperGrain(scene, 0, 0, 100, 50 + PARCHMENT_GRAIN_CACHE_LIMIT + 1);
    expect(remove).not.toHaveBeenCalled();
  });

  it("steps over a child that is not an object, and over a repeat", () => {
    const { scene, remove } = paperScene();
    for (let i = 1; i <= PARCHMENT_GRAIN_CACHE_LIMIT; i++) {
      addPaperGrain(scene, 0, 0, 100, 50 + i);
    }
    // A texture scan walks the display list. A stray null or number, and a
    // child that lists itself, must not count as a use and must not loop.
    const cyclic: { texture: { key: string }; list: unknown[] } = {
      texture: { key: "other" },
      list: [],
    };
    cyclic.list.push(cyclic);
    (scene as { children: { list: unknown[] } }).children.list.push(
      null,
      7,
      cyclic,
    );
    addPaperGrain(scene, 0, 0, 100, 50 + PARCHMENT_GRAIN_CACHE_LIMIT + 1);
    expect(remove).toHaveBeenCalledWith("ui_parch_grain_paper_100x51_0_0");
  });

  it("reuses the baked grain for a repeated surface size", () => {
    const { scene, createCanvas } = paperScene();
    addPaperGrain(scene, 0, 0, 100, 50);
    addPaperGrain(scene, 8, 9, 100, 50);
    expect(createCanvas).toHaveBeenCalledTimes(1);
  });

  it("returns null without the grain art", () => {
    const { scene, createCanvas } = paperScene({ textures: false });
    expect(addPaperGrain(scene, 0, 0, 100, 50)).toBeNull();
    expect(createCanvas).not.toHaveBeenCalled();
  });

  it("returns null without a canvas texture factory", () => {
    const { scene } = paperScene({ canvas: false });
    expect(addPaperGrain(scene, 0, 0, 100, 50)).toBeNull();
  });

  it("skips a surface with no area left", () => {
    const { scene } = paperScene();
    expect(addPaperGrain(scene, 0, 0, 0, 50)).toBeNull();
  });
});

describe("addPaperBox", () => {
  it("lays the backing, the aged art, its rim strips and then the grain", () => {
    const { scene } = paperScene();
    const parts = fakes(
      addPaperBox(scene, 0, 0, 100, 50, PARCHMENT_TEXTURE.paper),
    );
    expect(parts).toHaveLength(5);
    const backing = parts[0]!;
    expect(backing.kind).toBe("rectangle");
    expect(backing.args[4]).toBe(PARCHMENT.paperPanel);
    expect(parts[1]!.kind).toBe("nineslice");
    // The edge wash is four thin strips, then the sheet's own tone goes back
    // over the art's middle; a wash over the whole surface would fill every
    // pixel of the sheet to show only the band.
    expect(parts[2]!.kind).toBe("graphics");
    expect(parts[2]!.last("fillStyle")).toEqual([PARCHMENT.paper2, 0.8]);
    expect(parts[2]!.callsTo("fillRect")).toHaveLength(4);
    expect(parts[3]!.args[4]).toBe(PARCHMENT.paperPanel);
    expect(parts[4]!.kind).toBe("image");
  });

  it("backs a slot frame in the darker paper tone", () => {
    const { scene } = paperScene();
    const parts = fakes(
      addPaperBox(scene, 0, 0, 40, 40, PARCHMENT_TEXTURE.slotSelected),
    );
    expect(parts[0]!.args[4]).toBe(PARCHMENT.paper2);
  });

  it("backs the light sheet in the lighter tone, with its own grain", () => {
    const { scene, nineslice } = paperScene();
    const parts = fakes(
      addPaperBox(scene, 0, 0, 100, 50, PARCHMENT_TEXTURE.paperLight, {
        variant: "light",
      }),
    );
    expect(parts[0]!.args[4]).toBe(PARCHMENT.paperLight);
    expect(nineslice.mock.calls[0]?.[2]).toBe(PARCHMENT_TEXTURE.paperLight);
    expect(String(parts[4]!.args[2])).toContain("ui_parch_grain_light_");
  });

  it("draws the backing alone without the art", () => {
    const { scene } = paperScene({ textures: false });
    const parts = fakes(
      addPaperBox(scene, 0, 0, 100, 50, PARCHMENT_TEXTURE.paper),
    );
    expect(parts).toHaveLength(1);
  });
});

describe("addParchmentDeskSheet", () => {
  it("lays the desk strip, the sheet edge and the page inside it", () => {
    const { scene, nineslice } = paperScene();
    const parts = fakes(addParchmentDeskSheet(scene, 540, 900));

    // Four desk strips around the sheet, never one viewport-sized fill: the
    // sheet covers the middle, so a full quad would paint it twice.
    const desk = parts[0]!;
    expect(desk.kind).toBe("graphics");
    expect(desk.last("fillStyle")).toEqual([PARCHMENT.desk, 1]);
    const sideH = 900 - PAGE_SHEET_MARGIN_PX * 2;
    expect(desk.callsTo("fillRect")).toEqual([
      [0, 0, 540, PAGE_SHEET_MARGIN_PX],
      [0, 900 - PAGE_SHEET_MARGIN_PX, 540, PAGE_SHEET_MARGIN_PX],
      [0, PAGE_SHEET_MARGIN_PX, PAGE_SHEET_MARGIN_PX, sideH],
      [
        540 - PAGE_SHEET_MARGIN_PX,
        PAGE_SHEET_MARGIN_PX,
        PAGE_SHEET_MARGIN_PX,
        sideH,
      ],
    ]);

    const sheetW = 540 - PAGE_SHEET_MARGIN_PX * 2;
    const sheetH = 900 - PAGE_SHEET_MARGIN_PX * 2;
    expect(parts.some((part) => part.kind === "nineslice")).toBe(true);
    const sheetCall = nineslice.mock.calls[0]!;
    expect(sheetCall.slice(0, 3)).toEqual([
      PAGE_SHEET_MARGIN_PX,
      PAGE_SHEET_MARGIN_PX,
      PARCHMENT_TEXTURE.paper,
    ]);
    const { scale } = PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper];
    expect(sheetCall[4]).toBe(sheetW / scale);
    expect(sheetCall[5]).toBe(sheetH / scale);

    // The page tone starts exactly at the sheet's torn edge, not over it.
    const page = parts.find(
      (part) => part.kind === "rectangle" && part.args[4] === PARCHMENT.paper,
    )!;
    expect(page.args.slice(0, 4)).toEqual([
      PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX,
      PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX,
      sheetW - PAPER_SHEET_EDGE_PX * 2,
      sheetH - PAPER_SHEET_EDGE_PX * 2,
    ]);

    // Its grain covers the page, not the desk or the torn edge.
    const grain = parts.find(
      (part) =>
        part.kind === "image" && String(part.args[2]).includes("_paper_"),
    )!;
    expect(grain.args[0]).toBe(PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX);
    expect(String(grain.args[2])).toContain("ui_parch_grain_paper_");
  });

  it("keeps the desk one flat tone and grains only the page", () => {
    const { scene } = paperScene();
    const parts = fakes(addParchmentDeskSheet(scene, 540, 900));
    const images = parts.filter((part) => part.kind === "image");
    expect(images).toHaveLength(1);
    expect(String(images[0]!.args[2])).toContain("ui_parch_grain_paper_");
  });

  it("washes a rim of four strips inside the torn edge, under the page", () => {
    const { scene } = paperScene();
    const parts = fakes(addParchmentDeskSheet(scene, 540, 900));
    const rim = parts.find(
      (part) =>
        part.kind === "graphics" &&
        part.last("fillStyle")?.[0] === PARCHMENT.paper2,
    )!;
    const page = parts.find(
      (part) => part.kind === "rectangle" && part.args[4] === PARCHMENT.paper,
    )!;
    const strips = rim.callsTo("fillRect") as number[][];
    expect(strips).toHaveLength(4);
    // The band starts inside the sheet's torn edge and stops where the page
    // begins, so only the four sides show and no corner is washed twice.
    const rimStart = PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX - 5;
    const pageRight = (page.args[0] as number) + (page.args[2] as number);
    const pageBottom = (page.args[1] as number) + (page.args[3] as number);
    expect(strips[0]![0]).toBe(rimStart);
    expect(strips[0]![1]).toBe(rimStart);
    expect(strips[0]![3]).toBe(5);
    expect(strips[0]![2]).toBeGreaterThan(page.args[2] as number);
    expect(strips[1]![1]).toBe(pageBottom);
    expect(strips[2]![2]).toBe(5);
    expect(strips[3]![0]).toBe(pageRight);
    expect(strips[3]![2]).toBe(5);
  });

  it("falls back to the bare desk when the page is too small for a sheet", () => {
    const { scene } = paperScene();
    const parts = fakes(addParchmentDeskSheet(scene, 24, 24));
    expect(parts.some((part) => part.kind === "nineslice")).toBe(false);
    expect(parts[0]!.args[4]).toBe(PARCHMENT.desk);
  });
});

describe("parchment edges that close up", () => {
  it("washes nothing when the edge leaves no band", () => {
    const { scene } = paperScene();
    const art = addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 100, 50)!;
    const wash = ageSheetEdge(scene, art, 0, 0, 100, 50, 0);
    // edge 0: rim 0, band 0, so no strip is drawn at all.
    const gfx = wash as unknown as { callsTo: (m: string) => unknown[] };
    expect(gfx.callsTo("fillRect")).toHaveLength(0);
  });

  it("draws only the top and bottom strips when the sides close up", () => {
    const { scene } = paperScene();
    const art = addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 100, 20)!;
    // edge 10 leaves a 5 px rim and band, and the inner height is just the two
    // bands: the side strips would have no height, so they are skipped.
    const wash = ageSheetEdge(scene, art, 0, 0, 100, 20, 10);
    const gfx = wash as unknown as { callsTo: (m: string) => unknown[] };
    expect(gfx.callsTo("fillRect")).toHaveLength(2);
  });

  it("drops the tone fill when the box is narrower than its edge", () => {
    const { scene } = paperScene();
    const parts = fakes(
      addPaperBox(scene, 0, 0, 4, 4, PARCHMENT_TEXTURE.paper),
    );
    // Backing, art and wash only: the inner rect would have no area.
    expect(parts.filter((part) => part.kind === "rectangle")).toHaveLength(1);
  });

  it("stops at the size check when the grain art has no measured size", () => {
    const drawImage = vi.fn();
    const scene = {
      children: { list: [] as unknown[] },
      textures: {
        // Never cached: only the tile art itself is "there".
        exists: (key: string) => !key.startsWith("ui_parch_grain_"),
        get: () => ({ getSourceImage: () => ({}) }),
        createCanvas: () => ({ getContext: () => ({ drawImage }) }),
      },
    };
    expect(addPaperGrain(asScene(scene as never), 0, 0, 100, 50)).toBeNull();
    expect(drawImage).not.toHaveBeenCalled();
  });

  it("reads a child whose list is not an array as unused when evicting", () => {
    const { scene, remove } = paperScene();
    for (let i = 1; i <= PARCHMENT_GRAIN_CACHE_LIMIT; i++) {
      addPaperGrain(scene, 0, 0, 100, 50 + i);
    }
    (scene as unknown as { children: { list: unknown[] } }).children.list.push({
      texture: { key: "other" },
      list: 5,
    });
    addPaperGrain(scene, 0, 0, 100, 50 + PARCHMENT_GRAIN_CACHE_LIMIT + 1);
    expect(remove).toHaveBeenCalledWith("ui_parch_grain_paper_100x51_0_0");
  });
});

describe("addPaperRule", () => {
  it("draws a one-pixel rule in the paper tone", () => {
    const { scene } = paperScene();
    const rule = addPaperRule(
      scene,
      0,
      10,
      120,
      0.4,
    ) as unknown as FakeGameObject;
    expect(rule.args[2]).toBe(120);
    expect(rule.args[4]).toBe(PARCHMENT.paper3);
  });
});
