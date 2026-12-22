import {
  GROUND_NIGHT_GRASS_TEXTURES,
  GROUND_TILE_TEXTURE,
  type GroundTextureKey,
} from "./assets";

/**
 * Scorched Ground tiles, fringed edge tiles and ember overlay under
 * `public/assets/sprites/scorched_ground/`.
 * Each tile is a 64×64 px opaque ground tile. Edge tiles are the same art with
 * a transparent top fringe. The ember strip is a 4-frame 64×64 px transparent
 * overlay. The same art draws on north and south walls.
 */
export const SCORCHED_GROUND_ROOT = "assets/sprites/scorched_ground";
export const SCORCHED_GROUND_TILE_SIZE = 64;

export const SCORCHED_GROUND_FLOOR_TILE_IDS = ["tile_00", "tile_01"] as const;
export const SCORCHED_GROUND_ROAD_TILE_IDS = ["tile_02", "tile_03"] as const;
export const SCORCHED_GROUND_TILE_IDS = [
  ...SCORCHED_GROUND_FLOOR_TILE_IDS,
  ...SCORCHED_GROUND_ROAD_TILE_IDS,
] as const;
export type ScorchedGroundTileId = (typeof SCORCHED_GROUND_TILE_IDS)[number];

/** Ember overlay: 4 frames at 4 fps, 1.0 s loop. */
export const SCORCHED_GROUND_EMBER_FRAMES = 4;
export const SCORCHED_GROUND_EMBER_FPS = 4;

export const SCORCHED_GROUND_EMBER_KEY = "scorched_ground_ember";

export const scorchedGroundTileKey = (tile: ScorchedGroundTileId): string =>
  `scorched_ground_${tile}`;

/** Edge tile key: the same art with a dithered transparent top fringe. */
export const scorchedGroundEdgeTileKey = (tile: ScorchedGroundTileId): string =>
  `scorched_ground_${tile}_edge`;

/**
 * Four opaque 64×64 tiles and four 64×64 edge tiles with a transparent top
 * fringe, queued as images at night start.
 */
export const SCORCHED_GROUND_TILE_ASSETS = [
  ...SCORCHED_GROUND_TILE_IDS.map((tile) => ({
    key: scorchedGroundTileKey(tile),
    file: `${tile}.png`,
  })),
  ...SCORCHED_GROUND_TILE_IDS.map((tile) => ({
    key: scorchedGroundEdgeTileKey(tile),
    file: `${tile}_edge.png`,
  })),
];

/** One 256×64 strip, queued as a 64×64 spritesheet at night start. */
export const SCORCHED_GROUND_EMBER_ASSET = {
  key: SCORCHED_GROUND_EMBER_KEY,
  file: "ember.png",
  frameWidth: SCORCHED_GROUND_TILE_SIZE,
  frameHeight: SCORCHED_GROUND_TILE_SIZE,
} as const;

/** Minimal layer shape; ground texture keys decide road art vs grass. */
export type ScorchedGroundArtLayer =
  | { kind: "scatter" }
  | {
      kind: "strip";
      axis: "v" | "h";
      x: number;
      y: number;
      widthTiles: number;
      lengthTiles: number;
      textureKeys: readonly GroundTextureKey[];
    }
  | {
      kind: "place";
      tiles: readonly {
        x: number;
        y: number;
        textureKey: GroundTextureKey;
      }[];
    };

/** Grass/floor ground keys; every other ground key is road art. */
const FLOOR_GROUND_KEYS: ReadonlySet<string> = new Set([
  GROUND_TILE_TEXTURE,
  ...GROUND_NIGHT_GRASS_TEXTURES,
]);
const isRoadKey = (key: GroundTextureKey): boolean =>
  !FLOOR_GROUND_KEYS.has(key);

export const scorchedCellKey = (col: number, row: number): string =>
  `${col},${row}`;

/**
 * Field cells covered by road art: road-textured strip layers and place tiles,
 * with at least half of the cell covered. Scatter layers and grass-textured
 * strips or place tiles are not road.
 */
type StripLayer = Extract<ScorchedGroundArtLayer, { kind: "strip" }>;
type PlaceLayer = Extract<ScorchedGroundArtLayer, { kind: "place" }>;

/** Add the cells overlapping a rect, weighted by the covered area. */
function addRoadRect(
  coverage: Map<string, number>,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const minCol = Math.max(0, Math.floor(x0));
  const maxCol = Math.min(cols - 1, Math.ceil(x1) - 1);
  const minRow = Math.max(0, Math.floor(y0));
  const maxRow = Math.min(rows - 1, Math.ceil(y1) - 1);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const overlapX = Math.max(0, Math.min(x1, col + 1) - Math.max(x0, col));
      const overlapY = Math.max(0, Math.min(y1, row + 1) - Math.max(y0, row));
      const key = scorchedCellKey(col, row);
      coverage.set(key, (coverage.get(key) ?? 0) + overlapX * overlapY);
    }
  }
}

