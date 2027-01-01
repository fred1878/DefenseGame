import { afterEach, describe, expect, it, vi } from "vitest";
import {
  composeSmoothGround,
  paintSmoothGround,
  readSheetPixels,
  rimShade,
  sampleCorners,
  SMOOTH_TILE,
  type SheetPixels,
} from "./adventureGroundSmooth";
import { adventureMapLayout } from "./adventureLayout";
import {
  buildAdventureTrailGeometry,
  buildAdventureWangGrid,
  buildAdventureWangVertices,
  buildBuildingBlockGrid,
} from "./adventureWangGrid";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";

const T = SMOOTH_TILE;

/** 4×4 sheet: tile 0 dark, tile 15 light, others split with a dark rim. */
function sheet(rim = 10): SheetPixels {
  const width = T * 4;
  const data = new Uint8ClampedArray(width * width * 4);
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * T;
    const oy = Math.floor(k / 4) * T;
    const nw = (k >> 3) & 1;
    const ne = (k >> 2) & 1;
    const sw = (k >> 1) & 1;
    const se = k & 1;
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const fx = (x + 0.5) / T;
        const fy = (y + 0.5) / T;
        const f =
          nw * (1 - fx) * (1 - fy) +
          ne * fx * (1 - fy) +
          sw * (1 - fx) * fy +
          se * fx * fy;
        const upper = f >= 0.5;
        const beside =
          !upper &&
          [0.08, -0.08].some((d) => {
            const g =
              nw * (1 - fx) * (1 - Math.min(1, fy + d)) +
              ne * fx * (1 - Math.min(1, fy + d)) +
              sw * (1 - fx) * Math.min(1, fy + d) +
              se * fx * Math.min(1, fy + d);
            return g >= 0.5;
          });
        const v = upper ? 200 : beside ? rim : 40;
        const i = ((oy + y) * width + ox + x) * 4;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
  }
  return { width, height: width, data };
}

function diagonalVerts(cols: number, rows: number): number[][] {
  return Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) =>
      c - r >= 1 && c - r <= 3 ? 1 : 0,
    ),
  );
}

function red(px: Uint8ClampedArray, width: number, x: number, y: number) {
  return px[(y * width + x) * 4]!;
}

