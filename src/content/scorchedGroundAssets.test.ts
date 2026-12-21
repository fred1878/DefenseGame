import { readFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import {
  SCORCHED_GROUND_EMBER_ASSET,
  SCORCHED_GROUND_EMBER_FRAMES,
  SCORCHED_GROUND_FLOOR_TILE_IDS,
  SCORCHED_GROUND_ROAD_TILE_IDS,
  SCORCHED_GROUND_ROOT,
  SCORCHED_GROUND_TILE_ASSETS,
  SCORCHED_GROUND_TILE_IDS,
  SCORCHED_GROUND_TILE_SIZE,
  scorchedCellKey,
  scorchedGroundEdgeTileKey,
  scorchedGroundEmberPlacement,
  scorchedGroundRoadCells,
  scorchedGroundTilePlacement,
} from "./scorchedGroundAssets";
import type { DefenseMapArtLayer } from "../config/defense";
import type { GroundTextureKey } from "./assets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${SCORCHED_GROUND_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

async function pngPixels(file: string): Promise<Uint8ClampedArray> {
  const img = await loadImage(`public/${SCORCHED_GROUND_ROOT}/${file}`);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height).data;
}

/** A base tile covers its whole cell: every alpha byte is 255. */
function expectOpaque(pixels: Uint8ClampedArray, name: string): void {
  for (let i = 3; i < pixels.length; i += 4) {
    expect(pixels[i], name).toBe(255);
  }
}

/** An edge tile has hard alpha, a clear top row and an opaque bottom row. */
function expectEdgeFringe(edge: Uint8ClampedArray, id: string): void {
  const size = SCORCHED_GROUND_TILE_SIZE;
  let hardAlpha = true;
  let topRowOpaque = 0;
  for (let i = 3; i < edge.length; i += 4) {
    const a = edge[i]!;
    if (a !== 0 && a !== 255) hardAlpha = false;
  }
  for (let x = 0; x < size; x++) {
    if (edge[x * 4 + 3] !== 0) topRowOpaque++;
    expect(edge[((size - 1) * size + x) * 4 + 3], `${id}_edge.png`).toBe(255);
  }
  expect(hardAlpha, `${id}_edge.png`).toBe(true);
  expect(topRowOpaque, `${id}_edge.png top row`).toBe(0);
}