/** Road-textured strips cover their footprint; grass strips do not. */
function addStripCoverage(
  coverage: Map<string, number>,
  cols: number,
  rows: number,
  layer: StripLayer,
): void {
  if (!layer.textureKeys.some(isRoadKey)) return;
  const vertical = layer.axis === "v";
  addRoadRect(
    coverage,
    cols,
    rows,
    layer.x,
    layer.y,
    layer.x + (vertical ? layer.widthTiles : layer.lengthTiles),
    layer.y + (vertical ? layer.lengthTiles : layer.widthTiles),
  );
}

/** Road-textured place tiles cover one cell each. */
function addPlaceCoverage(
  coverage: Map<string, number>,
  cols: number,
  rows: number,
  layer: PlaceLayer,
): void {
  for (const tile of layer.tiles) {
    if (!isRoadKey(tile.textureKey)) continue;
    addRoadRect(coverage, cols, rows, tile.x, tile.y, tile.x + 1, tile.y + 1);
  }
}

export function scorchedGroundRoadCells(
  cols: number,
  rows: number,
  layers: readonly ScorchedGroundArtLayer[],
): Set<string> {
  const coverage = new Map<string, number>();
  for (const layer of layers) {
    if (layer.kind === "strip") addStripCoverage(coverage, cols, rows, layer);
    else if (layer.kind === "place")
      addPlaceCoverage(coverage, cols, rows, layer);
  }
  const road = new Set<string>();
  for (const [key, area] of coverage) {
    if (area >= 0.5 - 1e-9) road.add(key);
  }
  return road;
}

/**
 * Per-cell ember overlay placement. The shared 64×64 ember frames are rotated,
 * mirrored and phase-shifted per cell, so ember dots do not repeat in a grid.
 */
export type ScorchedGroundEmberPlacement = {
  /** Loop frame the cell starts on (0 to 3). */
  phase: number;
  /** Quarter turns (× 90°) for the ember overlay. */
  quarterTurns: number;
  flipX: boolean;
  flipY: boolean;
};

export function scorchedGroundEmberPlacement(
  col: number,
  row: number,
): ScorchedGroundEmberPlacement {
  let hash = Math.imul(col + 1, 2654435761) ^ Math.imul(row + 1, 2246822519);
  hash = Math.imul(hash ^ (hash >>> 15), 3266489917);
  hash = (hash ^ (hash >>> 13)) >>> 0;
  return {
    phase: hash & 3,
    quarterTurns: (hash >>> 2) & 3,
    flipX: ((hash >>> 4) & 1) !== 0,
    flipY: ((hash >>> 5) & 1) !== 0,
  };
}

function scorchedTileIdFor(
  col: number,
  row: number,
  road: boolean,
): ScorchedGroundTileId {
  const ids = road
    ? SCORCHED_GROUND_ROAD_TILE_IDS
    : SCORCHED_GROUND_FLOOR_TILE_IDS;
  let hash = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  const index = (hash >>> 0) % ids.length;
  return ids[index]!;
}

/** Which side of the scorched strip a cell sits on. */
export type ScorchedGroundTileEdge = "none" | "top" | "bottom";

/**
 * Per-cell tile placement: which tile to draw, its rotation and its mirror.
 * Edge rows use the fringed edge tile: the top row keeps the fringe on top and
 * the bottom row turns it 180° so the fringe faces out of the strip. Inner
 * cells rotate and mirror freely so the tiles do not read as a grid.
 */
export type ScorchedGroundTilePlacement = {
  key: string;
  angle: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
};

export function scorchedGroundTilePlacement(
  col: number,
  row: number,
  road: boolean,
  edge: ScorchedGroundTileEdge,
): ScorchedGroundTilePlacement {
  const id = scorchedTileIdFor(col, row, road);
  let hash = Math.imul(col + 1, 2246822519) ^ Math.imul(row + 1, 3266489917);
  hash = Math.imul(hash ^ (hash >>> 15), 2654435761);
  hash = (hash ^ (hash >>> 13)) >>> 0;
  if (edge !== "none") {
    return {
      key: scorchedGroundEdgeTileKey(id),
      angle: edge === "bottom" ? 180 : 0,
      flipX: ((hash >>> 2) & 1) !== 0,
      flipY: false,
    };
  }
  const turns = (((hash >>> 2) & 3) * 90) as 0 | 90 | 180 | 270;
  return {
    key: scorchedGroundTileKey(id),
    angle: turns,
    flipX: ((hash >>> 4) & 1) !== 0,
    flipY: ((hash >>> 5) & 1) !== 0,
  };
}