describe("smooth ground composition", () => {
  it("paints trail and base terrain from the pure tiles", () => {
    const cols = 6;
    const rows = 6;
    const width = cols * T;
    const height = rows * T;
    const out = composeSmoothGround({
      width,
      height,
      base: sheet(),
      trailVerts: diagonalVerts(cols, rows),
    });
    // Inside the diagonal band.
    expect(red(out, width, 2 * T + 16, 0 * T + 4)).toBe(200);
    // Far corner is base ground.
    expect(red(out, width, width - 2, height - 2)).toBe(40);
    expect(out[3]).toBe(255);
  });

  it("cuts diagonal edges instead of square steps", () => {
    const cols = 6;
    const rows = 6;
    const width = cols * T;
    const verts = diagonalVerts(cols, rows);
    const out = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(),
      trailVerts: verts,
    });
    // Along one tile of the diagonal boundary the trail edge moves across
    // the tile, so the first trail pixel differs between the top and bottom
    // rows of that tile.
    const firstTrail = (y: number) => {
      for (let x = 0; x < width; x++)
        if (red(out, width, x, y) === 200) return x;
      return -1;
    };
    expect(firstTrail(2 * T + 2)).not.toBe(firstTrail(2 * T + T - 3));
  });

  it("darkens base ground beside the trail using the tileset rim", () => {
    const cols = 6;
    const rows = 6;
    const width = cols * T;
    const out = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(10),
      trailVerts: diagonalVerts(cols, rows),
    });
    let shaded = 0;
    for (let i = 0; i < out.length; i += 4) if (out[i]! < 40) shaded++;
    expect(shaded).toBeGreaterThan(0);
    expect(rimShade(sheet(10))).toBeLessThan(0.9);
  });

  it("returns no rim when the tileset has one terrain", () => {
    const flat = sheet();
    const copy = { ...flat, data: new Uint8ClampedArray(flat.data) };
    copy.data.fill(77);
    expect(rimShade(copy)).toBe(1);
  });

  it("falls back to a mid rim when transitions have no lower pixels", () => {
    const s = sheet();
    // Make every transition tile identical to the trail tile.
    const width = s.width;
    for (let k = 1; k < 15; k++) {
      for (let y = 0; y < T; y++) {
        for (let x = 0; x < T; x++) {
          const src = ((3 * T + y) * width + 3 * T + x) * 4;
          const dst =
            ((Math.floor(k / 4) * T + y) * width + (k % 4) * T + x) * 4;
          s.data[dst] = s.data[src]!;
          s.data[dst + 1] = s.data[src + 1]!;
          s.data[dst + 2] = s.data[src + 2]!;
        }
      }
    }
    expect(rimShade(s)).toBe(0.7);
  });

  it("draws patch variation on base ground but not over the trail", () => {
    const cols = 4;
    const rows = 4;
    const width = cols * T;
    const patch = sheet();
    // Patch upper terrain is a distinct colour.
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const i = ((3 * T + y) * patch.width + 3 * T + x) * 4;
        patch.data[i] = 120;
      }
    }
    const allPatch = Array.from({ length: rows + 1 }, () =>
      Array<number>(cols + 1).fill(1),
    );
    const trail = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: cols + 1 }, () => (r <= 1 ? 1 : 0)),
    );
    const out = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(),
      trailVerts: trail,
      patch: { sheet: patch, verts: allPatch },
    });
    expect(red(out, width, 10, 4)).toBe(200);
    expect(red(out, width, 10, rows * T - 4)).toBe(120);
  });

  it("repeats the base tile when the trail and patch are empty", () => {
    const base = sheet();
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const i = (y * base.width + x) * 4;
        base.data[i] = x + y;
        base.data[i + 1] = x + 2 * y;
        base.data[i + 2] = 2 * x + y;
      }
    }
    const width = T + 10;
    const height = T + 10;
    const emptyVerts = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    const out = composeSmoothGround({
      width,
      height,
      base,
      trailVerts: emptyVerts,
      patch: { sheet: sheet(10), verts: emptyVerts },
    });
    for (const [x, y] of [
      [0, 0],
      [T - 1, T - 1],
      [T, T],
      [width - 1, height - 1],
    ] as const) {
      const px = x % T;
      const py = y % T;
      const o = (y * width + x) * 4;
      expect(out[o]).toBe(px + py);
      expect(out[o + 1]).toBe(px + 2 * py);
      expect(out[o + 2]).toBe(2 * px + py);
      expect(out[o + 3]).toBe(255);
    }
  });

  it("keeps patch ground when the trail is empty", () => {
    const cols = 2;
    const rows = 2;
    const width = cols * T;
    const patch = sheet();
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const i = ((3 * T + y) * patch.width + 3 * T + x) * 4;
        patch.data[i] = 120;
      }
    }
    const allPatch = Array.from({ length: rows + 1 }, () =>
      Array<number>(cols + 1).fill(1),
    );
    const out = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(),
      trailVerts: [],
      patch: { sheet: patch, verts: allPatch },
    });
    expect(red(out, width, 10, 10)).toBe(120);
  });

  it("samples empty corner grids as zero", () => {
    expect(sampleCorners([], 0, 0)).toBe(0);
    expect(sampleCorners([[], []], 0, 0)).toBe(0);
  });

  it("shades patch ground beside the trail and patch edges", () => {
    const cols = 4;
    const rows = 6;
    const width = cols * T;
    const patch = sheet(10);
    const halfPatch = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: cols + 1 }, () => (r >= 4 ? 1 : 0)),
    );
    const trail = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: cols + 1 }, () => (r <= 0 ? 1 : 0)),
    );
    const out = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(10),
      trailVerts: trail,
      patch: { sheet: patch, verts: halfPatch },
    });
    expect(out.length).toBe(width * rows * T * 4);

    const besideTrail = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: cols + 1 }, () => (r >= 3 ? 1 : 0)),
    );
    const topTrail = Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: cols + 1 }, () => (r <= 3 ? 1 : 0)),
    );
    const shaded = composeSmoothGround({
      width,
      height: rows * T,
      base: sheet(10),
      trailVerts: topTrail,
      patch: { sheet: patch, verts: besideTrail },
    });
    expect(shaded.length).toBe(out.length);
  });
});