describe("scorched ground assets", () => {
  it("ships four tiles, four edge tiles and a 4-frame 64×64 ember strip", () => {
    expect(SCORCHED_GROUND_TILE_ASSETS).toHaveLength(8);
    for (const asset of SCORCHED_GROUND_TILE_ASSETS) {
      expect(pngSize(asset.file), asset.file).toEqual([
        SCORCHED_GROUND_TILE_SIZE,
        SCORCHED_GROUND_TILE_SIZE,
      ]);
    }
    const keys = SCORCHED_GROUND_TILE_ASSETS.map((a) => a.key);
    for (const id of SCORCHED_GROUND_TILE_IDS) {
      expect(keys, id).toContain(scorchedGroundEdgeTileKey(id));
    }
    expect(pngSize(SCORCHED_GROUND_EMBER_ASSET.file)).toEqual([
      SCORCHED_GROUND_TILE_SIZE * SCORCHED_GROUND_EMBER_FRAMES,
      SCORCHED_GROUND_TILE_SIZE,
    ]);
    expect(SCORCHED_GROUND_EMBER_ASSET.frameWidth).toBe(
      SCORCHED_GROUND_TILE_SIZE,
    );
  });

  it("ships opaque base tiles and hard-alpha edge tiles with a clear top fringe", async () => {
    for (const id of SCORCHED_GROUND_TILE_IDS) {
      expectOpaque(await pngPixels(`${id}.png`), `${id}.png`);
      expectEdgeFringe(await pngPixels(`${id}_edge.png`), id);
    }
  });

  it("marks road strip cells, including half-covered edge cells, as road", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "scatter",
        area: { x: 0, y: 0, w: 9, h: 6 },
        textureKeys: ["ground_night_grass"] as GroundTextureKey[],
      },
      {
        kind: "strip",
        axis: "v",
        x: 2.5,
        y: 0,
        widthTiles: 4,
        lengthTiles: 6,
        textureKeys: ["ground_night_road"] as GroundTextureKey[],
      },
    ];
    const road = scorchedGroundRoadCells(9, 6, layers);
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 9; col++) {
        expect(road.has(scorchedCellKey(col, row)), `${col},${row}`).toBe(
          col >= 2 && col <= 6,
        );
      }
    }
  });

  it("marks horizontal strips and place tiles as road", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "strip",
        axis: "h",
        x: 0,
        y: 4,
        widthTiles: 2,
        lengthTiles: 7,
        textureKeys: ["ground_night_road"] as GroundTextureKey[],
      },
      {
        kind: "place",
        tiles: [{ x: 1, y: 1, textureKey: "ground_night_road" }],
      },
    ];
    const road = scorchedGroundRoadCells(7, 7, layers);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 7; col++) {
        const expected = row === 4 || row === 5 || (col === 1 && row === 1);
        expect(road.has(scorchedCellKey(col, row)), `${col},${row}`).toBe(
          expected,
        );
      }
    }
  });

  it("leaves a road cell under half covered by a strip as floor", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "strip",
        axis: "h",
        x: 0,
        y: 0,
        widthTiles: 0.4,
        lengthTiles: 3,
        textureKeys: ["ground_night_road"] as GroundTextureKey[],
      },
    ];
    expect(scorchedGroundRoadCells(4, 2, layers).size).toBe(0);
  });

  it("treats a scatter-only field as all grass", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "scatter",
        area: { x: 0, y: 0, w: 4, h: 4 },
        textureKeys: ["ground_night_grass"] as GroundTextureKey[],
      },
    ];
    expect(scorchedGroundRoadCells(4, 4, layers).size).toBe(0);
  });

  it("treats grass place tiles and grass strips as floor, not road", () => {
    const layers: DefenseMapArtLayer[] = [
      {
        kind: "strip",
        axis: "v",
        x: 0,
        y: 0,
        widthTiles: 2,
        lengthTiles: 2,
        textureKeys: ["ground_night_grass"] as GroundTextureKey[],
      },
      {
        kind: "place",
        tiles: [
          { x: 4, y: 4, textureKey: "ground_night_grass" },
          { x: 5, y: 4, textureKey: "ground_0" },
          { x: 6, y: 4, textureKey: "ground_night_road" },
        ],
      },
    ];
    const road = scorchedGroundRoadCells(8, 6, layers);
    expect([...road]).toEqual([scorchedCellKey(6, 4)]);
  });

  it("picks floor tiles on grass and road tiles on road", () => {
    const floorKeys = SCORCHED_GROUND_FLOOR_TILE_IDS.map(
      (id) => `scorched_ground_${id}`,
    );
    const roadKeys = SCORCHED_GROUND_ROAD_TILE_IDS.map(
      (id) => `scorched_ground_${id}`,
    );
    const seenFloor = new Set<string>();
    const seenRoad = new Set<string>();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const floor = scorchedGroundTilePlacement(col, row, false, "none").key;
        const road = scorchedGroundTilePlacement(col, row, true, "none").key;
        expect(floorKeys).toContain(floor);
        expect(roadKeys).toContain(road);
        seenFloor.add(floor);
        seenRoad.add(road);
      }
    }
    // Both variants of each kind show up across a small field.
    expect(seenFloor.size).toBe(2);
    expect(seenRoad.size).toBe(2);
  });

  it("uses fringed edge tiles on the outer rows and turns the bottom one", () => {
    const top = scorchedGroundTilePlacement(0, 0, false, "top");
    expect(top.key).toBe(scorchedGroundEdgeTileKey("tile_00"));
    expect(top.angle).toBe(0);
    expect(top.flipY).toBe(false);
    const bottom = scorchedGroundTilePlacement(0, 3, false, "bottom");
    expect(bottom.key).toMatch(/_edge$/);
    expect(bottom.angle).toBe(180);
    expect(bottom.flipY).toBe(false);
    const angles = new Set<number>();
    const flips = new Set<string>();
    for (let row = 1; row <= 2; row++) {
      for (let col = 0; col < 8; col++) {
        const inner = scorchedGroundTilePlacement(col, row, col === 3, "none");
        expect(inner.key).not.toContain("_edge");
        angles.add(inner.angle);
        flips.add(`${inner.flipX},${inner.flipY}`);
      }
    }
    expect(angles.size).toBeGreaterThan(2);
    expect(flips.size).toBe(4);
  });

  it("gives each cell a stable, varied ember placement", () => {
    const first = scorchedGroundEmberPlacement(3, 2);
    expect(scorchedGroundEmberPlacement(3, 2)).toEqual(first);
    const phases = new Set<number>();
    const turns = new Set<number>();
    const flips = new Set<string>();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const p = scorchedGroundEmberPlacement(col, row);
        expect(p.phase).toBeGreaterThanOrEqual(0);
        expect(p.phase).toBeLessThan(4);
        expect(p.quarterTurns).toBeGreaterThanOrEqual(0);
        expect(p.quarterTurns).toBeLessThan(4);
        phases.add(p.phase);
        turns.add(p.quarterTurns);
        flips.add(`${p.flipX},${p.flipY}`);
      }
    }
    // Across a small field every phase, turn and flip state appears, and
    // neighbouring cells do not all share one placement.
    expect(phases.size).toBe(4);
    expect(turns.size).toBe(4);
    expect(flips.size).toBe(4);
    const a = scorchedGroundEmberPlacement(0, 0);
    const b = scorchedGroundEmberPlacement(1, 0);
    expect(b).not.toEqual(a);
  });
});