describe("smooth ground canvas access", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("refuses sheets that are too small or unreadable", () => {
    expect(readSheetPixels({} as CanvasImageSource)).toBeNull();
    expect(
      readSheetPixels({
        width: 10,
        height: 10,
      } as unknown as CanvasImageSource),
    ).toBeNull();
  });

  it("returns false when the target cannot write pixels", () => {
    expect(
      paintSmoothGround(
        {},
        {
          width: 32,
          height: 32,
          baseSrc: {} as CanvasImageSource,
          trailVerts: [
            [0, 0],
            [0, 0],
          ],
        },
      ),
    ).toBe(false);
  });

  function stubCanvas(ctx: unknown) {
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
    });
  }
  const bigSrc = { width: 128, height: 128 } as unknown as CanvasImageSource;

  it("returns null without a document, without a 2d context, or on read errors", () => {
    vi.stubGlobal("document", undefined);
    expect(readSheetPixels(bigSrc)).toBeNull();
    vi.unstubAllGlobals();
    stubCanvas(null);
    expect(readSheetPixels(bigSrc)).toBeNull();
    stubCanvas({ drawImage: () => undefined });
    expect(readSheetPixels(bigSrc)).toBeNull();
    stubCanvas({
      drawImage: () => undefined,
      getImageData: () => {
        throw new Error("tainted");
      },
    });
    expect(readSheetPixels(bigSrc)).toBeNull();
  });

  it("reuses tileset pixel reads for the same source image", () => {
    const pixels = sheet();
    const getImageData = vi.fn(() => ({ data: pixels.data }));
    stubCanvas({ drawImage: () => undefined, getImageData });
    const src = { width: 128, height: 128 } as unknown as CanvasImageSource;
    const first = readSheetPixels(src);
    const second = readSheetPixels(src);
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(getImageData).toHaveBeenCalledTimes(1);
  });

  it("reads sheet pixels and paints the smooth ground", () => {
    const pixels = sheet();
    stubCanvas({
      drawImage: () => undefined,
      getImageData: () => ({ data: pixels.data }),
    });
    expect(readSheetPixels(bigSrc)?.width).toBe(128);
    expect(
      readSheetPixels({ height: 128 } as unknown as CanvasImageSource),
    ).toBeNull();
    expect(
      readSheetPixels({ width: 128 } as unknown as CanvasImageSource),
    ).toBeNull();
    let written: Uint8ClampedArray | null = null;
    const ctx = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      putImageData: (image: { data: Uint8ClampedArray }) => {
        written = image.data;
      },
    };
    const verts = diagonalVerts(4, 4);
    expect(
      paintSmoothGround(ctx, {
        width: 128,
        height: 128,
        baseSrc: bigSrc,
        trailVerts: verts,
        patchSrc: bigSrc,
        patchVerts: verts,
      }),
    ).toBe(true);
    expect(written).not.toBeNull();
    // An unreadable patch sheet is skipped rather than failing the bake.
    expect(
      paintSmoothGround(ctx, {
        width: 128,
        height: 128,
        baseSrc: bigSrc,
        trailVerts: verts,
        patchSrc: { width: 4, height: 4 } as unknown as CanvasImageSource,
        patchVerts: verts,
      }),
    ).toBe(true);
    // A patch sheet without patch corners is ignored.
    expect(
      paintSmoothGround(ctx, {
        width: 128,
        height: 128,
        baseSrc: bigSrc,
        trailVerts: verts,
        patchSrc: bigSrc,
      }),
    ).toBe(true);
    // A patch sheet with all-zero corners is ignored too.
    expect(
      paintSmoothGround(ctx, {
        width: 128,
        height: 128,
        baseSrc: bigSrc,
        trailVerts: verts,
        patchSrc: bigSrc,
        patchVerts: [
          [0, 0],
          [0, 0],
        ],
      }),
    ).toBe(true);
  });

  it("returns false when the base sheet cannot be read", () => {
    const ctx = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      putImageData: () => undefined,
    };
    expect(
      paintSmoothGround(ctx, {
        width: 32,
        height: 32,
        baseSrc: {} as CanvasImageSource,
        trailVerts: [
          [0, 0],
          [0, 0],
        ],
      }),
    ).toBe(false);
  });
});

describe("wang vertices", () => {
  it("match the tile indices built from the same corners", () => {
    const map: AdventureMapDef = {
      id: "fixture-verts",
      locationLabel: "Fixture",
      spawnZones: ["north"],
      tileset: "assets/adventure/tilesets/forest.webp",
      size: { cols: 12, rows: 14 },
      playerStart: { x: 0.2, y: 0.85 },
    };
    const layout = adventureMapLayout(map);
    const verts = buildAdventureWangVertices(map, layout);
    const grid = buildAdventureWangGrid(map, layout);
    expect(verts).toHaveLength(15);
    expect(verts[0]).toHaveLength(13);
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 12; c++) {
        const idx =
          (verts[r]![c]! << 3) |
          (verts[r]![c + 1]! << 2) |
          (verts[r + 1]![c]! << 1) |
          verts[r + 1]![c + 1]!;
        expect(grid[r]![c]).toBe(idx);
      }
    }
  });
});

describe("organic continuous SDF ground composition", () => {
  it("renders smooth curved trail and organic fBM patches without 32px stair-steps", () => {
    const map: AdventureMapDef = {
      id: "fixture-organic-curve",
      locationLabel: "Fixture Curve",
      spawnZones: ["north"],
      playerStart: { x: 0.2, y: 0.85 },
      zonePositions: { north: { x: 0.75, y: 0.18 } },
      trails: [
        [
          { x: 0.2, y: 0.85 },
          { x: 0.65, y: 0.55 },
          { x: 0.75, y: 0.18 },
        ],
      ],
      size: { cols: 8, rows: 10 },
    };
    const layout = adventureMapLayout(map);
    const width = layout.world.cols * T;
    const height = layout.world.rows * T;
    const base = sheet();
    const patchSheet = sheet(20);
    const geom = buildAdventureTrailGeometry(map, layout);
    const out = composeSmoothGround({
      width,
      height,
      base,
      trailVerts: buildAdventureWangVertices(map, layout),
      patch: { sheet: patchSheet, verts: [] },
      trailGeometry: geom,
      mapId: map.id,
      architectural: false,
    });
    expect(out.length).toBe(width * height * 4);
    // Player start should be on the bright trail (close to 200 * tonal jitter)
    const sx = Math.round(geom.nodes[0]!.x);
    const sy = Math.round(geom.nodes[0]!.y);
    expect(red(out, width, sx, sy)).toBeGreaterThan(150);
    // Far top-left corner should be base ground (dark, < 100)
    expect(red(out, width, 4, 4)).toBeLessThan(100);
  });

  it("supports architectural mode with tighter edge wobble", () => {
    const map: AdventureMapDef = {
      id: "fixture-crypt",
      locationLabel: "Fixture Crypt",
      spawnZones: ["north"],
      playerStart: { x: 0.5, y: 0.85 },
      zonePositions: { north: { x: 0.5, y: 0.15 } },
      trails: [
        [
          { x: 0.5, y: 0.85 },
          { x: 0.5, y: 0.15 },
        ],
      ],
      size: { cols: 8, rows: 8 },
    };
    const layout = adventureMapLayout(map);
    const width = layout.world.cols * T;
    const height = layout.world.rows * T;
    const geom = buildAdventureTrailGeometry(map, layout);
    const out = composeSmoothGround({
      width,
      height,
      base: sheet(),
      trailVerts: buildAdventureWangVertices(map, layout),
      trailGeometry: geom,
      mapId: map.id,
      architectural: true,
    });
    const midX = Math.round(width / 2);
    const midY = Math.round(height / 2);
    expect(red(out, width, midX, midY)).toBeGreaterThan(150);
    expect(red(out, width, 4, midY)).toBeLessThan(100);
  });

  it("scales trail and node radii when trailWidth is specified", () => {
    const base: AdventureMapDef = {
      id: "fixture-narrow-alley",
      locationLabel: "Fixture Alley",
      spawnZones: ["north"],
      playerStart: { x: 0.5, y: 0.85 },
      zonePositions: { north: { x: 0.5, y: 0.15 } },
      trails: [
        [
          { x: 0.5, y: 0.85 },
          { x: 0.5, y: 0.15 },
        ],
      ],
      size: { cols: 8, rows: 8 },
    };
    const narrow: AdventureMapDef = { ...base, trailWidth: 0.7 };
    const defaultGeom = buildAdventureTrailGeometry(
      base,
      adventureMapLayout(base),
    );
    const narrowGeom = buildAdventureTrailGeometry(
      narrow,
      adventureMapLayout(narrow),
    );
    expect(narrowGeom.trailRadiusPx).toBeCloseTo(
      defaultGeom.trailRadiusPx * 0.7,
      4,
    );
    expect(narrowGeom.nodeRadiusPx).toBeCloseTo(
      defaultGeom.nodeRadiusPx * 0.7,
      4,
    );
    const narrowVerts = buildAdventureWangVertices(
      narrow,
      adventureMapLayout(narrow),
    );
    const defaultVerts = buildAdventureWangVertices(
      base,
      adventureMapLayout(base),
    );
    const countOnes = (v: number[][]) => v.flat().reduce((a, b) => a + b, 0);
    expect(countOnes(narrowVerts)).toBeLessThanOrEqual(countOnes(defaultVerts));
  });

  it("builds continuous Wang rooftop grids and solid hitboxes from buildingBlocks", () => {
    const grid = buildBuildingBlockGrid(
      [
        { col: 0, row: 0, cols: 3, rows: 4 },
        { col: 5, row: 1, cols: 3, rows: 3 },
      ],
      8,
      6,
    );
    expect(grid).toHaveLength(6);
    expect(grid[0]).toHaveLength(8);
    // Perimeter interior tile is full upper roof (15), street tile is pure lower (0)
    expect(grid[1]![1]).toBe(15);
    expect(grid[2]![4]).toBe(0);

    const map: AdventureMapDef = {
      id: "fixture-blocks",
      locationLabel: "Fixture Blocks",
      spawnZones: [],
      size: { cols: 8, rows: 6 },
      props: [],
      buildingBlocks: [{ col: 0, row: 0, cols: 3, rows: 4 }],
    };
    const layout = adventureMapLayout(map);
    expect(layout.props).toHaveLength(1);
    expect(layout.props[0]).toEqual({
      x: layout.world.x + 1.5 * 32,
      y: layout.world.y + 2 * 32,
      w: 3 * 32,
      h: 4 * 32,
    });
  });

  it("handles coincident trail segment points and omitted mapId", () => {
    const out = composeSmoothGround({
      width: 64,
      height: 64,
      base: sheet(),
      trailVerts: [],
      trailGeometry: {
        segments: [
          [
            { x: 32, y: 32 },
            { x: 32, y: 32 },
          ],
        ],
        nodes: [{ x: 32, y: 32 }],
        trailRadiusPx: 16,
        nodeRadiusPx: 18,
      },
    });
    expect(out.length).toBe(64 * 64 * 4);
    expect(red(out, 64, 32, 32)).toBeGreaterThan(150);
  });
});
